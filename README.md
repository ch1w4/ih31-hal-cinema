# HAL CINEMA

映画館向けWebアプリケーション「HAL CINEMA」のリポジトリです。

> **現在のステータス: 開発中**
> UI・ページ遷移・Googleログイン・AI映画推薦・AIチャットボット・座席予約（DB保存）・予約一覧を実装済み。決済・QRチケットなどは未実装。

---

## 技術スタック

### フロントエンド（`frontend/`）
| 技術 | バージョン | 用途 |
|------|-----------|------|
| Next.js | 16.x (App Router) | フレームワーク |
| TypeScript | 5.x | 型安全 |
| Tailwind CSS | 4.x | スタイリング |

### バックエンド（`backend/`）
| 技術 | 用途 |
|------|------|
| Flask (Python 3.12) | REST API サーバー |
| PostgreSQL 16 | メインDB（映画・キャンペーン・予約・チケット等） |
| SQLAlchemy 2.x | ORM |
| Alembic | DBマイグレーション |
| Google OAuth 2.0 | 認証・YouTubeデータ取得 |
| Ollama (qwen2.5:3b、Windows または Google Colab) | AI映画推薦生成 |
| ngrok | Colab のAPIをローカルに公開 |
| Ollama（ホストPC上・`movie-rec` モデル） | AIチャットボット「シネマ・コンシェルジュ」 |

### インフラ
| 技術 | 用途 |
|------|------|
| Docker / Docker Compose | コンテナ化・ローカル起動一括管理 |

### 今後導入予定
| 技術 | 用途 |
|------|------|
| Redis | 座席リアルタイムロック・セッション |
| Stripe | 決済処理 |
| SendGrid | チケットメール・QRコード送信 |

---

## ディレクトリ構成

```
ih31-hal-cinema/
├── docker-compose.yml              # 全サービス一括起動
├── frontend/                       # Next.js フロントエンド
│   ├── Dockerfile
│   ├── next.config.ts              # /backend/* → Flask へのリバースプロキシ（rewrites）
│   ├── app/
│   │   ├── page.tsx                # ホーム（スライダー・ランキング/AI推薦・上映中グリッド）
│   │   ├── layout.tsx              # 共通レイアウト（全ページにチャットボットを表示）
│   │   ├── chat/chatbot.tsx        # AIチャットボット（画面右下のフローティングUI）
│   │   ├── now-showing/            # 上映中映画一覧
│   │   ├── coming-soon/            # 上映予定一覧・詳細
│   │   ├── campaign/               # キャンペーン・ニュース一覧（カテゴリフィルタ）・詳細
│   │   ├── movies/[id]/            # 映画詳細（チケット購入ボタン付き）
│   │   ├── tickets/                # チケット購入（7ステップウィザード・座席マップ・予約確定）
│   │   ├── reservations/           # 予約一覧（ログインユーザーの予約履歴）
│   │   ├── login/                  # ログイン
│   │   ├── register/               # 新規会員登録（Googleログイン対応）
│   │   └── auth/success/           # Google OAuth コールバック・AI推薦生成
│   ├── components/
│   │   ├── Header.tsx
│   │   ├── HeroSlider.tsx
│   │   └── MovieCard.tsx
│   └── lib/
│       ├── api.ts                  # バックエンドAPIクライアント（全fetch関数）
│       └── mockData.ts             # 型定義のみ（Movie・Campaign・ScheduleDay 等）
├── backend/                        # Flask バックエンド
│   ├── Dockerfile
│   ├── main.py                     # 全エンドポイント（OAuth・AI推薦・REST API・予約）
│   ├── chatbot.py                  # AIチャットボット API（/api/chat、Ollama連携）
│   ├── models.py                   # SQLAlchemy ORM モデル（19テーブル）
│   ├── database.py                 # DB接続・セッション管理・起動時シード呼び出し
│   ├── seed_data.py                # 初期データ投入 & 上映スケジュール日次補完
│   ├── db/
│   │   ├── schema.sql              # PostgreSQL DDL（19テーブル＋インデックス）
│   │   ├── seed.sql                # 初期データ（券種・スクリーン・座席・ジャンル）
│   │   └── movies_seed.sql         # 映画・キャンペーン
│   ├── migrations/                 # Alembic マイグレーション
│   ├── alembic.ini
│   ├── requirements.txt
│   ├── Modelfile                   # Ollama カスタムモデル定義（phi3:mini ベース）
│   └── install.md                  # バックエンドセットアップ手順
├── Modelfile                       # Ollama カスタムモデル定義（movie-rec.gguf ベース）
├── AGENTS.md / CLAUDE.md           # AIエージェント向けの開発メモ
└── README.md
```

