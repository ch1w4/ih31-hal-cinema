// 管理者画面 共通部品：ダイアログ（詳細モーダル）と確認ダイアログ
// AdminDialog        … 任意の内容を表示するモーダル（作品詳細など）
// AdminConfirmDialog … 「はい／いいえ」で確認するダイアログ（破棄確認・稼働停止など）

"use client";

import { useEffect, type ReactNode } from "react";
import AdminButton from "./AdminButton";

type DialogProps = {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  wide?: boolean;
};

export function AdminDialog({ open, title, onClose, children, footer, wide = false }: DialogProps) {
  // Esc キーで閉じる
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="admin-dialog-backdrop" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={`admin-dialog ${wide ? "admin-dialog-wide" : ""}`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[#2a2a2a] px-5 py-4">
          <h2 className="text-[17px] font-bold tracking-[0.04em] text-white">{title}</h2>
          <button type="button" onClick={onClose} className="text-[20px] leading-none text-gray-400 hover:text-[#f5d678]" aria-label="閉じる">
            ×
          </button>
        </div>
        <div className="px-5 py-4 text-[14px] text-gray-300">{children}</div>
        {footer && <div className="flex flex-wrap justify-end gap-2 border-t border-[#2a2a2a] px-5 py-4">{footer}</div>}
      </div>
    </div>
  );
}

type ConfirmProps = {
  open: boolean;
  title: string;
  children: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  confirmDisabled?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
};

export function AdminConfirmDialog({
  open,
  title,
  children,
  confirmLabel = "OK",
  cancelLabel = "キャンセル",
  danger = false,
  confirmDisabled = false,
  onConfirm,
  onCancel,
}: ConfirmProps) {
  return (
    <AdminDialog
      open={open}
      title={title}
      onClose={onCancel}
      footer={
        <>
          <AdminButton onClick={onCancel}>{cancelLabel}</AdminButton>
          <AdminButton variant={danger ? "danger" : "primary"} onClick={onConfirm} disabled={confirmDisabled}>
            {confirmLabel}
          </AdminButton>
        </>
      }
    >
      {children}
    </AdminDialog>
  );
}
