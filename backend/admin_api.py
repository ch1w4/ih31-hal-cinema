"""
管理者API（/api/admin/*）

管理者画面（frontend/app/admin/**）から呼ばれる API。画面設計書の項目ID（camelCase）で JSON を返す。

■ 権限（簡易実装。本格的な管理者ログインは今回の範囲外）
  - 環境変数 ADMIN_TOKEN と、リクエストヘッダ X-Admin-Token が一致しない場合は 401
  - 座席状態の変更・予約者名の表示は、環境変数 ADMIN_SEAT_TOKEN と
    ヘッダ X-Admin-Seat-Token が一致したときだけ許可（それ以外は 403、予約者名はマスキング）
  - サーバー側のトークンが未設定のときは、すべて拒否する（安全側に倒す）

■ エラー形式（フロントの lib/adminMessages.ts の文言と合わせる）
  { "error": { "code": "...", "message": "日本語メッセージ", "fields": { 項目ID: メッセージ } } }

■ 入力チェックはフロントだけでなく、必ずこの API 側でも行う
"""

import hmac
import os
import re
import uuid
from datetime import date, datetime, time, timedelta

from flask import Blueprint, g, jsonify, request, send_from_directory
from sqlalchemy import func
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import selectinload
from werkzeug.exceptions import HTTPException

from database import SessionLocal
from models import (
    AdminAuditLog, Booking, BookingSeat, CastMember, Genre, Member, Movie, MovieCast,
    MovieGenre, Payment, Screen, Seat, SeatBlock, Showing, Ticket,
)

admin_bp = Blueprint("admin", __name__, url_prefix="/api/admin")
# アップロードしたポスター画像の配信（ユーザー向け画面からも表示するため認証なし）
uploads_bp = Blueprint("admin_uploads", __name__)


# ==================================================
# 定数（フロントの lib/adminMockData.ts の *_OPTIONS と同じ値）
# ==================================================

# 入替時間（分）：上映終了後、次の上映回を始めるまでの清掃・入替時間
# ※要件確認：設計書では値が未定義のため、仮に15分としている（db/admin_migration.sql の補完値も15分）
CHANGEOVER_MINUTES = 15

# 販売期間が未登録の上映回（既存データ・自動生成分）を補完するときの規則（要件確認）
SALES_START_DAYS_BEFORE = 7     # 上映日の7日前 0:00 から販売
SALES_END_MINUTES_BEFORE = 20   # 上映開始20分前まで販売

# 上映回準備状況を「準備完了」とみなす上映回数（要件確認）
SHOW_READY_COUNT = 10

RATING_OPTIONS = ["G", "PG12", "R15+", "R18+"]
RELEASE_STATUS_OPTIONS = ["公開予定", "公開中", "公開終了", "非公開"]
SHOWING_STATUS_OPTIONS = ["上映中", "上映予定", "上映回なし", "上映終了"]
FORMAT_OPTIONS = ["2D", "3D", "IMAX", "4DX"]
EQUIPMENT_OPTIONS = ["Dolby Atmos", "車椅子スペース", "プレミアムシート", "ペアシート", "字幕表示システム"]
OPERATION_STATUS_OPTIONS = ["稼働中", "停止中", "点検中"]
SHOW_STATUS_OPTIONS = ["準備中", "上映前", "上映中", "上映終了"]
PREPARATION_STATUS_OPTIONS = ["情報不足", "未着手", "作成中", "準備完了"]
SEAT_STATUS_OPTIONS = ["empty", "sold", "reserved", "stopped"]
SEAT_TYPE_OPTIONS = ["seat", "aisle", "disabled"]

MAX_LAYOUT_ROWS = 26  # 行記号 A〜Z
MAX_LAYOUT_COLS = 40
MAX_REASON_LENGTH = 500

# ポスター画像：保存先は backend/uploads/posters（docker-compose で ./backend がマウントされるため永続化される）
# 配信は Flask の /uploads/posters/<file>。ブラウザからは Next.js の rewrite（/backend/* → backend）経由で読む。
# 既存の poster_path（"/moviesamune/eiga1.jpg" のように <img src> にそのまま使えるパス）と同じ扱いにするため、
# DB には "/backend/uploads/posters/<file>" を保存する
POSTER_MAX_BYTES = 5 * 1024 * 1024
POSTER_EXTENSIONS = {"jpg": "jpg", "jpeg": "jpg", "png": "png", "webp": "webp"}
UPLOAD_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "uploads", "posters")
POSTER_URL_PREFIX = "/backend/uploads/posters/"


# ==================================================
# メッセージ（文言は frontend/lib/adminMessages.ts と合わせる）
# ==================================================

class MSG:
    validation = "入力内容に誤りがあります。各項目のメッセージを確認してください。"
    unauthorized = "管理APIの認証に失敗しました。管理者トークンを確認してください。"
    no_permission = "この操作を行う権限がありません。"
    internal = "サーバーでエラーが発生しました。時間をおいて再度お試しください。"
    runtime_positive_int = "上映時間は1以上の整数で入力してください。"
    image_format = "画像は jpg / png / webp 形式のファイルを選択してください。"
    image_size = "画像は5MB以下のファイルを選択してください。"
    movie_has_shows = "上映回が紐づいている作品は削除できません。公開状態の変更で管理してください。"
    sales_range = "販売開始日時は販売終了日時以前にしてください。"
    sales_end_before_show = "販売終了日時は上映開始より前にしてください。"
    screen_not_operating = "稼働中のスクリーンを選択してください。"
    screen_no_duplicate = "このスクリーン番号は既に使用されています。"
    seat_layout_empty = "座席配置に通常席が1席以上必要です。"
    business_hours_range = "営業時間の開始は終了より前にしてください。"
    operation_reason_required = "販売停止・解除の理由を入力してください。"
    reservation_not_found = "該当する予約が見つかりません。"
    reservation_query_required = "予約番号または注文番号を入力してください。"
    seat_not_stoppable = "空席のみ販売停止にできます。"
    seat_not_resumable = "販売停止中の座席のみ解除できます。"
    seat_status_conflict = "座席の状態が他の操作で更新されています。最新の状態を確認してから再度操作してください。"
    screen_status_conflict = "スクリーンの稼働状態が他の操作で更新されています。最新の状態を確認してください。"
    showing_has_bookings_screen = "予約がある上映回はスクリーンを変更できません。"
    showing_unique = "同じスクリーン・上映日・開始時刻の上映回が既に登録されています。"
    seat_history = "予約履歴のある座席は配置から外せません。"

    @staticmethod
    def required(label): return f"{label}を入力してください。"
    @staticmethod
    def required_select(label): return f"{label}を選択してください。"
    @staticmethod
    def invalid_date(label): return f"{label}に正しい日付を入力してください。"
    @staticmethod
    def invalid_time(label): return f"{label}に正しい時刻を入力してください。"
    @staticmethod
    def invalid_datetime(label): return f"{label}に正しい日時を入力してください。"
    @staticmethod
    def invalid_option(label): return f"{label}の値が正しくありません。"
    @staticmethod
    def max_length(label, n): return f"{label}は{n}文字以内で入力してください。"
    @staticmethod
    def date_range(a, b): return f"{a}は{b}以前の日付を指定してください。"
    @staticmethod
    def not_found(target): return f"指定された{target}が見つかりません。"
    @staticmethod
    def show_overlap(detail): return f"同じスクリーンの既存上映回と時間が重複しています（{detail}）。"
    @staticmethod
    def show_maintenance(period): return f"スクリーンの点検期間（{period}）と重複しています。"
    @staticmethod
    def out_of_release(period): return f"上映日は作品の公開期間（{period}）内にしてください。"
    @staticmethod
    def out_of_business(hours): return f"上映時間（入替時間を含む）がスクリーンの営業時間（{hours}）を超えています。"
    @staticmethod
    def seat_locked(ids): return f"{ids} は予約・販売済みのため、通路・無効席に変更できません。"
    @staticmethod
    def seat_id_duplicate(ids): return f"座席IDが重複しています：{ids}"


# ==================================================
# エラー処理
# ==================================================

class ApiError(Exception):
    def __init__(self, status, code, message, fields=None, **extra):
        super().__init__(message)
        self.status = status
        self.code = code
        self.message = message
        self.fields = fields or {}
        self.extra = extra


def _error_response(status, code, message, fields=None, **extra):
    body = {"error": {"code": code, "message": message, "fields": fields or {}}}
    body.update(extra)
    return jsonify(body), status


@admin_bp.errorhandler(ApiError)
def _handle_api_error(e):
    return _error_response(e.status, e.code, e.message, e.fields, **e.extra)


@admin_bp.errorhandler(HTTPException)
def _handle_http_error(e):
    return _error_response(e.code or 500, (e.name or "HTTP_ERROR").upper().replace(" ", "_"), e.description or MSG.internal)


