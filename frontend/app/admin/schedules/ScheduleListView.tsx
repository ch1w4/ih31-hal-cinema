// 上映スケジュール（設計書 No.6）画面本体
// 上映日（日／週）・スクリーン・作品名・上映状態で絞り込み、日付・スクリーン別に開始時刻順で表示する
// 上映回を選択して「座席状況」「上映回変更」へ進む。上映回追加には表示中の上映日を引き継ぐ

"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import AdminPageHeader from "@/components/admin/AdminPageHeader";
import AdminSearchPanel from "@/components/admin/AdminSearchPanel";
import AdminField, { inputClass } from "@/components/admin/AdminField";
import AdminDataTable, { type AdminColumn } from "@/components/admin/AdminDataTable";
import AdminButton from "@/components/admin/AdminButton";
import AdminStatusBadge from "@/components/admin/AdminStatusBadge";
import AdminNotice from "@/components/admin/AdminNotice";
import { ADMIN_MESSAGES } from "@/lib/adminMessages";
import {
  addDays,
  adminScreens,
  adminShows,
  formatDateJa,
  getAdminMovie,
  getAdminScreen,
  getSeatSummary,
  isValidDate,
  SHOW_STATUS_OPTIONS,
  todayStr,
  type AdminShow,
} from "@/lib/adminMockData";

type ViewMode = "day" | "week";
type Conditions = { showDate: string; viewMode: ViewMode; screenId: string; movieName: string; showStatus: string };

function filterShows(c: Conditions): AdminShow[] {
  const endDate = c.viewMode === "week" ? addDays(c.showDate, 6) : c.showDate;
  const name = c.movieName.trim();
  return adminShows
    .filter((s) => s.showDate >= c.showDate && s.showDate <= endDate)
    .filter((s) => !c.screenId || s.screenId === c.screenId)
    .filter((s) => !c.showStatus || s.showStatus === c.showStatus)
    .filter((s) => {
      if (!name) return true;
      const m = getAdminMovie(s.movieId);
      return !!m && (m.movieTitle.includes(name) || m.movieTitleKana.includes(name));
    })
    .sort((a, b) => a.showDate.localeCompare(b.showDate) || a.screenId.localeCompare(b.screenId) || a.startAt.localeCompare(b.startAt));
}

