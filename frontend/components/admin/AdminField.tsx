// 管理者画面 共通部品：入力項目の枠（ラベル・必須表示・エラー・補足）
// 入力欄そのものは children で受け取り、クラスは inputClass() でそろえる

import type { ReactNode } from "react";

type Props = {
  label: string;
  htmlFor?: string;
  required?: boolean;
  error?: string;
  hint?: string;
  className?: string;
  children: ReactNode;
};

/** 入力欄のクラス（エラー時は枠を赤くする） */
export function inputClass(error?: string): string {
  return error ? "admin-input admin-input-error" : "admin-input";
}

export default function AdminField({ label, htmlFor, required, error, hint, className = "", children }: Props) {
  return (
    <div className={className}>
      <label htmlFor={htmlFor} className="admin-label">
        {label}
        {required && <span className="admin-required">必須</span>}
      </label>
      {children}
      {error ? <p className="admin-field-error">{error}</p> : hint ? <p className="admin-field-hint">{hint}</p> : null}
    </div>
  );
}
