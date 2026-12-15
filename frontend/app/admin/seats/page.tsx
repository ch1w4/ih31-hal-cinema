// 座席・予約状況（設計書 No.10）
// パス：/admin/seats（?showId=xxx で上映回を指定して開く）

import SeatStatusView from "./SeatStatusView";

export default async function AdminSeatsPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const { showId } = await searchParams;
  return <SeatStatusView initialShowId={typeof showId === "string" ? showId : undefined} />;
}
