// 管理者画面 共通部品：座席マップ
// スクリーン追加の座席配置エディタと、座席・予約状況の座席マップで共通に使う
// セルの見た目（クラス）とクリック時の動作は呼び出し側から渡す

"use client";

import type { SeatCellType, SeatLayout } from "@/lib/adminConstants";
import { rowLabel, seatIdOf } from "@/lib/adminUtils";

type Props = {
  layout: SeatLayout;
  cellClass: (seatId: string, cell: SeatCellType) => string;
  cellTitle?: (seatId: string, cell: SeatCellType) => string;
  onCellClick?: (row: number, col: number, seatId: string, cell: SeatCellType) => void;
  /** 通路セルもクリックできるようにするか（座席配置エディタ用） */
  aisleClickable?: boolean;
};

export default function AdminSeatGrid({ layout, cellClass, cellTitle, onCellClick, aisleClickable = false }: Props) {
  return (
    <div className="overflow-x-auto rounded-[18px] border border-[#3a2a1f] bg-[#0d0d0d] p-4 shadow-[inset_0_0_0_1px_rgba(217,179,90,0.08)]">
      <div className="mx-auto w-fit">
        <div className="admin-screen-bar" />
        <p className="mb-4 text-center text-[11px] tracking-[0.3em] text-gray-500">SCREEN</p>
        {/* 列番号 */}
        <div className="mb-1 flex gap-1 pl-6">
          {Array.from({ length: layout.cols }, (_, c) => (
            <span key={c} className="w-[22px] flex-shrink-0 text-center text-[9px] text-gray-600">
              {c + 1}
            </span>
          ))}
        </div>
        {layout.cells.map((row, r) => (
          <div key={r} className="mb-1 flex items-center gap-1">
            <span className="w-5 flex-shrink-0 text-right text-[11px] text-gray-400">{rowLabel(r)}</span>
            {row.map((cell, c) => {
              const id = seatIdOf(r, c);
              const clickable = !!onCellClick && (cell !== "aisle" || aisleClickable);
              return (
                <button
                  key={c}
                  type="button"
                  className={`admin-seat ${cellClass(id, cell)}`}
                  title={cellTitle ? cellTitle(id, cell) : cell === "aisle" ? "通路" : id}
                  aria-label={cellTitle ? cellTitle(id, cell) : cell === "aisle" ? `通路 ${id}` : id}
                  onClick={clickable ? () => onCellClick?.(r, c, id, cell) : undefined}
                  disabled={!clickable}
                  style={clickable ? undefined : { cursor: "default" }}
                />
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}
