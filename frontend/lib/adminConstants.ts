// 管理者画面で使う定数（選択肢・入替時間など）
// バックエンド（backend/admin_api.py）の定数と同じ値にそろえること

// 入替時間（分）：上映終了後に次の上映回を始めるまでの清掃・入替時間
// ※要件確認：設計書では値が未定義のため、仮に15分としている（終了時刻はサーバー側でも同じ式で算出する）
export const CHANGEOVER_MINUTES = 15;

export const RATING_OPTIONS = ["G", "PG12", "R15+", "R18+"] as const;
// ジャンル：画面の選択肢。既存作品に登録済みのジャンル（DB の genres）も選べるよう、seed のジャンル名を含めている
export const GENRE_OPTIONS = [
  "アクション", "SF", "ドラマ", "コメディ", "ホラー", "アニメ", "ミステリー", "ファンタジー", "ドキュメンタリー",
  "サスペンス", "恋愛", "ロマンス", "ラブストーリー", "ヒューマンドラマ", "ファミリー", "歴史", "ミュージカル",
  "バトル", "クライム", "青春", "ファッション",
] as const;
export const RELEASE_STATUS_OPTIONS = ["公開予定", "公開中", "公開終了", "非公開"] as const;
export const SHOWING_STATUS_OPTIONS = ["上映中", "上映予定", "上映回なし", "上映終了"] as const;
export const FORMAT_OPTIONS = ["2D", "3D", "IMAX", "4DX"] as const;
export const EQUIPMENT_OPTIONS = ["Dolby Atmos", "車椅子スペース", "プレミアムシート", "ペアシート", "字幕表示システム"] as const;
export const OPERATION_STATUS_OPTIONS = ["稼働中", "停止中", "点検中"] as const;
export const SHOW_STATUS_OPTIONS = ["準備中", "上映前", "上映中", "上映終了"] as const;
export const SALES_STATUS_OPTIONS = ["販売前", "販売中", "満席", "販売終了"] as const;
export const PREPARATION_STATUS_OPTIONS = ["情報不足", "未着手", "作成中", "準備完了"] as const;
export const SEAT_STATUS_OPTIONS = ["empty", "sold", "reserved", "stopped"] as const;

// ポスター画像：形式と容量の上限（サーバー側でも同じチェックを行う）
export const POSTER_MAX_BYTES = 5 * 1024 * 1024;
export const POSTER_MIME_TYPES = ["image/jpeg", "image/png", "image/webp"];
export const POSTER_EXT_PATTERN = /\.(jpe?g|png|webp)$/i;

export type Rating = (typeof RATING_OPTIONS)[number];
export type ReleaseStatus = (typeof RELEASE_STATUS_OPTIONS)[number];
export type ShowingStatus = (typeof SHOWING_STATUS_OPTIONS)[number];
export type Format = (typeof FORMAT_OPTIONS)[number];
export type OperationStatus = (typeof OPERATION_STATUS_OPTIONS)[number];
export type ShowStatus = (typeof SHOW_STATUS_OPTIONS)[number];
export type SalesStatus = (typeof SALES_STATUS_OPTIONS)[number];
export type PreparationStatus = (typeof PREPARATION_STATUS_OPTIONS)[number];
export type SeatStatus = (typeof SEAT_STATUS_OPTIONS)[number];
export type TicketStatus = "未発券" | "発券済" | "入場済";

export const SEAT_STATUS_LABELS: Record<SeatStatus, string> = {
  empty: "空席",
  sold: "販売済",
  reserved: "予約中",
  stopped: "販売停止",
};

// 座席配置のセル種別：通常席／通路／無効席
export type SeatCellType = "seat" | "aisle" | "disabled";

export type SeatLayout = {
  rows: number;
  cols: number;
  cells: SeatCellType[][];
};