@admin_bp.errorhandler(Exception)
def _handle_unexpected(e):
    import traceback
    traceback.print_exc()
    return _error_response(500, "INTERNAL_ERROR", MSG.internal)


class Fields:
    """入力チェックのエラーを項目IDごとに集める"""

    def __init__(self):
        self.errors = {}

    def add(self, field, message):
        self.errors.setdefault(field, message)

    def has(self, field):
        return field in self.errors

    def raise_if_any(self, status=400, code="VALIDATION_ERROR"):
        if self.errors:
            raise ApiError(status, code, MSG.validation, self.errors)


# ==================================================
# DB セッション・認証
# ==================================================

def _db():
    if "admin_db" not in g:
        g.admin_db = SessionLocal()
    return g.admin_db


@admin_bp.teardown_request
def _close_db(exc):
    db = g.pop("admin_db", None)
    if db is not None:
        if exc is not None:
            db.rollback()
        db.close()


def _token_matches(env_name, header_name):
    expected = os.getenv(env_name, "")
    given = request.headers.get(header_name, "")
    # サーバー側が未設定なら常に不一致（安全側）。比較はタイミング攻撃対策で compare_digest を使う
    return bool(expected) and hmac.compare_digest(expected.encode(), given.encode())


@admin_bp.before_request
def _require_admin_token():
    if request.method == "OPTIONS":  # CORS のプリフライトは通す
        return None
    if not _token_matches("ADMIN_TOKEN", "X-Admin-Token"):
        return _error_response(401, "UNAUTHORIZED", MSG.unauthorized)
    return None


def _has_seat_permission():
    """座席状態の変更・個人情報の表示が許可されているか（要件確認：権限を分ける）"""
    return _token_matches("ADMIN_SEAT_TOKEN", "X-Admin-Seat-Token")


def _require_seat_permission():
    if not _has_seat_permission():
        raise ApiError(403, "FORBIDDEN", MSG.no_permission)


def _audit(db, action, target_type, target_id, reason=None, detail=None):
    db.add(AdminAuditLog(action=action, target_type=target_type, target_id=str(target_id), reason=reason, detail=detail))


# ==================================================
# 入力の変換・チェック
# ==================================================

DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
TIME_RE = re.compile(r"^(\d{1,2}):(\d{2})(?::\d{2})?$")
DATETIME_RE = re.compile(r"^(\d{4}-\d{2}-\d{2})[T ](\d{1,2}:\d{2})(?::\d{2})?$")


def _body():
    """JSON・フォーム（multipart）のどちらでも同じように読む"""
    if request.mimetype in ("multipart/form-data", "application/x-www-form-urlencoded"):
        return request.form
    return request.get_json(silent=True) or {}


def _str(data, key):
    value = data.get(key)
    if value is None:
        return ""
    return str(value).strip()


def _parse_date(value, label, field, f, required=False):
    value = (value or "").strip()
    if not value:
        if required:
            f.add(field, MSG.required(label))
        return None
    if not DATE_RE.match(value):
        f.add(field, MSG.invalid_date(label))
        return None
    try:
        return date.fromisoformat(value)
    except ValueError:
        f.add(field, MSG.invalid_date(label))
        return None


def _parse_time(value, label, field, f, required=False):
    value = (value or "").strip()
    if not value:
        if required:
            f.add(field, MSG.required(label))
        return None
    m = TIME_RE.match(value)
    if not m or int(m.group(1)) > 23 or int(m.group(2)) > 59:
        f.add(field, MSG.invalid_time(label))
        return None
    return time(int(m.group(1)), int(m.group(2)))


def _parse_datetime(value, label, field, f, required=False):
    value = (value or "").strip()
    if not value:
        if required:
            f.add(field, MSG.required(label))
        return None
    m = DATETIME_RE.match(value)
    if not m:
        f.add(field, MSG.invalid_datetime(label))
        return None
    d = _parse_date(m.group(1), label, field, f)
    t = _parse_time(m.group(2), label, field, f)
    if d is None or t is None:
        return None
    return datetime.combine(d, t)


def _parse_id(value, label, field, f, required=True):
    value = "" if value is None else str(value).strip()
    if not value:
        if required:
            f.add(field, MSG.required_select(label))
        return None
    if not value.isdigit():
        f.add(field, MSG.invalid_option(label))
        return None
    return int(value)


def _check_length(value, n, label, field, f):
    if value and len(value) > n:
        f.add(field, MSG.max_length(label, n))


def _as_list(value):
    """配列・カンマ区切り文字列のどちらでも list[str] にする"""
    if value is None:
        return []
    if isinstance(value, (list, tuple)):
        items = value
    else:
        items = str(value).split(",")
    return [str(v).strip() for v in items if str(v).strip()]


# ==================================================
# 表示用の変換
# ==================================================

def _d(v):
    return v.isoformat() if v else ""


def _t(v):
    return v.strftime("%H:%M") if v else ""


def _dt(v):
    return v.strftime("%Y-%m-%dT%H:%M") if v else ""


def _stamp(v):
    return v.strftime("%Y-%m-%d %H:%M") if v else ""


def _minutes(t):
    return t.hour * 60 + t.minute


def _seat_key(row, col):
    return f"{row}-{col}"


def _row_index(row):
    return ord(row) - 65 if row and len(row) == 1 and "A" <= row <= "Z" else None


def _mask_name(name):
    """予約者名のマスキング（各語の先頭1文字だけ残す）"""
    parts = [p for p in (name or "").split(" ") if p]
    return " ".join(p[:1] + "＊" * max(len(p) - 1, 1) for p in parts) or "＊＊＊"


# ==================================================
# 映画
# ==================================================

def _release_status(m, today=None):
    """公開状態。未登録（既存データ）は公開日・公開終了日から補完する"""
    if m.release_status:
        return m.release_status
    today = today or date.today()
    if m.release_date and m.release_date > today:
        return "公開予定"
    if m.end_date and m.end_date < today:
        return "公開終了"
    return "公開中"


def _genre_names(m):
    return [mg.genre.name for mg in m.genres if mg.genre]


def _cast_names(m):
    return [mc.cast_member.name for mc in m.casts if mc.cast_member]


def _missing_profile_items(m):
    """作品情報で登録が不足している項目名（上映予定作品の profileStatus 判定）"""
    missing = []
    if not (m.synopsis or "").strip():
        missing.append("あらすじ")
    if not (m.poster_path or "").strip():
        missing.append("ポスター画像")
    if not (m.director or "").strip():
        missing.append("監督")
    if not m.casts:
        missing.append("キャスト")
    if not m.genres:
        missing.append("ジャンル")
    if not (m.distributor or "").strip():
        missing.append("配給")
    return missing


def _show_preparation(count):
    if count == 0:
        return "未作成"
    if count < SHOW_READY_COUNT:
        return "作成中"
    return "準備完了"


def _movie_show_stats(db, today):
    """作品ごとの上映回数・今日以降の上映回数・上映形式"""
    stats = {}
    for movie_id, show_date, fmt in db.query(Showing.movie_id, Showing.show_date, Showing.format).all():
        s = stats.setdefault(movie_id, {"count": 0, "future": 0, "formats": set()})
        s["count"] += 1
        if show_date >= today:
            s["future"] += 1
        s["formats"].add(fmt or "2D")
    return stats


def _showing_status(m, stat, today):
    """作品の上映状態（上映回の有無と日付から算出）"""
    status = _release_status(m, today)
    if status == "公開終了" or (m.end_date and m.end_date < today):
        return "上映終了"
    if m.release_date and m.release_date > today:
        return "上映予定"
    return "上映中" if stat["future"] > 0 else "上映回なし"


def _movie_dict(m, stat, today):
    genres = _genre_names(m)
    casts = _cast_names(m)
    missing = _missing_profile_items(m)
    prep = _show_preparation(stat["count"])
    return {
        "movieId": str(m.movie_id),
        "movieTitle": m.title,
        "movieTitleKana": m.title_kana or "",
        "releaseDate": _d(m.release_date),
        "releaseEndDate": _d(m.end_date),
        "runtimeMinutes": m.duration or 0,
        "rating": m.rating or "",
        "genre": genres[0] if genres else "",
        "genres": genres,
        "synopsis": m.synopsis or "",
        "director": m.director or "",
        "cast": "\n".join(casts),
        "castList": casts,
        "distributor": m.distributor or "",
        "posterImage": m.poster_path or "",
        "releaseStatus": _release_status(m, today),
        "showingStatus": _showing_status(m, stat, today),
        "showCount": stat["count"],
        "formats": sorted(stat["formats"], key=lambda x: FORMAT_OPTIONS.index(x) if x in FORMAT_OPTIONS else 99),
        "staffNote": m.staff_note or "",
        "updatedAt": _stamp(m.updated_at),
        # 上映予定作品用
        "profileStatus": "登録済" if not missing else "不足あり",
        "missingItems": missing,
        "showStatus": prep,
        "preparationStatus": "情報不足" if missing else ("未着手" if prep == "未作成" else prep),
    }


