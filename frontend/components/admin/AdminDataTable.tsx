// 管理者画面 共通部品：一覧テーブル
// columns で列定義を受け取り、selectable の場合は行クリック（またはラジオ）で1行選択できる
// 0件のときは emptyMessage を表示する（取得失敗の表示とは呼び出し側で区別する）

"use client";

import type { ReactNode } from "react";
import { ADMIN_MESSAGES } from "@/lib/adminMessages";

export type AdminColumn<T> = {
  key: string;
  header: string;
  render: (row: T) => ReactNode;
  className?: string;
};

type Props<T> = {
  columns: AdminColumn<T>[];
  rows: T[];
  rowKey: (row: T) => string;
  selectable?: boolean;
  selectedKey?: string | null;
  onSelect?: (key: string) => void;
  emptyMessage?: string;
  caption?: string;
};

export default function AdminDataTable<T>({
  columns,
  rows,
  rowKey,
  selectable = false,
  selectedKey = null,
  onSelect,
  emptyMessage = ADMIN_MESSAGES.noData,
  caption,
}: Props<T>) {
  return (
    <div className="admin-table-wrap">
      <table className="admin-table">
        {caption && <caption className="sr-only">{caption}</caption>}
        <thead>
          <tr>
            {selectable && <th className="w-10" aria-label="選択" />}
            {columns.map((col) => (
              <th key={col.key}>{col.header}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 ? (
            <tr>
              <td colSpan={columns.length + (selectable ? 1 : 0)} className="py-8 text-center text-gray-500">
                {emptyMessage}
              </td>
            </tr>
          ) : (
            rows.map((row) => {
              const key = rowKey(row);
              const selected = selectable && key === selectedKey;
              return (
                <tr
                  key={key}
                  className={`${selectable ? "admin-row-selectable" : ""} ${selected ? "admin-row-selected" : ""}`}
                  onClick={selectable ? () => onSelect?.(key) : undefined}
                  aria-selected={selectable ? selected : undefined}
                >
                  {selectable && (
                    <td>
                      <input
                        type="radio"
                        name="admin-table-select"
                        checked={selected}
                        onChange={() => onSelect?.(key)}
                        aria-label={`${key} を選択`}
                      />
                    </td>
                  )}
                  {columns.map((col) => (
                    <td key={col.key} className={col.className}>
                      {col.render(row)}
                    </td>
                  ))}
                </tr>
              );
            })
          )}
        </tbody>
      </table>
    </div>
  );
}
