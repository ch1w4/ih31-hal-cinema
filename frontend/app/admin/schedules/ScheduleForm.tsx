// 上映回追加（設計書 No.7）／上映回変更 共通フォーム
// /admin/schedules/new と /admin/schedules/[id]/edit の両方で使う（showId があれば変更モード）
// 終了時刻 = 開始時刻 + 作品の上映時間 + 入替時間（CHANGEOVER_MINUTES、要件確認）
// 同一スクリーンの既存上映回・点検期間との重複はモックデータで判定する

"use client";

import { useState, type ChangeEvent, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import AdminPageHeader from "@/components/admin/AdminPageHeader";
import AdminField, { inputClass } from "@/components/admin/AdminField";
import AdminButton from "@/components/admin/AdminButton";
import AdminNotice from "@/components/admin/AdminNotice";
import { ADMIN_MESSAGES } from "@/lib/adminMessages";
import {
  addDays,
  adminMovies,
  adminScreens,
  adminShows,
  calcEndAt,
  CHANGEOVER_MINUTES,
  FORMAT_OPTIONS,
  getAdminMovie,
  getAdminScreen,
  getAdminShow,
  getShowSeatData,
  isInMaintenance,
  isValidDate,
  timeToMin,
  todayStr,
  type Format,
} from "@/lib/adminMockData";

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

export default function ScheduleForm({ showId, initialMovieId, initialDate }: Props) {
  const router = useRouter();
  const isEdit = !!showId;
  const original = showId ? getAdminShow(showId) : undefined;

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
        movieId: initialMovieId && getAdminMovie(initialMovieId) ? initialMovieId : "",
        showDate: defaultDate,
        startAt: "",
        screenId: "",
        format: "",
        salesStartAt: `${addDays(defaultDate, -2)}T00:00`,
        salesEndAt: "",
      };

  const [values, setValues] = useState<FormValues>(initial);
  const [endAt, setEndAt] = useState(() => {
    const m = getAdminMovie(initial.movieId);
    return m && initial.startAt ? calcEndAt(initial.startAt, m.runtimeMinutes) : "";
  });
  const [errors, setErrors] = useState<Errors>({});

  if (isEdit && !original) {
    return (
      <>
        <AdminPageHeader title="上映回変更" screenNo={7} />
        <AdminNotice tone="error" className="mb-4">
          {ADMIN_MESSAGES.notFound("上映回")}
        </AdminNotice>
        <AdminButton href="/admin/schedules">上映スケジュールへ戻る</AdminButton>
      </>
    );
  }

  const movie = getAdminMovie(values.movieId);
  const screen = getAdminScreen(values.screenId);
  // 選択できる作品：公開中・公開予定のもの
  const movieOptions = adminMovies.filter((m) => m.releaseStatus === "公開中" || m.releaseStatus === "公開予定");
  // 選択できるスクリーン：稼働中のみ
  const screenOptions = adminScreens.filter((s) => s.operationStatus === "稼働中");
  // 上映形式：スクリーンと作品の両方が対応している形式
  const formatOptions: readonly Format[] = FORMAT_OPTIONS.filter(
    (f) => (!screen || screen.formats.includes(f)) && (!movie || movie.formats.includes(f)),
  );
  const reservationCount = original ? getShowSeatData(original.showId).reservations.length : 0;

  // 終了時刻再計算
  const recalcEndAt = (next: FormValues) => {
    const m = getAdminMovie(next.movieId);
    setEndAt(m && next.startAt ? calcEndAt(next.startAt, m.runtimeMinutes) : "");
  };

  const set = (key: keyof FormValues) => (e: ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    const next = { ...values, [key]: e.target.value };
    // スクリーン・作品を変えて形式が使えなくなったら選び直してもらう
    if ((key === "screenId" || key === "movieId") && next.format) {
      const s = getAdminScreen(next.screenId);
      const m = getAdminMovie(next.movieId);
      const ok = (!s || s.formats.includes(next.format as Format)) && (!m || m.formats.includes(next.format as Format));
      if (!ok) next.format = "";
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
    else if (getAdminScreen(v.screenId)?.operationStatus !== "稼働中") e.screenId = ADMIN_MESSAGES.screenNotOperating;
    if (!v.format) e.format = ADMIN_MESSAGES.requiredSelect("上映形式");
    if (!v.salesStartAt) e.salesStartAt = ADMIN_MESSAGES.required("販売開始日時");
    if (!v.salesEndAt) e.salesEndAt = ADMIN_MESSAGES.required("販売終了日時");

    // 販売期間：販売開始 ≦ 販売終了、かつ販売終了は上映開始より前
    if (v.salesStartAt && v.salesEndAt && v.salesStartAt > v.salesEndAt) e.salesEndAt = ADMIN_MESSAGES.salesRange;
    else if (v.salesEndAt && v.showDate && v.startAt && v.salesEndAt >= `${v.showDate}T${v.startAt}`) e.salesEndAt = ADMIN_MESSAGES.salesEndBeforeShow;

    // 重複チェック（必須項目がそろっている場合のみ）
    const m = getAdminMovie(v.movieId);
    const s = getAdminScreen(v.screenId);
    if (m && s && v.showDate && v.startAt && !e.screenId && !e.showDate) {
      if (isInMaintenance(s, v.showDate) && s.maintenancePeriod) {
        e.form = ADMIN_MESSAGES.showMaintenance(`${s.maintenancePeriod.from} 〜 ${s.maintenancePeriod.to}`);
      } else {
        const start = timeToMin(v.startAt);
        const end = timeToMin(calcEndAt(v.startAt, m.runtimeMinutes));
        const overlap = adminShows.find(
          (o) =>
            o.showId !== showId &&
            o.screenId === v.screenId &&
            o.showDate === v.showDate &&
            start < timeToMin(o.endAt) &&
            timeToMin(o.startAt) < end,
        );
        if (overlap) {
          const title = getAdminMovie(overlap.movieId)?.movieTitle ?? "";
          e.form = ADMIN_MESSAGES.showOverlap(`${overlap.startAt}〜${overlap.endAt} ${title}`);
        }
      }
    }
    return e;
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    recalcEndAt(values);
    const found = validate(values);
    setErrors(found);
    if (Object.values(found).some(Boolean)) return;

    const m = getAdminMovie(values.movieId)!;
    // API 未連携のため送信内容をログ出力するだけ
    console.log(isEdit ? "[admin] 上映回変更" : "[admin] 上映回登録", {
      showId: showId ?? "(新規)",
      ...values,
      endAt: calcEndAt(values.startAt, m.runtimeMinutes),
    });
    router.push(`/admin/schedules?date=${values.showDate}&saved=${isEdit ? "updated" : "created"}`);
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
          この上映回には {reservationCount}件 の予約があります。変更時の予約者への対応は要件確認です。
        </AdminNotice>
      )}

      <form onSubmit={handleSubmit} noValidate className="admin-panel grid grid-cols-1 gap-4 sm:grid-cols-2">
        <AdminField label="作品" htmlFor="movieId" required error={errors.movieId} className="sm:col-span-2">
          <select id="movieId" name="movieId" value={values.movieId} onChange={set("movieId")} className={inputClass(errors.movieId)}>
            <option value="">選択してください</option>
            {movieOptions.map((m) => (
              <option key={m.movieId} value={m.movieId}>
                {m.movieTitle}（{m.runtimeMinutes}分／公開 {m.releaseDate.replace(/-/g, "/")}）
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
          <AdminButton href={`/admin/schedules?date=${original?.showDate ?? defaultDate}`}>キャンセル</AdminButton>
          <AdminButton type="submit" variant="primary">
            {isEdit ? "変更" : "登録"}
          </AdminButton>
        </div>
      </form>
    </>
  );
}