def _movies_query(db):
    return db.query(Movie).options(
        selectinload(Movie.genres).selectinload(MovieGenre.genre),
        selectinload(Movie.casts).selectinload(MovieCast.cast_member),
    )


def _get_movie(db, movie_id):
    m = _movies_query(db).filter(Movie.movie_id == movie_id).first()
    if not m:
        raise ApiError(404, "NOT_FOUND", MSG.not_found("作品"))
    return m


def _empty_stat():
    return {"count": 0, "future": 0, "formats": set()}


@admin_bp.get("/movies")
def list_movies():
    db = _db()
    f = Fields()
    name = request.args.get("movieName", "").strip()
    release_status = request.args.get("releaseStatus", "").strip()
    showing_status = request.args.get("showingStatus", "").strip()
    date_from = _parse_date(request.args.get("releaseDateFrom"), "公開日（開始）", "releaseDateFrom", f)
    date_to = _parse_date(request.args.get("releaseDateTo"), "公開日（終了）", "releaseDateTo", f)
    if release_status and release_status not in RELEASE_STATUS_OPTIONS:
        f.add("releaseStatus", MSG.invalid_option("公開状態"))
    if showing_status and showing_status not in SHOWING_STATUS_OPTIONS:
        f.add("showingStatus", MSG.invalid_option("上映状態"))
    if date_from and date_to and date_from > date_to:
        f.add("releaseDateFrom", MSG.date_range("公開日（開始）", "公開日（終了）"))
    f.raise_if_any()

    today = date.today()
    stats = _movie_show_stats(db, today)
    items = []
    for m in _movies_query(db).all():
        if name and name not in (m.title or "") and name not in (m.title_kana or ""):
            continue
        if date_from and (not m.release_date or m.release_date < date_from):
            continue
        if date_to and (not m.release_date or m.release_date > date_to):
            continue
        d = _movie_dict(m, stats.get(m.movie_id, _empty_stat()), today)
        if release_status and d["releaseStatus"] != release_status:
            continue
        if showing_status and d["showingStatus"] != showing_status:
            continue
        items.append(d)
    # 公開日順（未設定は最後）
    items.sort(key=lambda x: (x["releaseDate"] == "", x["releaseDate"], int(x["movieId"])))
    return jsonify({"items": items, "total": len(items)})


@admin_bp.get("/movies/<int:movie_id>")
def get_movie(movie_id):
    db = _db()
    today = date.today()
    m = _get_movie(db, movie_id)
    return jsonify(_movie_dict(m, _movie_show_stats(db, today).get(m.movie_id, _empty_stat()), today))


def _read_poster(f):
    """アップロードされたポスター画像の形式・容量をチェックし、(拡張子, バイト列) を返す"""
    file = request.files.get("posterImage")
    if not file or not file.filename:
        return None
    ext = file.filename.rsplit(".", 1)[-1].lower() if "." in file.filename else ""
    if ext not in POSTER_EXTENSIONS:
        f.add("posterImage", MSG.image_format)
        return None
    data = file.read(POSTER_MAX_BYTES + 1)
    if len(data) > POSTER_MAX_BYTES:
        f.add("posterImage", MSG.image_size)
        return None
    # 拡張子だけでなく中身（マジックナンバー）も確認する
    is_jpg = data[:3] == b"\xff\xd8\xff"
    is_png = data[:8] == b"\x89PNG\r\n\x1a\n"
    is_webp = data[:4] == b"RIFF" and data[8:12] == b"WEBP"
    if not (is_jpg or is_png or is_webp):
        f.add("posterImage", MSG.image_format)
        return None
    return ("jpg" if is_jpg else "png" if is_png else "webp"), data


def _parse_movie_input(f):
    data = _body()
    v = {
        "title": _str(data, "movieTitle"),
        "title_kana": _str(data, "movieTitleKana"),
        "synopsis": _str(data, "synopsis"),
        "director": _str(data, "director"),
        "distributor": _str(data, "distributor"),
        "staff_note": _str(data, "staffNote"),
        "rating": _str(data, "rating"),
        "release_status": _str(data, "releaseStatus"),
    }
    if not v["title"]:
        f.add("movieTitle", MSG.required("作品名"))
    _check_length(v["title"], 255, "作品名", "movieTitle", f)
    _check_length(v["title_kana"], 255, "作品名カナ", "movieTitleKana", f)
    _check_length(v["director"], 100, "監督", "director", f)
    _check_length(v["distributor"], 100, "配給", "distributor", f)

    v["release_date"] = _parse_date(_str(data, "releaseDate"), "公開日", "releaseDate", f, required=True)
    v["end_date"] = _parse_date(_str(data, "releaseEndDate"), "公開終了日", "releaseEndDate", f)
    if v["release_date"] and v["end_date"] and v["release_date"] > v["end_date"]:
        f.add("releaseEndDate", MSG.date_range("公開日", "公開終了日"))

    runtime = _str(data, "runtimeMinutes")
    if not runtime:
        f.add("runtimeMinutes", MSG.required("上映時間"))
    elif not runtime.isdigit() or not 1 <= int(runtime) <= 999:
        f.add("runtimeMinutes", MSG.runtime_positive_int)
    else:
        v["duration"] = int(runtime)

    if not v["rating"]:
        f.add("rating", MSG.required_select("レーティング"))
    elif v["rating"] not in RATING_OPTIONS:
        f.add("rating", MSG.invalid_option("レーティング"))
    if not v["release_status"]:
        f.add("releaseStatus", MSG.required_select("公開状態"))
    elif v["release_status"] not in RELEASE_STATUS_OPTIONS:
        f.add("releaseStatus", MSG.invalid_option("公開状態"))

    # ジャンル：genres（配列・カンマ区切り）を優先。画面の単一選択 genre も受け付ける
    genres = _as_list(data.get("genres")) if "genres" in data else None
    genre = _str(data, "genre")
    v["genres"] = genres if genres is not None else ([genre] if genre else [])
    v["genre_single"] = genres is None
    for gname in v["genres"]:
        _check_length(gname, 50, "ジャンル", "genre", f)

    # キャスト：1行に1名
    v["casts"] = [c.strip() for c in _str(data, "cast").replace("\r", "").split("\n") if c.strip()]
    for cname in v["casts"]:
        _check_length(cname, 100, "キャスト（1名あたり）", "cast", f)

    v["poster"] = _read_poster(f)
    return v


def _save_poster(poster):
    ext, data = poster
    os.makedirs(UPLOAD_DIR, exist_ok=True)
    filename = f"{uuid.uuid4().hex}.{ext}"
    with open(os.path.join(UPLOAD_DIR, filename), "wb") as fp:
        fp.write(data)
    return POSTER_URL_PREFIX + filename


def _delete_uploaded_poster(path):
    """このAPIでアップロードしたファイルだけを削除する（seed の /moviesamune/... は消さない）"""
    if path and path.startswith(POSTER_URL_PREFIX):
        full = os.path.join(UPLOAD_DIR, os.path.basename(path))
        if os.path.exists(full):
            os.remove(full)


def _apply_genres(db, m, names, single):
    current = _genre_names(m)
    # 画面の単一選択で、先頭ジャンルが変わっていなければ複数ジャンルをそのまま残す
    if single and ((names and current[:1] == names) or (not names and not current)):
        return
    m.genres.clear()
    db.flush()
    for name in dict.fromkeys(names):
        genre = db.query(Genre).filter(Genre.name == name).first()
        if not genre:
            genre = Genre(name=name)
            db.add(genre)
            db.flush()
        m.genres.append(MovieGenre(genre_id=genre.genre_id))


def _apply_casts(db, m, names):
    if _cast_names(m) == names:
        return
    m.casts.clear()
    db.flush()
    for name in dict.fromkeys(names):
        member = db.query(CastMember).filter(CastMember.name == name).order_by(CastMember.cast_id).first()
        if not member:
            member = CastMember(name=name)
            db.add(member)
            db.flush()
        m.casts.append(MovieCast(cast_id=member.cast_id))


def _save_movie(db, m, v):
    m.title = v["title"]
    m.title_kana = v["title_kana"] or None
    m.synopsis = v["synopsis"] or None
    m.director = v["director"] or None
    m.distributor = v["distributor"] or None
    m.staff_note = v["staff_note"] or None
    m.rating = v["rating"]
    m.release_status = v["release_status"]
    m.release_date = v["release_date"]
    m.end_date = v["end_date"]
    m.duration = v["duration"]
    m.updated_at = datetime.now()
    _apply_genres(db, m, v["genres"], v["genre_single"])
    _apply_casts(db, m, v["casts"])


