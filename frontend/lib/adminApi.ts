// 管理者画面 API クライアント（/api/admin/*）
// すべての管理API呼び出しと、レスポンスの型をここにまとめる
//
// ■ 接続先
//   ブラウザからは next.config.ts の rewrites（/backend/* → Flask）経由で呼び出す（lib/api.ts と同じ）
//   管理画面はクライアント側でのみ描画するため、サーバー側の INTERNAL_API_URL は通常使われない
//
// ■ 認証（開発用の簡易実装）
//   ※要件確認：管理者ログインが未実装のため、ビルド時の環境変数に入れた固定トークンをヘッダーで送っている
//   NEXT_PUBLIC_* はビルド成果物（ブラウザに配信される JS）に埋め込まれるので、本番運用では必ずログイン方式に置き換えること
//   - NEXT_PUBLIC_ADMIN_TOKEN      → X-Admin-Token（管理APIの利用。無い・違う場合は 401）
//   - NEXT_PUBLIC_ADMIN_SEAT_TOKEN → X-Admin-Seat-Token（予約者名の表示・座席の販売停止／解除。無い場合は 403・氏名マスキング）

import type {
  Format,
  OperationStatus,
  PreparationStatus,
  ReleaseStatus,
  SalesStatus,
  SeatCellType,
  SeatLayout,
  SeatStatus,
  ShowingStatus,
  ShowStatus,
} from "./adminConstants";

const API_BASE = typeof window === "undefined" ? (process.env.INTERNAL_API_URL ?? "http://localhost:5000") : "/backend";
const ADMIN_TOKEN = process.env.NEXT_PUBLIC_ADMIN_TOKEN ?? "";
const ADMIN_SEAT_TOKEN = process.env.NEXT_PUBLIC_ADMIN_SEAT_TOKEN ?? "";

/** 予約・座席状態の変更権限トークンが設定されているか（画面の表示切替に使う。最終的な判定は API 側） */
export const HAS_SEAT_PERMISSION_TOKEN = ADMIN_SEAT_TOKEN !== "";

// 開発用：座席・予約状況画面の「権限」切替で、権限トークンを送るかどうかを変える（権限なしの表示確認用）
let seatTokenEnabled = true;
export function setSeatTokenEnabled(enabled: boolean) {
  seatTokenEnabled = enabled;
}

// ===================== エラー =====================

export type FieldErrors = Record<string, string>;

export class AdminApiError extends Error {
  status: number;
  code: string;
  fields: FieldErrors;
  /** エラー本文の error 以外の項目（座席競合時の最新状態 seat など） */
  extra: Record<string, unknown>;

  constructor(status: number, code: string, message: string, fields: FieldErrors = {}, extra: Record<string, unknown> = {}) {
    super(message);
    this.status = status;
    this.code = code;
    this.fields = fields;
    this.extra = extra;
  }
}

const NETWORK_ERROR_MESSAGE = "サーバーに接続できませんでした。通信環境を確認して再度お試しください。";

/** 例外を画面表示用のメッセージに変換する */
export function errorMessage(e: unknown, fallback: string): string {
  if (e instanceof AdminApiError) return e.message || fallback;
  return fallback;
}

/** 例外から項目別エラーを取り出す（AdminApiError 以外は空） */
export function fieldErrors(e: unknown): FieldErrors {
  return e instanceof AdminApiError ? e.fields : {};
}

// ===================== 共通 fetch =====================

type Query = Record<string, string | number | undefined | null>;

function buildUrl(path: string, query?: Query): string {
  const params = new URLSearchParams();
  Object.entries(query ?? {}).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== "") params.set(k, String(v));
  });
  const qs = params.toString();
  return `${API_BASE}/api/admin${path}${qs ? `?${qs}` : ""}`;
}

async function request<T>(method: string, path: string, options: { query?: Query; json?: unknown; form?: FormData } = {}): Promise<T> {
  const headers: Record<string, string> = {};
  if (ADMIN_TOKEN) headers["X-Admin-Token"] = ADMIN_TOKEN;
  if (ADMIN_SEAT_TOKEN && seatTokenEnabled) headers["X-Admin-Seat-Token"] = ADMIN_SEAT_TOKEN;

  let body: BodyInit | undefined;
  if (options.form) {
    body = options.form; // Content-Type は boundary 付きでブラウザが設定する
  } else if (options.json !== undefined) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(options.json);
  }

  let res: Response;
  try {
    res = await fetch(buildUrl(path, options.query), { method, headers, body, cache: "no-store" });
  } catch {
    throw new AdminApiError(0, "NETWORK_ERROR", NETWORK_ERROR_MESSAGE);
  }

  const data = await res.json().catch(() => null);
  // エラー形式の JSON が無い 5xx は、プロキシ（/backend）がバックエンドに届かなかった場合なので接続エラーとして扱う
  if (!res.ok && res.status >= 500 && !(data && typeof data === "object" && "error" in data)) {
    throw new AdminApiError(res.status, "NETWORK_ERROR", NETWORK_ERROR_MESSAGE);
  }
  if (!res.ok) {
    const err = data && typeof data === "object" && "error" in data ? (data as { error: { code?: string; message?: string; fields?: FieldErrors } }) : null;
    const { error: _ignored, ...extra } = (data ?? {}) as Record<string, unknown>;
    void _ignored;
    throw new AdminApiError(
      res.status,
      err?.error.code ?? `HTTP_${res.status}`,
      err?.error.message ?? `サーバーでエラーが発生しました（${res.status}）。時間をおいて再度お試しください。`,
      err?.error.fields ?? {},
      extra,
    );
  }
  return data as T;
}

