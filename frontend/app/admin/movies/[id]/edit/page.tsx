// 映画編集（設計書 No.3 のフォームを使い回す）
// パス：/admin/movies/[id]/edit

import MovieForm from "../../MovieForm";

export default async function AdminMovieEditPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <MovieForm movieId={id} />;
}
