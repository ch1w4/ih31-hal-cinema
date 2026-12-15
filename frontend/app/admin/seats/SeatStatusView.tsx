// 座席・予約状況（設計書 No.10）画面本体
// 上映回を選んで座席マップ（空席／販売済／予約中／販売停止）を表示し、座席を選ぶと予約の詳細を表示する
// 予約番号・注文番号で予約を検索し、その上映回・座席を表示できる
// 販売停止・解除は理由の入力が必須。権限が無い場合（isPrivileged=false）は予約者名をマスキングし、操作ボタンを無効化する
// ※API 未連携のため、販売停止・解除はこの画面上の状態だけを変更する

"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import AdminPageHeader from "@/components/admin/AdminPageHeader";
import AdminField, { inputClass } from "@/components/admin/AdminField";
import AdminButton from "@/components/admin/AdminButton";
import AdminStatusBadge from "@/components/admin/AdminStatusBadge";
import AdminNotice from "@/components/admin/AdminNotice";
import AdminSeatGrid from "@/components/admin/AdminSeatGrid";
import { ADMIN_MESSAGES } from "@/lib/adminMessages";
import {
  ADMIN_MOCK_USER,
  adminShows,
  findReservation,
  formatDateJa,
  getAdminMovie,
  getAdminScreen,
  getAdminShow,
  getShowSeatData,
  SEAT_STATUS_LABELS,
  SEAT_STATUS_OPTIONS,
  todayStr,
  type AdminReservation,
  type SeatStatus,
} from "@/lib/adminMockData";

/** 予約者名のマスキング（各語の先頭1文字だけ残す） */
function maskName(name: string): string {
  return name
    .split(" ")
    .map((part) => part.slice(0, 1) + "＊".repeat(Math.max(part.length - 1, 1)))
    .join(" ");
}

