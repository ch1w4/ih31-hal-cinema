// スクリーン管理（設計書 No.8）
// パス：/admin/screens（?saved=created|updated で保存完了メッセージを表示）

import ScreenListView from "./ScreenListView";

export default async function AdminScreensPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const { saved } = await searchParams;
  return <ScreenListView saved={typeof saved === "string" ? saved : undefined} />;
}