// ===================== 型 =====================

export type ListResponse<T> = { items: T[]; total: number };

export type AdminMovie = {
  movieId: string;
  movieTitle: string;
  movieTitleKana: string;
  releaseDate: string; // YYYY-MM-DD（未設定は ""）
  releaseEndDate: string;
  runtimeMinutes: number;
  rating: string;
  genre: string;
  genres: string[];
  synopsis: string;
  director: string;
  cast: string; // 改行区切り
  castList: string[];
  distributor: string;
  posterImage: string; // 画像のURL（/moviesamune/... または /backend/uploads/posters/...）
  releaseStatus: ReleaseStatus;
  showingStatus: ShowingStatus;
  showCount: number;
  formats: Format[];
  staffNote: string;
  updatedAt: string; // YYYY-MM-DD HH:MM
  profileStatus: "登録済" | "不足あり";
  missingItems: string[];
  showStatus: "未作成" | "作成中" | "準備完了";
  preparationStatus: PreparationStatus;
};

export type SeatSummary = { sold: number; reserved: number; stopped: number; total: number };

export type AdminShow = {
  showId: string;
  movieId: string;
  movieTitle: string;
  runtimeMinutes: number;
  screenId: string;
  screenName: string;
  screenNo: number | null;
  showDate: string;
  startAt: string; // HH:MM
  endAt: string; // HH:MM（入替時間込み）
  format: Format;
  salesStartAt: string; // YYYY-MM-DDTHH:MM
  salesEndAt: string;
  seatSummary: SeatSummary;
  salesStatus: SalesStatus;
  showStatus: ShowStatus;
};

export type AdminShowDetail = AdminShow & { reservationCount: number };

export type BusinessHours = { start: string; end: string };
export type MaintenancePeriod = { from: string; to: string };

export type AdminScreenBrief = {
  screenId: string;
  screenNo: number;
  screenName: string;
  formats: Format[];
  operationStatus: OperationStatus;
  businessHours: BusinessHours;
  maintenancePeriod: MaintenancePeriod | null;
};

export type AdminScreen = AdminScreenBrief & {
  screenType: string | null;
  equipment: string[];
  seatCount: number;
};

export type AdminScreenDetail = AdminScreen & {
  seatLayout: SeatLayout;
  lockedSeatIds: string[];
};

export type DashboardUpcomingMovie = Pick<AdminMovie, "movieId" | "movieTitle" | "releaseDate" | "showCount" | "preparationStatus" | "missingItems">;

export type DashboardData = {
  targetDate: string;
  showCount: number;
  soldSeatCount: number;
  admittedCount: number;
  grossSales: number;
  shows: AdminShow[];
  upcomingMovies: DashboardUpcomingMovie[];
};

export type ShowingOptions = {
  movies: { movieId: string; movieTitle: string; runtimeMinutes: number; releaseDate: string; releaseEndDate: string; releaseStatus: ReleaseStatus }[];
  screens: AdminScreenBrief[];
  formats: Format[];
  changeoverMinutes: number;
};

export type SeatItem = {
  seatId: string;
  seatType: SeatCellType;
  seatStatus: SeatStatus | null; // 通路・無効席は null
  reservationNo: string;
  orderNo: string;
  customerDisplayName: string;
  ticketStatus: string;
  blockReason: string;
  blockedAt: string;
  stoppedPermanently: boolean;
};

export type ShowSeatsResponse = {
  show: AdminShow;
  seatLayout: SeatLayout;
  seats: SeatItem[];
  counts: Record<SeatStatus, number>;
  canViewCustomer: boolean;
  canChangeSeatStatus: boolean;
  loadedAt: string;
};

export type ReservationSearchResult = {
  reservationNo: string;
  orderNo: string;
  showId: string;
  seatIds: string[];
  status: string;
  customerDisplayName: string;
};

// ===================== API =====================

// --- ダッシュボード ---
export const fetchDashboard = (date: string) => request<DashboardData>("GET", "/dashboard", { query: { date } });

// --- 映画 ---
export type MovieSearch = {
  movieName?: string;
  releaseStatus?: string;
  releaseDateFrom?: string;
  releaseDateTo?: string;
  showingStatus?: string;
};
export const fetchMovies = (q: MovieSearch = {}) => request<ListResponse<AdminMovie>>("GET", "/movies", { query: q });
export const fetchMovie = (movieId: string) => request<AdminMovie>("GET", `/movies/${encodeURIComponent(movieId)}`);

