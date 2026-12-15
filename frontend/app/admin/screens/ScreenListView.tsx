// スクリーン管理（設計書 No.8）画面本体
// スクリーン番号・稼働状態・上映形式で絞り込み、スクリーンの一覧を表示する（GET /api/admin/screens）
// 稼働停止・再開は、影響する上映回数・予約数（GET .../impact）を確認ダイアログで表示してから切り替える（PATCH .../status）

"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import AdminPageHeader from "@/components/admin/AdminPageHeader";
import AdminSearchPanel from "@/components/admin/AdminSearchPanel";
import AdminField from "@/components/admin/AdminField";
import AdminDataTable, { type AdminColumn } from "@/components/admin/AdminDataTable";
import AdminButton from "@/components/admin/AdminButton";
import AdminStatusBadge from "@/components/admin/AdminStatusBadge";
import AdminNotice from "@/components/admin/AdminNotice";
import AdminLoadError from "@/components/admin/AdminLoadError";
import { AdminConfirmDialog } from "@/components/admin/AdminDialog";
import { ADMIN_MESSAGES } from "@/lib/adminMessages";
import { FORMAT_OPTIONS, OPERATION_STATUS_OPTIONS, type OperationStatus } from "@/lib/adminConstants";
import { changeScreenStatus, errorMessage, fetchScreenImpact, fetchScreens, fetchShowings, type AdminScreen } from "@/lib/adminApi";
import { useAdminQuery } from "@/lib/useAdminQuery";
import { todayStr } from "@/lib/adminUtils";

type Conditions = { screenNoSearch: string; operationStatus: string; formatSearch: string };
const EMPTY: Conditions = { screenNoSearch: "", operationStatus: "", formatSearch: "" };

type Impact = { showCount: number; reservationCount: number };

