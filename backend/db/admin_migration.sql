-- =============================================
-- HAL CINEMA 管理者機能用 DB 変更
-- PostgreSQL 16
--
-- 既存DBボリュームがある環境でも安全に流せるよう、すべて冪等（何度流しても同じ結果）にしている。
--   ・カラム追加     : ALTER TABLE ... ADD COLUMN IF NOT EXISTS
--   ・テーブル追加   : CREATE TABLE IF NOT EXISTS
--   ・既存行の補完   : 値が NULL の行だけ UPDATE する
--   ・CHECK 制約     : 未作成のときだけ追加する（DO ブロック）
--
-- 適用方法（既存DB）:
--   docker compose exec -T db psql -U postgres -d halcinema < backend/db/admin_migration.sql
-- 新規DBでは docker-compose の initdb で 04_admin_migration.sql として自動実行される。
-- また backend の起動時（database.init_db）にも同じファイルを実行する。
-- ※ psycopg2 から直接実行するため、このファイルではパーセント記号を使わないこと
-- =============================================


-- ---------------------------------------------
-- movies：作品名カナ・配給・公開状態・担当メモ・更新日時
-- ジャンル・出演者は既存の genres / movie_genres / cast_members / movie_casts を使う
-- レイティング=rating、上映時間=duration、公開終了日=end_date、ポスター=poster_path を使う
-- ---------------------------------------------
ALTER TABLE movies ADD COLUMN IF NOT EXISTS title_kana     VARCHAR(255);
ALTER TABLE movies ADD COLUMN IF NOT EXISTS distributor    VARCHAR(100);
ALTER TABLE movies ADD COLUMN IF NOT EXISTS release_status VARCHAR(10);   -- 公開予定/公開中/公開終了/非公開
ALTER TABLE movies ADD COLUMN IF NOT EXISTS staff_note     TEXT;          -- 担当メモ（上映予定作品）
ALTER TABLE movies ADD COLUMN IF NOT EXISTS updated_at     TIMESTAMP DEFAULT now();

-- 既存作品の公開状態を公開日・公開終了日から補完する
-- （以後に seed などで NULL のまま入った行は API 側で同じ規則で補完する）
UPDATE movies
   SET release_status = CASE
         WHEN release_date IS NOT NULL AND release_date > CURRENT_DATE THEN '公開予定'
         WHEN end_date IS NOT NULL AND end_date < CURRENT_DATE THEN '公開終了'
         ELSE '公開中'
       END
 WHERE release_status IS NULL;

UPDATE movies SET updated_at = now() WHERE updated_at IS NULL;

-- seed（seed_data.py）は movie_id を明示して投入するため、ID の採番を既存の最大値の続きに合わせる
-- （管理画面から作品を追加したときに ID が衝突しないようにする）
SELECT setval(pg_get_serial_sequence('movies', 'movie_id'),
              GREATEST((SELECT COALESCE(MAX(movie_id), 0) FROM movies), 1));


-- ---------------------------------------------
-- screens：スクリーン番号・上映形式・設備・営業時間・稼働状態・点検期間
-- formats / equipment はカンマ区切り（例: '2D,3D'）
-- ---------------------------------------------
ALTER TABLE screens ADD COLUMN IF NOT EXISTS screen_no         INTEGER;
ALTER TABLE screens ADD COLUMN IF NOT EXISTS formats           VARCHAR(100) NOT NULL DEFAULT '2D';
ALTER TABLE screens ADD COLUMN IF NOT EXISTS equipment         VARCHAR(255) NOT NULL DEFAULT '';
ALTER TABLE screens ADD COLUMN IF NOT EXISTS business_open     TIME NOT NULL DEFAULT '08:00';
ALTER TABLE screens ADD COLUMN IF NOT EXISTS business_close    TIME NOT NULL DEFAULT '23:59';
ALTER TABLE screens ADD COLUMN IF NOT EXISTS operation_status  VARCHAR(10) NOT NULL DEFAULT '稼働中';  -- 稼働中/停止中/点検中
ALTER TABLE screens ADD COLUMN IF NOT EXISTS maintenance_start DATE;
ALTER TABLE screens ADD COLUMN IF NOT EXISTS maintenance_end   DATE;

-- 既存スクリーンにスクリーン番号を振る（screen_id 順に、既存の最大番号の続きから）
UPDATE screens s
   SET screen_no = x.rn
  FROM (
        SELECT screen_id,
               ROW_NUMBER() OVER (ORDER BY screen_id)
                 + COALESCE((SELECT MAX(screen_no) FROM screens), 0) AS rn
          FROM screens
         WHERE screen_no IS NULL
       ) x
 WHERE s.screen_id = x.screen_id;

CREATE UNIQUE INDEX IF NOT EXISTS ux_screens_screen_no ON screens (screen_no);


