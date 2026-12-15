// 上映回追加（設計書 No.7）
// パス：/admin/schedules/new（?movieId=xxx で作品、?date=YYYY-MM-DD で上映日を引き継ぐ）

import ScheduleForm from "../ScheduleForm";

export default async function AdminScheduleNewPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const { movieId, date } = await searchParams;
  return (
    <ScheduleForm
      initialMovieId={typeof movieId === "string" ? movieId : undefined}
      initialDate={typeof date === "string" ? date : undefined}
    />
  );
}
