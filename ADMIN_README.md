# HAL CINEMA 管理者画面 実装ガイド

この文書は、HAL CINEMA の管理者画面を実装するための設計・作業順・受け入れ条件をまとめたものです。

## 1. 目的

管理者がブラウザから以下を安全に操作できる画面を作ります。

- 映画の登録・編集・公開状態の管理
- 上映スケジュールの登録・編集・削除
- キャンペーン／お知らせの登録・編集・削除
- 予約一覧の確認とステータス変更
- 会員一覧の確認
- ダッシュボードで主要な運用状況を確認

一般ユーザー向け画面とは分離し、管理者だけが管理APIへアクセスできる構成を前提とします。

---

## 2. 現在の構成と制約

| 項目 | 現状 |
|------|------|
| フロントエンド | Next.js 16 App Router / TypeScript / Tailwind CSS 4 |
| バックエンド | Flask / SQLAlchemy |
| DB | PostgreSQL 16 |
| 一般ユーザー認証 | Google OAuth。ログイン後の情報は `localStorage` に保存 |
| 管理者認証 | 未実装 |
| 管理者権限 | 未実装 |
| 管理API | 未実装 |
| 既存APIの認証 | 公開GETを中心に、書き込みAPIは認証チェックなし |

管理者画面を追加する際は、既存の一般ユーザー認証を流用するだけでなく、バックエンド側で管理者権限を必ず検証してください。フロントエンドの表示制御だけでは不正なAPI呼び出しを防げません。

---

## 3. 推奨する実装範囲

### Phase 1: 最小の管理者画面（MVP）

- 管理者ログイン／ログアウト
- 管理者権限の判定
- ダッシュボード
- 映画管理
- 上映スケジュール管理
- キャンペーン管理
- 予約一覧・予約ステータス変更

### Phase 2: 運用を安定させる機能

- 会員一覧・検索
- チケット種別・価格管理
- クーポン管理
- 操作ログ
- CSVエクスポート
- 予約のキャンセル／返金フロー

### Phase 3: 拡張

- 複数管理者のロール分離（閲覧者／編集者／管理者）
- 承認フロー
- 監査ログ
- 通知・メール送信

---

## 4. 推奨する画面構成

Next.js の App Router では、管理者画面を `frontend/app/admin/` 配下に配置します。

### 4.1 管理者画面一覧

| URL | 画面名 | 用途 | 状態 |
|-----|--------|------|------|
| `/admin` | ダッシュボード | 運用概要と管理機能への入口 | 実装済み（認証未実装） |
| `/admin/login` | 管理者ログイン | 管理者アカウントでログイン | 未実装 |
| `/admin/movies` | 映画一覧 | 映画の検索・一覧・登録・公開終了 | 未実装 |
| `/admin/movies/[id]` | 映画編集 | 映画情報、ジャンル、キャストを編集 | 未実装 |
| `/admin/showings` | 上映スケジュール一覧 | 上映日・時刻・スクリーンを一覧管理 | 未実装 |
| `/admin/showings/[id]` | 上映スケジュール編集 | 上映スケジュールを編集 | 未実装 |
| `/admin/campaigns` | キャンペーン一覧 | キャンペーン・お知らせを一覧管理 | 未実装 |
| `/admin/campaigns/[id]` | キャンペーン編集 | キャンペーン・お知らせを編集 | 未実装 |
| `/admin/bookings` | 予約一覧 | 予約番号、上映、座席、ステータスを確認 | 未実装 |
| `/admin/bookings/[id]` | 予約詳細 | 予約内容とステータスを確認・変更 | 未実装 |
| `/admin/members` | 会員一覧 | 会員情報と予約件数を確認 | 未実装 |

`[id]` は映画ID、上映スケジュールID、キャンペーンID、予約IDなどの動的なURLパラメータです。

現在は `/admin` のダッシュボードだけが実装済みです。管理者認証、管理API、各管理画面は未実装のため、実装時は「管理者認証・権限」の項目を先に対応してください。

### 4.2 ディレクトリ構成

```
frontend/app/admin/
├── layout.tsx                 # 管理者用レイアウト（サイドバー・ヘッダー）
├── page.tsx                   # ダッシュボード
├── login/page.tsx             # 管理者ログイン
├── movies/
│   ├── page.tsx               # 映画一覧
│   └── [id]/page.tsx          # 映画編集
├── showings/
│   ├── page.tsx               # 上映スケジュール一覧
│   └── [id]/page.tsx          # 上映スケジュール編集
├── campaigns/
│   ├── page.tsx               # キャンペーン一覧
│   └── [id]/page.tsx          # キャンペーン編集
├── bookings/
│   ├── page.tsx               # 予約一覧
│   └── [id]/page.tsx          # 予約詳細
└── members/
    └── page.tsx               # 会員一覧
```

