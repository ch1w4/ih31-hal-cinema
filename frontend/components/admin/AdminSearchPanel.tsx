// 管理者画面 共通部品：検索フォーム枠
// 検索条件の入力欄（children）を並べ、検索・クリアボタンを右下に配置する
// Enter キーでも検索できるよう form の submit で onSearch を呼ぶ

"use client";

import type { FormEvent, ReactNode } from "react";
import AdminButton from "./AdminButton";

type Props = {
  children: ReactNode;
  onSearch: () => void;
  onClear?: () => void;
  error?: string;
  searchLabel?: string;
  extraActions?: ReactNode;
};

export default function AdminSearchPanel({ children, onSearch, onClear, error, searchLabel = "検索", extraActions }: Props) {
  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    onSearch();
  };

  return (
    <form onSubmit={handleSubmit} className="admin-panel mb-5" noValidate>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">{children}</div>
      {error && <p className="admin-field-error mt-3">{error}</p>}
      <div className="mt-4 flex flex-wrap justify-end gap-2">
        {extraActions}
        {onClear && (
          <AdminButton onClick={onClear} variant="secondary">
            クリア
          </AdminButton>
        )}
        <AdminButton type="submit" variant="primary">
          {searchLabel}
        </AdminButton>
      </div>
    </form>
  );
}
