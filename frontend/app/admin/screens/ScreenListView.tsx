// スクリーン管理（設計書 No.8）画面本体
// スクリーン番号・稼働状態・上映形式で絞り込み、スクリーンの一覧を表示する
// 稼働停止・再開は、影響する上映回数・予約数を確認ダイアログで表示してから切り替える（モックのため画面上の状態のみ変更）

"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import AdminPageHeader from "@/components/admin/AdminPageHeader";
import AdminSearchPanel from "@/components/admin/AdminSearchPanel";
import AdminField from "@/components/admin/AdminField";
import AdminDataTable, { type AdminColumn } from "@/components/admin/AdminDataTable";
import AdminButton from "@/components/admin/AdminButton";
import AdminStatusBadge from "@/components/admin/AdminStatusBadge";
import AdminNotice from "@/components/admin/AdminNotice";
import { AdminConfirmDialog } from "@/components/admin/AdminDialog";
import { ADMIN_MESSAGES } from "@/lib/adminMessages";
import {
  adminScreens,
  adminShows,
  countSeats,
  FORMAT_OPTIONS,
  getScreenImpact,
  OPERATION_STATUS_OPTIONS,
  todayStr,
  type AdminScreen,
  type OperationStatus,
} from "@/lib/adminMockData";

type Conditions = { screenNoSearch: string; operationStatus: string; formatSearch: string };
const EMPTY: Conditions = { screenNoSearch: "", operationStatus: "", formatSearch: "" };

export default function ScreenListView({ saved }: { saved?: string }) {
  const router = useRouter();
  // 稼働状態の切替を画面上で反映するため、モックデータのコピーを state で持つ
  const [screens, setScreens] = useState<AdminScreen[]>(adminScreens);
  const [form, setForm] = useState<Conditions>(EMPTY);
  const [applied, setApplied] = useState<Conditions>(EMPTY);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectError, setSelectError] = useState("");
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [notice, setNotice] = useState(saved === "created" ? ADMIN_MESSAGES.created : saved === "updated" ? ADMIN_MESSAGES.updated : "");

  const rows = useMemo(
    () =>
      screens
        .filter((s) => !applied.screenNoSearch.trim() || String(s.screenNo).includes(applied.screenNoSearch.trim()))
        .filter((s) => !applied.operationStatus || s.operationStatus === applied.operationStatus)
        .filter((s) => !applied.formatSearch || s.formats.includes(applied.formatSearch as AdminScreen["formats"][number]))
        .sort((a, b) => a.screenNo - b.screenNo),
    [screens, applied],
  );

  const selected = screens.find((s) => s.screenId === selectedId);
  const impact = selected ? getScreenImpact(selected.screenId) : { showCount: 0, reservationCount: 0 };
  const nextStatus: OperationStatus = selected?.operationStatus === "稼働中" ? "停止中" : "稼働中";

  const set = (key: keyof Conditions) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [key]: e.target.value }));

  const requireSelection = (action: (screen: AdminScreen) => void) => {
    if (!selected) return setSelectError(ADMIN_MESSAGES.selectRow("スクリーン"));
    setSelectError("");
    action(selected);
  };

  const handleToggle = () => {
    if (!selected) return;
    console.log("[admin] スクリーン稼働状態変更", { screenId: selected.screenId, from: selected.operationStatus, to: nextStatus });
    setScreens((list) => list.map((s) => (s.screenId === selected.screenId ? { ...s, operationStatus: nextStatus } : s)));
    setConfirmOpen(false);
    setNotice(`${selected.screenName} を「${nextStatus}」にしました。`);
  };

  // 座席状況：そのスクリーンの直近の上映回を開く（無ければ上映回選択から）
  const openSeats = (screen: AdminScreen) => {
    const today = todayStr();
    const next = adminShows.find((s) => s.screenId === screen.screenId && s.showDate >= today && s.showStatus !== "上映終了");
    router.push(next ? `/admin/seats?showId=${next.showId}` : "/admin/seats");
  };

  const columns: AdminColumn<AdminScreen>[] = [
    { key: "screenNo", header: "No.", render: (s) => <span className="font-medium text-white">{s.screenNo}</span> },
    { key: "screenName", header: "スクリーン名", render: (s) => s.screenName },
    { key: "seatCount", header: "座席数", render: (s) => `${countSeats(s.seatLayout)}席` },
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

      <AdminSearchPanel
        onSearch={() => {
          setApplied(form);
          setSelectedId(null);
        }}
      >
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

      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <p className="text-[13px] text-gray-400">{rows.length}件</p>
        <div className="flex flex-wrap items-center gap-2">
          {selectError && <span className="admin-field-error mt-0">{selectError}</span>}
          <AdminButton onClick={() => requireSelection(openSeats)}>座席状況</AdminButton>
          <AdminButton variant={selected?.operationStatus === "稼働中" ? "danger" : "secondary"} onClick={() => requireSelection(() => setConfirmOpen(true))}>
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
      />

      <AdminConfirmDialog
        open={confirmOpen && !!selected}
        title={nextStatus === "停止中" ? "稼働停止の確認" : "稼働再開の確認"}
        confirmLabel={nextStatus === "停止中" ? "稼働停止する" : "稼働再開する"}
        danger={nextStatus === "停止中"}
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
                <p className="text-[20px] font-bold text-[#f5d678]">{impact.showCount}回</p>
              </div>
              <div className="rounded-md border border-[#2a2a2a] bg-[#0f0f0f] p-3">
                <p className="text-[12px] text-gray-500">影響する予約</p>
                <p className="text-[20px] font-bold text-[#f5d678]">{impact.reservationCount}件</p>
              </div>
            </div>
            {nextStatus === "停止中" && impact.reservationCount > 0 && (
              <p className="text-[12px] text-[#f87171]">※ 予約済みのお客様への連絡・払い戻し対応は要件確認です。</p>
            )}
          </div>
        )}
      </AdminConfirmDialog>
    </>
  );
}
