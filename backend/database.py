import os
from sqlalchemy import create_engine
from sqlalchemy.orm import DeclarativeBase, sessionmaker

DATABASE_URL = os.getenv(
    "DATABASE_URL",
    "postgresql://postgres:postgres@localhost:5432/halcinema"
)

engine = create_engine(DATABASE_URL, echo=False)
SessionLocal = sessionmaker(bind=engine, autocommit=False, autoflush=False)


class Base(DeclarativeBase):
    pass


def get_db():
    """Flask ルートで使う DB セッション（with ブロックで使用）"""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


ADMIN_MIGRATION_PATH = os.path.join(os.path.dirname(os.path.abspath(__file__)), "db", "admin_migration.sql")


def apply_admin_migration():
    """
    管理者機能用のカラム・テーブル追加（db/admin_migration.sql）を適用する。
    SQL はすべて冪等なので、起動のたびに実行してよい。
    models.py に追加したカラムが既存DBに無いと、既存のユーザー向けAPIまで
    エラーになるため、psql での手動適用を忘れた環境でもここで補う。
    """
    if not os.path.exists(ADMIN_MIGRATION_PATH):
        print(f"[db] {ADMIN_MIGRATION_PATH} が見つからないため管理者用マイグレーションをスキップしました")
        return
    with open(ADMIN_MIGRATION_PATH, encoding="utf-8") as f:
        sql = f.read()
    # パラメータ無しで実行するため raw connection を使う（SQL 内の記号をプレースホルダと解釈させない）
    raw = engine.raw_connection()
    try:
        cur = raw.cursor()
        cur.execute(sql)
        cur.close()
        raw.commit()
        print("[db] 管理者用マイグレーション（admin_migration.sql）を適用しました")
    except Exception:
        raw.rollback()
        raise
    finally:
        raw.close()


def init_db():
    """起動時にテーブルを作成し、空なら初期データを投入する"""
    from models import Base as ModelBase  # noqa: F401 – import to register mappers
    ModelBase.metadata.create_all(bind=engine)
    # 既存テーブルへのカラム追加は create_all では行われないため、マイグレーションSQLを流す
    apply_admin_migration()

    db = SessionLocal()
    try:
        from seed_data import seed, refresh_showings
        seed(db)
        refresh_showings(db)
    finally:
        db.close()
    # seed・refresh で新しく入った行（スクリーン番号・上映回の終了時刻など）の NULL を補完する
    apply_admin_migration()
