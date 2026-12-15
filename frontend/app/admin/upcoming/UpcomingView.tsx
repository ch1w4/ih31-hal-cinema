// 上映予定作品（設計書 No.5）画面本体
// 公開前の作品について、作品情報の登録状況と上映回の準備状況を一覧で確認する
// 作品情報が不足している作品は不足項目を表示し、「上映回追加」ボタンを無効化する

"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import AdminPageHeader from "@/components/admin/AdminPageHeader";
import AdminSearchPanel from "@/components/admin/AdminSearchPanel";
import AdminField, { inputClass } from "@/components/admin/AdminField";
import AdminDataTable, { type AdminColumn } from "@/components/admin/AdminDataTable";
import AdminButton from "@/components/admin/AdminButton";
import AdminStatusBadge from "@/components/admin/AdminStatusBadge";
import { AdminDialog } from "@/components/admin/AdminDialog";
import { ADMIN_MESSAGES } from "@/lib/adminMessages";
import {
  adminMovies,
  countShowsOfMovie,
  getAdminMovie,
  getMissingProfileItems,
  getPreparationStatus,
  getShowPreparation,
  PREPARATION_STATUS_OPTIONS,
  todayStr,
  type AdminMovie,
} from "@/lib/adminMockData";
import { MovieDetail } from "../movies/MovieListView";

type Conditions = { releaseDateFrom: string; releaseDateTo: string; movieName: string; preparationStatus: string };
const EMPTY: Conditions = { releaseDateFrom: "", releaseDateTo: "", movieName: "", preparationStatus: "" };

function filterUpcoming(c: Conditions): AdminMovie[] {
  const today = todayStr();
  const name = c.movieName.trim();
  return adminMovies
    .filter((m) => m.releaseDate > today && m.releaseStatus !== "公開終了")
    .filter((m) => !name || m.movieTitle.includes(name) || m.movieTitleKana.includes(name))
    .filter((m) => !c.releaseDateFrom || m.releaseDate >= c.releaseDateFrom)
    .filter((m) => !c.releaseDateTo || m.releaseDate <= c.releaseDateTo)
    .filter((m) => !c.preparationStatus || getPreparationStatus(m) === c.preparationStatus)
    .sort((a, b) => a.releaseDate.localeCompare(b.releaseDate));
}

