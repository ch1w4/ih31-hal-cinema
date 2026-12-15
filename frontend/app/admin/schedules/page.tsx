// 上映スケジュール（設計書 No.6）
// パス：/admin/schedules（?date=YYYY-MM-DD で表示日、?saved=created|updated で完了メッセージ）

import ScheduleListView from "./ScheduleListView";

export default async function AdminSchedulesPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const { date, saved } = await searchParams;
  return (
    <ScheduleListView
      initialDate={typeof date === "string" ? date : undefined}
      saved={typeof saved === "string" ? saved : undefined}
    />
  );
}
