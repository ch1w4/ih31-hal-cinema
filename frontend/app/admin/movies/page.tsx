// 映画一覧（設計書 No.2）
// パス：/admin/movies（?saved=created|updated で保存完了メッセージを表示）

import MovieListView from "./MovieListView";

export default async function AdminMoviesPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const { saved } = await searchParams;
  return <MovieListView saved={typeof saved === "string" ? saved : undefined} />;
}
