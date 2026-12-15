// 上映回追加（設計書 No.7）／上映回変更 共通フォーム
// /admin/schedules/new と /admin/schedules/[id]/edit の両方で使う（showId があれば変更モード）
// 終了時刻 = 開始時刻 + 作品の上映時間 + 入替時間（CHANGEOVER_MINUTES、要件確認）。保存時はサーバーが同じ式で算出する
// 同一スクリーンの既存上映回との重複・営業時間・公開期間のチェックは API（POST/PUT /api/admin/showings）で行い、
// 返ってきた項目別エラーを各入力欄の下に表示する

"use client";

import { useState, type ChangeEvent, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import AdminPageHeader from "@/components/admin/AdminPageHeader";
import AdminField, { inputClass } from "@/components/admin/AdminField";
import AdminButton from "@/components/admin/AdminButton";
import AdminNotice from "@/components/admin/AdminNotice";
import AdminLoadError from "@/components/admin/AdminLoadError";
import { ADMIN_MESSAGES } from "@/lib/adminMessages";
import { CHANGEOVER_MINUTES, FORMAT_OPTIONS, type Format } from "@/lib/adminConstants";
import {
  AdminApiError,
  createShowing,
  fetchShowing,
  fetchShowingOptions,
  updateShowing,
  type AdminShowDetail,
  type ShowingOptions,
} from "@/lib/adminApi";
import { useAdminQuery } from "@/lib/useAdminQuery";
import { addDays, calcEndAt, isValidDate, minToTime, timeToMin, todayStr } from "@/lib/adminUtils";

type FormValues = {
  movieId: string;
  showDate: string;
  startAt: string;
  screenId: string;
  format: string;
  salesStartAt: string;
  salesEndAt: string;
};

type Errors = Partial<Record<keyof FormValues | "form", string>>;

type Props = {
  showId?: string;
  initialMovieId?: string;
  initialDate?: string;
};

// 販売期間の既定値（API 側の既定値と同じ：上映日の7日前 0:00 〜 上映開始の20分前）
const SALES_START_DAYS_BEFORE = 7;
const SALES_END_MINUTES_BEFORE = 20;

function defaultSalesEnd(showDate: string, startAt: string): string {
  if (!isValidDate(showDate) || !startAt) return "";
  const min = timeToMin(startAt) - SALES_END_MINUTES_BEFORE;
  if (min < 0) return `${addDays(showDate, -1)}T${minToTime(min + 24 * 60)}`;
  return `${showDate}T${minToTime(min)}`;
}

export default function ScheduleForm({ showId, initialMovieId, initialDate }: Props) {
  const isEdit = !!showId;
  const optionsQuery = useAdminQuery("showing-options", () => fetchShowingOptions());
  const showQuery = useAdminQuery(showId ? `showing:${showId}` : null, () => fetchShowing(showId as string));

  const loading = optionsQuery.loading || (isEdit && showQuery.loading);
  const error = optionsQuery.error ?? (isEdit ? showQuery.error : null);

  if (loading || error || !optionsQuery.data || (isEdit && !showQuery.data)) {
    const notFound = !loading && isEdit && showQuery.errorStatus === 404;
    return (
      <>
        <AdminPageHeader title={isEdit ? "上映回変更" : "上映回追加"} screenNo={7} />
        {loading ? (
          <div className="text-sm text-gray-400 animate-pulse">読み込み中...</div>
        ) : notFound ? (
          <AdminNotice tone="error" className="mb-4">
            {showQuery.error}
          </AdminNotice>
        ) : (
          <AdminLoadError
            message={error}
            onReload={() => {
              optionsQuery.reload();
              if (isEdit) showQuery.reload();
            }}
            className="mb-4"
          />
        )}
        {!loading && <AdminButton href="/admin/schedules">上映スケジュールへ戻る</AdminButton>}
      </>
    );
  }

  return (
    <ScheduleFormBody
      showId={showId}
      original={showQuery.data ?? undefined}
      options={optionsQuery.data}
      initialMovieId={initialMovieId}
      initialDate={initialDate}
    />
  );
}

function ScheduleFormBody({
  showId,
  original,
  options,
  initialMovieId,
  initialDate,
}: Props & { original?: AdminShowDetail; options: ShowingOptions }) {
  const router = useRouter();
  const isEdit = !!showId;

  // 選択できる作品：非公開以外（公開終了は除く）。変更時は現在の作品も必ず含める
  const movieOptions = options.movies.filter((m) => m.releaseStatus !== "公開終了" || m.movieId === original?.movieId);
  if (original && !movieOptions.some((m) => m.movieId === original.movieId)) {
    movieOptions.unshift({
      movieId: original.movieId,
      movieTitle: original.movieTitle,
      runtimeMinutes: original.runtimeMinutes,
      releaseDate: "",
      releaseEndDate: "",
      releaseStatus: "非公開",
    });
  }
  // 選択できるスクリーン：稼働中のみ（API が稼働中だけを返す）
  const screenOptions = options.screens;
  const findMovie = (id: string) => movieOptions.find((m) => m.movieId === id);
  const findScreen = (id: string) => screenOptions.find((s) => s.screenId === id);

  const defaultDate = initialDate && isValidDate(initialDate) ? initialDate : todayStr();
  const initial: FormValues = original
    ? {
        movieId: original.movieId,
        showDate: original.showDate,
        startAt: original.startAt,
        screenId: original.screenId,
        format: original.format,
        salesStartAt: original.salesStartAt,
        salesEndAt: original.salesEndAt,
      }
    : {
        movieId: initialMovieId && findMovie(initialMovieId) ? initialMovieId : "",
        showDate: defaultDate,
        startAt: "",
        screenId: "",
        format: "",
        salesStartAt: `${addDays(defaultDate, -SALES_START_DAYS_BEFORE)}T00:00`,
        salesEndAt: "",
      };

  const [values, setValues] = useState<FormValues>(initial);
  const [endAt, setEndAt] = useState(() => {
    const m = findMovie(initial.movieId);
    return m && initial.startAt ? calcEndAt(initial.startAt, m.runtimeMinutes) : "";
  });
  const [errors, setErrors] = useState<Errors>({});
  const [submitting, setSubmitting] = useState(false);

  const screen = findScreen(values.screenId);
  // 上映形式：選択中スクリーンが対応している形式（スクリーン未選択時はすべて）
  const formatOptions: readonly Format[] = FORMAT_OPTIONS.filter((f) => !screen || screen.formats.includes(f));
  const reservationCount = original?.reservationCount ?? 0;

  // 終了時刻再計算
  const recalcEndAt = (next: FormValues) => {
    const m = findMovie(next.movieId);
    setEndAt(m && next.startAt ? calcEndAt(next.startAt, m.runtimeMinutes) : "");
  };

  const set = (key: keyof FormValues) => (e: ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    const next = { ...values, [key]: e.target.value };
    // スクリーンを変えて形式が使えなくなったら選び直してもらう
    if (key === "screenId" && next.format) {
      const s = findScreen(next.screenId);
      if (s && !s.formats.includes(next.format as Format)) next.format = "";
    }
    // 販売期間が未入力または既定値のままなら、上映日・開始時刻に合わせて既定値を入れ直す（手入力した値は変えない）
    if (key === "showDate" || key === "startAt") {
      if (!values.salesEndAt || values.salesEndAt === defaultSalesEnd(values.showDate, values.startAt)) {
        next.salesEndAt = defaultSalesEnd(next.showDate, next.startAt);
      }
      const oldStart = isValidDate(values.showDate) ? `${addDays(values.showDate, -SALES_START_DAYS_BEFORE)}T00:00` : "";
      if (isValidDate(next.showDate) && (!values.salesStartAt || values.salesStartAt === oldStart)) {
        next.salesStartAt = `${addDays(next.showDate, -SALES_START_DAYS_BEFORE)}T00:00`;
      }
    }
    setValues(next);
    setErrors((er) => ({ ...er, [key]: undefined, form: undefined }));
    if (key === "movieId" || key === "startAt") recalcEndAt(next);
  };

  const validate = (v: FormValues): Errors => {
    const e: Errors = {};
    if (!v.movieId) e.movieId = ADMIN_MESSAGES.requiredSelect("作品");
    if (!v.showDate) e.showDate = ADMIN_MESSAGES.required("上映日");
    else if (!isValidDate(v.showDate)) e.showDate = ADMIN_MESSAGES.invalidDate("上映日");
    if (!v.startAt) e.startAt = ADMIN_MESSAGES.required("開始時刻");
    if (!v.screenId) e.screenId = ADMIN_MESSAGES.requiredSelect("スクリーン");
    if (!v.format) e.format = ADMIN_MESSAGES.requiredSelect("上映形式");
    if (!v.salesStartAt) e.salesStartAt = ADMIN_MESSAGES.required("販売開始日時");
    if (!v.salesEndAt) e.salesEndAt = ADMIN_MESSAGES.required("販売終了日時");

    // 販売期間：販売開始 ≦ 販売終了、かつ販売終了は上映開始より前
    if (v.salesStartAt && v.salesEndAt && v.salesStartAt > v.salesEndAt) e.salesEndAt = ADMIN_MESSAGES.salesRange;
    else if (v.salesEndAt && v.showDate && v.startAt && v.salesEndAt >= `${v.showDate}T${v.startAt}`) e.salesEndAt = ADMIN_MESSAGES.salesEndBeforeShow;

    // 点検期間との重複（スクリーンの点検期間は選択肢のデータで分かるので画面でも確認する）
    const s = findScreen(v.screenId);
    const p = s?.maintenancePeriod;
    if (p && v.showDate && !e.showDate && p.from <= v.showDate && v.showDate <= p.to) {
      e.showDate = ADMIN_MESSAGES.showMaintenance(`${p.from} 〜 ${p.to}`);
    }
    return e;
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    recalcEndAt(values);
    const found = validate(values);
    setErrors(found);
    if (Object.values(found).some(Boolean)) return;

    setSubmitting(true);
    try {
      if (isEdit) await updateShowing(showId as string, values);
      else await createShowing(values);
      router.push(`/admin/schedules?date=${values.showDate}&saved=${isEdit ? "updated" : "created"}`);
    } catch (err) {
      setSubmitting(false);
      if (err instanceof AdminApiError) {
        // 重複（409）なども項目別エラーで返るので、入力欄の下と画面上部の両方に出す
        setErrors({ ...err.fields, form: err.message });
      } else {
        setErrors({ form: ADMIN_MESSAGES.saveError });
      }
    }
  };

  return (
    <>
      <AdminPageHeader
        title={isEdit ? "上映回変更" : "上映回追加"}
        screenNo={7}
        description={isEdit ? `上映回 ${showId} を変更します。` : "上映回を新しく登録します。"}
      />

      {errors.form && (
        <AdminNotice tone="error" className="mb-5">
          {errors.form}
        </AdminNotice>
      )}
      {isEdit && reservationCount > 0 && (
        <AdminNotice tone="info" className="mb-5">
          この上映回には {reservationCount}件 の予約があります。予約がある上映回はスクリーンを変更できません。変更時の予約者への対応は要件確認です。
        </AdminNotice>
      )}

      <form onSubmit={handleSubmit} noValidate className="admin-panel grid grid-cols-1 gap-4 sm:grid-cols-2">
        <AdminField label="作品" htmlFor="movieId" required error={errors.movieId} className="sm:col-span-2">
          <select id="movieId" name="movieId" value={values.movieId} onChange={set("movieId")} className={inputClass(errors.movieId)}>
            <option value="">選択してください</option>
            {movieOptions.map((m) => (
              <option key={m.movieId} value={m.movieId}>
                {m.movieTitle}（{m.runtimeMinutes}分{m.releaseDate ? `／公開 ${m.releaseDate.replace(/-/g, "/")}` : ""}）
              </option>
            ))}
          </select>
        </AdminField>
        <AdminField label="上映日" htmlFor="showDate" required error={errors.showDate}>
          <input id="showDate" name="showDate" type="date" value={values.showDate} onChange={set("showDate")} className={inputClass(errors.showDate)} />
        </AdminField>
        <AdminField label="スクリーン" htmlFor="screenId" required error={errors.screenId} hint="稼働中のスクリーンのみ選択できます">
          <select id="screenId" name="screenId" value={values.screenId} onChange={set("screenId")} className={inputClass(errors.screenId)}>
            <option value="">選択してください</option>
            {original && !findScreen(original.screenId) && (
              <option value={original.screenId}>{original.screenName}（現在の設定・稼働中ではありません）</option>
            )}
            {screenOptions.map((s) => (
              <option key={s.screenId} value={s.screenId}>
                {s.screenName}（{s.formats.join("/")}）
                {s.maintenancePeriod ? ` 点検 ${s.maintenancePeriod.from}〜${s.maintenancePeriod.to}` : ""}
              </option>
            ))}
          </select>
        </AdminField>
        <AdminField label="開始時刻" htmlFor="startAt" required error={errors.startAt}>
          <input id="startAt" name="startAt" type="time" step={300} value={values.startAt} onChange={set("startAt")} className={inputClass(errors.startAt)} />
        </AdminField>
        <AdminField label="終了時刻（自動算出）" htmlFor="endAt" hint={`開始時刻 ＋ 上映時間 ＋ 入替時間 ${CHANGEOVER_MINUTES}分（入替時間は要件確認）`}>
          <div className="flex gap-2">
            <input id="endAt" name="endAt" value={endAt || "--:--"} readOnly className="admin-input" />
            <AdminButton onClick={() => recalcEndAt(values)} className="whitespace-nowrap">
              終了時刻再計算
            </AdminButton>
          </div>
        </AdminField>
        <AdminField label="上映形式" htmlFor="format" required error={errors.format}>
          <select id="format" name="format" value={values.format} onChange={set("format")} className={inputClass(errors.format)}>
            <option value="">選択してください</option>
            {formatOptions.map((f) => (
              <option key={f}>{f}</option>
            ))}
          </select>
        </AdminField>
        <div className="hidden sm:block" />
        <AdminField label="販売開始日時" htmlFor="salesStartAt" required error={errors.salesStartAt}>
          <input
            id="salesStartAt"
            name="salesStartAt"
            type="datetime-local"
            value={values.salesStartAt}
            onChange={set("salesStartAt")}
            className={inputClass(errors.salesStartAt)}
          />
        </AdminField>
        <AdminField label="販売終了日時" htmlFor="salesEndAt" required error={errors.salesEndAt} hint="上映開始より前の日時を指定">
          <input
            id="salesEndAt"
            name="salesEndAt"
            type="datetime-local"
            value={values.salesEndAt}
            onChange={set("salesEndAt")}
            className={inputClass(errors.salesEndAt)}
          />
        </AdminField>

        <div className="flex justify-end gap-2 border-t border-[#2a2a2a] pt-4 sm:col-span-2">
          <AdminButton href={`/admin/schedules?date=${original?.showDate ?? defaultDate}`} disabled={submitting}>
            キャンセル
          </AdminButton>
          <AdminButton type="submit" variant="primary" disabled={submitting}>
            {submitting ? "保存中..." : isEdit ? "変更" : "登録"}
          </AdminButton>
        </div>
      </form>
    </>
  );
}
