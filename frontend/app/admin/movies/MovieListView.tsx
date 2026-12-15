// 映画一覧（設計書 No.2）画面本体
// 作品名・公開状態・公開日範囲・上映状態で絞り込み、公開日順に一覧表示する
// 作品を選択して「詳細」「編集」を行う。削除ボタンは置かず、公開状態の変更で管理する

"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import AdminPageHeader from "@/components/admin/AdminPageHeader";
import AdminSearchPanel from "@/components/admin/AdminSearchPanel";
import AdminField, { inputClass } from "@/components/admin/AdminField";
import AdminDataTable, { type AdminColumn } from "@/components/admin/AdminDataTable";
import AdminButton from "@/components/admin/AdminButton";
import AdminStatusBadge from "@/components/admin/AdminStatusBadge";
import AdminNotice from "@/components/admin/AdminNotice";
import { AdminDialog } from "@/components/admin/AdminDialog";
import AdminLoadError from "@/components/admin/AdminLoadError";
import { ADMIN_MESSAGES } from "@/lib/adminMessages";
import { RELEASE_STATUS_OPTIONS, SHOWING_STATUS_OPTIONS } from "@/lib/adminConstants";
import { fetchMovies, type AdminMovie } from "@/lib/adminApi";
import { useAdminQuery } from "@/lib/useAdminQuery";
import { slashDate } from "@/lib/adminUtils";

type Conditions = {
  movieName: string;
  releaseStatus: string;
  releaseDateFrom: string;
  releaseDateTo: string;
  showingStatus: string;
};

const EMPTY_CONDITIONS: Conditions = { movieName: "", releaseStatus: "", releaseDateFrom: "", releaseDateTo: "", showingStatus: "" };
export default function MovieListView({ saved }: { saved?: string }) {
  const router = useRouter();
  const [form, setForm] = useState<Conditions>(EMPTY_CONDITIONS);
  const [applied, setApplied] = useState<Conditions>(EMPTY_CONDITIONS);
  const [searchError, setSearchError] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectError, setSelectError] = useState("");
  const [detailOpen, setDetailOpen] = useState(false);
  const [notice, setNotice] = useState(saved === "created" ? ADMIN_MESSAGES.created : saved === "updated" ? ADMIN_MESSAGES.updated : "");

  // 検索条件は API に渡して絞り込む（公開日順で返ってくる）
  const query = useAdminQuery(`movies:${JSON.stringify(applied)}`, () =>
    fetchMovies({ ...applied, movieName: applied.movieName.trim() }),
  );
  const rows = query.data?.items ?? [];
  const selected = selectedId ? rows.find((m) => m.movieId === selectedId) : undefined;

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

  const handleClear = () => {
    setForm(EMPTY_CONDITIONS);
    setApplied(EMPTY_CONDITIONS);
    setSearchError("");
    setSelectedId(null);
  };

  // 詳細・編集は作品の選択が必須
  const requireSelection = (action: (id: string) => void) => {
    if (!selectedId) return setSelectError(ADMIN_MESSAGES.selectRow("作品"));
    setSelectError("");
    action(selectedId);
  };

  const columns: AdminColumn<AdminMovie>[] = [
    { key: "movieId", header: "作品ID", render: (m) => <span className="text-gray-400">{m.movieId}</span> },
    { key: "movieTitle", header: "作品名", render: (m) => <span className="font-medium text-white">{m.movieTitle}</span> },
    { key: "releaseDate", header: "公開日", render: (m) => slashDate(m.releaseDate) },
    { key: "runtimeMinutes", header: "上映時間", render: (m) => `${m.runtimeMinutes}分` },
    { key: "rating", header: "レーティング", render: (m) => (m.rating ? <AdminStatusBadge status={m.rating} tone="gold" /> : "-") },
    { key: "releaseStatus", header: "公開状態", render: (m) => <AdminStatusBadge status={m.releaseStatus} /> },
    { key: "showingStatus", header: "上映状態", render: (m) => <AdminStatusBadge status={m.showingStatus} /> },
    { key: "updatedAt", header: "更新日時", render: (m) => <span className="text-gray-400">{m.updatedAt ? m.updatedAt.replace(/-/g, "/") : "-"}</span> },
  ];

  return (
    <>
      <AdminPageHeader
        title="映画一覧"
        screenNo={2}
        description="登録済みの作品を検索・確認します。"
        actions={
          <AdminButton variant="primary" href="/admin/movies/new">
            新規登録
          </AdminButton>
        }
      />

      {notice && (
        <AdminNotice tone="success" className="mb-5" onClose={() => setNotice("")}>
          {notice}
        </AdminNotice>
      )}

      <AdminSearchPanel onSearch={handleSearch} onClear={handleClear} error={searchError}>
        <AdminField label="作品名" htmlFor="movieName">
          <input id="movieName" name="movieName" value={form.movieName} onChange={set("movieName")} placeholder="作品名・カナで検索" className="admin-input" />
        </AdminField>
        <AdminField label="公開状態" htmlFor="releaseStatus">
          <select id="releaseStatus" name="releaseStatus" value={form.releaseStatus} onChange={set("releaseStatus")} className="admin-input">
            <option value="">すべて</option>
            {RELEASE_STATUS_OPTIONS.map((o) => (
              <option key={o}>{o}</option>
            ))}
          </select>
        </AdminField>
        <AdminField label="上映状態" htmlFor="showingStatus">
          <select id="showingStatus" name="showingStatus" value={form.showingStatus} onChange={set("showingStatus")} className="admin-input">
            <option value="">すべて</option>
            {SHOWING_STATUS_OPTIONS.map((o) => (
              <option key={o}>{o}</option>
            ))}
          </select>
        </AdminField>
        <div className="grid grid-cols-2 gap-2">
          <AdminField label="公開日（開始）" htmlFor="releaseDateFrom">
            <input id="releaseDateFrom" name="releaseDateFrom" type="date" value={form.releaseDateFrom} onChange={set("releaseDateFrom")} className={inputClass(searchError)} />
          </AdminField>
          <AdminField label="公開日（終了）" htmlFor="releaseDateTo">
            <input id="releaseDateTo" name="releaseDateTo" type="date" value={form.releaseDateTo} onChange={set("releaseDateTo")} className={inputClass(searchError)} />
          </AdminField>
        </div>
      </AdminSearchPanel>

      {query.error && <AdminLoadError message={query.error} onReload={query.reload} />}

      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <p className="text-[13px] text-gray-400">
          {query.loading ? <span className="animate-pulse">読み込み中...</span> : query.error ? "-" : `${rows.length}件（公開日順）`}
        </p>
        <div className="flex items-center gap-2">
          {selectError && <span className="admin-field-error mt-0">{selectError}</span>}
          <AdminButton onClick={() => requireSelection(() => setDetailOpen(true))}>詳細</AdminButton>
          <AdminButton variant="primary" onClick={() => requireSelection((id) => router.push(`/admin/movies/${id}/edit`))}>
            編集
          </AdminButton>
        </div>
      </div>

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
        emptyMessage={query.loading ? "読み込み中..." : query.error ? "取得に失敗したため表示できません。" : ADMIN_MESSAGES.noData}
      />

      <p className="mt-3 text-[12px] text-gray-500">※ {ADMIN_MESSAGES.movieHasShows}</p>

      {/* 作品詳細モーダル */}
      <AdminDialog
        open={detailOpen && !!selected}
        title="作品詳細"
        onClose={() => setDetailOpen(false)}
        wide
        footer={
          <>
            <AdminButton onClick={() => setDetailOpen(false)}>閉じる</AdminButton>
            {selected && (
              <AdminButton variant="primary" href={`/admin/movies/${selected.movieId}/edit`}>
                編集
              </AdminButton>
            )}
          </>
        }
      >
        {selected && <MovieDetail movie={selected} />}
      </AdminDialog>
    </>
  );
}