export default function ScreenListView({ saved }: { saved?: string }) {
  const router = useRouter();
  const [form, setForm] = useState<Conditions>(EMPTY);
  const [applied, setApplied] = useState<Conditions>(EMPTY);
  const [searchError, setSearchError] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectError, setSelectError] = useState("");
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [impact, setImpact] = useState<Impact | null>(null);
  const [impactError, setImpactError] = useState("");
  const [changing, setChanging] = useState(false);
  const [actionError, setActionError] = useState("");
  const [notice, setNotice] = useState(saved === "created" ? ADMIN_MESSAGES.created : saved === "updated" ? ADMIN_MESSAGES.updated : "");

  const query = useAdminQuery(`screens:${JSON.stringify(applied)}`, () =>
    fetchScreens({ ...applied, screenNoSearch: applied.screenNoSearch.trim() }),
  );
  const rows = query.data?.items ?? [];

  const selected = rows.find((s) => s.screenId === selectedId);
  const nextStatus: OperationStatus = selected?.operationStatus === "稼働中" ? "停止中" : "稼働中";

  const set = (key: keyof Conditions) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [key]: e.target.value }));

  const handleSearch = () => {
    const no = form.screenNoSearch.trim();
    if (no && !/^\d+$/.test(no)) return setSearchError("スクリーン番号は数字で入力してください。");
    setSearchError("");
    setSelectedId(null);
    if (JSON.stringify(form) === JSON.stringify(applied)) query.reload();
    else setApplied(form);
  };

  const requireSelection = (action: (screen: AdminScreen) => void) => {
    if (!selected) return setSelectError(ADMIN_MESSAGES.selectRow("スクリーン"));
    setSelectError("");
    action(selected);
  };

  // 稼働停止・再開の確認：影響する上映回数・予約数を取得してからダイアログを開く
  const openConfirm = (screen: AdminScreen) => {
    setImpact(null);
    setImpactError("");
    setActionError("");
    setConfirmOpen(true);
    fetchScreenImpact(screen.screenId)
      .then((res) => setImpact({ showCount: res.showCount, reservationCount: res.reservationCount }))
      .catch((e) => setImpactError(errorMessage(e, ADMIN_MESSAGES.loadError)));
  };

  const handleToggle = async () => {
    if (!selected || changing) return;
    setChanging(true);
    setActionError("");
    try {
      // currentStatus：確認時に見ていた状態。他の人が先に変更していたら 409 になり、一覧を取り直す
      await changeScreenStatus(selected.screenId, { operationStatus: nextStatus, currentStatus: selected.operationStatus, reason: "" });
      setConfirmOpen(false);
      setNotice(`${selected.screenName} を「${nextStatus}」にしました。`);
      query.reload();
    } catch (e) {
      setActionError(errorMessage(e, ADMIN_MESSAGES.saveError));
      query.reload();
    } finally {
      setChanging(false);
    }
  };

  // 座席状況：そのスクリーンの直近（本日から1週間）の上映回を開く（無ければ上映回選択から）
  const openSeats = async (screen: AdminScreen) => {
    try {
      const res = await fetchShowings({ showDate: todayStr(), viewMode: "week", screenId: screen.screenId });
      const next = res.items.find((s) => s.showStatus !== "上映終了");
      router.push(next ? `/admin/seats?showId=${next.showId}` : "/admin/seats");
    } catch {
      router.push("/admin/seats");
    }
  };

  const columns: AdminColumn<AdminScreen>[] = [
    { key: "screenNo", header: "No.", render: (s) => <span className="font-medium text-white">{s.screenNo}</span> },
    { key: "screenName", header: "スクリーン名", render: (s) => s.screenName },
    { key: "seatCount", header: "座席数", render: (s) => `${s.seatCount}席` },
    { key: "formats", header: "上映形式", render: (s) => s.formats.join(" / ") },
    { key: "equipment", header: "設備", render: (s) => <span className="text-[12px] text-gray-400">{s.equipment.join("、") || "-"}</span> },
    { key: "operationStatus", header: "稼働状態", render: (s) => <AdminStatusBadge status={s.operationStatus} /> },
    {
      key: "maintenancePeriod",
      header: "点検期間",
      render: (s) => (s.maintenancePeriod ? `${s.maintenancePeriod.from.replace(/-/g, "/")} 〜 ${s.maintenancePeriod.to.replace(/-/g, "/")}` : "-"),
    },
  ];

  return (
    <>
      <AdminPageHeader
        title="スクリーン管理"
        screenNo={8}
        description="スクリーンの稼働状態・設備・座席数を管理します。"
        actions={
          <AdminButton variant="primary" href="/admin/screens/new">
            新規追加
          </AdminButton>
        }
      />

      {notice && (
        <AdminNotice tone="success" className="mb-5" onClose={() => setNotice("")}>
          {notice}
        </AdminNotice>
      )}
      {actionError && !confirmOpen && (
        <AdminNotice tone="error" className="mb-5" onClose={() => setActionError("")}>
          {actionError}
        </AdminNotice>
      )}

      <AdminSearchPanel onSearch={handleSearch} error={searchError}>
        <AdminField label="スクリーン番号" htmlFor="screenNoSearch">
          <input id="screenNoSearch" name="screenNoSearch" inputMode="numeric" value={form.screenNoSearch} onChange={set("screenNoSearch")} className="admin-input" />
        </AdminField>
        <AdminField label="稼働状態" htmlFor="operationStatus">
          <select id="operationStatus" name="operationStatus" value={form.operationStatus} onChange={set("operationStatus")} className="admin-input">
            <option value="">すべて</option>
            {OPERATION_STATUS_OPTIONS.map((o) => (
              <option key={o}>{o}</option>
            ))}
          </select>
        </AdminField>
        <AdminField label="上映形式" htmlFor="formatSearch">
          <select id="formatSearch" name="formatSearch" value={form.formatSearch} onChange={set("formatSearch")} className="admin-input">
            <option value="">すべて</option>
            {FORMAT_OPTIONS.map((o) => (
              <option key={o}>{o}</option>
            ))}
          </select>
        </AdminField>
      </AdminSearchPanel>

      {query.error && <AdminLoadError message={query.error} onReload={query.reload} />}

      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <p className="text-[13px] text-gray-400">
          {query.loading ? <span className="animate-pulse">読み込み中...</span> : query.error ? "-" : `${rows.length}件`}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          {selectError && <span className="admin-field-error mt-0">{selectError}</span>}
          <AdminButton onClick={() => requireSelection(openSeats)}>座席状況</AdminButton>
          <AdminButton variant={selected?.operationStatus === "稼働中" ? "danger" : "secondary"} onClick={() => requireSelection(openConfirm)}>
            {selected && selected.operationStatus !== "稼働中" ? "稼働再開" : "稼働停止"}
          </AdminButton>
          <AdminButton variant="primary" onClick={() => requireSelection((s) => router.push(`/admin/screens/${s.screenId}/edit`))}>
            編集
          </AdminButton>
        </div>
      </div>

      <AdminDataTable
        columns={columns}
        rows={rows}
        rowKey={(s) => s.screenId}
        selectable
        selectedKey={selectedId}
        onSelect={(id) => {
          setSelectedId(id);
          setSelectError("");
        }}
        emptyMessage={query.loading ? "読み込み中..." : query.error ? "取得に失敗したため表示できません。" : ADMIN_MESSAGES.noData}
      />

      <AdminConfirmDialog
        open={confirmOpen && !!selected}
        title={nextStatus === "停止中" ? "稼働停止の確認" : "稼働再開の確認"}
        confirmLabel={changing ? "変更中..." : nextStatus === "停止中" ? "稼働停止する" : "稼働再開する"}
        danger={nextStatus === "停止中"}
        confirmDisabled={changing || (!impact && !impactError)}
        onConfirm={handleToggle}
        onCancel={() => setConfirmOpen(false)}
      >
        {selected && (
          <div className="space-y-3">
            <p>
              {selected.screenName} を「{selected.operationStatus}」から「{nextStatus}」に変更します。
            </p>
            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-md border border-[#2a2a2a] bg-[#0f0f0f] p-3">
                <p className="text-[12px] text-gray-500">影響する上映回（本日以降）</p>
                <p className="text-[20px] font-bold text-[#f5d678]">{impact ? `${impact.showCount}回` : impactError ? "-" : "…"}</p>
              </div>
              <div className="rounded-md border border-[#2a2a2a] bg-[#0f0f0f] p-3">
                <p className="text-[12px] text-gray-500">影響する予約</p>
                <p className="text-[20px] font-bold text-[#f5d678]">{impact ? `${impact.reservationCount}件` : impactError ? "-" : "…"}</p>
              </div>
            </div>
            {impactError && <p className="text-[12px] text-[#f87171]">影響件数を取得できませんでした：{impactError}</p>}
            {nextStatus === "停止中" && impact && impact.reservationCount > 0 && (
              <p className="text-[12px] text-[#f87171]">※ 予約済みのお客様への連絡・払い戻し対応は要件確認です。</p>
            )}
            {actionError && <p className="admin-field-error">{actionError}</p>}
          </div>
        )}
      </AdminConfirmDialog>
    </>
  );
}
