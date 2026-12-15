// 座席・予約状況（設計書 No.10）画面本体
// 上映回を選んで座席マップ（空席／販売済／予約中／販売停止）を表示し、座席を選ぶと予約の詳細を表示する（GET /api/admin/showings/:id/seats）
// 予約番号・注文番号で予約を検索し、その上映回・座席を表示できる（GET /api/admin/reservations/search）
// 販売停止・解除は理由の入力が必須（POST/DELETE .../seats/:seatId/block）
// 権限（X-Admin-Seat-Token）が無い場合は、API が予約者名をマスキングして返し、操作ボタンを無効化する

"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import AdminPageHeader from "@/components/admin/AdminPageHeader";
import AdminField, { inputClass } from "@/components/admin/AdminField";
import AdminButton from "@/components/admin/AdminButton";
import AdminStatusBadge from "@/components/admin/AdminStatusBadge";
import AdminNotice from "@/components/admin/AdminNotice";
import AdminLoadError from "@/components/admin/AdminLoadError";
import AdminSeatGrid from "@/components/admin/AdminSeatGrid";
import { ADMIN_MESSAGES } from "@/lib/adminMessages";
import { SEAT_STATUS_LABELS, SEAT_STATUS_OPTIONS, type SeatStatus } from "@/lib/adminConstants";
import {
  AdminApiError,
  blockSeat,
  errorMessage,
  fetchShowings,
  fetchShowSeats,
  HAS_SEAT_PERMISSION_TOKEN,
  searchReservation,
  setSeatTokenEnabled,
  unblockSeat,
  type SeatItem,
  type ShowSeatsResponse,
} from "@/lib/adminApi";
import { useAdminQuery } from "@/lib/useAdminQuery";
import { formatDateJa, todayStr } from "@/lib/adminUtils";

/** 座席の状態を差し替え、件数を数え直す */
function replaceSeat(data: ShowSeatsResponse, seat: SeatItem): ShowSeatsResponse {
  const seats = data.seats.map((s) => (s.seatId === seat.seatId ? seat : s));
  const counts = Object.fromEntries(SEAT_STATUS_OPTIONS.map((st) => [st, 0])) as Record<SeatStatus, number>;
  seats.forEach((s) => {
    if (s.seatStatus) counts[s.seatStatus] += 1;
  });
  return { ...data, seats, counts };
}

