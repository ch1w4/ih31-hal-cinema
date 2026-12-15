// 管理者画面用のモックデータ
// 今回は画面（見た目と画面遷移）のみの実装のため、API・DBの代わりにこのファイルのデータを使う
// 上映回は「今日」を基準に前日〜7日後まで自動生成するので、いつ開いても本日の上映データが表示される
// 座席状態・予約はハッシュ値から決定的に生成しているため、再読込しても同じ結果になる

// ===================== 定数 =====================

// 入替時間（分）：上映終了後に次の上映回を始めるまでの清掃・入替時間
// ※要件確認：設計書では値が未定義のため、仮に15分としている
export const CHANGEOVER_MINUTES = 15;

// 権限のモック。認証は未実装なので、ここを書き換えて画面の出し分けを確認する
// isPrivileged = true  : 予約者名の表示、座席の販売停止・解除が可能
// isPrivileged = false : 予約者名をマスキング、座席状態の変更ボタンを無効化
// ※要件確認：「予約・座席状態の変更は権限を分ける」とあるため、閲覧・登録・更新とは別フラグにしている
export const ADMIN_MOCK_USER = {
  name: "管理者（仮）",
  isPrivileged: true,
};

// 取得失敗表示の確認用。true にするとダッシュボードが「取得失敗」の表示になる
export const ADMIN_MOCK_SETTINGS = {
  simulateLoadError: false,
  // 架空の上映回・予約（デモ用）を自動生成するか。
  // false の間は上映回・予約が 0件 になり、ダッシュボード等の集計もすべて 0 になる
  // （API 接続までの間、実データと誤解される架空の数字を出さないため）
  generateDemoShows: false,
};

export const RATING_OPTIONS = ["G", "PG12", "R15+", "R18+"] as const;
export const GENRE_OPTIONS = ["アクション", "SF", "ドラマ", "コメディ", "ホラー", "アニメ", "ミステリー", "ファンタジー", "ドキュメンタリー"] as const;
export const RELEASE_STATUS_OPTIONS = ["公開予定", "公開中", "公開終了", "非公開"] as const;
export const SHOWING_STATUS_OPTIONS = ["上映中", "上映予定", "上映回なし", "上映終了"] as const;
export const FORMAT_OPTIONS = ["2D", "3D", "IMAX", "4DX"] as const;
export const EQUIPMENT_OPTIONS = ["Dolby Atmos", "車椅子スペース", "プレミアムシート", "ペアシート", "字幕表示システム"] as const;
export const OPERATION_STATUS_OPTIONS = ["稼働中", "停止中", "点検中"] as const;
export const SHOW_STATUS_OPTIONS = ["準備中", "上映前", "上映中", "上映終了"] as const;
export const SALES_STATUS_OPTIONS = ["販売前", "販売中", "満席", "販売終了"] as const;
export const PREPARATION_STATUS_OPTIONS = ["情報不足", "未着手", "作成中", "準備完了"] as const;
export const SEAT_STATUS_OPTIONS = ["empty", "sold", "reserved", "stopped"] as const;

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

// ===================== 型 =====================

export type AdminMovie = {
  movieId: string;
  movieTitle: string;
  movieTitleKana: string;
  releaseDate: string; // YYYY-MM-DD
  releaseEndDate: string; // YYYY-MM-DD
  runtimeMinutes: number;
  rating: Rating;
  genre: string;
  synopsis: string;
  director: string;
  cast: string;
  distributor: string;
  posterImage: string;
  releaseStatus: ReleaseStatus;
  formats: Format[];
  staffNote: string;
  updatedAt: string; // YYYY-MM-DD HH:MM
};

// 座席配置のセル種別：通常席／通路／無効席
export type SeatCellType = "seat" | "aisle" | "disabled";

export type SeatLayout = {
  rows: number;
  cols: number;
  cells: SeatCellType[][];
};

export type AdminScreen = {
  screenId: string;
  screenNo: number;
  screenName: string;
  formats: Format[];
  equipment: string[];
  businessHours: { start: string; end: string };
  operationStatus: OperationStatus;
  maintenancePeriod: { from: string; to: string } | null;
  seatLayout: SeatLayout;
};