function timeNow(): string {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}:${String(d.getSeconds()).padStart(2, "0")}`;
}

export default function SeatStatusView({ initialShowId }: { initialShowId?: string }) {
  const router = useRouter();
  const initialShow = initialShowId ? getAdminShow(initialShowId) : undefined;

  // 上映回選択
  const [pickDate, setPickDate] = useState(initialShow?.showDate ?? todayStr());
  const [pickShowId, setPickShowId] = useState(initialShow?.showId ?? "");
  const [showId, setShowId] = useState<string | null>(initialShow?.showId ?? null);
  const [showError, setShowError] = useState(initialShowId && !initialShow ? ADMIN_MESSAGES.notFound("上映回") : "");

  // 座席マップの絞り込み・選択
  const [seatStatusFilter, setSeatStatusFilter] = useState<SeatStatus | "">("");
  const [selectedSeatId, setSelectedSeatId] = useState<string | null>(null);
  const [highlightSeats, setHighlightSeats] = useState<string[]>([]);

  // 予約検索
  const [reservationNo, setReservationNo] = useState("");
  const [orderNo, setOrderNo] = useState("");
  const [searchError, setSearchError] = useState("");

  // 販売停止・解除（上映回ごとの変更分を保持）
  const [overrides, setOverrides] = useState<Record<string, Record<string, SeatStatus>>>({});
  const [operationReason, setOperationReason] = useState("");
  const [operationError, setOperationError] = useState("");
  const [notice, setNotice] = useState("");
  const [loadedAt, setLoadedAt] = useState(timeNow());

  // 権限のモック切替（初期値は lib/adminMockData.ts の ADMIN_MOCK_USER.isPrivileged）
  const [isPrivileged, setIsPrivileged] = useState(ADMIN_MOCK_USER.isPrivileged);

  const showsOfDay = useMemo(
    () => adminShows.filter((s) => s.showDate === pickDate).sort((a, b) => a.startAt.localeCompare(b.startAt) || a.screenId.localeCompare(b.screenId)),
    [pickDate],
  );

  const show = showId ? getAdminShow(showId) : undefined;
  const screen = show ? getAdminScreen(show.screenId) : undefined;
  const movie = show ? getAdminMovie(show.movieId) : undefined;
  const baseData = show ? getShowSeatData(show.showId) : null;
  const seatStatus: Record<string, SeatStatus> = useMemo(
    () => (baseData && showId ? { ...baseData.seatStatus, ...(overrides[showId] ?? {}) } : {}),
    [baseData, showId, overrides],
  );
  const reservationBySeat = useMemo(() => {
    const map = new Map<string, AdminReservation>();
    baseData?.reservations.forEach((r) => r.seatIds.forEach((id) => map.set(id, r)));
    return map;
  }, [baseData]);

  const counts = SEAT_STATUS_OPTIONS.map((st) => ({ st, count: Object.values(seatStatus).filter((v) => v === st).length }));
  const selectedStatus = selectedSeatId ? seatStatus[selectedSeatId] : undefined;
  const selectedReservation = selectedSeatId ? reservationBySeat.get(selectedSeatId) : undefined;

  // 上映回を切り替える（URL も ?showId= に合わせる）
  const openShow = (id: string, keepHighlight: string[] = []) => {
    setShowId(id);
    setSelectedSeatId(keepHighlight[0] ?? null);
    setHighlightSeats(keepHighlight);
    setOperationReason("");
    setOperationError("");
    setNotice("");
    setLoadedAt(timeNow());
    const s = getAdminShow(id);
    if (s) {
      setPickDate(s.showDate);
      setPickShowId(s.showId);
    }
    router.replace(`/admin/seats?showId=${id}`, { scroll: false });
  };

  // 上映回選択ボタン
  const handlePickShow = () => {
    if (!pickShowId) return setShowError(ADMIN_MESSAGES.requiredSelect("上映回"));
    setShowError("");
    openShow(pickShowId);
  };

  // 予約検索（予約番号・注文番号）
  const handleSearchReservation = () => {
    if (!reservationNo.trim() && !orderNo.trim()) return setSearchError("予約番号または注文番号を入力してください。");
    const found = findReservation({ reservationNo, orderNo });
    if (!found) return setSearchError(ADMIN_MESSAGES.reservationNotFound);
    setSearchError("");
    setShowError("");
    openShow(found.showId, found.seatIds);
  };

  // 再読込（モックのため表示時刻の更新のみ。販売停止・解除の変更は保持する）
  const handleReload = () => {
    setLoadedAt(timeNow());
    setNotice("最新の座席状況を読み込みました。");
  };

  // 販売停止・解除
  const handleOperation = (to: SeatStatus) => {
    if (!showId || !selectedSeatId) return;
    if (!isPrivileged) return setOperationError(ADMIN_MESSAGES.noPermission);
    if (to === "stopped" && selectedStatus !== "empty") return setOperationError(ADMIN_MESSAGES.seatNotStoppable);
    if (to === "empty" && selectedStatus !== "stopped") return setOperationError(ADMIN_MESSAGES.seatNotResumable);
    if (!operationReason.trim()) return setOperationError(ADMIN_MESSAGES.operationReasonRequired);

    console.log("[admin] 座席状態変更", { showId, seatNo: selectedSeatId, from: selectedStatus, to, operationReason });
    setOverrides((prev) => ({ ...prev, [showId]: { ...(prev[showId] ?? {}), [selectedSeatId]: to } }));
    setOperationReason("");
    setOperationError("");
    setNotice(`${selectedSeatId} を${to === "stopped" ? "販売停止" : "販売停止解除"}にしました。`);
  };

  return (
    <>
      <AdminPageHeader
        title="座席・予約状況"
        screenNo={10}
        description="上映回ごとの座席の販売・予約状況を確認し、販売停止・解除を行います。"
        actions={
          <label className={`admin-chip ${isPrivileged ? "admin-chip-active" : ""}`} title="認証未実装のためのモック切替">
            <input type="checkbox" checked={isPrivileged} onChange={(e) => setIsPrivileged(e.target.checked)} className="sr-only" />
            権限（モック）：{isPrivileged ? "予約・座席の変更可" : "閲覧のみ"}
          </label>
        }
      />

      {/* 条件 */}
      <div className="mb-5 grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="admin-panel">
          <h2 className="mb-3 text-[14px] font-bold text-white">上映回選択</h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-[150px_1fr]">
            <AdminField label="上映日" htmlFor="pickDate">
              <input
                id="pickDate"
                type="date"
                value={pickDate}
                onChange={(e) => {
                  setPickDate(e.target.value);
                  setPickShowId("");
                }}
                className="admin-input"
              />
            </AdminField>
            <AdminField label="上映回" htmlFor="showId" required error={showError}>
              <select id="showId" name="showId" value={pickShowId} onChange={(e) => setPickShowId(e.target.value)} className={inputClass(showError)}>
                <option value="">{showsOfDay.length === 0 ? "この日の上映回は 0件 です" : "選択してください"}</option>
                {showsOfDay.map((s) => (
                  <option key={s.showId} value={s.showId}>
                    {s.startAt} {getAdminScreen(s.screenId)?.screenName}　{getAdminMovie(s.movieId)?.movieTitle}
                  </option>
                ))}
              </select>
            </AdminField>
          </div>
          <div className="mt-3 flex justify-end">
            <AdminButton variant="primary" onClick={handlePickShow}>
              上映回選択
            </AdminButton>
          </div>
        </div>

        <div className="admin-panel">
          <h2 className="mb-3 text-[14px] font-bold text-white">予約検索</h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <AdminField label="予約番号" htmlFor="reservationNo">
              <input id="reservationNo" name="reservationNo" value={reservationNo} onChange={(e) => setReservationNo(e.target.value)} placeholder="例：R20261215101001" className={inputClass(searchError)} />
            </AdminField>
            <AdminField label="注文番号" htmlFor="orderNo">
              <input id="orderNo" name="orderNo" value={orderNo} onChange={(e) => setOrderNo(e.target.value)} placeholder="例：ORD20261215101001" className={inputClass(searchError)} />
            </AdminField>
          </div>
          {searchError && <p className="admin-field-error">{searchError}</p>}
          <div className="mt-3 flex justify-end">
            <AdminButton variant="primary" onClick={handleSearchReservation}>
              予約検索
            </AdminButton>
          </div>
        </div>
      </div>

      {!show || !screen ? (
        // 上映回未選択のときは座席マップを出さずに選択を促す
        <AdminNotice tone="info">{ADMIN_MESSAGES.selectShow}</AdminNotice>
      ) : (
        <>
          {/* 上映回情報 */}
          <div className="admin-panel mb-5 flex flex-wrap items-center gap-x-6 gap-y-2">
            <div>
              <p className="text-[12px] text-gray-500">{show.showId}</p>
              <p className="text-[17px] font-bold text-white">{movie?.movieTitle}</p>
            </div>
            <p className="text-[13px] text-gray-300">
              {formatDateJa(show.showDate)} {show.startAt}〜{show.endAt}　{screen.screenName}（{show.format}）
            </p>
            <div className="flex gap-2">
              <AdminStatusBadge status={show.salesStatus} />
              <AdminStatusBadge status={show.showStatus} />
            </div>
            <div className="ml-auto flex items-center gap-3">
              <span className="text-[12px] text-gray-500">取得時刻 {loadedAt}</span>
              <AdminButton onClick={handleReload}>再読込</AdminButton>
            </div>
          </div>

          {notice && (
            <AdminNotice tone="success" className="mb-5" onClose={() => setNotice("")}>
              {notice}
            </AdminNotice>
          )}

          <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_320px]">
            {/* 座席マップ */}
            <section data-name="seatMap">
              <div className="mb-3 flex flex-wrap items-center gap-2">
                <span className="text-[13px] text-gray-400">表示：</span>
                <button type="button" onClick={() => setSeatStatusFilter("")} className={`admin-chip ${seatStatusFilter === "" ? "admin-chip-active" : ""}`}>
                  すべて
                </button>
                {counts.map(({ st, count }) => (
                  <button
                    key={st}
                    type="button"
                    name="seatStatusFilter"
                    onClick={() => setSeatStatusFilter(st)}
                    className={`admin-chip ${seatStatusFilter === st ? "admin-chip-active" : ""}`}
                  >
                    <span className={`admin-seat-legend admin-seat-${st}`} />
                    {SEAT_STATUS_LABELS[st]} {count}
                  </button>
                ))}
              </div>

              <AdminSeatGrid
                layout={screen.seatLayout}
                onCellClick={(_r, _c, id, cell) => {
                  if (cell !== "seat") return;
                  setSelectedSeatId(id);
                  setOperationError("");
                }}
                cellClass={(id, cell) => {
                  if (cell === "aisle") return "admin-seat-aisle";
                  if (cell === "disabled") return "admin-seat-disabled";
                  const st = seatStatus[id] ?? "empty";
                  const dim = (seatStatusFilter && st !== seatStatusFilter) || (highlightSeats.length > 0 && !highlightSeats.includes(id));
                  return `admin-seat-${st} ${dim ? "admin-seat-dim" : ""} ${selectedSeatId === id ? "admin-seat-selected" : ""}`;
                }}
                cellTitle={(id, cell) => (cell === "seat" ? `${id}：${SEAT_STATUS_LABELS[seatStatus[id] ?? "empty"]}` : cell === "aisle" ? "通路" : `${id}：無効席`)}
              />
              <div className="mt-3 flex flex-wrap items-center gap-4 text-[12px] text-gray-400">
                {SEAT_STATUS_OPTIONS.map((st) => (
                  <span key={st}>
                    <span className={`admin-seat-legend admin-seat-${st}`} /> {SEAT_STATUS_LABELS[st]}
                  </span>
                ))}
                <span>
                  <span className="admin-seat-legend admin-seat-disabled" /> 無効席
                </span>
                {highlightSeats.length > 0 && (
                  <button type="button" className="text-[#f5d678] underline" onClick={() => setHighlightSeats([])}>
                    検索結果の強調表示を解除
                  </button>
                )}
              </div>
            </section>

            {/* 座席詳細・操作 */}
            <aside className="admin-panel h-fit">
              <h2 className="mb-3 text-[14px] font-bold text-white">座席詳細</h2>
              {!selectedSeatId ? (
                <p className="text-[13px] text-gray-500">座席マップから座席を選択してください。</p>
              ) : (
                <>
                  <dl className="mb-4 grid grid-cols-[96px_1fr] gap-y-2 text-[13px]">
                    <dt className="text-gray-500">座席番号</dt>
                    <dd className="font-bold text-white" data-name="seatNo">
                      {selectedSeatId}
                    </dd>
                    <dt className="text-gray-500">座席状態</dt>
                    <dd data-name="seatStatus">
                      <AdminStatusBadge status={SEAT_STATUS_LABELS[selectedStatus ?? "empty"]} />
                    </dd>
                    <dt className="text-gray-500">予約番号</dt>
                    <dd data-name="reservationNo">{selectedReservation?.reservationNo ?? "-"}</dd>
                    <dt className="text-gray-500">注文番号</dt>
                    <dd>{selectedReservation?.orderNo ?? "-"}</dd>
                    <dt className="text-gray-500">予約者</dt>
                    <dd data-name="customerDisplayName">
                      {selectedReservation ? (isPrivileged ? selectedReservation.customerName : maskName(selectedReservation.customerName)) : "-"}
                    </dd>
                    <dt className="text-gray-500">発券状態</dt>
                    <dd data-name="ticketStatus">{selectedReservation ? <AdminStatusBadge status={selectedReservation.ticketStatus} /> : "-"}</dd>
                    {selectedReservation && (
                      <>
                        <dt className="text-gray-500">同一予約</dt>
                        <dd className="text-gray-300">{selectedReservation.seatIds.join("、")}</dd>
                      </>
                    )}
                  </dl>

                  <div className="border-t border-[#2a2a2a] pt-4">
                    <AdminField label="操作理由" htmlFor="operationReason" required error={operationError} hint="販売停止・解除の際は必須です">
                      <textarea
                        id="operationReason"
                        name="operationReason"
                        rows={3}
                        value={operationReason}
                        onChange={(e) => {
                          setOperationReason(e.target.value);
                          setOperationError("");
                        }}
                        disabled={!isPrivileged}
                        placeholder={isPrivileged ? "例：座席故障のため" : ADMIN_MESSAGES.noPermission}
                        className={inputClass(operationError)}
                      />
                    </AdminField>
                    <div className="mt-3 flex gap-2">
                      <AdminButton
                        variant="danger"
                        style={{ flex: 1 }}
                        disabled={!isPrivileged || selectedStatus !== "empty"}
                        onClick={() => handleOperation("stopped")}
                      >
                        販売停止
                      </AdminButton>
                      <AdminButton style={{ flex: 1 }} disabled={!isPrivileged || selectedStatus !== "stopped"} onClick={() => handleOperation("empty")}>
                        販売停止解除
                      </AdminButton>
                    </div>
                    {!isPrivileged && <p className="admin-field-hint">{ADMIN_MESSAGES.noPermission}</p>}
                  </div>
                </>
              )}
            </aside>
          </div>
        </>
      )}
    </>
  );
}
