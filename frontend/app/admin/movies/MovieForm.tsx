// 映画追加（設計書 No.3）／映画編集 共通フォーム
// /admin/movies/new と /admin/movies/[id]/edit の両方で使う（movieId があれば編集モード）
// 保存は管理API（POST/PUT /api/admin/movies）に送り、成功したら映画一覧へ戻って完了メッセージを表示する
// 入力チェックは画面でも行うが、最終的なチェックは API 側で行い、項目別エラー（fields）を各入力欄の下に表示する

"use client";

import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import AdminPageHeader from "@/components/admin/AdminPageHeader";
import AdminField, { inputClass } from "@/components/admin/AdminField";
import AdminButton from "@/components/admin/AdminButton";
import AdminNotice from "@/components/admin/AdminNotice";
import AdminLoadError from "@/components/admin/AdminLoadError";
import { AdminConfirmDialog } from "@/components/admin/AdminDialog";
import { ADMIN_MESSAGES } from "@/lib/adminMessages";
import {
  GENRE_OPTIONS,
  POSTER_EXT_PATTERN,
  POSTER_MAX_BYTES,
  POSTER_MIME_TYPES,
  RATING_OPTIONS,
  RELEASE_STATUS_OPTIONS,
} from "@/lib/adminConstants";
import { AdminApiError, createMovie, fetchMovie, updateMovie, type AdminMovie } from "@/lib/adminApi";
import { useAdminQuery } from "@/lib/useAdminQuery";
import { isValidDate } from "@/lib/adminUtils";

type FormValues = {
  movieTitle: string;
  movieTitleKana: string;
  releaseDate: string;
  runtimeMinutes: string;
  rating: string;
  genre: string;
  synopsis: string;
  director: string;
  cast: string;
  distributor: string;
  releaseStatus: string;
};

type Errors = Partial<Record<keyof FormValues | "posterImage" | "releaseEndDate" | "staffNote", string>>;

const EMPTY: FormValues = {
  movieTitle: "",
  movieTitleKana: "",
  releaseDate: "",
  runtimeMinutes: "",
  rating: "",
  genre: "",
  synopsis: "",
  director: "",
  cast: "",
  distributor: "",
  releaseStatus: "",
};

function validate(v: FormValues): Errors {
  const e: Errors = {};
  if (!v.movieTitle.trim()) e.movieTitle = ADMIN_MESSAGES.required("作品名");
  if (!v.releaseDate) e.releaseDate = ADMIN_MESSAGES.required("公開日");
  else if (!isValidDate(v.releaseDate)) e.releaseDate = ADMIN_MESSAGES.invalidDate("公開日");
  if (!v.runtimeMinutes) e.runtimeMinutes = ADMIN_MESSAGES.required("上映時間");
  else if (!/^\d+$/.test(v.runtimeMinutes) || Number(v.runtimeMinutes) < 1) e.runtimeMinutes = ADMIN_MESSAGES.runtimePositiveInt;
  if (!v.rating) e.rating = ADMIN_MESSAGES.requiredSelect("レーティング");
  if (!v.releaseStatus) e.releaseStatus = ADMIN_MESSAGES.requiredSelect("公開状態");
  return e;
}

export default function MovieForm({ movieId }: { movieId?: string }) {
  const isEdit = !!movieId;
  // 編集時は API から現在の作品情報を取得してから入力欄を表示する
  const query = useAdminQuery(movieId ? `movie:${movieId}` : null, () => fetchMovie(movieId as string));

  if (isEdit && (query.loading || query.error || !query.data)) {
    const notFound = !query.loading && query.errorStatus === 404;
    return (
      <>
        <AdminPageHeader title="映画編集" screenNo={3} />
        {query.loading ? (
          <div className="text-sm text-gray-400 animate-pulse">読み込み中...</div>
        ) : notFound ? (
          <AdminNotice tone="error" className="mb-4">
            {query.error}
          </AdminNotice>
        ) : (
          <AdminLoadError message={query.error} onReload={query.reload} className="mb-4" />
        )}
        {!query.loading && <AdminButton href="/admin/movies">映画一覧へ戻る</AdminButton>}
      </>
    );
  }

  return <MovieFormBody movieId={movieId} original={query.data ?? undefined} />;
}