export type AdminShow = {
  showId: string;
  movieId: string;
  screenId: string;
  showDate: string; // YYYY-MM-DD
  startAt: string; // HH:MM
  endAt: string; // HH:MM（入替時間込み）
  format: Format;
  salesStartAt: string; // YYYY-MM-DDTHH:MM
  salesEndAt: string; // YYYY-MM-DDTHH:MM
  salesStatus: SalesStatus;
  showStatus: ShowStatus;
};

export type AdminReservation = {
  reservationNo: string;
  orderNo: string;
  showId: string;
  seatIds: string[];
  customerName: string;
  ticketStatus: TicketStatus;
  status: "sold" | "reserved";
  prices: number[];
};

export type ShowSeatData = {
  seatStatus: Record<string, SeatStatus>;
  reservations: AdminReservation[];
};

// ===================== 日付ユーティリティ =====================

const pad = (n: number) => String(n).padStart(2, "0");

/** Date → "YYYY-MM-DD"（ローカル時刻） */
export function toDateStr(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function todayStr(): string {
  return toDateStr(new Date());
}

export function addDays(dateStr: string, days: number): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  return toDateStr(new Date(y, m - 1, d + days));
}

/** "YYYY-MM-DD" が実在する日付か */
export function isValidDate(dateStr: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return false;
  const [y, m, d] = dateStr.split("-").map(Number);
  const date = new Date(y, m - 1, d);
  return date.getFullYear() === y && date.getMonth() === m - 1 && date.getDate() === d;
}

export function timeToMin(time: string): number {
  const [h, m] = time.split(":").map(Number);
  return h * 60 + m;
}

export function minToTime(min: number): string {
  return `${pad(Math.floor(min / 60))}:${pad(min % 60)}`;
}

/** "YYYY-MM-DD" → "MM/DD（曜）" */
export function formatDateJa(dateStr: string): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const w = "日月火水木金土"[new Date(y, m - 1, d).getDay()];
  return `${pad(m)}/${pad(d)}（${w}）`;
}

/** 上映終了時刻 = 開始時刻 + 上映時間 + 入替時間 */
export function calcEndAt(startAt: string, runtimeMinutes: number): string {
  return minToTime(timeToMin(startAt) + runtimeMinutes + CHANGEOVER_MINUTES);
}