---

## 起動方法

### Docker で起動（推奨）

Docker Desktop がインストールされていれば、コマンド1つで全サービスが起動します。

```bash
docker compose up --build
```

| サービス | URL |
|---------|-----|
| フロントエンド | http://localhost:3000 |
| バックエンド API | http://localhost:5000 |
| PostgreSQL | localhost:5432 |

初回起動時にDBのスキーマ作成・初期データ投入が自動で行われます。

ブラウザからのAPIリクエストは `http://localhost:3000/backend/*` に送られ、Next.js が内部で Flask（`backend` コンテナ）へ転送します（`frontend/next.config.ts` の rewrites）。そのため公開ドメインが変わってもフロントエンドのコードを書き換える必要はありません。

> **AI推薦・チャットボットを使う場合は追加手順が必要です。** 下記「AI映画推薦フロー」「AIチャットボット」を参照してください。

#### `.env` による設定の上書き

`docker-compose.yml` は書き換えず、リポジトリ直下に `.env` を作成して上書きします（`.env` は Git 管理外）。

| 変数名 | デフォルト | 用途 |
|--------|-----------|------|
| `FRONTEND_PORT` | `3000` | フロントエンドの公開ポート（3000番が使用中のPC向け） |
| `FRONTEND_URL` | `http://localhost:3000` | OAuth ログイン後のリダイレクト先 |
| `OAUTH_REDIRECT_URI` | `http://localhost:5000/auth/callback` | Google OAuth のコールバックURL |

公開ドメインで動かす場合の例:
```env
FRONTEND_URL=https://your-domain
OAUTH_REDIRECT_URI=https://your-domain/backend/auth/callback
```

停止する場合:
```bash
docker compose down
```

DBデータも含めて完全に削除する場合:
```bash
docker compose down -v
```

---

### Google ログインの設定

Google OAuth のクライアント ID とクライアントシークレットを取得し、リポジトリ直下の `.env` に設定します。Docker を使わない場合は、Flask プロセスの環境変数として設定します。

```dotenv
GOOGLE_CLIENT_ID=YOUR_GOOGLE_CLIENT_ID
GOOGLE_CLIENT_SECRET=YOUR_GOOGLE_CLIENT_SECRET
FLASK_SECRET_KEY=YOUR_RANDOM_SESSION_KEY
```

`FLASK_SECRET_KEY` には `python -c "import secrets; print(secrets.token_hex(32))"` で生成した値を使います。Google OAuth のリダイレクト URI の既定値は `http://localhost:5000/auth/callback` です。公開環境では `OAUTH_REDIRECT_URI` と `FRONTEND_URL` を設定してください。

### AI映画推薦の起動

#### Windows の Ollama を使う（Docker Compose の既定）

Windows で Ollama を起動し、PowerShell でモデルを取得します。

```powershell
ollama pull qwen2.5:3b
docker compose up -d backend frontend
```

Google ログイン後、上映中ページにおすすめが表示されます。推薦に使う YouTube の高評価動画と登録チャンネルのタイトルは、既定ではこの PC の Ollama に送られます。Docker を使わず Flask を起動する場合は、既定で `http://localhost:11434` に接続します。

#### Google Colab を使う場合

1. [推薦ノートブック](backend/colab_recommendation.ipynb) を Colab で開き、セル内の手順に沿って実行します。Colab Secrets に `NGROK_TOKEN` と自分で生成した `COLAB_API_TOKEN` を設定します。
2. 実行時に [推薦モジュール](backend/recommendation.py) をアップロードします。
3. 最後のセルに表示された HTTPS のベースURLと、Colabと同じAPIトークンを、リポジトリ直下の `.env` に設定します。

```dotenv
COLAB_URL=https://YOUR-ENDPOINT.ngrok-free.app
COLAB_API_TOKEN=YOUR_PRIVATE_TOKEN
```

`docker compose up -d backend` で反映します。Colab では既定で作品候補を使って推薦します。`.env` に `COLAB_USE_YOUTUBE_HISTORY=true` を設定すると、YouTube の高評価動画と登録チャンネルのタイトルも送信します。Colab を再起動してURLが変わった場合は `.env` を更新してバックエンドを再作成します。


---

### ローカルで起動（Docker不使用）

初回セットアップ後は PostgreSQL を起動し、別々の PowerShell で Flask と Next.js を起動します。