export type MovieInput = {
  movieTitle: string;
  movieTitleKana: string;
  releaseDate: string;
  releaseEndDate: string;
  runtimeMinutes: string;
  rating: string;
  genre: string;
  synopsis: string;
  director: string;
  cast: string;
  distributor: string;
  releaseStatus: string;
  staffNote: string;
  posterImage: File | null; // 新しく選んだ画像（未選択なら現在の画像のまま）
};

function movieFormData(input: MovieInput): FormData {
  const fd = new FormData();
  Object.entries(input).forEach(([k, v]) => {
    if (k === "posterImage") {
      if (v instanceof File) fd.append("posterImage", v);
    } else {
      fd.append(k, String(v ?? ""));
    }
  });
  return fd;
}

export const createMovie = (input: MovieInput) => request<AdminMovie>("POST", "/movies", { form: movieFormData(input) });
export const updateMovie = (movieId: string, input: MovieInput) =>
  request<AdminMovie>("PUT", `/movies/${encodeURIComponent(movieId)}`, { form: movieFormData(input) });
export const deleteMovie = (movieId: string) => request<{ deleted: boolean }>("DELETE", `/movies/${encodeURIComponent(movieId)}`);

// --- 上映予定作品 ---
export type UpcomingSearch = { releaseDateFrom?: string; releaseDateTo?: string; movieName?: string; preparationStatus?: string };
export const fetchUpcoming = (q: UpcomingSearch = {}) => request<ListResponse<AdminMovie>>("GET", "/upcoming", { query: q });

// --- 上映回 ---
export type ShowingSearch = { showDate: string; viewMode?: "day" | "week"; screenId?: string; movieName?: string; showStatus?: string };
export const fetchShowings = (q: ShowingSearch) =>
  request<ListResponse<AdminShow> & { showDate: string; endDate: string }>("GET", "/showings", { query: q });
export const fetchShowingOptions = () => request<ShowingOptions>("GET", "/showings/options");
export const fetchShowing = (showId: string) => request<AdminShowDetail>("GET", `/showings/${encodeURIComponent(showId)}`);

export type ShowingInput = {
  movieId: string;
  showDate: string;
  startAt: string;
  screenId: string;
  format: string;
  salesStartAt: string; // YYYY-MM-DDTHH:MM（空なら API 側で既定値）
  salesEndAt: string;
};
export const createShowing = (input: ShowingInput) => request<AdminShowDetail>("POST", "/showings", { json: input });
export const updateShowing = (showId: string, input: ShowingInput) =>
  request<AdminShowDetail>("PUT", `/showings/${encodeURIComponent(showId)}`, { json: input });

// --- スクリーン ---
export type ScreenSearch = { screenNoSearch?: string; operationStatus?: string; formatSearch?: string };
export const fetchScreens = (q: ScreenSearch = {}) => request<ListResponse<AdminScreen>>("GET", "/screens", { query: q });
export const fetchScreen = (screenId: string) => request<AdminScreenDetail>("GET", `/screens/${encodeURIComponent(screenId)}`);

export type ScreenInput = {
  screenNo: string;
  screenName: string;
  formats: string[];
  equipment: string[];
  businessHours: BusinessHours;
  operationStatus: string;
  maintenancePeriod: MaintenancePeriod | null;
  seatLayout: SeatLayout;
};
export const createScreen = (input: ScreenInput) => request<AdminScreenDetail>("POST", "/screens", { json: input });
export const updateScreen = (screenId: string, input: ScreenInput) =>
  request<AdminScreenDetail>("PUT", `/screens/${encodeURIComponent(screenId)}`, { json: input });
export const fetchScreenImpact = (screenId: string) =>
  request<{ screenId: string; operationStatus: OperationStatus; showCount: number; reservationCount: number }>(
    "GET",
    `/screens/${encodeURIComponent(screenId)}/impact`,
  );
export const changeScreenStatus = (screenId: string, body: { operationStatus: string; currentStatus: string; reason: string }) =>
  request<AdminScreen>("PATCH", `/screens/${encodeURIComponent(screenId)}/status`, { json: body });

// --- 座席・予約状況 ---
export const fetchShowSeats = (showId: string) => request<ShowSeatsResponse>("GET", `/showings/${encodeURIComponent(showId)}/seats`);
export const blockSeat = (showId: string, seatId: string, body: { reason: string; currentStatus: string }) =>
  request<{ seat: SeatItem }>("POST", `/showings/${encodeURIComponent(showId)}/seats/${encodeURIComponent(seatId)}/block`, { json: body });
export const unblockSeat = (showId: string, seatId: string, body: { reason: string; currentStatus: string }) =>
  request<{ seat: SeatItem }>("DELETE", `/showings/${encodeURIComponent(showId)}/seats/${encodeURIComponent(seatId)}/block`, { json: body });
export const searchReservation = (q: { reservationNo?: string; orderNo?: string }) =>
  request<ReservationSearchResult>("GET", "/reservations/search", { query: q });
