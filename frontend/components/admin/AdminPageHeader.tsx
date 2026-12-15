// 管理者画面 共通部品：ページ見出し
// 画面名・設計書No.・説明文と、右側の操作ボタン群を表示する

import type { ReactNode } from "react";

type Props = {
  title: string;
  screenNo?: number;
  description?: string;
  actions?: ReactNode;
};

export default function AdminPageHeader({ title, screenNo, description, actions }: Props) {
  return (
    <div className="mb-6 flex flex-col gap-4 border-b border-[#2a2a2a] pb-5 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <p className="mb-1 text-[11px] font-bold tracking-[0.22em] text-[#f6d77a]">
          ADMIN{screenNo !== undefined ? ` / No.${screenNo}` : ""}
        </p>
        <h1 className="text-[24px] font-bold tracking-[0.06em] text-white">{title}</h1>
        {description && <p className="mt-1 text-[13px] text-gray-400">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}