管理者用コンポーネントは `frontend/components/admin/` に分けます。

```
frontend/components/admin/
├── AdminSidebar.tsx
├── AdminHeader.tsx
├── DataTable.tsx
├── StatusBadge.tsx
├── ConfirmDialog.tsx
└── FormField.tsx
```

管理者画面は一般ユーザー向けの `Header` を使わず、管理者用レイアウトを使用してください。

---

## 5. 画面ごとの要件

### 5.1 ダッシュボード

- 今日の予約件数
- 今日の売上額
- 今後7日間の上映本数
- 上映中・上映予定の映画数
- 本日・明日の上映予定
- 最近の予約一覧
- APIエラーまたはDBエラーを画面上で通知

集計APIを追加し、フロントエンドで全予約を取得して集計しない構成にします。

### 5.2 映画管理

一覧では、タイトル、公開期間、上映状況、ランキング、更新日時を表示します。

編集項目:

- タイトル／英語タイトル
- あらすじ
- 上映時間
- レーティング
- 監督
- 公開開始日／終了日
- ポスター画像パス
- ポスター背景色
- ランキング
- ジャンル
- キャスト

削除は物理削除ではなく、公開終了日を設定する方式を優先します。既存の予約や上映スケジュールがある映画を削除すると、参照整合性を壊すためです。

### 5.3 上映スケジュール管理

一覧では、日付、開始時刻、映画、スクリーンを表示します。

編集項目:

- 映画
- スクリーン
- 上映日
- 開始時刻

以下をバックエンドで検証します。

- 同一スクリーン・同一日・同一時刻の重複禁止
- 映画の上映時間と既存上映の終了時刻が重複しない
- 映画の公開期間内である
- 過去の上映を新規作成しない
- 既存予約がある上映は、映画・スクリーン・時刻を変更できない

### 5.4 キャンペーン管理

編集項目:

- タイトル
- サブタイトル
- 概要
- 本文
- 表示期間
- カテゴリ
- 画像パス
- アクセントカラー

カテゴリは既存の `キャンペーン / 割引情報 / 会員情報 / お知らせ` に限定します。

### 5.5 予約管理

一覧では、予約番号、映画、上映日時、スクリーン、座席、会員、金額、ステータスを表示します。

ステータスは `pending / confirmed / cancelled` のみを許可します。ステータス変更時は、予約の状態遷移をサーバー側で検証します。

返金処理やチケット無効化を伴う変更は、決済機能が未実装のためMVPでは行わず、キャンセル状態への変更のみを対象にします。

### 5.6 会員管理

MVPでは閲覧のみとします。

- メールアドレス
- 氏名
- 認証プロバイダー
- 登録日時
- 予約件数

会員のパスワードハッシュやアクセストークンは画面に表示しません。

---

## 6. 管理者認証・権限

### 6.1 必須要件

- 管理者判定はバックエンドで行う
- 管理APIは `@admin_required` 相当の共通デコレーターで保護する
- フロントエンドで管理者判定をするだけでアクセスを許可しない
- 管理者の権限をブラウザの `localStorage` の値で判断しない
- ログアウト時はサーバーセッションを破棄する

### 6.2 推奨するデータモデル

`members` テーブルに管理者ロールを追加します。

```text
role: user | admin
```

既存の会員はすべて `user` とし、管理者はマイグレーションまたは初期データで明示的に `admin` に設定します。最初の管理者を作るまでの暫定措置として、環境変数 `ADMIN_EMAILS` を許可リストとして使用する方法もあります。

### 6.3 認証フロー

1. `/admin/login` でGoogle OAuthを開始する
2. OAuthコールバックでGoogleユーザー情報を取得する
3. DBの `members.email` と `role` を確認する
4. `role == admin` の場合のみ、管理者セッションを作成する
5. 管理者画面へリダイレクトする
6. 管理APIへアクセスする際、サーバーセッションから管理者を再検証する

既存のOAuthコールバックは一般ユーザー向けです。管理者ログインは、`state` または専用の開始エンドポイントでモードを分け、一般ユーザーが管理者画面へ入れないようにしてください。

### 6.4 Cookieについて

現状のOAuth callbackはバックエンド直アクセスを前提にしているため、管理者セッションを新設する場合は同一オリジンの `/backend/*` 経由へ統一することを推奨します。

