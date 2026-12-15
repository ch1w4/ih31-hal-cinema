// 管理者画面 共通部品：お知らせ表示（完了メッセージ・エラー・案内）

import type { ReactNode } from "react";

type Props = {
  tone?: "success" | "error" | "info";
  children: ReactNode;
  onClose?: () => void;
  className?: string;
};

export default function AdminNotice({ tone = "info", children, onClose, className = "" }: Props) {
  return (
    <div className={`admin-notice admin-notice-${tone} ${className}`} role={tone === "error" ? "alert" : "status"}>
      <div>{children}</div>
      {onClose && (
        <button type="button" onClick={onClose} className="leading-none opacity-70 hover:opacity-100" aria-label="閉じる">
          ×
        </button>
      )}
    </div>
  );
}