function nowDateTimeStr(): string {
  const d = new Date();
  return `${toDateStr(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

// ===================== 決定的な疑似乱数 =====================

/** 文字列から 0〜1 の値を返す（同じ文字列なら必ず同じ値） */
function hash01(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ((h >>> 0) % 100000) / 100000;
}

// ===================== 映画 =====================

const today = todayStr();
const stamp = (daysAgo: number, time: string) => `${addDays(today, -daysAgo)} ${time}`;

export const adminMovies: AdminMovie[] = [
  {
    movieId: "M001",
    movieTitle: "星降る港のレクイエム",
    movieTitleKana: "ホシフルミナトノレクイエム",
    releaseDate: addDays(today, -28),
    releaseEndDate: addDays(today, 21),
    runtimeMinutes: 124,
    rating: "G",
    genre: "ドラマ",
    synopsis: "閉館が決まった港町の映画館を舞台に、最後の上映会を準備する人々の一週間を描く。",
    director: "早瀬 透",
    cast: "水城 遥\n真壁 蒼\n柏木 ゆり",
    distributor: "ハルフィルム",
    posterImage: "/moviesamune/eiga1.jpg",
    releaseStatus: "公開中",
    formats: ["2D"],
    staffNote: "ロングラン検討中",
    updatedAt: stamp(3, "10:12"),
  },
  {
    movieId: "M002",
    movieTitle: "オービタル・ゼロ",
    movieTitleKana: "オービタルゼロ",
    releaseDate: addDays(today, -14),
    releaseEndDate: addDays(today, 35),
    runtimeMinutes: 142,
    rating: "PG12",
    genre: "SF",
    synopsis: "軌道上の研究ステーションで起きた通信途絶。最後の乗組員が地球へ戻るための72時間。",
    director: "神谷 恒一",
    cast: "黒瀬 迅\nアナ・ミラー",
    distributor: "ノーススター配給",
    posterImage: "/moviesamune/eiga2.jpg",
    releaseStatus: "公開中",
    formats: ["2D", "3D", "IMAX"],
    staffNote: "",
    updatedAt: stamp(1, "18:40"),
  },
  {
    movieId: "M003",
    movieTitle: "放課後ミステリー倶楽部",
    movieTitleKana: "ホウカゴミステリークラブ",
    releaseDate: addDays(today, -7),
    releaseEndDate: addDays(today, 28),
    runtimeMinutes: 108,
    rating: "G",
    genre: "ミステリー",
    synopsis: "旧校舎に残された暗号を追う高校生たち。卒業式までに謎は解けるのか。",
    director: "小野寺 葵",
    cast: "春川 莉子\n大河内 蓮",
    distributor: "ハルフィルム",
    posterImage: "/moviesamune/eiga3.jpg",
    releaseStatus: "公開中",
    formats: ["2D"],
    staffNote: "学生向けキャンペーン対象",
    updatedAt: stamp(5, "09:05"),
  },
  {
    movieId: "M004",
    movieTitle: "鋼鉄のバラッド",
    movieTitleKana: "コウテツノバラッド",
    releaseDate: addDays(today, -40),
    releaseEndDate: addDays(today, 6),
    runtimeMinutes: 131,
    rating: "R15+",
    genre: "アクション",
    synopsis: "引退した傭兵が、かつての仲間に奪われた町を取り戻すために再び銃を取る。",
    director: "堂島 剛",
    cast: "鷹野 隼人\n朝比奈 玲",
    distributor: "レッドライン",
    posterImage: "/moviesamune/eiga4.jpg",
    releaseStatus: "公開中",
    formats: ["2D", "4DX"],
    staffNote: "上映終了日前倒しの可能性あり",
    updatedAt: stamp(8, "14:22"),
  },
  {
    movieId: "M005",
    movieTitle: "ことりの森のおくりもの",
    movieTitleKana: "コトリノモリノオクリモノ",
    releaseDate: addDays(today, -3),
    releaseEndDate: addDays(today, 45),
    runtimeMinutes: 92,
    rating: "G",
    genre: "アニメ",
    synopsis: "森で迷子になった小鳥と、ひとりぼっちのきつねが出会う、心温まる冬の物語。",
    director: "三輪 ひなた",
    cast: "（声）桜井 みこと\n（声）森下 大地",
    distributor: "ノーススター配給",
    posterImage: "/moviesamune/eiga5.jpg",
    releaseStatus: "公開中",
    formats: ["2D", "3D"],
    staffNote: "",
    updatedAt: stamp(2, "11:30"),
  },
  {
    movieId: "M006",
    movieTitle: "深夜二時の訪問者",
    movieTitleKana: "シンヤニジノホウモンシャ",
    releaseDate: addDays(today, 4),
    releaseEndDate: addDays(today, 40),
    runtimeMinutes: 101,
    rating: "R15+",
    genre: "ホラー",
    synopsis: "毎晩同じ時刻に鳴るインターホン。モニターに映るのは、自分と同じ顔だった。",
    director: "灰原 静",
    cast: "白石 真央\n篠田 圭",
    distributor: "レッドライン",
    posterImage: "/moviesamune/eiga6.jpg",
    releaseStatus: "公開予定",
    formats: ["2D"],
    staffNote: "初日舞台挨拶の調整中",
    updatedAt: stamp(0, "09:48"),
  },
  {
    movieId: "M007",
    movieTitle: "銀河鉄道リバイバル",
    movieTitleKana: "ギンガテツドウリバイバル",
    releaseDate: addDays(today, 11),
    releaseEndDate: addDays(today, 60),
    runtimeMinutes: 118,
    rating: "G",
    genre: "ファンタジー",
    synopsis: "",
    director: "",
    cast: "",
    distributor: "ハルフィルム",
    posterImage: "",
    releaseStatus: "公開予定",
    formats: ["2D", "IMAX"],
    staffNote: "配給元からあらすじ・ビジュアル待ち",
    updatedAt: stamp(4, "16:03"),
  },
  {
    movieId: "M008",
    movieTitle: "笑う門には福来たる",
    movieTitleKana: "ワラウカドニハフクキタル",
    releaseDate: addDays(today, 18),
    releaseEndDate: addDays(today, 50),
    runtimeMinutes: 99,
    rating: "G",
    genre: "コメディ",
    synopsis: "倒産寸前の老舗和菓子店を立て直すため、家族総出で挑む一発逆転のお正月商戦。",
    director: "福田 一平",
    cast: "松井 亮\n吉岡 千晴",
    distributor: "ノーススター配給",
    posterImage: "/moviesamune/eiga8.jpg",
    releaseStatus: "公開予定",
    formats: ["2D"],
    staffNote: "",
    updatedAt: stamp(6, "13:15"),
  },
  {
    movieId: "M009",
    movieTitle: "サイレント・ハーバー",
    movieTitleKana: "サイレントハーバー",
    releaseDate: addDays(today, -90),
    releaseEndDate: addDays(today, -10),
    runtimeMinutes: 115,
    rating: "PG12",
    genre: "ミステリー",
    synopsis: "霧に包まれた港で起きた連続失踪事件を、新米刑事が追う。",
    director: "早瀬 透",
    cast: "真壁 蒼\n藤堂 紗英",
    distributor: "ハルフィルム",
    posterImage: "/moviesamune/eiga9.jpg",
    releaseStatus: "公開終了",
    formats: ["2D"],
    staffNote: "",
    updatedAt: stamp(10, "10:00"),
  },
];

export function getAdminMovie(movieId: string): AdminMovie | undefined {
  return adminMovies.find((m) => m.movieId === movieId);
}

// ===================== スクリーン =====================

const ROW_LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";

/** 行番号（0始まり）→ 行記号（A, B, ...） */
export function rowLabel(row: number): string {
  return ROW_LETTERS[row] ?? `R${row + 1}`;
}

/** 座席ID は「行記号-列番号」形式（例：A-1）。列番号は通路を含むグリッド上の位置なので、通路を変えても他の席IDは変わらない */
export function seatIdOf(row: number, col: number): string {
  return `${rowLabel(row)}-${col + 1}`;
}

/** 行数・列数から座席配置を生成する（aisleCols の列は通路） */
export function createSeatLayout(rows: number, cols: number, aisleCols: number[] = [], disabledSeats: string[] = []): SeatLayout {
  const cells: SeatCellType[][] = [];
  for (let r = 0; r < rows; r++) {
    const row: SeatCellType[] = [];
    for (let c = 0; c < cols; c++) {
      if (aisleCols.includes(c)) row.push("aisle");
      else if (disabledSeats.includes(seatIdOf(r, c))) row.push("disabled");
      else row.push("seat");
    }
    cells.push(row);
  }
  return { rows, cols, cells };
}

/** 販売対象の座席ID一覧（通常席のみ） */
export function listSeatIds(layout: SeatLayout): string[] {
  const ids: string[] = [];
  layout.cells.forEach((row, r) =>
    row.forEach((cell, c) => {
      if (cell === "seat") ids.push(seatIdOf(r, c));
    }),
  );
  return ids;
}

/** 座席IDの重複チェック（重複したIDを返す） */
export function findDuplicateSeatIds(layout: SeatLayout): string[] {
  const seen = new Set<string>();
  const dup = new Set<string>();
  layout.cells.forEach((row, r) =>
    row.forEach((cell, c) => {
      if (cell === "aisle") return;
      const id = seatIdOf(r, c);
      if (seen.has(id)) dup.add(id);
      seen.add(id);
    }),
  );
  return [...dup];
}

export function countSeats(layout: SeatLayout): number {
  return listSeatIds(layout).length;
}

export const adminScreens: AdminScreen[] = [
  {
    screenId: "SC01",
    screenNo: 1,
    screenName: "SCREEN 1",
    formats: ["2D", "3D", "IMAX"],
    equipment: ["Dolby Atmos", "プレミアムシート", "車椅子スペース"],
    businessHours: { start: "09:00", end: "23:59" },
    operationStatus: "稼働中",
    maintenancePeriod: null,
    seatLayout: createSeatLayout(12, 20, [3, 16], ["L-1", "L-2", "L-19", "L-20"]),
  },
  {
    screenId: "SC02",
    screenNo: 2,
    screenName: "SCREEN 2",
    formats: ["2D", "3D"],
    equipment: ["Dolby Atmos", "車椅子スペース"],
    businessHours: { start: "09:00", end: "23:59" },
    operationStatus: "稼働中",
    maintenancePeriod: { from: addDays(today, 3), to: addDays(today, 3) },
    seatLayout: createSeatLayout(10, 16, [3, 12]),
  },
  {
    screenId: "SC03",
    screenNo: 3,
    screenName: "SCREEN 3",
    formats: ["2D"],
    equipment: ["ペアシート", "字幕表示システム"],
    businessHours: { start: "09:00", end: "23:30" },
    operationStatus: "稼働中",
    maintenancePeriod: null,
    seatLayout: createSeatLayout(8, 14, [7]),
  },
  {
    screenId: "SC04",
    screenNo: 4,
    screenName: "SCREEN 4",
    formats: ["2D", "4DX"],
    equipment: ["車椅子スペース"],
    businessHours: { start: "10:00", end: "23:00" },
    operationStatus: "点検中",
    maintenancePeriod: { from: addDays(today, -1), to: addDays(today, 5) },
    seatLayout: createSeatLayout(8, 12, [6]),
  },
  {
    screenId: "SC05",
    screenNo: 5,
    screenName: "SCREEN 5",
    formats: ["2D"],
    equipment: [],
    businessHours: { start: "10:00", end: "22:00" },
    operationStatus: "停止中",
    maintenancePeriod: null,
    seatLayout: createSeatLayout(6, 10, [5]),
  },
];

export function getAdminScreen(screenId: string): AdminScreen | undefined {
  return adminScreens.find((s) => s.screenId === screenId);
}

/** 指定日がスクリーンの点検期間に含まれるか */
export function isInMaintenance(screen: AdminScreen, date: string): boolean {
  const p = screen.maintenancePeriod;
  return !!p && p.from <= date && date <= p.to;
}

// ===================== 上映回（今日を基準に自動生成） =====================

const SCHEDULE_FIRST_START = timeToMin("09:30");
const SCHEDULE_LAST_START = timeToMin("21:30");

function deriveSalesStatus(salesStartAt: string, salesEndAt: string): SalesStatus {
  const now = nowDateTimeStr();
  if (now < salesStartAt) return "販売前";
  if (now >= salesEndAt) return "販売終了";
  return "販売中";
}

function deriveShowStatus(showDate: string, startAt: string, endAt: string, salesStatus: SalesStatus): ShowStatus {
  const d = new Date();
  const nowDate = toDateStr(d);
  const nowMin = d.getHours() * 60 + d.getMinutes();
  if (showDate < nowDate || (showDate === nowDate && nowMin >= timeToMin(endAt))) return "上映終了";
  if (showDate === nowDate && nowMin >= timeToMin(startAt)) return "上映中";
  if (salesStatus === "販売前") return "準備中";
  return "上映前";
}

/** 上映回データを1件組み立てる（ステータスは現在時刻から算出） */
export function buildShow(params: Omit<AdminShow, "salesStatus" | "showStatus">): AdminShow {
  const salesStatus = deriveSalesStatus(params.salesStartAt, params.salesEndAt);
  return { ...params, salesStatus, showStatus: deriveShowStatus(params.showDate, params.startAt, params.endAt, salesStatus) };
}

function generateShows(): AdminShow[] {
  const shows: AdminShow[] = [];
  for (let offset = -1; offset <= 7; offset++) {
    const date = addDays(today, offset);
    const dateKey = date.replace(/-/g, "");
    // その日に上映可能な作品（公開期間内で非公開・公開終了でないもの）
    const playable = adminMovies.filter(
      (m) => m.releaseDate <= date && date <= m.releaseEndDate && (m.releaseStatus === "公開中" || m.releaseStatus === "公開予定"),
    );
    if (playable.length === 0) continue;

    adminScreens.forEach((screen, screenIndex) => {
      if (screen.operationStatus !== "稼働中" || isInMaintenance(screen, date)) return;
      let start = SCHEDULE_FIRST_START + screenIndex * 20;
      let seq = 1;
      while (start <= SCHEDULE_LAST_START) {
        const movie = playable[(screenIndex * 2 + offset + seq + 9) % playable.length];
        const endAt = calcEndAt(minToTime(start), movie.runtimeMinutes);
        const format = movie.formats.find((f) => f !== "2D" && screen.formats.includes(f) && seq % 2 === 0) ?? "2D";
        shows.push(
          buildShow({
            showId: `SH${dateKey}-${screen.screenNo}-${pad(seq)}`,
            movieId: movie.movieId,
            screenId: screen.screenId,
            showDate: date,
            startAt: minToTime(start),
            endAt,
            format,
            salesStartAt: `${addDays(date, -2)}T00:00`,
            salesEndAt: `${date}T${minToTime(start - 20)}`,
          }),
        );
        // 次の回は終了時刻の次の10分単位から
        start = Math.ceil(timeToMin(endAt) / 10) * 10;
        seq++;
      }
    });
  }
  return shows;
}

export const adminShows: AdminShow[] = ADMIN_MOCK_SETTINGS.generateDemoShows ? generateShows() : [];

export function getAdminShow(showId: string): AdminShow | undefined {
  return adminShows.find((s) => s.showId === showId);
}

export function countShowsOfMovie(movieId: string): number {
  return adminShows.filter((s) => s.movieId === movieId).length;
}

/** 作品の上映状態（上映回の有無と公開状態から算出） */
export function getShowingStatus(movie: AdminMovie): ShowingStatus {
  if (movie.releaseStatus === "公開終了") return "上映終了";
  if (movie.releaseDate > today) return "上映予定";
  const hasUpcomingShow = adminShows.some((s) => s.movieId === movie.movieId && s.showDate >= today);
  return hasUpcomingShow ? "上映中" : "上映回なし";
}

// ===================== 座席状態・予約（上映回ごとに決定的に生成） =====================

const CUSTOMER_NAMES = ["山田 花子", "佐藤 健", "鈴木 美咲", "高橋 翔", "田中 結衣", "伊藤 大輔", "渡辺 葵", "中村 拓海", "小林 さくら", "加藤 陽向"];
const TICKET_PRICES = [2000, 2000, 2000, 1500, 1000, 1300];

const seatDataCache = new Map<string, ShowSeatData>();

export function getShowSeatData(showId: string): ShowSeatData {
  const cached = seatDataCache.get(showId);
  if (cached) return cached;

  const show = getAdminShow(showId);
  const screen = show ? getAdminScreen(show.screenId) : undefined;
  const result: ShowSeatData = { seatStatus: {}, reservations: [] };
  if (!show || !screen) return result;

  const seatIds = listSeatIds(screen.seatLayout);
  const notOnSale = show.salesStatus === "販売前";
  const occupancy = 0.25 + hash01(showId) * 0.6;

  for (const id of seatIds) {
    const r = hash01(`${showId}:${id}`);
    if (notOnSale) result.seatStatus[id] = "empty";
    else if (r > 0.985) result.seatStatus[id] = "stopped";
    else if (r < occupancy * 0.82) result.seatStatus[id] = "sold";
    else if (r < occupancy) result.seatStatus[id] = "reserved";
    else result.seatStatus[id] = "empty";
  }

  // 同じ行の連続した同状態の席を 1〜3 席ずつまとめて1件の予約にする
  const started = show.showStatus === "上映中" || show.showStatus === "上映終了";
  let seq = 1;
  const used = new Set<string>();
  for (const id of seatIds) {
    const status = result.seatStatus[id];
    if (used.has(id) || (status !== "sold" && status !== "reserved")) continue;
    const size = 1 + Math.floor(hash01(`${showId}:group:${id}`) * 3);
    const [row, col] = id.split("-");
    const group = [id];
    for (let k = 1; k < size; k++) {
      const next = `${row}-${Number(col) + k}`;
      if (result.seatStatus[next] !== status || used.has(next)) break;
      group.push(next);
    }
    group.forEach((g) => used.add(g));

    const h = hash01(`${showId}:rsv:${id}`);
    const ticketStatus: TicketStatus =
      status === "reserved" ? "未発券" : started ? (h < 0.9 ? "入場済" : "発券済") : h < 0.4 ? "発券済" : "未発券";
    // 上映回ID（日付・スクリーン番号・回）＋連番3桁で一意にする（例：R20261215101001）
    const no = `${showId.slice(2).replace(/-/g, "")}${String(seq).padStart(3, "0")}`;
    result.reservations.push({
      reservationNo: `R${no}`,
      orderNo: `ORD${no}`,
      showId,
      seatIds: group,
      customerName: CUSTOMER_NAMES[Math.floor(h * CUSTOMER_NAMES.length)],
      ticketStatus,
      status,
      prices: group.map((g) => TICKET_PRICES[Math.floor(hash01(`${showId}:price:${g}`) * TICKET_PRICES.length)]),
    });
    seq++;
  }

  seatDataCache.set(showId, result);
  return result;
}

/** 販売数／座席数 */
export function getSeatSummary(showId: string): { sold: number; total: number } {
  const data = getShowSeatData(showId);
  const values = Object.values(data.seatStatus);
  return { sold: values.filter((v) => v === "sold").length, total: values.length };
}

/** 予約番号・注文番号から予約を探す（全上映回を対象） */
export function findReservation(query: { reservationNo?: string; orderNo?: string }): AdminReservation | undefined {
  const rno = query.reservationNo?.trim().toUpperCase();
  const ono = query.orderNo?.trim().toUpperCase();
  for (const show of adminShows) {
    const found = getShowSeatData(show.showId).reservations.find(
      (r) => (!rno || r.reservationNo === rno) && (!ono || r.orderNo === ono),
    );
    if (found) return found;
  }
  return undefined;
}

/** スクリーンで本日以降に予約・販売済みになっている座席ID（座席配置の変更禁止判定に使う） */
export function getLockedSeatIds(screenId: string): Set<string> {
  const locked = new Set<string>();
  adminShows
    .filter((s) => s.screenId === screenId && s.showDate >= today)
    .forEach((s) => {
      const data = getShowSeatData(s.showId);
      Object.entries(data.seatStatus).forEach(([id, st]) => {
        if (st === "sold" || st === "reserved") locked.add(id);
      });
    });
  return locked;
}

/** スクリーン稼働停止時に影響する本日以降の上映回数・予約数 */
export function getScreenImpact(screenId: string): { showCount: number; reservationCount: number } {
  const shows = adminShows.filter((s) => s.screenId === screenId && s.showDate >= today && s.showStatus !== "上映終了");
  const reservationCount = shows.reduce((sum, s) => sum + getShowSeatData(s.showId).reservations.length, 0);
  return { showCount: shows.length, reservationCount };
}

// ===================== 上映予定作品 =====================

/** 作品情報で登録が不足している項目名 */
export function getMissingProfileItems(movie: AdminMovie): string[] {
  const missing: string[] = [];
  if (!movie.synopsis) missing.push("あらすじ");
  if (!movie.posterImage) missing.push("ポスター画像");
  if (!movie.director) missing.push("監督");
  if (!movie.cast) missing.push("キャスト");
  if (!movie.genre) missing.push("ジャンル");
  if (!movie.distributor) missing.push("配給");
  return missing;
}

/** 上映回の準備状況 */
export function getShowPreparation(showCount: number): "未作成" | "作成中" | "準備完了" {
  if (showCount === 0) return "未作成";
  if (showCount < 10) return "作成中";
  return "準備完了";
}

export function getPreparationStatus(movie: AdminMovie): PreparationStatus {
  if (getMissingProfileItems(movie).length > 0) return "情報不足";
  const prep = getShowPreparation(countShowsOfMovie(movie.movieId));
  return prep === "未作成" ? "未着手" : prep;
}

// ===================== ダッシュボード =====================

export type DashboardData = {
  showCount: number;
  soldSeatCount: number;
  admittedCount: number;
  grossSales: number;
  shows: AdminShow[];
};

/** 対象日の集計（取得失敗のシミュレーションは ADMIN_MOCK_SETTINGS.simulateLoadError） */
export function loadDashboard(targetDate: string): Promise<DashboardData> {
  return new Promise((resolve, reject) => {
    setTimeout(() => {
      if (ADMIN_MOCK_SETTINGS.simulateLoadError) {
        reject(new Error("mock load error"));
        return;
      }
      const shows = adminShows
        .filter((s) => s.showDate === targetDate)
        .sort((a, b) => a.startAt.localeCompare(b.startAt) || a.screenId.localeCompare(b.screenId));
      let soldSeatCount = 0;
      let admittedCount = 0;
      let grossSales = 0;
      shows.forEach((s) => {
        getShowSeatData(s.showId).reservations.forEach((r) => {
          if (r.status !== "sold") return;
          soldSeatCount += r.seatIds.length;
          grossSales += r.prices.reduce((a, b) => a + b, 0);
          if (r.ticketStatus === "入場済") admittedCount += r.seatIds.length;
        });
      });
      resolve({ showCount: shows.length, soldSeatCount, admittedCount, grossSales, shows });
    }, 200);
  });
}