@admin_bp.post("/movies")
def create_movie():
    db = _db()
    f = Fields()
    v = _parse_movie_input(f)
    f.raise_if_any()
    new_path = _save_poster(v["poster"]) if v["poster"] else None
    try:
        m = Movie(title=v["title"], poster_path=new_path)
        db.add(m)
        db.flush()
        _save_movie(db, m, v)
        db.commit()
    except Exception:
        db.rollback()
        _delete_uploaded_poster(new_path)
        raise
    today = date.today()
    m = _get_movie(db, m.movie_id)
    return jsonify(_movie_dict(m, _empty_stat(), today)), 201


@admin_bp.put("/movies/<int:movie_id>")
def update_movie(movie_id):
    db = _db()
    m = _get_movie(db, movie_id)
    f = Fields()
    v = _parse_movie_input(f)
    f.raise_if_any()
    old_path = m.poster_path
    new_path = _save_poster(v["poster"]) if v["poster"] else None
    try:
        if new_path:
            m.poster_path = new_path
        _save_movie(db, m, v)
        db.commit()
    except Exception:
        db.rollback()
        _delete_uploaded_poster(new_path)
        raise
    if new_path:
        _delete_uploaded_poster(old_path)
    today = date.today()
    m = _get_movie(db, movie_id)
    return jsonify(_movie_dict(m, _movie_show_stats(db, today).get(movie_id, _empty_stat()), today))


@admin_bp.delete("/movies/<int:movie_id>")
def delete_movie(movie_id):
    db = _db()
    m = _get_movie(db, movie_id)
    if db.query(Showing).filter(Showing.movie_id == movie_id).count() > 0:
        raise ApiError(409, "MOVIE_HAS_SHOWINGS", MSG.movie_has_shows)
    poster = m.poster_path
    # ジャンル・キャスト・AIスコアの紐付けを先に消す（FK の ON DELETE CASCADE が無い環境でも動くように）
    from models import Like
    db.query(MovieGenre).filter(MovieGenre.movie_id == movie_id).delete()
    db.query(MovieCast).filter(MovieCast.movie_id == movie_id).delete()
    db.query(Like).filter(Like.movie_id == movie_id).delete()
    db.query(Movie).filter(Movie.movie_id == movie_id).delete()
    db.commit()
    _delete_uploaded_poster(poster)
    return jsonify({"deleted": True, "movieId": str(movie_id)})


# ==================================================
# 上映予定作品
# ==================================================

@admin_bp.get("/upcoming")
def list_upcoming():
    db = _db()
    f = Fields()
    name = request.args.get("movieName", "").strip()
    prep = request.args.get("preparationStatus", "").strip()
    date_from = _parse_date(request.args.get("releaseDateFrom"), "公開日（開始）", "releaseDateFrom", f)
    date_to = _parse_date(request.args.get("releaseDateTo"), "公開日（終了）", "releaseDateTo", f)
    if date_from and date_to and date_from > date_to:
        f.add("releaseDateFrom", MSG.date_range("公開日（開始）", "公開日（終了）"))
    if prep and prep not in PREPARATION_STATUS_OPTIONS:
        f.add("preparationStatus", MSG.invalid_option("準備状態"))
    f.raise_if_any()

    today = date.today()
    stats = _movie_show_stats(db, today)
    items = []
    for m in _movies_query(db).filter(Movie.release_date > today).all():
        d = _movie_dict(m, stats.get(m.movie_id, _empty_stat()), today)
        if d["releaseStatus"] == "公開終了":
            continue
        if name and name not in d["movieTitle"] and name not in d["movieTitleKana"]:
            continue
        if date_from and m.release_date < date_from:
            continue
        if date_to and m.release_date > date_to:
            continue
        if prep and d["preparationStatus"] != prep:
            continue
        items.append(d)
    items.sort(key=lambda x: (x["releaseDate"], int(x["movieId"])))
    return jsonify({"items": items, "total": len(items)})


# ==================================================
# 上映回（共通）
# ==================================================

def _show_end_time(s):
    """終了時刻。未登録（既存データ・自動生成分）は 開始＋上映時間＋入替時間 で補完"""
    if s.end_time:
        return s.end_time
    duration = (s.movie.duration if s.movie else None) or 0
    return _calc_end(s.start_time, duration)


def _calc_end(start, duration):
    end = datetime.combine(date.today(), start) + timedelta(minutes=duration + CHANGEOVER_MINUTES)
    return end.time()


def _end_minutes(start, duration):
    """日またぎ判定用に、終了時刻を分（0時起点、1440 以上もあり得る）で返す"""
    return _minutes(start) + duration + CHANGEOVER_MINUTES


def _show_end_minutes(s):
    duration = (s.movie.duration if s.movie else None) or 0
    if s.end_time:
        end = _minutes(s.end_time)
        return end if end > _minutes(s.start_time) else end + 1440
    return _end_minutes(s.start_time, duration)


def _sales_window(s):
    start = s.sales_start_at or datetime.combine(s.show_date - timedelta(days=SALES_START_DAYS_BEFORE), time(0, 0))
    end = s.sales_end_at or (datetime.combine(s.show_date, s.start_time) - timedelta(minutes=SALES_END_MINUTES_BEFORE))
    return start, end


def _occupancy(db, showing_ids):
    """上映回ごとの販売済・予約中・販売停止の席数"""
    result = {sid: {"sold": 0, "reserved": 0, "stopped": 0} for sid in showing_ids}
    if not showing_ids:
        return result
    now = datetime.now()
    rows = (db.query(BookingSeat.showing_id, Booking.status, Booking.expires_at)
            .join(Booking, BookingSeat.booking_id == Booking.booking_id)
            .filter(BookingSeat.showing_id.in_(showing_ids))
            .all())
    for sid, status, expires_at in rows:
        kind = _booking_kind(status, expires_at, now)
        if kind:
            result[sid][kind] += 1
    for sid, count in (db.query(SeatBlock.showing_id, func.count())
                       .filter(SeatBlock.showing_id.in_(showing_ids))
                       .group_by(SeatBlock.showing_id).all()):
        result[sid]["stopped"] += count
    return result


def _booking_kind(status, expires_at, now):
    """予約の状態 → 座席状態（confirmed=販売済、有効期限内の pending=予約中、cancelled・期限切れ=空席扱い）"""
    if status == "confirmed":
        return "sold"
    if status == "pending" and (expires_at is None or expires_at > now):
        return "reserved"
    return None


def _seat_totals(db, screen_ids):
    """スクリーンごとの販売対象席数（通常席のみ）と、恒久的な販売停止席数"""
    totals = {sid: {"total": 0, "stopped": 0} for sid in screen_ids}
    if not screen_ids:
        return totals
    for screen_id, stopped, count in (db.query(Seat.screen_id, Seat.sales_stopped, func.count())
                                      .filter(Seat.screen_id.in_(screen_ids), Seat.seat_type == "seat")
                                      .group_by(Seat.screen_id, Seat.sales_stopped).all()):
        totals[screen_id]["total"] += count
        if stopped:
            totals[screen_id]["stopped"] += count
    return totals


def _sales_status(s, occ, total, now):
    start, end = _sales_window(s)
    if now < start:
        return "販売前"
    if now >= end:
        return "販売終了"
    if total > 0 and occ["sold"] + occ["reserved"] + occ["stopped"] >= total:
        return "満席"
    return "販売中"


def _show_status(s, sales_status, now):
    start = datetime.combine(s.show_date, s.start_time)
    end = start + timedelta(minutes=_show_end_minutes(s) - _minutes(s.start_time))
    if now >= end:
        return "上映終了"
    if now >= start:
        return "上映中"
    if sales_status == "販売前":
        return "準備中"
    return "上映前"


def _shows_payload(db, shows):
    now = datetime.now()
    occ = _occupancy(db, [s.showing_id for s in shows])
    totals = _seat_totals(db, list({s.screen_id for s in shows}))
    items = []
    for s in shows:
        o = occ[s.showing_id]
        t = totals.get(s.screen_id, {"total": 0, "stopped": 0})
        o = {**o, "stopped": o["stopped"] + t["stopped"]}
        sales = _sales_status(s, o, t["total"], now)
        sales_start, sales_end = _sales_window(s)
        items.append({
            "showId": str(s.showing_id),
            "movieId": str(s.movie_id),
            "movieTitle": s.movie.title if s.movie else "",
            "runtimeMinutes": (s.movie.duration if s.movie else 0) or 0,
            "screenId": str(s.screen_id),
            "screenName": s.screen.name if s.screen else "",
            "screenNo": s.screen.screen_no if s.screen else None,
            "showDate": _d(s.show_date),
            "startAt": _t(s.start_time),
            "endAt": _t(_show_end_time(s)),
            "format": s.format or "2D",
            "salesStartAt": _dt(sales_start),
            "salesEndAt": _dt(sales_end),
            "seatSummary": {"sold": o["sold"], "reserved": o["reserved"], "stopped": o["stopped"], "total": t["total"]},
            "salesStatus": sales,
            "showStatus": _show_status(s, sales, now),
        })
    return items