/** 作品詳細の表示（上映予定作品画面からも使う） */
export function MovieDetail({ movie }: { movie: AdminMovie }) {
  const showCount = movie.showCount;
  const items: [string, string][] = [
    ["作品ID", movie.movieId],
    ["作品名カナ", movie.movieTitleKana || "-"],
    ["公開日", `${slashDate(movie.releaseDate)} 〜 ${slashDate(movie.releaseEndDate)}`],
    ["上映時間", `${movie.runtimeMinutes}分`],
    ["レーティング", movie.rating || "-"],
    ["ジャンル", movie.genres.length > 0 ? movie.genres.join("、") : "-"],
    ["上映形式", movie.formats.length > 0 ? movie.formats.join(" / ") : "-"],
    ["監督", movie.director || "-"],
    ["キャスト", movie.cast ? movie.cast.split("\n").join("、") : "-"],
    ["配給", movie.distributor || "-"],
    ["公開状態", movie.releaseStatus],
    ["上映回数", `${showCount}回`],
    ["更新日時", movie.updatedAt ? movie.updatedAt.replace(/-/g, "/") : "-"],
  ];
  return (
    <div className="flex flex-col gap-5 sm:flex-row">
      <div className="w-full flex-shrink-0 sm:w-40">
        {movie.posterImage ? (
          <img src={movie.posterImage} alt={movie.movieTitle} className="w-full border-2 border-[#2a2a2a] object-cover" style={{ aspectRatio: "3 / 4.1" }} />
        ) : (
          <div className="flex w-full items-center justify-center border-2 border-dashed border-[#3a3a3a] text-[12px] text-gray-500" style={{ aspectRatio: "3 / 4.1" }}>
            画像未登録
          </div>
        )}
      </div>
      <div className="min-w-0 flex-1">
        <h3 className="mb-3 text-[18px] font-bold text-white">{movie.movieTitle}</h3>
        <dl className="grid grid-cols-[96px_1fr] gap-x-3 gap-y-1.5 text-[13px]">
          {items.map(([k, v]) => (
            <div key={k} className="contents">
              <dt className="text-gray-500">{k}</dt>
              <dd className="text-gray-200">{v}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-3 text-[13px] leading-relaxed text-gray-300">{movie.synopsis || "あらすじ未登録"}</p>
        {showCount > 0 && <p className="mt-3 text-[12px] text-[#f87171]">※ {ADMIN_MESSAGES.movieHasShows}</p>}
      </div>
    </div>
  );
}
