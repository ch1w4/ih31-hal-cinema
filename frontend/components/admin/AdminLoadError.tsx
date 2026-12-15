// 管理者画面 共通部品：取得失敗の表示（再読込ボタン付き）
// 0件（データなし）とは区別して表示する

"use client";

import AdminNotice from "./AdminNotice";
import { ADMIN_MESSAGES } from "@/lib/adminMessages";

type Props = {
  message?: string | null;
  onReload: () => void;
  className?: string;
};

export default function AdminLoadError({ message, onReload, className = "mb-5" }: Props) {
  return (
    <AdminNotice tone="error" className={className}>
      <span>{message || ADMIN_MESSAGES.loadError}</span>
      <button type="button" onClick={onReload} className="ml-3 underline underline-offset-2 hover:opacity-80">
        再読込
      </button>
    </AdminNotice>
  );
}