def _showings_query(db):
    return db.query(Showing).options(selectinload(Showing.movie), selectinload(Showing.screen))


def _get_showing(db, showing_id):
    s = _showings_query(db).filter(Showing.showing_id == showing_id).first()
    if not s:
        raise ApiError(404, "NOT_FOUND", MSG.not_found("上映回"))
    return s


# ==================================================
# ダッシュボード
# ==================================================

@admin_bp.get("/dashboard")
def dashboard():
    db = _db()
    f = Fields()
    target = _parse_date(request.args.get("date"), "対象日", "targetDate", f, required=True)
    f.raise_if_any()

    shows = (_showings_query(db).filter(Showing.show_date == target)
             .order_by(Showing.start_time, Showing.screen_id).all())
    ids = [s.showing_id for s in shows]
    sold = admitted = gross = 0
    if ids:
        # 販売席数：確定（confirmed）予約の座席数
        sold = (db.query(func.count(BookingSeat.booking_seat_id))
                .join(Booking, BookingSeat.booking_id == Booking.booking_id)
                .filter(BookingSeat.showing_id.in_(ids), Booking.status == "confirmed").scalar() or 0)
        # 入場者数：使用済み（used）チケット数
        admitted = (db.query(func.count(Ticket.ticket_id))
                    .join(BookingSeat, Ticket.booking_seat_id == BookingSeat.booking_seat_id)
                    .filter(BookingSeat.showing_id.in_(ids), Ticket.status == "used").scalar() or 0)
        # 興行収入：支払い済み（paid）の金額合計
        gross = (db.query(func.coalesce(func.sum(Payment.amount), 0))
                 .join(Booking, Payment.booking_id == Booking.booking_id)
                 .filter(Booking.showing_id.in_(ids), Payment.status == "paid").scalar() or 0)

    today = date.today()
    stats = _movie_show_stats(db, today)
    upcoming = []
    for m in _movies_query(db).filter(Movie.release_date > today).order_by(Movie.release_date).all():
        d = _movie_dict(m, stats.get(m.movie_id, _empty_stat()), today)
        if d["releaseStatus"] in ("非公開", "公開終了"):
            continue
        upcoming.append({k: d[k] for k in ("movieId", "movieTitle", "releaseDate", "showCount", "preparationStatus", "missingItems")})

    return jsonify({
        "targetDate": _d(target),
        "showCount": len(shows),
        "soldSeatCount": int(sold),
        "admittedCount": int(admitted),
        "grossSales": int(gross),
        "shows": _shows_payload(db, shows),
        "upcomingMovies": upcoming,
    })


# ==================================================
# 上映スケジュール・上映回追加／変更
# ==================================================

@admin_bp.get("/showings")
def list_showings():
    db = _db()
    f = Fields()
    show_date = _parse_date(request.args.get("showDate"), "上映日", "showDate", f, required=True)
    view_mode = request.args.get("viewMode", "day").strip() or "day"
    screen_id = _parse_id(request.args.get("screenId"), "スクリーン", "screenId", f, required=False)
    name = request.args.get("movieName", "").strip()
    show_status = request.args.get("showStatus", "").strip()
    if view_mode not in ("day", "week"):
        f.add("viewMode", MSG.invalid_option("表示単位"))
    if show_status and show_status not in SHOW_STATUS_OPTIONS:
        f.add("showStatus", MSG.invalid_option("上映状態"))
    f.raise_if_any()

    end_date = show_date + timedelta(days=6 if view_mode == "week" else 0)
    q = (_showings_query(db).join(Screen, Showing.screen_id == Screen.screen_id)
         .filter(Showing.show_date >= show_date, Showing.show_date <= end_date))
    if screen_id:
        q = q.filter(Showing.screen_id == screen_id)
    if name:
        q = q.join(Movie, Showing.movie_id == Movie.movie_id).filter(
            Movie.title.contains(name) | func.coalesce(Movie.title_kana, "").contains(name))
    # 日付・スクリーン別に開始時刻順
    shows = q.order_by(Showing.show_date, Screen.screen_no, Showing.screen_id, Showing.start_time).all()
    items = _shows_payload(db, shows)
    if show_status:
        items = [i for i in items if i["showStatus"] == show_status]
    return jsonify({"items": items, "total": len(items), "showDate": _d(show_date), "endDate": _d(end_date)})


def _screen_brief(s):
    return {
        "screenId": str(s.screen_id),
        "screenNo": s.screen_no,
        "screenName": s.name,
        "formats": _as_list(s.formats) or ["2D"],
        "operationStatus": s.operation_status,
        "businessHours": {"start": _t(s.business_open), "end": _t(s.business_close)},
        "maintenancePeriod": ({"from": _d(s.maintenance_start), "to": _d(s.maintenance_end)}
                              if s.maintenance_start and s.maintenance_end else None),
    }


@admin_bp.get("/showings/options")
def showing_options():
    """上映回追加・変更画面の選択肢：登録可能な作品（非公開以外）と稼働中スクリーン"""
    db = _db()
    today = date.today()
    movies = []
    for m in db.query(Movie).order_by(Movie.release_date, Movie.movie_id).all():
        status = _release_status(m, today)
        if status == "非公開":
            continue
        movies.append({
            "movieId": str(m.movie_id),
            "movieTitle": m.title,
            "runtimeMinutes": m.duration or 0,
            "releaseDate": _d(m.release_date),
            "releaseEndDate": _d(m.end_date),
            "releaseStatus": status,
        })
    screens = [_screen_brief(s) for s in
               db.query(Screen).filter(Screen.operation_status == "稼働中").order_by(Screen.screen_no, Screen.screen_id).all()]
    return jsonify({"movies": movies, "screens": screens, "formats": FORMAT_OPTIONS, "changeoverMinutes": CHANGEOVER_MINUTES})


@admin_bp.get("/showings/<int:showing_id>")
def get_showing(showing_id):
    db = _db()
    s = _get_showing(db, showing_id)
    item = _shows_payload(db, [s])[0]
    item["reservationCount"] = _active_booking_count(db, [showing_id])
    return jsonify(item)


def _active_booking_count(db, showing_ids):
    if not showing_ids:
        return 0
    now = datetime.now()
    rows = db.query(Booking.status, Booking.expires_at).filter(Booking.showing_id.in_(showing_ids)).all()
    return sum(1 for status, exp in rows if _booking_kind(status, exp, now))


def _parse_showing_input(db, f, current=None):
    data = _body()
    movie_id = _parse_id(data.get("movieId"), "作品", "movieId", f)
    screen_id = _parse_id(data.get("screenId"), "スクリーン", "screenId", f)
    show_date = _parse_date(_str(data, "showDate"), "上映日", "showDate", f, required=True)
    start = _parse_time(_str(data, "startAt"), "開始時刻", "startAt", f, required=True)
    fmt = _str(data, "format")
    sales_start = _parse_datetime(_str(data, "salesStartAt"), "販売開始日時", "salesStartAt", f, required=True)
    sales_end = _parse_datetime(_str(data, "salesEndAt"), "販売終了日時", "salesEndAt", f, required=True)

    movie = db.get(Movie, movie_id) if movie_id else None
    if movie_id and not movie:
        f.add("movieId", MSG.not_found("作品"))
    if movie and _release_status(movie) == "非公開":
        f.add("movieId", MSG.invalid_option("作品"))
    if movie and not movie.duration:
        f.add("movieId", "作品の上映時間が未登録です。映画編集で上映時間を登録してください。")

    screen = db.get(Screen, screen_id) if screen_id else None
    if screen_id and not screen:
        f.add("screenId", MSG.not_found("スクリーン"))
    if screen and screen.operation_status != "稼働中":
        f.add("screenId", MSG.screen_not_operating)

    if not fmt:
        f.add("format", MSG.required_select("上映形式"))
    elif fmt not in FORMAT_OPTIONS or (screen and fmt not in (_as_list(screen.formats) or ["2D"])):
        f.add("format", MSG.invalid_option("上映形式"))

    # 公開期間内（release_date 〜 end_date）
    if movie and show_date:
        if (movie.release_date and show_date < movie.release_date) or (movie.end_date and show_date > movie.end_date):
            f.add("showDate", MSG.out_of_release(f"{_d(movie.release_date) or '未設定'} 〜 {_d(movie.end_date) or '未設定'}"))

    # 点検期間と重複しない
    if screen and show_date and screen.maintenance_start and screen.maintenance_end:
        if screen.maintenance_start <= show_date <= screen.maintenance_end:
            f.add("showDate", MSG.show_maintenance(f"{_d(screen.maintenance_start)} 〜 {_d(screen.maintenance_end)}"))

    # スクリーンの営業時間内（入替時間を含めた終了時刻まで）
    end_min = None
    if movie and movie.duration and start:
        end_min = _end_minutes(start, movie.duration)
        if screen and (_minutes(start) < _minutes(screen.business_open) or end_min > _minutes(screen.business_close)):
            f.add("startAt", MSG.out_of_business(f"{_t(screen.business_open)}〜{_t(screen.business_close)}"))

    # 販売開始 ≦ 販売終了、かつ販売終了は上映開始より前
    if sales_start and sales_end and sales_start > sales_end:
        f.add("salesEndAt", MSG.sales_range)
    elif sales_end and show_date and start and sales_end >= datetime.combine(show_date, start):
        f.add("salesEndAt", MSG.sales_end_before_show)

    # 予約がある上映回はスクリーンを変更できない（座席がスクリーンに紐づくため）
    if current and screen_id and screen_id != current.screen_id and _active_booking_count(db, [current.showing_id]) > 0:
        raise ApiError(409, "SHOWING_HAS_BOOKINGS", MSG.showing_has_bookings_screen, {"screenId": MSG.showing_has_bookings_screen})

    f.raise_if_any()
    return {"movie": movie, "screen": screen, "show_date": show_date, "start": start, "end_min": end_min,
            "format": fmt, "sales_start": sales_start, "sales_end": sales_end}


