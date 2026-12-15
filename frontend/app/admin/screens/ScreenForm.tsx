// スクリーン追加（設計書 No.9）／スクリーン編集 共通フォーム
// /admin/screens/new と /admin/screens/[id]/edit の両方で使う（screenId があれば編集モード）
// 座席配置は行数・列数から座席マップを生成し、セルをクリックして「通常席→通路→無効席」を切り替える
// 編集時は、本日以降に予約・販売済みの座席を通路・無効席にしたり、配置から外したりできない

"use client";

import { useMemo, useState, type ChangeEvent, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import AdminPageHeader from "@/components/admin/AdminPageHeader";
import AdminField, { inputClass } from "@/components/admin/AdminField";
import AdminButton from "@/components/admin/AdminButton";
import AdminNotice from "@/components/admin/AdminNotice";
import AdminSeatGrid from "@/components/admin/AdminSeatGrid";
import AdminLoadError from "@/components/admin/AdminLoadError";
import { ADMIN_MESSAGES } from "@/lib/adminMessages";
import { EQUIPMENT_OPTIONS, FORMAT_OPTIONS, OPERATION_STATUS_OPTIONS, type Format, type SeatCellType, type SeatLayout } from "@/lib/adminConstants";
import { AdminApiError, createScreen, fetchScreen, updateScreen, type AdminScreenDetail } from "@/lib/adminApi";
import { useAdminQuery } from "@/lib/useAdminQuery";
import { countSeats, createSeatLayout, findDuplicateSeatIds, parseSeatId, seatIdOf } from "@/lib/adminUtils";

const MAX_ROWS = 26; // 行記号 A〜Z
const MAX_COLS = 40;
const NEXT_CELL: Record<SeatCellType, SeatCellType> = { seat: "aisle", aisle: "disabled", disabled: "seat" };
const CELL_LABEL: Record<SeatCellType, string> = { seat: "通常席", aisle: "通路", disabled: "無効席" };

type FormValues = {
  screenNo: string;
  screenName: string;
  formats: Format[];
  equipment: string[];
  businessHoursStart: string;
  businessHoursEnd: string;
  operationStatus: string;
};

type Errors = Partial<Record<keyof FormValues | "seatLayout" | "businessHours" | "maintenancePeriod" | "form", string>>;

export default function ScreenForm({ screenId }: { screenId?: string }) {
  const isEdit = !!screenId;
  // 編集時は API から現在のスクリーン情報・座席配置・予約済み座席を取得してから表示する
  const query = useAdminQuery(screenId ? `screen:${screenId}` : null, () => fetchScreen(screenId as string));

  if (isEdit && (query.loading || query.error || !query.data)) {
    const notFound = !query.loading && query.errorStatus === 404;
    return (
      <>
        <AdminPageHeader title="スクリーン編集" screenNo={9} />
        {query.loading ? (
          <div className="text-sm text-gray-400 animate-pulse">読み込み中...</div>
        ) : notFound ? (
          <AdminNotice tone="error" className="mb-4">
            {query.error}
          </AdminNotice>
        ) : (
          <AdminLoadError message={query.error} onReload={query.reload} className="mb-4" />
        )}
        {!query.loading && <AdminButton href="/admin/screens">スクリーン管理へ戻る</AdminButton>}
      </>
    );
  }

  return <ScreenFormBody screenId={screenId} original={query.data ?? undefined} />;
}

function ScreenFormBody({ screenId, original }: { screenId?: string; original?: AdminScreenDetail }) {
  const router = useRouter();
  const isEdit = !!screenId;

  const [values, setValues] = useState<FormValues>(
    original
      ? {
          screenNo: String(original.screenNo),
          screenName: original.screenName,
          formats: original.formats,
          equipment: original.equipment,
          businessHoursStart: original.businessHours.start,
          businessHoursEnd: original.businessHours.end,
          operationStatus: original.operationStatus,
        }
      : { screenNo: "", screenName: "", formats: [], equipment: [], businessHoursStart: "09:00", businessHoursEnd: "23:00", operationStatus: "" },
  );
  const [layout, setLayout] = useState<SeatLayout | null>(original?.seatLayout ?? null);
  const [rowsInput, setRowsInput] = useState(String(original?.seatLayout.rows ?? 8));
  const [colsInput, setColsInput] = useState(String(original?.seatLayout.cols ?? 12));
  const [errors, setErrors] = useState<Errors>({});
  const [layoutMessage, setLayoutMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);
  // 予約・販売済みの座席（編集時のみ。保存時に 409 で返ってきた座席も加える）
  const [extraLocked, setExtraLocked] = useState<string[]>([]);
  const lockedSeats = useMemo(() => new Set([...(original?.lockedSeatIds ?? []), ...extraLocked]), [original, extraLocked]);

  const set = (key: "screenNo" | "screenName" | "businessHoursStart" | "businessHoursEnd" | "operationStatus") => (e: ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    setValues((v) => ({ ...v, [key]: e.target.value }));
    setErrors((er) => ({ ...er, [key]: undefined }));
  };

  const toggleMulti = (key: "formats" | "equipment", option: string) => {
    setValues((v) => {
      const list = v[key] as string[];
      const next = list.includes(option) ? list.filter((o) => o !== option) : [...list, option];
      return { ...v, [key]: next };
    });
    setErrors((er) => ({ ...er, [key]: undefined }));
  };

  // 座席配置編集：行数・列数から座席マップを生成（既存のセルは範囲内なら引き継ぐ）
  const generateLayout = () => {
    const rows = Number(rowsInput);
    const cols = Number(colsInput);
    if (!Number.isInteger(rows) || rows < 1 || rows > MAX_ROWS || !Number.isInteger(cols) || cols < 1 || cols > MAX_COLS) {
      setLayoutMessage(`行数は1〜${MAX_ROWS}、列数は1〜${MAX_COLS}の整数で入力してください。`);
      return;
    }
    const next = createSeatLayout(rows, cols);
    if (layout) {
      for (let r = 0; r < Math.min(rows, layout.rows); r++) {
        for (let c = 0; c < Math.min(cols, layout.cols); c++) next.cells[r][c] = layout.cells[r][c];
      }
    }
    // 予約・販売済みの座席が配置から外れる場合は生成しない
    const dropped = [...lockedSeats].filter((id) => {
      const [r, c] = parseSeatId(id);
      return r >= rows || c >= cols;
    });
    if (dropped.length > 0) {
      setLayoutMessage(`${ADMIN_MESSAGES.seatLocked(dropped.slice(0, 3).join("、") + (dropped.length > 3 ? " ほか" : ""))}（配置から外せません）`);
      return;
    }
    setLayout(next);
    setLayoutMessage("");
    setErrors((er) => ({ ...er, seatLayout: undefined }));
  };

  // セルクリック：通常席 → 通路 → 無効席 → 通常席
  const handleCellClick = (row: number, col: number, seatId: string, cell: SeatCellType) => {
    if (!layout) return;
    const nextType = NEXT_CELL[cell];
    if (lockedSeats.has(seatId) && nextType !== "seat") {
      setLayoutMessage(ADMIN_MESSAGES.seatLocked(seatId));
      return;
    }
    setLayoutMessage("");
    setLayout({ ...layout, cells: layout.cells.map((r, ri) => (ri === row ? r.map((c, ci) => (ci === col ? nextType : c)) : r)) });
    setErrors((er) => ({ ...er, seatLayout: undefined }));
  };

  const validate = (): Errors => {
    const e: Errors = {};
    if (!values.screenNo) e.screenNo = ADMIN_MESSAGES.required("スクリーン番号");
    else if (!/^\d+$/.test(values.screenNo) || Number(values.screenNo) < 1) e.screenNo = "スクリーン番号は1以上の整数で入力してください。";
    // スクリーン番号の重複は API 側で確認する（項目別エラーで返る）
    if (!values.screenName.trim()) e.screenName = ADMIN_MESSAGES.required("スクリーン名");
    if (values.formats.length === 0) e.formats = ADMIN_MESSAGES.requiredSelect("上映形式");
    if (values.businessHoursStart && values.businessHoursEnd && values.businessHoursStart >= values.businessHoursEnd) {
      e.businessHoursEnd = ADMIN_MESSAGES.businessHoursRange;
    }
    if (!values.operationStatus) e.operationStatus = ADMIN_MESSAGES.requiredSelect("稼働状態");
    if (!layout) e.seatLayout = ADMIN_MESSAGES.required("座席配置");
    else if (countSeats(layout) === 0) e.seatLayout = ADMIN_MESSAGES.seatLayoutEmpty;
    else {
      const dup = findDuplicateSeatIds(layout);
      if (dup.length > 0) e.seatLayout = ADMIN_MESSAGES.seatIdDuplicate(dup);
      const broken = [...lockedSeats].find((id) => {
        const [r, c] = parseSeatId(id);
        return layout.cells[r]?.[c] !== "seat";
      });
      if (broken) e.seatLayout = ADMIN_MESSAGES.seatLocked(broken);
    }
    return e;
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    const found = validate();
    setErrors(found);
    if (Object.values(found).some(Boolean) || !layout) return;

    const input = {
      screenNo: values.screenNo,
      screenName: values.screenName.trim(),
      formats: values.formats,
      equipment: values.equipment,
      businessHours: { start: values.businessHoursStart, end: values.businessHoursEnd },
      operationStatus: values.operationStatus,
      // 点検期間は画面に入力欄が無いため、編集時は現在の値をそのまま送る（null だと点検期間が消えるため）
      maintenancePeriod: original?.maintenancePeriod ?? null,
      seatLayout: layout,
    };
    setSubmitting(true);
    try {
      if (isEdit) await updateScreen(screenId as string, input);
      else await createScreen(input);
      router.push(`/admin/screens?saved=${isEdit ? "updated" : "created"}`);
    } catch (err) {
      setSubmitting(false);
      if (err instanceof AdminApiError) {
        const { businessHours, ...fields } = err.fields;
        setErrors({ ...fields, businessHoursEnd: businessHours, form: err.message });
        // 保存直前に予約された座席があれば、変更不可の座席として表示に加える
        const locked = err.extra.lockedSeatIds;
        if (Array.isArray(locked)) setExtraLocked(locked.map(String));
      } else {
        setErrors({ form: ADMIN_MESSAGES.saveError });
      }
    }
  };

  const hasErrors = Object.values(errors).some(Boolean);
  const hiddenFieldError = errors.maintenancePeriod;

  return (
    <>
      <AdminPageHeader
        title={isEdit ? "スクリーン編集" : "スクリーン追加"}
        screenNo={9}
        description={isEdit ? `${original?.screenName} の情報と座席配置を編集します。` : "スクリーンと座席配置を新しく登録します。"}
      />

      {hasErrors && (
        <AdminNotice tone="error" className="mb-5">
          {errors.form && Object.keys(errors).filter((k) => k !== "form" && errors[k as keyof Errors]).length === 0
            ? errors.form
            : "入力内容に誤りがあります。各項目のメッセージを確認してください。"}
          {hiddenFieldError && <div>{hiddenFieldError}</div>}
        </AdminNotice>
      )}

      <form onSubmit={handleSubmit} noValidate className="space-y-6">
        <div className="admin-panel grid grid-cols-1 gap-4 sm:grid-cols-2">
          <AdminField label="スクリーン番号" htmlFor="screenNo" required error={errors.screenNo}>
            <input id="screenNo" name="screenNo" type="number" min={1} value={values.screenNo} onChange={set("screenNo")} className={inputClass(errors.screenNo)} />
          </AdminField>
          <AdminField label="スクリーン名" htmlFor="screenName" required error={errors.screenName}>
            <input id="screenName" name="screenName" value={values.screenName} onChange={set("screenName")} placeholder="例：SCREEN 6" className={inputClass(errors.screenName)} />
          </AdminField>
          <AdminField label="上映形式（複数選択）" required error={errors.formats}>
            <div className="flex flex-wrap gap-2" role="group" aria-label="上映形式">
              {FORMAT_OPTIONS.map((f) => (
                <label key={f} className={`admin-chip ${values.formats.includes(f) ? "admin-chip-active" : ""}`}>
                  <input type="checkbox" name="formats" value={f} checked={values.formats.includes(f)} onChange={() => toggleMulti("formats", f)} className="sr-only" />
                  {f}
                </label>
              ))}
            </div>
          </AdminField>
          <AdminField label="設備（複数選択）" error={errors.equipment}>
            <div className="flex flex-wrap gap-2" role="group" aria-label="設備">
              {EQUIPMENT_OPTIONS.map((eq) => (
                <label key={eq} className={`admin-chip ${values.equipment.includes(eq) ? "admin-chip-active" : ""}`}>
                  <input type="checkbox" name="equipment" value={eq} checked={values.equipment.includes(eq)} onChange={() => toggleMulti("equipment", eq)} className="sr-only" />
                  {eq}
                </label>
              ))}
            </div>
          </AdminField>
          <AdminField label="営業時間" error={errors.businessHoursEnd}>
            <div className="flex items-center gap-2" data-name="businessHours">
              <input aria-label="営業開始" name="businessHoursStart" type="time" value={values.businessHoursStart} onChange={set("businessHoursStart")} className="admin-input" />
              <span className="text-gray-500">〜</span>
              <input aria-label="営業終了" name="businessHoursEnd" type="time" value={values.businessHoursEnd} onChange={set("businessHoursEnd")} className={inputClass(errors.businessHoursEnd)} />
            </div>
          </AdminField>
          <AdminField label="稼働状態" htmlFor="operationStatus" required error={errors.operationStatus}>
            <select id="operationStatus" name="operationStatus" value={values.operationStatus} onChange={set("operationStatus")} className={inputClass(errors.operationStatus)}>
              <option value="">選択してください</option>
              {OPERATION_STATUS_OPTIONS.map((o) => (
                <option key={o}>{o}</option>
              ))}
            </select>
          </AdminField>
        </div>

        {/* 座席配置 */}
        <section className="admin-panel" data-name="seatLayout">
          <div className="mb-4 flex flex-wrap items-end gap-3">
            <div>
              <span className="admin-label">
                座席配置<span className="admin-required">必須</span>
              </span>
              <div className="flex items-center gap-2">
                <input aria-label="行数" type="number" min={1} max={MAX_ROWS} value={rowsInput} onChange={(e) => setRowsInput(e.target.value)} className="admin-input" style={{ width: 96 }} />
                <span className="text-[13px] text-gray-400">行 ×</span>
                <input aria-label="列数" type="number" min={1} max={MAX_COLS} value={colsInput} onChange={(e) => setColsInput(e.target.value)} className="admin-input" style={{ width: 96 }} />
                <span className="text-[13px] text-gray-400">列</span>
              </div>
            </div>
            <AdminButton onClick={generateLayout}>座席配置編集（生成）</AdminButton>
            {layout && <p className="ml-auto text-[13px] text-gray-400">通常席 {countSeats(layout)}席</p>}
          </div>

          {(layoutMessage || errors.seatLayout) && <p className="admin-field-error mb-3">{layoutMessage || errors.seatLayout}</p>}

          {layout ? (
            <>
              <AdminSeatGrid
                layout={layout}
                aisleClickable
                onCellClick={handleCellClick}
                cellClass={(id, cell) =>
                  cell === "seat"
                    ? `admin-seat-empty ${lockedSeats.has(id) ? "admin-seat-locked" : ""}`
                    : cell === "aisle"
                      ? "admin-seat-aisle admin-seat-aisle-edit"
                      : "admin-seat-disabled"
                }
                cellTitle={(id, cell) => `${id}：${CELL_LABEL[cell]}${lockedSeats.has(id) ? "（予約・販売済み）" : ""}`}
              />
              <div className="mt-3 flex flex-wrap gap-4 text-[12px] text-gray-400">
                <span>
                  <span className="admin-seat-legend admin-seat-empty" /> 通常席
                </span>
                <span>
                  <span className="admin-seat-legend border border-dashed border-[#555]" /> 通路
                </span>
                <span>
                  <span className="admin-seat-legend admin-seat-disabled" /> 無効席
                </span>
                {isEdit && (
                  <span>
                    <span className="admin-seat-legend admin-seat-empty admin-seat-locked" /> 予約・販売済み（変更不可）
                  </span>
                )}
                <span className="text-gray-500">セルをクリックすると 通常席 → 通路 → 無効席 の順に切り替わります。座席IDは「{seatIdOf(0, 0)}」形式です。</span>
              </div>
            </>
          ) : (
            <p className="rounded-md border border-dashed border-[#3a3a3a] py-10 text-center text-[13px] text-gray-500">
              行数・列数を入力して「座席配置編集（生成）」を押してください。
            </p>
          )}
        </section>

        <div className="flex justify-end gap-2">
          <AdminButton href="/admin/screens" disabled={submitting}>
            キャンセル
          </AdminButton>
          <AdminButton type="submit" variant="primary" disabled={submitting}>
            {submitting ? "保存中..." : "保存"}
          </AdminButton>
        </div>
      </form>
    </>
  );
}