export default function UpcomingView() {
  const router = useRouter();
  const [form, setForm] = useState<Conditions>(EMPTY);
  const [applied, setApplied] = useState<Conditions>(EMPTY);
  const [searchError, setSearchError] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectError, setSelectError] = useState("");
  const [detailOpen, setDetailOpen] = useState(false);

  const rows = useMemo(() => filterUpcoming(applied), [applied]);
  const selected = selectedId ? getAdminMovie(selectedId) : undefined;
  const selectedMissing = selected ? getMissingProfileItems(selected) : [];

  const set = (key: keyof Conditions) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [key]: e.target.value }));

  const handleSearch = () => {
    if (form.releaseDateFrom && form.releaseDateTo && form.releaseDateFrom > form.releaseDateTo) {
      setSearchError(ADMIN_MESSAGES.dateRange("公開日（開始）", "公開日（終了）"));
      return;
    }
    setSearchError("");
    setApplied(form);
    setSelectedId(null);
  };

  const requireSelection = (action: (id: string) => void) => {
    if (!selectedId) return setSelectError(ADMIN_MESSAGES.selectRow("作品"));
    setSelectError("");
    action(selectedId);
  };

  const columns: AdminColumn<AdminMovie>[] = [
    { key: "movieTitle", header: "作品名", render: (m) => <span className="font-medium text-white">{m.movieTitle}</span> },
    { key: "releaseDate", header: "公開日", render: (m) => m.releaseDate.replace(/-/g, "/") },
    { key: "releaseEndDate", header: "公開終了日", render: (m) => m.releaseEndDate.replace(/-/g, "/") },
    { key: "format", header: "上映形式", render: (m) => m.formats.join(" / ") },
    { key: "showCount", header: "上映回数", render: (m) => `${countShowsOfMovie(m.movieId)}回` },
    {
      key: "profileStatus",
      header: "作品情報",
      render: (m) => {
        const missing = getMissingProfileItems(m);
        return missing.length === 0 ? (
          <AdminStatusBadge status="登録済" />
        ) : (
          <div className="space-y-1">
            <AdminStatusBadge status="不足あり" />
            <p className="text-[11px] text-[#f87171]">{missing.join("・")}</p>
          </div>
        );
      },
    },
    { key: "showStatus", header: "上映回準備", render: (m) => <AdminStatusBadge status={getShowPreparation(countShowsOfMovie(m.movieId))} /> },
    { key: "staffNote", header: "担当メモ", render: (m) => <span className="text-[12px] text-gray-400">{m.staffNote || "-"}</span> },
  ];

  return (
    <>
      <AdminPageHeader title="上映予定作品" screenNo={5} description="公開前の作品の登録状況と上映回の準備状況を確認します。" />

      <AdminSearchPanel onSearch={handleSearch} error={searchError}>
        <AdminField label="作品名" htmlFor="movieName">
          <input id="movieName" name="movieName" value={form.movieName} onChange={set("movieName")} className="admin-input" />
        </AdminField>
        <AdminField label="準備状態" htmlFor="preparationStatus">
          <select id="preparationStatus" name="preparationStatus" value={form.preparationStatus} onChange={set("preparationStatus")} className="admin-input">
            <option value="">すべて</option>
            {PREPARATION_STATUS_OPTIONS.map((o) => (
              <option key={o}>{o}</option>
            ))}
          </select>
        </AdminField>
        <AdminField label="公開日（開始）" htmlFor="releaseDateFrom">
          <input id="releaseDateFrom" name="releaseDateFrom" type="date" value={form.releaseDateFrom} onChange={set("releaseDateFrom")} className={inputClass(searchError)} />
        </AdminField>
        <AdminField label="公開日（終了）" htmlFor="releaseDateTo">
          <input id="releaseDateTo" name="releaseDateTo" type="date" value={form.releaseDateTo} onChange={set("releaseDateTo")} className={inputClass(searchError)} />
        </AdminField>
      </AdminSearchPanel>

      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <p className="text-[13px] text-gray-400">{rows.length}件（公開日順）</p>
        <div className="flex flex-wrap items-center gap-2">
          {selectError && <span className="admin-field-error mt-0">{selectError}</span>}
          <AdminButton onClick={() => requireSelection(() => setDetailOpen(true))}>作品詳細</AdminButton>
          <AdminButton onClick={() => requireSelection((id) => router.push(`/admin/movies/${id}/edit`))}>作品編集</AdminButton>
          <AdminButton
            variant="primary"
            disabled={selectedMissing.length > 0}
            title={selectedMissing.length > 0 ? ADMIN_MESSAGES.profileIncomplete(selectedMissing) : undefined}
            onClick={() => requireSelection((id) => router.push(`/admin/schedules/new?movieId=${id}`))}
          >
            上映回追加
          </AdminButton>
        </div>
      </div>

      {selectedMissing.length > 0 && <p className="admin-field-error mb-3 text-right">{ADMIN_MESSAGES.profileIncomplete(selectedMissing)}（上映回追加はできません）</p>}

      <AdminDataTable
        columns={columns}
        rows={rows}
        rowKey={(m) => m.movieId}
        selectable
        selectedKey={selectedId}
        onSelect={(id) => {
          setSelectedId(id);
          setSelectError("");
        }}
      />

      <AdminDialog
        open={detailOpen && !!selected}
        title="作品詳細"
        onClose={() => setDetailOpen(false)}
        wide
        footer={<AdminButton onClick={() => setDetailOpen(false)}>閉じる</AdminButton>}
      >
        {selected && <MovieDetail movie={selected} />}
      </AdminDialog>
    </>
  );
}