def _save_showing(db, v, current=None):
    """上映回の登録・変更。重複はスクリーン行をロックしたトランザクション内で再確認する"""
    screen = db.query(Screen).filter(Screen.screen_id == v["screen"].screen_id).with_for_update().one()
    start_min = _minutes(v["start"])
    others = (_showings_query(db).filter(Showing.screen_id == screen.screen_id, Showing.show_date == v["show_date"])
              .all())
    for o in others:
        if current and o.showing_id == current.showing_id:
            continue
        if start_min < _show_end_minutes(o) and _minutes(o.start_time) < v["end_min"]:
            detail = f"{_t(o.start_time)}〜{_t(_show_end_time(o))} {o.movie.title if o.movie else ''}".strip()
            raise ApiError(409, "SHOWING_OVERLAP", MSG.show_overlap(detail), {"startAt": MSG.show_overlap(detail)})

    s = current or Showing()
    s.movie_id = v["movie"].movie_id
    s.screen_id = screen.screen_id
    s.show_date = v["show_date"]
    s.start_time = v["start"]
    s.end_time = _calc_end(v["start"], v["movie"].duration)
    s.format = v["format"]
    s.sales_start_at = v["sales_start"]
    s.sales_end_at = v["sales_end"]
    if not current:
        db.add(s)
    db.flush()
    db.refresh(s)
    # 登録・更新時点の上映状態を保存（表示時は現在時刻から算出し直す）
    s.status = _shows_payload(db, [s])[0]["showStatus"]
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise ApiError(409, "SHOWING_DUPLICATE", MSG.showing_unique, {"startAt": MSG.showing_unique})
    return s.showing_id


@admin_bp.post("/showings")
def create_showing():
    db = _db()
    f = Fields()
    v = _parse_showing_input(db, f)
    showing_id = _save_showing(db, v)
    return jsonify(_shows_payload(db, [_get_showing(db, showing_id)])[0]), 201


@admin_bp.put("/showings/<int:showing_id>")
def update_showing(showing_id):
    db = _db()
    current = _get_showing(db, showing_id)
    f = Fields()
    v = _parse_showing_input(db, f, current)
    _save_showing(db, v, current)
    return jsonify(_shows_payload(db, [_get_showing(db, showing_id)])[0])


# ==================================================
# スクリーン
# ==================================================

def _layout_of(seats):
    """座席行 → 座席配置（rows, cols, cells）。DB に行が無いセルは通路として扱う"""
    rows = cols = 0
    for s in seats:
        r = _row_index(s.seat_row)
        if r is None:
            continue
        rows = max(rows, r + 1)
        cols = max(cols, s.seat_col)
    cells = [["aisle"] * cols for _ in range(rows)]
    for s in seats:
        r = _row_index(s.seat_row)
        if r is not None and 1 <= s.seat_col <= cols:
            cells[r][s.seat_col - 1] = s.seat_type or "seat"
    return {"rows": rows, "cols": cols, "cells": cells}


def _locked_seat_keys(db, screen_id):
    """本日以降の上映回で予約・販売済みの座席（座席配置の変更禁止判定に使う）"""
    now = datetime.now()
    rows = (db.query(Seat.seat_row, Seat.seat_col, Booking.status, Booking.expires_at)
            .join(BookingSeat, BookingSeat.seat_id == Seat.seat_id)
            .join(Booking, BookingSeat.booking_id == Booking.booking_id)
            .join(Showing, BookingSeat.showing_id == Showing.showing_id)
            .filter(Seat.screen_id == screen_id, Showing.show_date >= date.today())
            .all())
    return sorted({_seat_key(r, c) for r, c, st, exp in rows if _booking_kind(st, exp, now)})


def _screen_dict(db, s, with_layout=False):
    seats = db.query(Seat).filter(Seat.screen_id == s.screen_id).all()
    d = _screen_brief(s)
    d.update({
        "screenType": s.screen_type,
        "equipment": _as_list(s.equipment),
        "seatCount": sum(1 for x in seats if (x.seat_type or "seat") == "seat"),
    })
    if with_layout:
        d["seatLayout"] = _layout_of(seats)
        d["lockedSeatIds"] = _locked_seat_keys(db, s.screen_id)
    return d


def _get_screen(db, screen_id, lock=False):
    q = db.query(Screen).filter(Screen.screen_id == screen_id)
    if lock:
        q = q.with_for_update()
    s = q.first()
    if not s:
        raise ApiError(404, "NOT_FOUND", MSG.not_found("スクリーン"))
    return s


@admin_bp.get("/screens")
def list_screens():
    db = _db()
    f = Fields()
    no = request.args.get("screenNoSearch", "").strip()
    status = request.args.get("operationStatus", "").strip()
    fmt = request.args.get("formatSearch", "").strip()
    if no and not no.isdigit():
        f.add("screenNoSearch", "スクリーン番号は数字で入力してください。")
    if status and status not in OPERATION_STATUS_OPTIONS:
        f.add("operationStatus", MSG.invalid_option("稼働状態"))
    if fmt and fmt not in FORMAT_OPTIONS:
        f.add("formatSearch", MSG.invalid_option("上映形式"))
    f.raise_if_any()

    items = []
    for s in db.query(Screen).order_by(Screen.screen_no, Screen.screen_id).all():
        if no and no not in str(s.screen_no or ""):
            continue
        if status and s.operation_status != status:
            continue
        if fmt and fmt not in _as_list(s.formats):
            continue
        items.append(_screen_dict(db, s))
    return jsonify({"items": items, "total": len(items)})


@admin_bp.get("/screens/<int:screen_id>")
def get_screen(screen_id):
    db = _db()
    return jsonify(_screen_dict(db, _get_screen(db, screen_id), with_layout=True))


def _parse_layout(raw, f):
    if not isinstance(raw, dict):
        f.add("seatLayout", MSG.required("座席配置"))
        return None
    rows, cols, cells = raw.get("rows"), raw.get("cols"), raw.get("cells")
    if not isinstance(rows, int) or not isinstance(cols, int) or not 1 <= rows <= MAX_LAYOUT_ROWS or not 1 <= cols <= MAX_LAYOUT_COLS:
        f.add("seatLayout", f"行数は1〜{MAX_LAYOUT_ROWS}、列数は1〜{MAX_LAYOUT_COLS}の整数で指定してください。")
        return None
    if (not isinstance(cells, list) or len(cells) != rows
            or any(not isinstance(r, list) or len(r) != cols for r in cells)
            or any(c not in SEAT_TYPE_OPTIONS for r in cells for c in r)):
        f.add("seatLayout", "座席配置の形式が正しくありません。")
        return None
    if not any(c == "seat" for r in cells for c in r):
        f.add("seatLayout", MSG.seat_layout_empty)
        return None
    # 座席ID（行-列）の重複チェック
    seen, dup = set(), []
    for r, row in enumerate(cells):
        for c, _cell in enumerate(row):
            key = _seat_key(chr(65 + r), c + 1)
            if key in seen:
                dup.append(key)
            seen.add(key)
    if dup:
        f.add("seatLayout", MSG.seat_id_duplicate("、".join(dup)))
        return None
    return {"rows": rows, "cols": cols, "cells": cells}


