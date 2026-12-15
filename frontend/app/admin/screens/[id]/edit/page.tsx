// スクリーン編集（設計書 No.9 のフォームを使い回す）
// パス：/admin/screens/[id]/edit

import ScreenForm from "../../ScreenForm";

export default async function AdminScreenEditPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <ScreenForm screenId={id} />;
}