```powershell
cd backend
venv\Scripts\activate
python main.py
```

```powershell
cd frontend
npm run dev
```

ブラウザで `http://localhost:3000` を開いてログインします。

#### 初回セットアップ

**フロントエンド**
```powershell
cd frontend
npm install
```

**バックエンド**
```powershell
cd backend
python -m venv venv
venv\Scripts\activate
pip install -r requirements.txt
```

**PostgreSQL DB 作成・初期データ投入**
```powershell
psql -U postgres -c "CREATE DATABASE halcinema;"
psql -U postgres -d halcinema -f backend/db/schema.sql
psql -U postgres -d halcinema -f backend/db/seed.sql
psql -U postgres -d halcinema -f backend/db/movies_seed.sql
```

> DB接続先を変更する場合は環境変数 `DATABASE_URL` を設定する。
> デフォルト: `postgresql://postgres:postgres@localhost:5432/halcinema`

---

## AI映画推薦フロー

```
ユーザー (ブラウザ)       Flask (localhost:5000)        Windows / Google Colab
       │                          │                              │
       │── Googleログイン ──────► │                              │
       │                          │── DB から全映画取得           │
       │                          │── YouTube いいね・登録取得    │
       │                          │── POST /recommend ─────────► │
       │                          │   (user_history, movie_list) │── Ollama(qwen2.5:3b) で推薦生成
       │                          │◄─ { recommended_movie_id,    │
       │                          │     reason } ───────────────  │
       │◄── /auth/success ──────  │                              │
       │  (localStorage に保存)   │                              │
```

localStorage に保存されるキー:
- `authToken` — アクセストークン
- `userInfo` — Googleアカウント情報 `{ name, email, picture }`
- `recommendedMovies` — AI推薦映画リスト `[{ id, score, why }, ...]`

---

## AIチャットボット

全ページの右下に表示されるチャットボット「シネマ・コンシェルジュ」です。上映作品や料金に関する質問に答えます。

```
ブラウザ ── POST /backend/api/chat ──► Flask (chatbot.py)
                                          │ DB から上映中の映画・券種料金を取得し
                                          │ システムプロンプトに埋め込む
                                          └─► ホストPCの Ollama (http://host.docker.internal:11434)
                                              モデル: movie-rec
```

利用するには、ホストPC（Windows）側で Ollama を起動し、`movie-rec` モデルを作成しておく必要があります。

```powershell
# リポジトリ直下の Modelfile（movie-rec.gguf を使用。gguf は Git 管理外なので別途入手）
ollama create movie-rec -f Modelfile
ollama serve
```

> Docker コンテナから接続できない場合は、Ollama が `0.0.0.0` で待ち受けるよう環境変数 `OLLAMA_HOST=0.0.0.0` を設定してください。

---

## ページ一覧

| URL | ページ名 | データソース |
|-----|---------|------------|
| `/` | ホーム | `GET /api/movies` |
| `/now-showing` | 上映中 | `GET /api/movies` |
| `/coming-soon` | 上映予定 | `GET /api/movies/coming-soon` |
| `/coming-soon/[id]` | 上映予定詳細 | `GET /api/movies/<id>` |
| `/campaign` | キャンペーン/ニュース | `GET /api/campaigns` |
| `/campaign/[id]` | キャンペーン詳細 | `GET /api/campaigns/<id>` |
| `/movies/[id]` | 映画詳細 | `GET /api/movies/<id>` |
| `/tickets` | チケット購入 | `GET /api/movies` + `GET /api/showings/<id>` + `GET /api/showings/find` + `POST /api/bookings` |
| `/reservations` | 予約一覧（要ログイン） | `GET /api/bookings/me` |
| `/login` | ログイン | Google OAuth |
| `/register` | 新規登録 | Google OAuth |
| `/auth/success` | OAuth完了 | `POST /recommend/movies` |

---

## Flask API エンドポイント