def _parse_screen_input(db, f, current=None):
    data = request.get_json(silent=True) or {}
    no_raw = str(data.get("screenNo", "")).strip()
    name = _str(data, "screenName")
    formats = _as_list(data.get("formats"))
    equipment = _as_list(data.get("equipment"))
    hours = data.get("businessHours") if isinstance(data.get("businessHours"), dict) else {}
    status = _str(data, "operationStatus")
    period = data.get("maintenancePeriod") if isinstance(data.get("maintenancePeriod"), dict) else {}

    screen_no = None
    if not no_raw:
        f.add("screenNo", MSG.required("スクリーン番号"))
    elif not no_raw.isdigit() or int(no_raw) < 1:
        f.add("screenNo", "スクリーン番号は1以上の整数で入力してください。")
    else:
        screen_no = int(no_raw)
        dup = db.query(Screen).filter(Screen.screen_no == screen_no)
        if current:
            dup = dup.filter(Screen.screen_id != current.screen_id)
        if dup.first():
            f.add("screenNo", MSG.screen_no_duplicate)
    if not name:
        f.add("screenName", MSG.required("スクリーン名"))
    _check_length(name, 50, "スクリーン名", "screenName", f)
    if not formats:
        f.add("formats", MSG.required_select("上映形式"))
    elif any(x not in FORMAT_OPTIONS for x in formats):
        f.add("formats", MSG.invalid_option("上映形式"))
    if any(x not in EQUIPMENT_OPTIONS for x in equipment):
        f.add("equipment", MSG.invalid_option("設備"))
    open_t = _parse_time(str(hours.get("start", "") or data.get("businessOpen", "") or "08:00"), "営業開始", "businessHours", f)
    close_t = _parse_time(str(hours.get("end", "") or data.get("businessClose", "") or "23:59"), "営業終了", "businessHours", f)
    if open_t and close_t and open_t >= close_t:
        f.add("businessHours", MSG.business_hours_range)
    if not status:
        f.add("operationStatus", MSG.required_select("稼働状態"))
    elif status not in OPERATION_STATUS_OPTIONS:
        f.add("operationStatus", MSG.invalid_option("稼働状態"))
    m_from = _parse_date(str(period.get("from", "") or ""), "点検開始日", "maintenancePeriod", f)
    m_to = _parse_date(str(period.get("to", "") or ""), "点検終了日", "maintenancePeriod", f)
    if bool(m_from) != bool(m_to) and not f.has("maintenancePeriod"):
        f.add("maintenancePeriod", "点検期間は開始日と終了日の両方を入力してください。")
    elif m_from and m_to and m_from > m_to:
        f.add("maintenancePeriod", MSG.date_range("点検開始日", "点検終了日"))
    layout = _parse_layout(data.get("seatLayout"), f)
    f.raise_if_any()
    return {"screen_no": screen_no, "name": name, "formats": formats, "equipment": equipment,
            "open": open_t, "close": close_t, "status": status, "m_from": m_from, "m_to": m_to, "layout": layout}


def _screen_type_for(seat_count):
    # 既存のユーザー向け画面が使う large/medium/small を席数から決める（要件確認：分類基準）
    if seat_count >= 125:
        return "large"
    if seat_count >= 100:
        return "medium"
    return "small"


def _apply_layout(db, screen, layout, is_new):
    """座席配置を座席行に反映する（全セルを行として保存し、通路・無効席は seat_type で区別）"""
    cells = layout["cells"]
    if not is_new:
        locked = _locked_seat_keys(db, screen.screen_id)
        broken = []
        for key in locked:
            row, col = key.split("-")
            r, c = _row_index(row), int(col) - 1
            if r is None or r >= layout["rows"] or c >= layout["cols"] or cells[r][c] != "seat":
                broken.append(key)
        if broken:
            msg = MSG.seat_locked("、".join(broken[:5]) + (" ほか" if len(broken) > 5 else ""))
            raise ApiError(409, "SEAT_LOCKED", msg, {"seatLayout": msg}, lockedSeatIds=broken)

    existing = {(s.seat_row, s.seat_col): s for s in db.query(Seat).filter(Seat.screen_id == screen.screen_id).all()}
    wanted = {}
    for r, row in enumerate(cells):
        for c, cell in enumerate(row):
            wanted[(chr(65 + r), c + 1)] = cell

    # 配置から外れる座席：予約履歴があれば外せない。無ければ削除する
    removed = [s for key, s in existing.items() if key not in wanted]
    if removed:
        removed_ids = [s.seat_id for s in removed]
        used = db.query(BookingSeat.seat_id).filter(BookingSeat.seat_id.in_(removed_ids)).distinct().all()
        if used:
            used_ids = {u[0] for u in used}
            keys = [_seat_key(s.seat_row, s.seat_col) for s in removed if s.seat_id in used_ids]
            msg = f"{MSG.seat_history}（{'、'.join(keys[:5])}{' ほか' if len(keys) > 5 else ''}）"
            raise ApiError(409, "SEAT_HAS_HISTORY", msg, {"seatLayout": msg})
        db.query(SeatBlock).filter(SeatBlock.seat_id.in_(removed_ids)).delete(synchronize_session=False)
        db.query(Seat).filter(Seat.seat_id.in_(removed_ids)).delete(synchronize_session=False)

    for key, cell in wanted.items():
        seat = existing.get(key)
        if seat:
            seat.seat_type = cell
        else:
            db.add(Seat(screen_id=screen.screen_id, seat_row=key[0], seat_col=key[1], seat_type=cell))
    screen.screen_type = _screen_type_for(sum(1 for c in wanted.values() if c == "seat"))


def _save_screen(db, s, v, is_new):
    s.screen_no = v["screen_no"]
    s.name = v["name"]
    s.formats = ",".join(v["formats"])
    s.equipment = ",".join(v["equipment"])
    s.business_open = v["open"]
    s.business_close = v["close"]
    s.operation_status = v["status"]
    s.maintenance_start = v["m_from"]
    s.maintenance_end = v["m_to"]
    if is_new:
        s.screen_type = "small"
        db.add(s)
        db.flush()
    _apply_layout(db, s, v["layout"], is_new)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise ApiError(409, "SCREEN_NO_DUPLICATE", MSG.screen_no_duplicate, {"screenNo": MSG.screen_no_duplicate})
    return s.screen_id


@admin_bp.post("/screens")
def create_screen():
    db = _db()
    f = Fields()
    v = _parse_screen_input(db, f)
    screen_id = _save_screen(db, Screen(), v, is_new=True)
    return jsonify(_screen_dict(db, _get_screen(db, screen_id), with_layout=True)), 201


@admin_bp.put("/screens/<int:screen_id>")
def update_screen(screen_id):
    db = _db()
    s = _get_screen(db, screen_id, lock=True)
    f = Fields()
    v = _parse_screen_input(db, f, s)
    _save_screen(db, s, v, is_new=False)
    return jsonify(_screen_dict(db, _get_screen(db, screen_id), with_layout=True))


def _screen_impact(db, screen_id):
    """稼働状態を変えたときに影響する、今後（未終了）の上映回数・予約数"""
    now = datetime.now()
    shows = _showings_query(db).filter(Showing.screen_id == screen_id, Showing.show_date >= date.today()).all()
    future = [s for s in shows
              if datetime.combine(s.show_date, s.start_time) + timedelta(minutes=_show_end_minutes(s) - _minutes(s.start_time)) > now]
    ids = [s.showing_id for s in future]
    return {"showCount": len(ids), "reservationCount": _active_booking_count(db, ids)}


@admin_bp.get("/screens/<int:screen_id>/impact")
def screen_impact(screen_id):
    db = _db()
    s = _get_screen(db, screen_id)
    return jsonify({"screenId": str(screen_id), "operationStatus": s.operation_status, **_screen_impact(db, screen_id)})


@admin_bp.patch("/screens/<int:screen_id>/status")
def change_screen_status(screen_id):
    db = _db()
    data = request.get_json(silent=True) or {}
    f = Fields()
    status = _str(data, "operationStatus")
    current_status = _str(data, "currentStatus")
    reason = _str(data, "reason")
    if not status:
        f.add("operationStatus", MSG.required_select("稼働状態"))
    elif status not in OPERATION_STATUS_OPTIONS:
        f.add("operationStatus", MSG.invalid_option("稼働状態"))
    _check_length(reason, MAX_REASON_LENGTH, "理由", "reason", f)
    f.raise_if_any()

    s = _get_screen(db, screen_id, lock=True)
    # 画面で確認したときの状態と違えば更新しない（更新競合）
    if current_status and current_status != s.operation_status:
        raise ApiError(409, "STATUS_CONFLICT", MSG.screen_status_conflict, screen=_screen_dict(db, s))
    before = s.operation_status
    impact = _screen_impact(db, screen_id)
    s.operation_status = status
    _audit(db, "screen_status", "screen", screen_id, reason or None,
           {"from": before, "to": status, "screenName": s.name, **impact})
    db.commit()
    return jsonify({**_screen_dict(db, _get_screen(db, screen_id)), "impact": impact})


# ==================================================
# 座席・予約状況
# ==================================================

