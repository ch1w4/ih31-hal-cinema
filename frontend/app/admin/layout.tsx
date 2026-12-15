// 管理者画面 共通レイアウト（/admin 配下の全画面）
// 左にサイドメニュー、右にメイン領域を置く
// ※管理者ログインは未実装。管理API の認証は開発用の固定トークン（lib/adminApi.ts 参照）で行っている

import type { Metadata } from "next";
import AdminSidebar from "@/components/admin/AdminSidebar";
import AdminClientOnly from "@/components/admin/AdminClientOnly";

export const metadata: Metadata = {
  title: "HAL CINEMA 管理画面",
  description: "HAL CINEMA 管理者画面",
};

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <AdminSidebar />
      <main className="admin-main">
        <div className="mx-auto max-w-[1280px]">
          <AdminClientOnly>{children}</AdminClientOnly>
        </div>
      </main>
    </>
  );
}