-- ---------------------------------------------
-- seats：座席種別（通常席/通路/無効席）と、スクリーン単位の恒久的な販売停止
-- 上映回ごとの販売停止は下の seat_blocks で管理する
-- ---------------------------------------------
ALTER TABLE seats ADD COLUMN IF NOT EXISTS seat_type     VARCHAR(10) NOT NULL DEFAULT 'seat';  -- seat/aisle/disabled
ALTER TABLE seats ADD COLUMN IF NOT EXISTS sales_stopped BOOLEAN NOT NULL DEFAULT FALSE;


-- ---------------------------------------------
-- showings：上映形式・終了時刻・販売期間・上映状態
-- 既存の UNIQUE (screen_id, show_date, start_time) はそのまま残す
-- ---------------------------------------------
ALTER TABLE showings ADD COLUMN IF NOT EXISTS format         VARCHAR(10) NOT NULL DEFAULT '2D';
ALTER TABLE showings ADD COLUMN IF NOT EXISTS end_time       TIME;        -- 開始＋上映時間＋入替時間
ALTER TABLE showings ADD COLUMN IF NOT EXISTS sales_start_at TIMESTAMP;
ALTER TABLE showings ADD COLUMN IF NOT EXISTS sales_end_at   TIMESTAMP;
ALTER TABLE showings ADD COLUMN IF NOT EXISTS status         VARCHAR(10); -- 準備中/上映前/上映中/上映終了（登録・更新時点の値。表示は API で現在時刻から算出）

-- 既存上映回の終了時刻を補完（入替時間は 15 分。admin_api.py の CHANGEOVER_MINUTES と合わせる）
UPDATE showings sh
   SET end_time = sh.start_time + make_interval(mins => m.duration + 15)
  FROM movies m
 WHERE sh.movie_id = m.movie_id
   AND sh.end_time IS NULL
   AND m.duration IS NOT NULL;

-- 既存上映回の販売期間を補完（上映日の7日前 0:00 〜 上映開始20分前。要件確認）
UPDATE showings
   SET sales_start_at = show_date - 7
 WHERE sales_start_at IS NULL;

UPDATE showings
   SET sales_end_at = (show_date + start_time) - INTERVAL '20 minutes'
 WHERE sales_end_at IS NULL;


-- ---------------------------------------------
-- seat_blocks：上映回ごとの座席の販売停止
-- 行がある = その上映回でその座席は販売停止
-- ---------------------------------------------
CREATE TABLE IF NOT EXISTS seat_blocks (
    block_id    BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    showing_id  BIGINT NOT NULL REFERENCES showings(showing_id) ON DELETE CASCADE,
    seat_id     BIGINT NOT NULL REFERENCES seats(seat_id) ON DELETE CASCADE,
    reason      TEXT NOT NULL,
    created_at  TIMESTAMP NOT NULL DEFAULT now(),
    UNIQUE (showing_id, seat_id)
);

CREATE INDEX IF NOT EXISTS idx_seat_blocks_showing ON seat_blocks (showing_id);


-- ---------------------------------------------
-- admin_audit_logs：管理操作の監査ログ
-- 座席の販売停止・解除、スクリーン稼働状態の変更などを記録する
-- ---------------------------------------------
CREATE TABLE IF NOT EXISTS admin_audit_logs (
    log_id      BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    action      VARCHAR(50) NOT NULL,     -- seat_block / seat_unblock / screen_status など
    target_type VARCHAR(30) NOT NULL,     -- seat / screen / movie / showing
    target_id   VARCHAR(50) NOT NULL,
    reason      TEXT,
    detail      JSONB,
    created_at  TIMESTAMP NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_admin_audit_logs_target ON admin_audit_logs (target_type, target_id);


-- ---------------------------------------------
-- 値の範囲を DB 側でも制約する（未作成のときだけ追加）
-- ---------------------------------------------
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ck_movies_release_status') THEN
        ALTER TABLE movies ADD CONSTRAINT ck_movies_release_status
            CHECK (release_status IS NULL OR release_status IN ('公開予定', '公開中', '公開終了', '非公開'));
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ck_screens_operation_status') THEN
        ALTER TABLE screens ADD CONSTRAINT ck_screens_operation_status
            CHECK (operation_status IN ('稼働中', '停止中', '点検中'));
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ck_seats_seat_type') THEN
        ALTER TABLE seats ADD CONSTRAINT ck_seats_seat_type
            CHECK (seat_type IN ('seat', 'aisle', 'disabled'));
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ck_showings_status') THEN
        ALTER TABLE showings ADD CONSTRAINT ck_showings_status
            CHECK (status IS NULL OR status IN ('準備中', '上映前', '上映中', '上映終了'));
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ck_showings_format') THEN
        ALTER TABLE showings ADD CONSTRAINT ck_showings_format
            CHECK (format IN ('2D', '3D', 'IMAX', '4DX'));
    END IF;
END $$;