def _customer_name(booking):
    m = booking.member if booking else None
    if not m:
        return "ゲスト"
    return f"{m.last_name or ''} {m.first_name or ''}".strip() or "ゲスト"


def _ticket_status(bs):
    t = bs.ticket
    if not t:
        return "未発券"
    return "入場済" if t.status == "used" else "発券済"


def _seat_states(db, showing):
    """上映回の全座席の状態（empty/sold/reserved/stopped）と予約情報"""
    now = datetime.now()
    seats = (db.query(Seat).filter(Seat.screen_id == showing.screen_id)
             .order_by(Seat.seat_row, Seat.seat_col).all())
    booked = {}
    for bs in (db.query(BookingSeat)
               .options(selectinload(BookingSeat.booking).selectinload(Booking.member),
                        selectinload(BookingSeat.booking).selectinload(Booking.payment),
                        selectinload(BookingSeat.ticket))
               .filter(BookingSeat.showing_id == showing.showing_id).all()):
        b = bs.booking
        kind = _booking_kind(b.status, b.expires_at, now) if b else None
        if kind:
            booked[bs.seat_id] = (kind, bs)
    blocks = {b.seat_id: b for b in db.query(SeatBlock).filter(SeatBlock.showing_id == showing.showing_id).all()}

    can_view = _has_seat_permission()
    result = []
    for seat in seats:
        seat_type = seat.seat_type or "seat"
        item = {"seatId": _seat_key(seat.seat_row, seat.seat_col), "seatType": seat_type, "seatStatus": None,
                "reservationNo": "", "orderNo": "", "customerDisplayName": "", "ticketStatus": "",
                "blockReason": "", "blockedAt": "", "stoppedPermanently": False}
        if seat_type == "seat":
            if seat.seat_id in booked:
                kind, bs = booked[seat.seat_id]
                name = _customer_name(bs.booking)
                item.update({
                    "seatStatus": kind,
                    "reservationNo": bs.booking.booking_no,
                    "orderNo": (bs.booking.payment.transaction_id if bs.booking.payment else "") or "",
                    "customerDisplayName": name if can_view else _mask_name(name),
                    "ticketStatus": _ticket_status(bs),
                })
            elif seat.seat_id in blocks:
                item.update({"seatStatus": "stopped", "blockReason": blocks[seat.seat_id].reason,
                             "blockedAt": _stamp(blocks[seat.seat_id].created_at)})
            elif seat.sales_stopped:
                item.update({"seatStatus": "stopped", "stoppedPermanently": True})
            else:
                item["seatStatus"] = "empty"
        result.append((seat, item))
    return result


@admin_bp.get("/showings/<int:showing_id>/seats")
def showing_seats(showing_id):
    db = _db()
    status_filter = request.args.get("seatStatusFilter", "").strip()
    if status_filter and status_filter not in SEAT_STATUS_OPTIONS:
        raise ApiError(400, "VALIDATION_ERROR", MSG.validation, {"seatStatusFilter": MSG.invalid_option("座席状態")})
    showing = _get_showing(db, showing_id)
    states = _seat_states(db, showing)
    counts = {k: 0 for k in SEAT_STATUS_OPTIONS}
    for _seat, item in states:
        if item["seatStatus"]:
            counts[item["seatStatus"]] += 1
    items = [item for _seat, item in states if not status_filter or item["seatStatus"] == status_filter]
    return jsonify({
        "show": _shows_payload(db, [showing])[0],
        "seatLayout": _layout_of([seat for seat, _ in states]),
        "seats": items,
        "counts": counts,
        "canViewCustomer": _has_seat_permission(),
        "canChangeSeatStatus": _has_seat_permission(),
        "loadedAt": datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
    })


def _find_seat_state(db, showing, seat_key):
    for seat, item in _seat_states(db, showing):
        if item["seatId"] == seat_key:
            return seat, item
    raise ApiError(404, "NOT_FOUND", MSG.not_found("座席"))


def _seat_operation(showing_id, seat_key, to_status):
    """販売停止（to_status=stopped）・解除（to_status=empty）の共通処理"""
    _require_seat_permission()
    db = _db()
    data = request.get_json(silent=True) or {}
    reason = _str(data, "reason")
    current_status = _str(data, "currentStatus")
    f = Fields()
    if not reason:
        f.add("operationReason", MSG.operation_reason_required)
    _check_length(reason, MAX_REASON_LENGTH, "操作理由", "operationReason", f)
    if not current_status:
        f.add("currentStatus", "現在の座席状態が指定されていません。画面を再読込してください。")
    elif current_status not in SEAT_STATUS_OPTIONS:
        f.add("currentStatus", MSG.invalid_option("座席状態"))
    f.raise_if_any()

    # 上映回の行をロックして、同じ上映回への予約・販売停止と同時に動かないようにする
    showing = db.query(Showing).filter(Showing.showing_id == showing_id).with_for_update().first()
    if not showing:
        raise ApiError(404, "NOT_FOUND", MSG.not_found("上映回"))
    seat, item = _find_seat_state(db, showing, seat_key)
    if item["seatType"] != "seat":
        raise ApiError(409, "SEAT_NOT_SELLABLE", "通路・無効席は操作できません。", seat=item)

    # 更新競合：画面で見ていた状態と DB の状態が違えば更新せず、最新状態を返す
    if item["seatStatus"] != current_status:
        raise ApiError(409, "STATUS_CONFLICT", MSG.seat_status_conflict, seat=item)

    if to_status == "stopped":
        if item["seatStatus"] != "empty":
            raise ApiError(409, "SEAT_NOT_STOPPABLE", MSG.seat_not_stoppable, seat=item)
        db.add(SeatBlock(showing_id=showing_id, seat_id=seat.seat_id, reason=reason))
        action = "seat_block"
    else:
        block = db.query(SeatBlock).filter(SeatBlock.showing_id == showing_id, SeatBlock.seat_id == seat.seat_id).first()
        if item["seatStatus"] != "stopped" or not block:
            raise ApiError(409, "SEAT_NOT_RESUMABLE", MSG.seat_not_resumable, seat=item)
        db.delete(block)
        action = "seat_unblock"
    _audit(db, action, "seat", f"{showing_id}:{seat_key}", reason,
           {"showId": str(showing_id), "seatNo": seat_key, "from": item["seatStatus"], "to": to_status})
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        _seat, latest = _find_seat_state(db, showing, seat_key)
        raise ApiError(409, "STATUS_CONFLICT", MSG.seat_status_conflict, seat=latest)
    _seat, latest = _find_seat_state(db, _get_showing(db, showing_id), seat_key)
    return jsonify({"seat": latest})


@admin_bp.post("/showings/<int:showing_id>/seats/<seat_id>/block")
def block_seat(showing_id, seat_id):
    return _seat_operation(showing_id, seat_id, "stopped")


@admin_bp.delete("/showings/<int:showing_id>/seats/<seat_id>/block")
def unblock_seat(showing_id, seat_id):
    return _seat_operation(showing_id, seat_id, "empty")


@admin_bp.get("/reservations/search")
def search_reservation():
    """
    予約番号（bookings.booking_no）・注文番号で予約を探す
    ※要件確認：注文番号の専用カラムが無いため、payments.transaction_id を注文番号として扱っている
    """
    db = _db()
    reservation_no = request.args.get("reservationNo", "").strip()
    order_no = request.args.get("orderNo", "").strip()
    if not reservation_no and not order_no:
        raise ApiError(400, "VALIDATION_ERROR", MSG.reservation_query_required,
                       {"reservationNo": MSG.reservation_query_required})
    q = db.query(Booking).options(selectinload(Booking.member), selectinload(Booking.payment))
    if reservation_no:
        q = q.filter(func.upper(Booking.booking_no) == reservation_no.upper())
    if order_no:
        q = q.join(Payment, Payment.booking_id == Booking.booking_id).filter(Payment.transaction_id == order_no)
    b = q.first()
    if not b:
        raise ApiError(404, "NOT_FOUND", MSG.reservation_not_found)
    seats = (db.query(Seat.seat_row, Seat.seat_col)
             .join(BookingSeat, BookingSeat.seat_id == Seat.seat_id)
             .filter(BookingSeat.booking_id == b.booking_id).all())
    name = _customer_name(b)
    return jsonify({
        "reservationNo": b.booking_no,
        "orderNo": (b.payment.transaction_id if b.payment else "") or "",
        "showId": str(b.showing_id),
        "seatIds": [_seat_key(r, c) for r, c in seats],
        "status": b.status,
        "customerDisplayName": name if _has_seat_permission() else _mask_name(name),
    })


# ==================================================
# ポスター画像の配信（認証なし。ユーザー向け画面でも表示する）
# ==================================================

@uploads_bp.get("/uploads/posters/<path:filename>")
def serve_poster(filename):
    return send_from_directory(UPLOAD_DIR, filename)
