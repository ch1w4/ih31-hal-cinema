// 上映回変更（設計書 No.7 のフォームを使い回す）
// パス：/admin/schedules/[id]/edit

import ScheduleForm from "../../ScheduleForm";

export default async function AdminScheduleEditPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <ScheduleForm showId={id} />;
}