export default function SeatStatusView({ initialShowId }: { initialShowId?: string }) {
  const router = useRouter();

  // 上映回選択
  const [pickDate, setPickDate] = useState(todayStr());
  const [pickShowId, setPickShowId] = useState(initialShowId ?? "");
  const [showId, setShowId] = useState<string | null>(initialShowId ?? null);
  const [showError, setShowError] = useState("");

  // 座席マップの絞り込み・選択
  const [seatStatusFilter, setSeatStatusFilter] = useState<SeatStatus | "">("");
  const [selectedSeatId, setSelectedSeatId] = useState<string | null>(null);
  const [highlightSeats, setHighlightSeats] = useState<string[]>([]);

  // 予約検索
  const [reservationNo, setReservationNo] = useState("");
  const [orderNo, setOrderNo] = useState("");
  const [searchError, setSearchError] = useState("");
  const [searching, setSearching] = useState(false);

  // 販売停止・解除
  const [operationReason, setOperationReason] = useState("");
  const [operationError, setOperationError] = useState("");
  const [operating, setOperating] = useState(false);
  const [notice, setNotice] = useState("");

  // 開発用の権限切替（権限トークンを送るかどうか。最終的な判定は API 側）
  const [usePermission, setUsePermission] = useState(HAS_SEAT_PERMISSION_TOKEN);

  // 上映日の上映回一覧（上映回選択のプルダウン）
  const showsQuery = useAdminQuery(`seats-shows:${pickDate}`, () => fetchShowings({ showDate: pickDate }));
  const showsOfDay = showsQuery.data?.items ?? [];

  // 選択中の上映回の座席状況
  const seatsQuery = useAdminQuery(showId ? `seats:${showId}:${usePermission}` : null, () => fetchShowSeats(showId as string));
  const data = seatsQuery.data && seatsQuery.data.show.showId === showId ? seatsQuery.data : null;
  const show = data?.show;

  // 開いた上映回の上映日・上映回をプルダウンにも反映する（?showId= で開いたときなど）
  const loadedShowId = data?.show.showId;
  const loadedShowDate = data?.show.showDate;
  useEffect(() => {
    if (loadedShowId && loadedShowDate) {
      setPickDate(loadedShowDate);
      setPickShowId(loadedShowId);
    }
  }, [loadedShowId, loadedShowDate]);

  const seatById = useMemo(() => new Map((data?.seats ?? []).map((s) => [s.seatId, s])), [data]);
  const selectedSeat = selectedSeatId ? seatById.get(selectedSeatId) : undefined;
  const selectedStatus = selectedSeat?.seatStatus ?? undefined;
  // 同じ予約の座席（予約番号が同じ座席）
  const sameReservationSeats = useMemo(
    () => (selectedSeat?.reservationNo ? (data?.seats ?? []).filter((s) => s.reservationNo === selectedSeat.reservationNo).map((s) => s.seatId) : []),
    [data, selectedSeat],
  );
  const canChange = !!data?.canChangeSeatStatus;
  const counts = SEAT_STATUS_OPTIONS.map((st) => ({ st, count: data?.counts[st] ?? 0 }));

  // 上映回を切り替える（URL も ?showId= に合わせる）
  const openShow = (id: string, keepHighlight: string[] = []) => {
    setShowId(id);
    setSelectedSeatId(keepHighlight[0] ?? null);
    setHighlightSeats(keepHighlight);
    setOperationReason("");
    setOperationError("");
    setNotice("");
    if (id === showId) seatsQuery.reload();
    router.replace(`/admin/seats?showId=${id}`, { scroll: false });
  };

  // 上映回選択ボタン
  const handlePickShow = () => {
    if (!pickShowId) return setShowError(ADMIN_MESSAGES.requiredSelect("上映回"));
    setShowError("");
    openShow(pickShowId);
  };

  // 予約検索（予約番号・注文番号）
  const handleSearchReservation = async () => {
    if (!reservationNo.trim() && !orderNo.trim()) return setSearchError("予約番号または注文番号を入力してください。");
    setSearching(true);
    try {
      const found = await searchReservation({ reservationNo: reservationNo.trim(), orderNo: orderNo.trim() });
      setSearchError("");
      setShowError("");
      openShow(found.showId, found.seatIds);
    } catch (e) {
      setSearchError(e instanceof AdminApiError && e.status === 404 ? ADMIN_MESSAGES.reservationNotFound : errorMessage(e, ADMIN_MESSAGES.loadError));
    } finally {
      setSearching(false);
    }
  };

  // 再読込（最新の座席状況を取り直す）
  const handleReload = () => {
    seatsQuery.reload();
    setNotice("最新の座席状況を読み込みました。");
  };

  // 販売停止・解除
  const handleOperation = async (to: SeatStatus) => {
    if (!showId || !selectedSeatId || !selectedStatus || operating) return;
    if (!canChange) return setOperationError(ADMIN_MESSAGES.noPermission);
    if (to === "stopped" && selectedStatus !== "empty") return setOperationError(ADMIN_MESSAGES.seatNotStoppable);
    if (to === "empty" && selectedStatus !== "stopped") return setOperationError(ADMIN_MESSAGES.seatNotResumable);
    if (!operationReason.trim()) return setOperationError(ADMIN_MESSAGES.operationReasonRequired);

    setOperating(true);
    const body = { reason: operationReason.trim(), currentStatus: selectedStatus };
    try {
      const res = to === "stopped" ? await blockSeat(showId, selectedSeatId, body) : await unblockSeat(showId, selectedSeatId, body);
      seatsQuery.setData((prev) => (prev ? replaceSeat(prev, res.seat) : prev));
      setOperationReason("");
      setOperationError("");
      setNotice(`${selectedSeatId} を${to === "stopped" ? "販売停止" : "販売停止解除"}にしました。`);
    } catch (e) {
      if (e instanceof AdminApiError) {
        // 他の操作で状態が変わっていた場合（409）は、最新の座席状態を反映する
        const latest = e.extra.seat as SeatItem | undefined;
        if (latest && latest.seatId) seatsQuery.setData((prev) => (prev ? replaceSeat(prev, latest) : prev));
        setOperationError(e.status === 403 ? ADMIN_MESSAGES.noPermission : e.fields.operationReason ?? e.message);
      } else {
        setOperationError(ADMIN_MESSAGES.saveError);
      }
    } finally {
      setOperating(false);
    }
  };

  const seatsLoadFailed = !!showId && !seatsQuery.loading && !!seatsQuery.error;

  return (
    <>
      <AdminPageHeader
        title="座席・予約状況"
        screenNo={10}
        description="上映回ごとの座席の販売・予約状況を確認し、販売停止・解除を行います。"
        actions={
          HAS_SEAT_PERMISSION_TOKEN ? (
            <label className={`admin-chip ${usePermission ? "admin-chip-active" : ""}`} title="管理者ログイン未実装のための開発用切替（権限トークンを送るかどうか）">
              <input
                type="checkbox"
                checked={usePermission}
                onChange={(e) => {
                  setSeatTokenEnabled(e.target.checked);
                  setUsePermission(e.target.checked);
                  setOperationError("");
                }}
                className="sr-only"
              />
              権限（開発用）：{usePermission ? "予約・座席の変更可" : "閲覧のみ"}
            </label>
          ) : undefined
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
            <AdminField label="上映回" htmlFor="showId" required error={showError || (showsQuery.error ?? undefined)}>
              <select id="showId" name="showId" value={pickShowId} onChange={(e) => setPickShowId(e.target.value)} className={inputClass(showError)}>
                <option value="">
                  {showsQuery.loading ? "読み込み中..." : showsQuery.error ? "取得に失敗しました" : showsOfDay.length === 0 ? "この日の上映回は 0件 です" : "選択してください"}
                </option>
                {showsOfDay.map((s) => (
                  <option key={s.showId} value={s.showId}>
                    {s.startAt} {s.screenName}　{s.movieTitle}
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
              <input id="reservationNo" name="reservationNo" value={reservationNo} onChange={(e) => setReservationNo(e.target.value)} placeholder="例：HC-AB12CD34" className={inputClass(searchError)} />
            </AdminField>
            <AdminField label="注文番号" htmlFor="orderNo">
              <input id="orderNo" name="orderNo" value={orderNo} onChange={(e) => setOrderNo(e.target.value)} placeholder="決済の取引番号" className={inputClass(searchError)} />
            </AdminField>
          </div>
          {searchError && <p className="admin-field-error">{searchError}</p>}
          <div className="mt-3 flex justify-end">
            <AdminButton variant="primary" onClick={handleSearchReservation} disabled={searching}>
              {searching ? "検索中..." : "予約検索"}
            </AdminButton>
          </div>
        </div>
      </div>

      {!showId ? (
        // 上映回未選択のときは座席マップを出さずに選択を促す
        <AdminNotice tone="info">{ADMIN_MESSAGES.selectShow}</AdminNotice>
      ) : seatsLoadFailed ? (
        seatsQuery.errorStatus === 404 ? (
          <AdminNotice tone="error">{seatsQuery.error}</AdminNotice>
        ) : (
          <AdminLoadError message={seatsQuery.error} onReload={seatsQuery.reload} />
        )
      ) : !data || !show ? (
        <div className="text-sm text-gray-400 animate-pulse">読み込み中...</div>
      ) : (
        <>
          {/* 上映回情報 */}
          <div className="admin-panel mb-5 flex flex-wrap items-center gap-x-6 gap-y-2">
            <div>
              <p className="text-[12px] text-gray-500">{show.showId}</p>
              <p className="text-[17px] font-bold text-white">{show.movieTitle}</p>
            </div>
            <p className="text-[13px] text-gray-300">
              {formatDateJa(show.showDate)} {show.startAt}〜{show.endAt}　{show.screenName}（{show.format}）
            </p>
            <div className="flex gap-2">
              <AdminStatusBadge status={show.salesStatus} />
              <AdminStatusBadge status={show.showStatus} />
            </div>
            <div className="ml-auto flex items-center gap-3">
              <span className="text-[12px] text-gray-500">取得時刻 {data.loadedAt.slice(11)}</span>
              <AdminButton onClick={handleReload} disabled={seatsQuery.loading}>
                {seatsQuery.loading ? "読込中..." : "再読込"}
              </AdminButton>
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

              {data.seatLayout.rows === 0 ? (
                <p className="rounded-md border border-dashed border-[#3a3a3a] py-10 text-center text-[13px] text-gray-500">
                  このスクリーンには座席が登録されていません。
                </p>
              ) : (
                <AdminSeatGrid
                  layout={data.seatLayout}
                  onCellClick={(_r, _c, id, cell) => {
                    if (cell !== "seat") return;
                    setSelectedSeatId(id);
                    setOperationError("");
                  }}
                  cellClass={(id, cell) => {
                    if (cell === "aisle") return "admin-seat-aisle";
                    if (cell === "disabled") return "admin-seat-disabled";
                    const st = seatById.get(id)?.seatStatus ?? "empty";
                    const dim = (seatStatusFilter && st !== seatStatusFilter) || (highlightSeats.length > 0 && !highlightSeats.includes(id));
                    return `admin-seat-${st} ${dim ? "admin-seat-dim" : ""} ${selectedSeatId === id ? "admin-seat-selected" : ""}`;
                  }}
                  cellTitle={(id, cell) =>
                    cell === "seat" ? `${id}：${SEAT_STATUS_LABELS[seatById.get(id)?.seatStatus ?? "empty"]}` : cell === "aisle" ? "通路" : `${id}：無効席`
                  }
                />
              )}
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
              {!selectedSeatId || !selectedSeat ? (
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
                    <dd data-name="reservationNo">{selectedSeat.reservationNo || "-"}</dd>
                    <dt className="text-gray-500">注文番号</dt>
                    <dd>{selectedSeat.orderNo || "-"}</dd>
                    <dt className="text-gray-500">予約者</dt>
                    <dd data-name="customerDisplayName">{selectedSeat.customerDisplayName || "-"}</dd>
                    <dt className="text-gray-500">発券状態</dt>
                    <dd data-name="ticketStatus">{selectedSeat.ticketStatus ? <AdminStatusBadge status={selectedSeat.ticketStatus} /> : "-"}</dd>
                    {sameReservationSeats.length > 0 && (
                      <>
                        <dt className="text-gray-500">同一予約</dt>
                        <dd className="text-gray-300">{sameReservationSeats.join("、")}</dd>
                      </>
                    )}
                    {selectedStatus === "stopped" && (
                      <>
                        <dt className="text-gray-500">停止理由</dt>
                        <dd className="text-gray-300">
                          {selectedSeat.stoppedPermanently ? "座席設定で販売停止（全上映回）" : selectedSeat.blockReason || "-"}
                          {selectedSeat.blockedAt && <span className="block text-[11px] text-gray-500">{selectedSeat.blockedAt.replace(/-/g, "/")}</span>}
                        </dd>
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
                        disabled={!canChange}
                        placeholder={canChange ? "例：座席故障のため" : ADMIN_MESSAGES.noPermission}
                        className={inputClass(operationError)}
                      />
                    </AdminField>
                    <div className="mt-3 flex gap-2">
                      <AdminButton
                        variant="danger"
                        style={{ flex: 1 }}
                        disabled={!canChange || selectedStatus !== "empty" || operating}
                        onClick={() => handleOperation("stopped")}
                      >
                        販売停止
                      </AdminButton>
                      <AdminButton
                        style={{ flex: 1 }}
                        disabled={!canChange || selectedStatus !== "stopped" || selectedSeat.stoppedPermanently || operating}
                        onClick={() => handleOperation("empty")}
                      >
                        販売停止解除
                      </AdminButton>
                    </div>
                    {!canChange && <p className="admin-field-hint">{ADMIN_MESSAGES.noPermission}</p>}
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