- `OAUTH_REDIRECT_URI` を `http://localhost:3000/backend/auth/callback` に設定
- Next.js の rewrite が `/backend/auth/callback` をFlaskへ転送
- Flaskが発行するセッションCookieを `localhost:3000` 側で受け取る
- Cookieは `HttpOnly`, `Secure`（本番）, `SameSite=Lax` を設定

本番では `FRONTEND_URL` と `OAUTH_REDIRECT_URI` を公開ドメインに合わせて設定します。

---

## 7. バックエンドAPI設計

管理者APIは既存の公開APIと分離し、`/api/admin/*` 配下に追加します。

| メソッド | パス | 用途 |
|---------|------|------|
| GET | `/api/admin/me` | 管理者セッション確認 |
| POST | `/api/admin/logout` | 管理者ログアウト |
| GET | `/api/admin/dashboard` | ダッシュボード集計 |
| GET | `/api/admin/movies` | 映画一覧 |
| POST | `/api/admin/movies` | 映画登録 |
| GET | `/api/admin/movies/<id>` | 映画詳細 |
| PUT | `/api/admin/movies/<id>` | 映画更新 |
| DELETE | `/api/admin/movies/<id>` | 映画の公開終了 |
| GET | `/api/admin/showings` | 上映スケジュール一覧 |
| POST | `/api/admin/showings` | 上映スケジュール登録 |
| PUT | `/api/admin/showings/<id>` | 上映スケジュール更新 |
| DELETE | `/api/admin/showings/<id>` | 上映スケジュール削除 |
| GET | `/api/admin/campaigns` | キャンペーン一覧 |
| POST | `/api/admin/campaigns` | キャンペーン登録 |
| PUT | `/api/admin/campaigns/<id>` | キャンペーン更新 |
| DELETE | `/api/admin/campaigns/<id>` | キャンペーン削除 |
| GET | `/api/admin/bookings` | 予約一覧 |
| GET | `/api/admin/bookings/<id>` | 予約詳細 |
| PATCH | `/api/admin/bookings/<id>/status` | 予約ステータス変更 |
| GET | `/api/admin/members` | 会員一覧 |

### 共通レスポンス

成功時:

```json
{
  "data": {},
  "message": "updated"
}
```

エラー時:

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "入力値が不正です",
    "fields": {
      "title": "タイトルは必須です"
    }
  }
}
```

HTTPステータスは用途に応じて使い分けます。

- `400`: 入力値不正
- `401`: 未ログイン
- `403`: 管理者権限なし
- `404`: 対象なし
- `409`: 重複・状態競合
- `500`: サーバー内部エラー

---

## 8. フロントエンドAPIクライアント

`frontend/lib/api.ts` の一般ユーザー用クライアントとは分け、`frontend/lib/adminApi.ts` を追加します。

管理者APIクライアントには以下を実装します。

- `credentials: "include"` を指定
- 共通のエラー変換
- 401時は `/admin/login`へ遷移
- 403時は権限不足画面を表示
- リクエスト中のローディング状態
- 更新後の一覧再取得

管理者APIのレスポンス型は `frontend/types/admin.ts` に定義します。

---

## 9. DB・マイグレーション

管理者画面の実装前に、既存のモデルとDBスキーマを確認します。

- `backend/models.py`: SQLAlchemyモデル
- `backend/database.py`: DB接続・初期化
- `backend/migrations/`: Alembicマイグレーション
- `backend/db/schema.sql`: 初期スキーマ

管理者ロールを追加する場合は、Alembicでマイグレーションを作成します。`schema.sql`の変更だけでなく、既存DBに対するマイグレーションも必須です。

管理者画面が更新する主要テーブル:

- `movies`
- `movie_genres`
- `movie_casts`
- `showings`
- `campaigns`
- `bookings`
- `members`

複数テーブルを更新する処理は、SQLAlchemyセッションの `commit/rollback` を使用し、成功時だけコミットします。

---

## 10. バリデーション・整合性

サーバー側で必ず検証します。ブラウザ側のバリデーションは補助用途です。

### 映画

- `title` は必須
- `duration` は1以上
- `release_date <= end_date`
- `rating` は既存の定義に合わせる
- `ranking` は整数
- ジャンルとキャストは既存のマスタから選択

### 上映スケジュール

- `movie_id`, `screen_id`, `show_date`, `start_time` は必須
- 同一スクリーン・同一時刻の重複禁止
- 映画の上映時間との衝突確認
- 公開期間内の上映日

### キャンペーン

- `title`, `category` は必須
- `category` は許可された4種類のみ
- 表示期間の開始日が終了日より後ならエラー

### 予約ステータス

- 許可されるステータスのみ受け付ける
- `cancelled` に変更した場合、座席が再予約可能になることを確認
- 既に `cancelled` の予約を再度キャンセルしない

---

## 11. UI・UX要件

- ダークテーマを維持し、管理者画面専用のサイドバーを追加
- PC表示を優先し、タブレット以下ではサイドバーを折りたたむ
- 一覧はページネーション、検索、絞り込みを提供
- 削除・キャンセル・ステータス変更は確認ダイアログを表示
- 保存成功・失敗・権限エラーをトーストまたはアラートで通知
- 入力エラーはフィールドごとに表示
- ローディング中は操作を二重送信させない
- 権限なし・対象なし・通信エラーの画面を用意

既存のアクセントカラー `#d9b35a` と背景 `#050505` を使用し、一般ユーザー向けのデザインを継承します。