export default function ScheduleListView({ initialDate, saved }: { initialDate?: string; saved?: string }) {
  const router = useRouter();
  const startDate = initialDate && isValidDate(initialDate) ? initialDate : todayStr();
  const initial: Conditions = { showDate: startDate, viewMode: "day", screenId: "", movieName: "", showStatus: "" };

  const [form, setForm] = useState<Conditions>(initial);
  const [applied, setApplied] = useState<Conditions>(initial);
  const [dateError, setDateError] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectError, setSelectError] = useState("");
  const [notice, setNotice] = useState(saved === "created" ? ADMIN_MESSAGES.created : saved === "updated" ? ADMIN_MESSAGES.updated : "");

  const rows = useMemo(() => filterShows(applied), [applied]);
  // 日付ごとにまとめる
  const groups = useMemo(() => {
    const map = new Map<string, AdminShow[]>();
    rows.forEach((s) => map.set(s.showDate, [...(map.get(s.showDate) ?? []), s]));
    return [...map.entries()];
  }, [rows]);

  const apply = (next: Conditions) => {
    if (!next.showDate) return setDateError(ADMIN_MESSAGES.required("上映日"));
    if (!isValidDate(next.showDate)) return setDateError(ADMIN_MESSAGES.invalidDate("上映日"));
    setDateError("");
    setForm(next);
    setApplied(next);
    setSelectedId(null);
  };

  // 前日・翌日（週表示のときは1週間ずつ移動）
  const shiftDate = (dir: -1 | 1) => {
    const base = isValidDate(form.showDate) ? form.showDate : applied.showDate;
    apply({ ...form, showDate: addDays(base, dir * (form.viewMode === "week" ? 7 : 1)) });
  };

  const requireSelection = (action: (id: string) => void) => {
    if (!selectedId) return setSelectError(ADMIN_MESSAGES.selectRow("上映回"));
    setSelectError("");
    action(selectedId);
  };

  const set = (key: keyof Conditions) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [key]: e.target.value }));

  const columns: AdminColumn<AdminShow>[] = [
    { key: "showId", header: "上映回ID", render: (s) => <span className="text-[12px] text-gray-400">{s.showId}</span> },
    { key: "screenName", header: "スクリーン", render: (s) => getAdminScreen(s.screenId)?.screenName ?? "-" },
    { key: "startAt", header: "開始", render: (s) => <span className="font-medium text-white">{s.startAt}</span> },
    { key: "endAt", header: "終了", render: (s) => s.endAt },
    { key: "movieTitle", header: "作品名", render: (s) => getAdminMovie(s.movieId)?.movieTitle ?? "-" },
    { key: "format", header: "形式", render: (s) => s.format },
    {
      key: "seatSummary",
      header: "販売数／座席数",
      render: (s) => {
        const { sold, total } = getSeatSummary(s.showId);
        return `${sold} / ${total}`;
      },
    },
    { key: "salesStatus", header: "販売状態", render: (s) => <AdminStatusBadge status={s.salesStatus} /> },
    { key: "showStatus", header: "上映状態", render: (s) => <AdminStatusBadge status={s.showStatus} /> },
  ];

  return (
    <>
      <AdminPageHeader
        title="上映スケジュール"
        screenNo={6}
        description="上映回を日付・スクリーン別に確認します。"
        actions={
          <AdminButton variant="primary" href={`/admin/schedules/new?date=${applied.showDate}`}>
            上映回追加
          </AdminButton>
        }
      />

      {notice && (
        <AdminNotice tone="success" className="mb-5" onClose={() => setNotice("")}>
          {notice}
        </AdminNotice>
      )}

      <AdminSearchPanel
        onSearch={() => apply(form)}
        error={dateError}
        extraActions={
          <>
            <AdminButton onClick={() => shiftDate(-1)}>{form.viewMode === "week" ? "前週" : "前日"}</AdminButton>
            <AdminButton onClick={() => shiftDate(1)}>{form.viewMode === "week" ? "翌週" : "翌日"}</AdminButton>
          </>
        }
      >
        <AdminField label="上映日" htmlFor="showDate" required>
          <input id="showDate" name="showDate" type="date" value={form.showDate} onChange={set("showDate")} className={inputClass(dateError)} />
        </AdminField>
        <div>
          <span className="admin-label">表示単位</span>
          <div className="flex gap-2" role="radiogroup" aria-label="表示単位">
            {(["day", "week"] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                role="radio"
                aria-checked={form.viewMode === mode}
                name="viewMode"
                onClick={() => apply({ ...form, viewMode: mode })}
                className={`admin-chip ${form.viewMode === mode ? "admin-chip-active" : ""}`}
              >
                {mode === "day" ? "日" : "週"}
              </button>
            ))}
          </div>
        </div>
        <AdminField label="スクリーン" htmlFor="screenId">
          <select id="screenId" name="screenId" value={form.screenId} onChange={set("screenId")} className="admin-input">
            <option value="">すべて</option>
            {adminScreens.map((s) => (
              <option key={s.screenId} value={s.screenId}>
                {s.screenName}
              </option>
            ))}
          </select>
        </AdminField>
        <div className="grid grid-cols-2 gap-2">
          <AdminField label="作品名" htmlFor="movieName">
            <input id="movieName" name="movieName" value={form.movieName} onChange={set("movieName")} className="admin-input" />
          </AdminField>
          <AdminField label="上映状態" htmlFor="showStatus">
            <select id="showStatus" name="showStatus" value={form.showStatus} onChange={set("showStatus")} className="admin-input">
              <option value="">すべて</option>
              {SHOW_STATUS_OPTIONS.map((o) => (
                <option key={o}>{o}</option>
              ))}
            </select>
          </AdminField>
        </div>
      </AdminSearchPanel>

      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <p className="text-[13px] text-gray-400">
          {formatDateJa(applied.showDate)}
          {applied.viewMode === "week" && ` 〜 ${formatDateJa(addDays(applied.showDate, 6))}`}　{rows.length}件
        </p>
        <div className="flex flex-wrap items-center gap-2">
          {selectError && <span className="admin-field-error mt-0">{selectError}</span>}
          <AdminButton onClick={() => requireSelection((id) => router.push(`/admin/seats?showId=${id}`))}>座席状況</AdminButton>
          <AdminButton variant="primary" onClick={() => requireSelection((id) => router.push(`/admin/schedules/${id}/edit`))}>
            上映回変更
          </AdminButton>
        </div>
      </div>

      {groups.length === 0 ? (
        <AdminDataTable columns={columns} rows={[]} rowKey={(s) => s.showId} selectable />
      ) : (
        <div className="space-y-6">
          {groups.map(([date, shows]) => (
            <section key={date}>
              {applied.viewMode === "week" && <h2 className="mb-2 text-[15px] font-bold text-[#f5d678]">{formatDateJa(date)}</h2>}
              <AdminDataTable
                columns={columns}
                rows={shows}
                rowKey={(s) => s.showId}
                selectable
                selectedKey={selectedId}
                onSelect={(id) => {
                  setSelectedId(id);
                  setSelectError("");
                }}
              />
            </section>
          ))}
        </div>
      )}
    </>
  );
}