function MovieFormBody({ movieId, original }: { movieId?: string; original?: AdminMovie }) {
  const router = useRouter();
  const isEdit = !!movieId;

  const initial: FormValues = original
    ? {
        movieTitle: original.movieTitle,
        movieTitleKana: original.movieTitleKana,
        releaseDate: original.releaseDate,
        runtimeMinutes: original.runtimeMinutes ? String(original.runtimeMinutes) : "",
        rating: original.rating,
        genre: original.genre,
        synopsis: original.synopsis,
        director: original.director,
        cast: original.cast,
        distributor: original.distributor,
        releaseStatus: original.releaseStatus,
      }
    : EMPTY;

  const [values, setValues] = useState<FormValues>(initial);
  const [errors, setErrors] = useState<Errors>({});
  const [submitError, setSubmitError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [posterFile, setPosterFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string>(original?.posterImage ?? "");
  const [confirmOpen, setConfirmOpen] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // 選択画像のプレビュー用 URL は不要になったら解放する
  useEffect(() => {
    return () => {
      if (previewUrl.startsWith("blob:")) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  // 既存作品のジャンルが選択肢に無い場合も、そのまま選べるように選択肢へ加える
  const genreOptions: string[] = [...GENRE_OPTIONS];
  if (initial.genre && !genreOptions.includes(initial.genre)) genreOptions.push(initial.genre);

  const isDirty = posterFile !== null || (Object.keys(values) as (keyof FormValues)[]).some((k) => values[k] !== initial[k]);

  const set = (key: keyof FormValues) => (e: ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
    setValues((v) => ({ ...v, [key]: e.target.value }));
    setErrors((er) => ({ ...er, [key]: undefined }));
  };

  // 画像選択：形式・容量をチェックしてプレビュー表示（サーバー側でも同じチェックを行う）
  const handleImage = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!POSTER_MIME_TYPES.includes(file.type) && !POSTER_EXT_PATTERN.test(file.name)) {
      setErrors((er) => ({ ...er, posterImage: ADMIN_MESSAGES.imageFormat }));
      e.target.value = "";
      return;
    }
    if (file.size > POSTER_MAX_BYTES) {
      setErrors((er) => ({ ...er, posterImage: ADMIN_MESSAGES.imageSize }));
      e.target.value = "";
      return;
    }
    setErrors((er) => ({ ...er, posterImage: undefined }));
    setPosterFile(file);
    setPreviewUrl(URL.createObjectURL(file));
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    const found = validate(values);
    if (errors.posterImage) found.posterImage = errors.posterImage;
    setErrors(found);
    setSubmitError("");
    if (Object.values(found).some(Boolean)) return;

    const input = {
      ...values,
      // 画面に入力欄の無い項目は、編集時は現在の値をそのまま送る（未送信だと空で上書きされるため）
      releaseEndDate: original?.releaseEndDate ?? "",
      staffNote: original?.staffNote ?? "",
      posterImage: posterFile,
    };
    setSubmitting(true);
    try {
      if (isEdit) await updateMovie(movieId as string, input);
      else await createMovie(input);
      router.push(`/admin/movies?saved=${isEdit ? "updated" : "created"}`);
    } catch (err) {
      setSubmitting(false);
      if (err instanceof AdminApiError) {
        setErrors((prev) => ({ ...prev, ...err.fields }));
        setSubmitError(err.message);
      } else {
        setSubmitError(ADMIN_MESSAGES.saveError);
      }
    }
  };

  // キャンセル：入力済みなら破棄確認
  const handleCancel = () => {
    if (isDirty) setConfirmOpen(true);
    else router.push("/admin/movies");
  };

  const hasErrors = Object.values(errors).some(Boolean);
  // 画面に入力欄の無い項目（公開終了日・社内メモ）のエラーは、全体メッセージに含めて表示する
  const hiddenFieldErrors = [errors.releaseEndDate, errors.staffNote].filter(Boolean);

  return (
    <>
      <AdminPageHeader
        title={isEdit ? "映画編集" : "映画追加"}
        screenNo={3}
        description={isEdit ? `作品ID ${movieId} の情報を編集します。` : "新しい作品を登録します。"}
      />

      {(hasErrors || submitError) && (
        <AdminNotice tone="error" className="mb-5">
          {submitError && !hasErrors ? submitError : "入力内容に誤りがあります。各項目のメッセージを確認してください。"}
          {hiddenFieldErrors.map((m) => (
            <div key={m}>{m}</div>
          ))}
        </AdminNotice>
      )}

      <form onSubmit={handleSubmit} noValidate className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_260px]">
        <div className="admin-panel grid grid-cols-1 gap-4 sm:grid-cols-2">
          <AdminField label="作品名" htmlFor="movieTitle" required error={errors.movieTitle}>
            <input id="movieTitle" name="movieTitle" value={values.movieTitle} onChange={set("movieTitle")} className={inputClass(errors.movieTitle)} />
          </AdminField>
          <AdminField label="作品名カナ" htmlFor="movieTitleKana" error={errors.movieTitleKana}>
            <input id="movieTitleKana" name="movieTitleKana" value={values.movieTitleKana} onChange={set("movieTitleKana")} className={inputClass(errors.movieTitleKana)} />
          </AdminField>
          <AdminField label="公開日" htmlFor="releaseDate" required error={errors.releaseDate}>
            <input id="releaseDate" name="releaseDate" type="date" value={values.releaseDate} onChange={set("releaseDate")} className={inputClass(errors.releaseDate)} />
          </AdminField>
          <AdminField label="上映時間（分）" htmlFor="runtimeMinutes" required error={errors.runtimeMinutes}>
            <input
              id="runtimeMinutes"
              name="runtimeMinutes"
              type="number"
              min={1}
              step={1}
              inputMode="numeric"
              value={values.runtimeMinutes}
              onChange={set("runtimeMinutes")}
              className={inputClass(errors.runtimeMinutes)}
            />
          </AdminField>
          <AdminField label="レーティング" htmlFor="rating" required error={errors.rating}>
            <select id="rating" name="rating" value={values.rating} onChange={set("rating")} className={inputClass(errors.rating)}>
              <option value="">選択してください</option>
              {RATING_OPTIONS.map((o) => (
                <option key={o}>{o}</option>
              ))}
            </select>
          </AdminField>
          <AdminField label="ジャンル" htmlFor="genre" error={errors.genre}>
            <select id="genre" name="genre" value={values.genre} onChange={set("genre")} className={inputClass(errors.genre)}>
              <option value="">選択してください</option>
              {genreOptions.map((o) => (
                <option key={o}>{o}</option>
              ))}
            </select>
          </AdminField>
          <AdminField label="あらすじ" htmlFor="synopsis" className="sm:col-span-2" error={errors.synopsis}>
            <textarea id="synopsis" name="synopsis" rows={4} value={values.synopsis} onChange={set("synopsis")} className={inputClass(errors.synopsis)} />
          </AdminField>
          <AdminField label="監督" htmlFor="director" error={errors.director}>
            <input id="director" name="director" value={values.director} onChange={set("director")} className={inputClass(errors.director)} />
          </AdminField>
          <AdminField label="配給" htmlFor="distributor" error={errors.distributor}>
            <input id="distributor" name="distributor" value={values.distributor} onChange={set("distributor")} className={inputClass(errors.distributor)} />
          </AdminField>
          <AdminField label="キャスト" htmlFor="cast" hint="1行に1名ずつ入力" className="sm:col-span-2" error={errors.cast}>
            <textarea id="cast" name="cast" rows={3} value={values.cast} onChange={set("cast")} className={inputClass(errors.cast)} />
          </AdminField>
          <AdminField label="公開状態" htmlFor="releaseStatus" required error={errors.releaseStatus}>
            <select id="releaseStatus" name="releaseStatus" value={values.releaseStatus} onChange={set("releaseStatus")} className={inputClass(errors.releaseStatus)}>
              <option value="">選択してください</option>
              {RELEASE_STATUS_OPTIONS.map((o) => (
                <option key={o}>{o}</option>
              ))}
            </select>
          </AdminField>
        </div>

        {/* ポスター画像 */}
        <div className="admin-panel h-fit">
          <AdminField label="ポスター画像" htmlFor="posterImage" error={errors.posterImage} hint="jpg / png / webp（5MBまで）">
            <div
              className="mb-3 flex w-full items-center justify-center overflow-hidden border-2 border-[#2a2a2a] bg-[#0f0f0f]"
              style={{ aspectRatio: "3 / 4.1" }}
            >
              {previewUrl ? (
                <img src={previewUrl} alt="ポスタープレビュー" className="h-full w-full object-cover" />
              ) : (
                <span className="text-[12px] text-gray-500">画像未選択</span>
              )}
            </div>
            <input
              ref={fileInputRef}
              id="posterImage"
              name="posterImage"
              type="file"
              accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
              onChange={handleImage}
              className="hidden"
            />
            <AdminButton onClick={() => fileInputRef.current?.click()} className="w-full">
              画像選択
            </AdminButton>
            {posterFile && <p className="mt-2 truncate text-[12px] text-gray-400">{posterFile.name}</p>}
          </AdminField>
        </div>

        <div className="flex justify-end gap-2 lg:col-span-2">
          <AdminButton onClick={handleCancel} disabled={submitting}>
            キャンセル
          </AdminButton>
          <AdminButton type="submit" variant="primary" disabled={submitting}>
            {submitting ? "保存中..." : "保存"}
          </AdminButton>
        </div>
      </form>

      <AdminConfirmDialog
        open={confirmOpen}
        title="入力内容の破棄"
        confirmLabel="破棄して戻る"
        danger
        onConfirm={() => router.push("/admin/movies")}
        onCancel={() => setConfirmOpen(false)}
      >
        {ADMIN_MESSAGES.discardConfirm}
      </AdminConfirmDialog>
    </>
  );
}