---

## 12. 実装順序

以下の順で実装すると、認証・権限の穴を残さずに進められます。

1. `members.role` を追加するAlembicマイグレーションを作成
2. 最初の管理者を設定する手順と初期データを作成
3. Flaskに管理者セッション確認と `@admin_required` を追加
4. `/api/admin/me` と `/api/admin/dashboard` を実装
5. `/admin/login` と `/admin` の認証ガードを実装
6. 映画一覧・詳細・登録・更新を実装
7. 上映スケジュール管理を実装
8. キャンペーン管理を実装
9. 予約一覧・ステータス変更を実装
10. 会員一覧を実装
11. エラー表示、確認ダイアログ、ページネーションを整備
12. テストと本番設定を確認

---

## 13. テスト

### バックエンド

- 未ログインで管理APIを呼ぶと `401`
- 一般ユーザーで管理APIを呼ぶと `403`
- 管理者でCRUDが成功する
- 不正な入力で `400`
- 重複する上映で `409`
- 更新失敗時にDBがロールバックされる
- 管理者以外がステータス変更できない

### フロントエンド

- 未ログイン時は `/admin/login`へリダイレクト
- 一般ユーザー時は権限不足を表示
- 保存成功後に一覧が更新される
- 保存失敗時に入力内容が保持される
- 削除・キャンセル時に確認ダイアログが表示される
- ローディング中に二重送信されない

### ビルド

```powershell
cd frontend
npm run build
```

バックエンドの構文確認:

```powershell
cd backend
python -m py_compile main.py models.py database.py
```

---

## 14. セキュリティチェックリスト

- [ ] 管理APIはすべて `@admin_required` を通す
- [ ] 管理者ロールはサーバー側のDBで判定する
- [ ] Cookieは `HttpOnly` を有効にする
- [ ] 本番ではCookieを `Secure` にする
- [ ] `CSRF`対策を追加する
- [ ] 管理APIの入力値をサーバー側で検証する
- [ ] SQLAlchemyのORMを使用し、文字列SQLを組み立てない
- [ ] エラーレスポンスにDBの詳細情報やスタックトレースを返さない
- [ ] 管理者の操作ログを記録する
- [ ] 本番のOAuthクライアント情報・シークレットを環境変数で管理する
- [ ] `main.py` のハードコードされたOAuthシークレットを環境変数へ移動する

---

## 15. 完了条件

以下を満たした時点で管理者画面のMVP完成とします。

- 管理者だけが管理者画面と管理APIへアクセスできる
- 一般ユーザーが管理者画面へ直接アクセスできない
- 映画・上映・キャンペーン・予約をブラウザから操作できる
- 不正な入力、重複、権限エラーが適切なメッセージになる
- DB更新が失敗した場合に部分的な更新が残らない
- `npm run build` が成功する
- バックエンドの構文確認が成功する
- Docker Composeでフロントエンド・バックエンド・PostgreSQLが起動する

---

## 16. 実装時に参照する既存ファイル

- [frontend/next.config.ts](frontend/next.config.ts): `/backend/*` のrewrite
- [frontend/lib/api.ts](frontend/lib/api.ts): 一般ユーザー向けAPIクライアント
- [frontend/app/globals.css](frontend/app/globals.css): 共通テーマ
- [frontend/lib/mockData.ts](frontend/lib/mockData.ts): 既存の型定義
- [backend/main.py](backend/main.py): 既存API・OAuth・DBアクセス
- [backend/models.py](backend/models.py): SQLAlchemyモデル
- [backend/database.py](backend/database.py): DB接続・初期化
- [backend/migrations/](backend/migrations): Alembicマイグレーション
- [docker-compose.yml](docker-compose.yml): サービス構成・環境変数
