// 管理者画面 共通部品：サイドメニュー
// ユーザー向けの Header.tsx と同じ .sidebar 系クラスを使い、見た目をそろえている
// md 以上では常に表示、スマホ幅では左上のボタンで開閉する（admin-sidebar で上書き）
// 「売上・券レポート」は画面遷移図にのみ存在し、画面一覧・設計書に無いため「準備中」表示にしている

"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { HAS_SEAT_PERMISSION_TOKEN } from "@/lib/adminApi";

const navItems = [
  { href: "/admin", label: "ダッシュボード" },
  { href: "/admin/movies", label: "映画一覧" },
  { href: "/admin/upcoming", label: "上映予定作品" },
  { href: "/admin/schedules", label: "上映スケジュール" },
  { href: "/admin/screens", label: "スクリーン管理" },
  { href: "/admin/seats", label: "座席・予約状況" },
];

export default function AdminSidebar() {
  const pathname = usePathname();
  const [isMenuOpen, setIsMenuOpen] = useState(false);

  return (
    <>
      <button
        type="button"
        onClick={() => setIsMenuOpen((prev) => !prev)}
        className={`sidebar-toggle admin-sidebar-toggle ${isMenuOpen ? "sidebar-toggle-open" : ""}`}
        aria-label={isMenuOpen ? "メニューを閉じる" : "メニューを開く"}
        aria-expanded={isMenuOpen}
      >
        <span className="sidebar-toggle-icon" aria-hidden="true">
          <span className="sidebar-toggle-line" />
          <span className="sidebar-toggle-line" />
          <span className="sidebar-toggle-line" />
        </span>
      </button>

      <aside className={`sidebar admin-sidebar ${isMenuOpen ? "sidebar-open" : "sidebar-closed"}`}>
        <Link href="/admin" className="sidebar-brand mt-12 md:mt-0" onClick={() => setIsMenuOpen(false)}>
          <img src="/halcinemalogo.png" alt="HAL CINEMA" className="sidebar-brand-image" />
        </Link>

        <p className="admin-sidebar-label">ADMIN MENU</p>

        <nav className="sidebar-nav">
          {navItems.map((item) => {
            const isActive = item.href === "/admin" ? pathname === "/admin" : pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setIsMenuOpen(false)}
                className={`sidebar-nav-item ${isActive ? "active" : ""}`}
              >
                <span>{item.label}</span>
              </Link>
            );
          })}
          <span className="admin-sidebar-disabled" aria-disabled="true" title="準備中">
            売上・券レポート
            <span className="text-[10px] tracking-[0.1em]">準備中</span>
          </span>
        </nav>

        <div className="mt-auto pt-5">
          <div className="mb-3 rounded-md border border-[#333] bg-[#161616] px-3 py-2 text-[12px] text-gray-400">
            {/* 管理者ログイン未実装のため、開発用トークンの設定状況を表示している */}
            <div className="text-[#d9d9d9]">管理者（開発用）</div>
            <div>権限：{HAS_SEAT_PERMISSION_TOKEN ? "予約・座席の変更可" : "閲覧・登録・更新のみ"}</div>
          </div>
          <Link href="/" className="sidebar-login-item">
            ユーザーサイトへ
          </Link>
        </div>
      </aside>
    </>
  );
}
