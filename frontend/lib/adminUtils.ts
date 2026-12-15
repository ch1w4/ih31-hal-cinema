// 管理者画面で使う共通関数（日付・時刻・座席配置）

import { CHANGEOVER_MINUTES, type SeatCellType, type SeatLayout } from "./adminConstants";

// ===================== 日付・時刻 =====================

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
  if (!isValidDate(dateStr)) return dateStr;
  const [y, m, d] = dateStr.split("-").map(Number);
  const w = "日月火水木金土"[new Date(y, m - 1, d).getDay()];
  return `${pad(m)}/${pad(d)}（${w}）`;
}

/** "YYYY-MM-DD" → "YYYY/MM/DD" */
export function slashDate(dateStr: string): string {
  return dateStr ? dateStr.replace(/-/g, "/") : "-";
}

/** 上映終了時刻 = 開始時刻 + 上映時間 + 入替時間（画面表示用。保存時はサーバーが同じ式で算出する） */
export function calcEndAt(startAt: string, runtimeMinutes: number): string {
  return minToTime(timeToMin(startAt) + runtimeMinutes + CHANGEOVER_MINUTES);
}

// ===================== 座席配置 =====================

const ROW_LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";

/** 行番号（0始まり）→ 行記号（A, B, ...） */
export function rowLabel(row: number): string {
  return ROW_LETTERS[row] ?? `R${row + 1}`;
}

/** 座席ID は「行記号-列番号」形式（例：A-1）。列番号は通路を含むグリッド上の位置 */
export function seatIdOf(row: number, col: number): string {
  return `${rowLabel(row)}-${col + 1}`;
}

/** 行数・列数から座席配置を生成する（すべて通常席） */
export function createSeatLayout(rows: number, cols: number): SeatLayout {
  const cells: SeatCellType[][] = Array.from({ length: rows }, () => Array.from({ length: cols }, () => "seat" as SeatCellType));
  return { rows, cols, cells };
}

export function countSeats(layout: SeatLayout): number {
  return layout.cells.reduce((sum, row) => sum + row.filter((c) => c === "seat").length, 0);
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

/** 座席ID（"A-1"）→ [行番号, 列番号]（0始まり） */
export function parseSeatId(seatId: string): [number, number] {
  const [row, col] = seatId.split("-");
  return [row.charCodeAt(0) - 65, Number(col) - 1];
}