| メソッド | パス | 説明 |
|---------|------|------|
| GET | `/api/movies` | 上映中の映画一覧 |
| GET | `/api/movies/coming-soon` | 上映予定映画一覧 |
| GET | `/api/movies/all` | 全映画（AI推薦用） |
| GET | `/api/movies/<id>` | 映画詳細 |
| GET | `/api/showings/<movie_id>` | 上映スケジュール（日付・スクリーン別） |
| GET | `/api/campaigns` | キャンペーン一覧 |
| GET | `/api/campaigns/<id>` | キャンペーン詳細 |
| GET | `/api/showings/find` | 上映の特定と予約済み座席の取得（`movieId`, `date`, `screen`, `time`） |
| POST | `/api/bookings` | 座席予約の作成（予約番号 `HC-XXXXXXXX` を発行。座席重複時は 409） |
| GET | `/api/bookings/me` | ログインユーザーの予約一覧（`email`。2日前以降の上映分） |
| POST | `/api/chat` | AIチャットボット（Ollama連携） |
| GET | `/login` | Google OAuth ログイン開始 |
| GET | `/auth/callback` | Google OAuth コールバック |
| GET | `/auth/user` | ログイン中のユーザー情報 |
| POST | `/auth/logout` | ログアウト |
| GET | `/youtube/likes` | YouTube の高評価動画 |
| GET | `/youtube/subscriptions` | YouTube の登録チャンネル |
| POST | `/recommend/movies` | AI映画推薦（ローカル Ollama または Colab） |
| POST | `/set-colab-url` | トークン認証付きで Colab のベースURLを更新 |
| GET | `/colab-url` | 現在の Colab URL を確認 |

> ブラウザからは `/backend` を前に付けて呼び出します（例: `/backend/api/movies`）。

---

## DBスキーマ（19テーブル）

```
movies              上映映画
genres              ジャンル
movie_genres        映画×ジャンル（多対多）
cast_members        キャスト
movie_casts         映画×キャスト（多対多）
screens             スクリーン（大・中・小）
seats               座席（行・列）
showings            上映スケジュール
ticket_types        券種（一般・学生・シニア・小学生以下）
members             会員
likes               AIスコア（会員×映画）
bookings            予約
booking_seats       予約座席（1行=1席）
payments            支払い
tickets             チケット（QRトークン）
coupons             クーポン
point_transactions  ポイント履歴
notifications       通知
campaigns           キャンペーン・お知らせ
```

---

## スクリーン構成（チケット購入 座席マップ）

| スクリーン | 種別 | 総席数 | 構成 |
|-----------|------|--------|------|
| 大スクリーン1〜3 | large | 各126席 | A〜C列(各16席) + D〜I列(各13席) |
| 中スクリーン1〜2 | medium | 各120席 | A〜H列(各15席) |
| 小スクリーン1〜3 | small | 各70席 | A〜G列(各10席) |

---

## 実装済み機能

- [x] サイト全体のデザイン・ダークテーマ
- [x] ページ間のルーティング・遷移
- [x] キャンペーンバナー（ヒーロースライダー）
- [x] 映画ランキング（ログアウト時）/ AI推薦（ログイン時）の切り替え
- [x] 映画一覧・詳細表示（上映中・上映予定）
- [x] 映画詳細からチケット購入ページへの遷移
- [x] チケット購入フロー（7ステップUI・3種スクリーン対応座席マップ）
- [x] Google OAuth ログイン・ログアウト
- [x] AI映画推薦（Ollama 連携）
- [x] ログイン中はログイン/登録ボタンを非表示
- [x] ログアウト時に推薦データをクリア
- [x] PostgreSQL DB設計（19テーブル）
- [x] SQLAlchemy ORM モデル・Alembic マイグレーション
- [x] 映画・キャンペーン・スケジュールデータのDB管理
- [x] フロントエンドのデータソースをDB（Flask API）に移行
- [x] Docker Compose によるコンテナ化
- [x] スクリーン8館構成（大×3・中×2・小×3）、1日最大35枠
- [x] 上映スケジュールの日次自動補完（今日から7日間、各上映日の公開期間内の作品を割り当て）
- [x] チケット購入：過去の日付・時間帯をグレーアウトして選択不可
- [x] 座席予約のDB保存（予約済み座席の表示・「次へ」で空き状況を再確認・重複予約の防止）
- [x] 予約一覧ページ（`/reservations`）
- [x] キャンペーンページのカテゴリフィルタ
- [x] AIチャットボット（上映作品・料金をDBから取得して回答）
- [x] AI推薦の理由をページに表示
- [x] 公開ドメイン対応（`/backend` プロキシ・`.env` による OAuth URL / ポートの上書き）

## 今後の実装予定

- [ ] JWT認証の完全実装（メール/パスワード登録・ログイン）
- [ ] 座席リアルタイムロック（Redis）
- [ ] Stripe 決済連携
- [ ] QRコードチケット生成・SendGridメール送信
- [ ] 管理者ダッシュボード（[実装ガイド](ADMIN_README.md)）
- [ ] ポイント・クーポン機能
