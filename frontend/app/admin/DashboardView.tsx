// ダッシュボード（設計書 No.1）画面本体
// 対象日の上映回数・販売席数・入場者数・興行収入と、上映回・公開予定作品の準備状況を表示する
// 上映回の行を選択して「座席・予約状況」を押すと、その上映回の座席状況画面へ移動する

"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import AdminPageHeader from "@/components/admin/AdminPageHeader";
import AdminButton from "@/components/admin/AdminButton";
import AdminField, { inputClass } from "@/components/admin/AdminField";
import AdminDataTable, { type AdminColumn } from "@/components/admin/AdminDataTable";
import AdminStatusBadge from "@/components/admin/AdminStatusBadge";
import AdminNotice from "@/components/admin/AdminNotice";
import { ADMIN_MESSAGES } from "@/lib/adminMessages";
import {
  adminMovies,
  countShowsOfMovie,
  formatDateJa,
  getAdminMovie,
  getAdminScreen,
  getPreparationStatus,
  getSeatSummary,
  isValidDate,
  loadDashboard,
  todayStr,
  type AdminShow,
  type DashboardData,
} from "@/lib/adminMockData";

type LoadState = { status: "loading" } | { status: "error" } | { status: "ok"; data: DashboardData };

export default function DashboardView() {
  const router = useRouter();
  const [targetDate, setTargetDate] = useState(todayStr());
  const [appliedDate, setAppliedDate] = useState(todayStr()); // 集計済みの対象日
  const [dateError, setDateError] = useState("");
  const [state, setState] = useState<LoadState>({ status: "loading" });
  const [selectedShowId, setSelectedShowId] = useState<string | null>(null);
  const [selectError, setSelectError] = useState("");

  const reload = useCallback((date: string) => {
    setState({ status: "loading" });
    setAppliedDate(date);
    setSelectedShowId(null);
    loadDashboard(date)
      .then((data) => setState({ status: "ok", data }))
      .catch(() => setState({ status: "error" }));
  }, []);

  // 初期表示：本日分を集計
  useEffect(() => {
    reload(todayStr());
  }, [reload]);

  // 対象日変更（再集計）
  const handleChangeDate = () => {
    if (!targetDate) return setDateError(ADMIN_MESSAGES.required("対象日"));
    if (!isValidDate(targetDate)) return setDateError(ADMIN_MESSAGES.invalidDate("対象日"));
    setDateError("");
    reload(targetDate);
  };

  // 座席・予約状況：上映回の選択が必須
  const handleOpenSeats = () => {
    if (!selectedShowId) return setSelectError(ADMIN_MESSAGES.selectRow("上映回"));
    router.push(`/admin/seats?showId=${selectedShowId}`);
  };

  const columns: AdminColumn<AdminShow>[] = [
    { key: "showStartAt", header: "開始時刻", render: (s) => <span className="font-medium text-white">{s.startAt}</span> },
    { key: "movieTitle", header: "作品名", render: (s) => getAdminMovie(s.movieId)?.movieTitle ?? "-" },
    { key: "screenName", header: "スクリーン", render: (s) => getAdminScreen(s.screenId)?.screenName ?? "-" },
    {
      key: "seatSummary",
      header: "販売数／座席数",
      render: (s) => {
        const { sold, total } = getSeatSummary(s.showId);
        return `${sold} / ${total}`;
      },
    },
    { key: "showStatus", header: "上映状態", render: (s) => <AdminStatusBadge status={s.showStatus} /> },
  ];

  const today = todayStr();
  const upcomingMovies = adminMovies
    .filter((m) => m.releaseDate > today && m.releaseStatus !== "非公開")
    .sort((a, b) => a.releaseDate.localeCompare(b.releaseDate));

  const data = state.status === "ok" ? state.data : null;
  const stats = [
    { key: "showCount", label: "上映回数", value: data ? `${data.showCount}` : "-", unit: "回" },
    { key: "soldSeatCount", label: "販売席数", value: data ? data.soldSeatCount.toLocaleString() : "-", unit: "席" },
    { key: "admittedCount", label: "入場者数", value: data ? data.admittedCount.toLocaleString() : "-", unit: "人" },
    { key: "grossSales", label: "興行収入", value: data ? `¥${data.grossSales.toLocaleString()}` : "-", unit: "" },
  ];

  // 上映回の準備状況（状態ごとの件数）
  const statusCounts = data
    ? (["準備中", "上映前", "上映中", "上映終了"] as const).map((st) => ({ st, count: data.shows.filter((s) => s.showStatus === st).length }))
    : [];

  return (
    <>
      <AdminPageHeader
        title="ダッシュボード"
        screenNo={1}
        description="対象日の上映・販売状況と、公開予定作品の準備状況を確認します。"
        actions={
          <>
            <AdminButton href="/admin/movies">映画管理</AdminButton>
            <AdminButton href="/admin/schedules">上映スケジュール</AdminButton>
            <AdminButton href="/admin/screens">スクリーン管理</AdminButton>
          </>
        }
      />

      {/* 対象日 */}
      <div className="admin-panel mb-5 flex flex-col gap-3 sm:flex-row sm:items-end">
        <AdminField label="対象日" htmlFor="targetDate" required error={dateError} className="sm:w-64">
          <input
            id="targetDate"
            name="targetDate"
            type="date"
            value={targetDate}
            onChange={(e) => setTargetDate(e.target.value)}
            className={inputClass(dateError)}
          />
        </AdminField>
        <AdminButton variant="primary" onClick={handleChangeDate} className={dateError ? "sm:mb-6" : ""}>
          対象日変更（再集計）
        </AdminButton>
        {state.status === "ok" && (
          <p className={`text-[13px] text-gray-500 sm:ml-auto ${dateError ? "sm:mb-6" : "sm:mb-2"}`}>
            集計対象：{formatDateJa(appliedDate)}
          </p>
        )}
      </div>

      {state.status === "error" && (
        <AdminNotice tone="error" className="mb-5">
          {ADMIN_MESSAGES.loadError}
        </AdminNotice>
      )}

      {/* 集計カード */}
      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        {stats.map((s) => (
          <div key={s.key} className="admin-panel" data-name={s.key}>
            <p className="mb-2 text-[13px] tracking-[0.08em] text-gray-400">{s.label}</p>
            <p className="admin-stat-value">
              {state.status === "loading" ? <span className="animate-pulse text-gray-600">…</span> : s.value}
              {s.unit && state.status === "ok" && <span className="ml-1 text-[14px] font-normal text-gray-400">{s.unit}</span>}
            </p>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        {/* 上映回一覧 */}
        <section>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-[17px] font-bold text-white">{appliedDate === today ? "本日の上映回" : "対象日の上映回"}</h2>
            <div className="flex items-center gap-2">
              {statusCounts.map(({ st, count }) => (
                <span key={st} className="text-[12px] text-gray-400">
                  <AdminStatusBadge status={st} /> {count}
                </span>
              ))}
            </div>
          </div>
          {state.status === "loading" && <div className="text-sm text-gray-400 animate-pulse">読み込み中...</div>}
          {state.status === "error" && <div className="admin-table-wrap py-8 text-center text-[13px] text-gray-500">取得に失敗したため表示できません。</div>}
          {data && (
            <>
              <AdminDataTable
                columns={columns}
                rows={data.shows}
                rowKey={(s) => s.showId}
                selectable
                selectedKey={selectedShowId}
                onSelect={(id) => {
                  setSelectedShowId(id);
                  setSelectError("");
                }}
                emptyMessage="対象日の上映回は 0件 です。"
              />
              <div className="mt-3 flex items-center justify-end gap-3">
                {selectError && <span className="admin-field-error mt-0">{selectError}</span>}
                <AdminButton variant="primary" onClick={handleOpenSeats}>
                  座席・予約状況
                </AdminButton>
              </div>
            </>
          )}
        </section>

        {/* 公開予定作品 */}
        <section>
          <h2 className="mb-3 text-[17px] font-bold text-white">公開予定作品</h2>
          <div className="admin-panel space-y-3 p-4" data-name="upcomingMovies">
            {upcomingMovies.length === 0 ? (
              <p className="text-[13px] text-gray-500">公開予定の作品は 0件 です。</p>
            ) : (
              upcomingMovies.map((m) => (
                <div key={m.movieId} className="flex items-center justify-between gap-3 border-b border-[#1f1f1f] pb-3 last:border-0 last:pb-0">
                  <div className="min-w-0">
                    <p className="truncate text-[14px] text-white">{m.movieTitle}</p>
                    <p className="text-[12px] text-gray-500">
                      公開日 {formatDateJa(m.releaseDate)}／上映回 {countShowsOfMovie(m.movieId)}回
                    </p>
                  </div>
                  <AdminStatusBadge status={getPreparationStatus(m)} />
                </div>
              ))
            )}
            <div className="pt-1 text-right">
              <AdminButton href="/admin/upcoming" size="sm">
                上映予定作品へ
              </AdminButton>
            </div>
          </div>
        </section>
      </div>
    </>
  );
}
