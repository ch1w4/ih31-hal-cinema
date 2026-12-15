// 映画追加（設計書 No.3）／映画編集 共通フォーム
// /admin/movies/new と /admin/movies/[id]/edit の両方で使う（movieId があれば編集モード）
// 保存は API 未連携のため console.log のみ行い、映画一覧へ戻って完了メッセージを表示する

"use client";

import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import AdminPageHeader from "@/components/admin/AdminPageHeader";
import AdminField, { inputClass } from "@/components/admin/AdminField";
import AdminButton from "@/components/admin/AdminButton";
import AdminNotice from "@/components/admin/AdminNotice";
import { AdminConfirmDialog } from "@/components/admin/AdminDialog";
import { ADMIN_MESSAGES } from "@/lib/adminMessages";
import { GENRE_OPTIONS, RATING_OPTIONS, RELEASE_STATUS_OPTIONS, getAdminMovie, isValidDate } from "@/lib/adminMockData";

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

type Errors = Partial<Record<keyof FormValues | "posterImage", string>>;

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

const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];
const IMAGE_EXT = /\.(jpe?g|png|webp)$/i;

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
  const router = useRouter();
  const isEdit = !!movieId;
  const original = movieId ? getAdminMovie(movieId) : undefined;

  const initial: FormValues = original
    ? {
        movieTitle: original.movieTitle,
        movieTitleKana: original.movieTitleKana,
        releaseDate: original.releaseDate,
        runtimeMinutes: String(original.runtimeMinutes),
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

  if (isEdit && !original) {
    return (
      <>
        <AdminPageHeader title="映画編集" screenNo={3} />
        <AdminNotice tone="error" className="mb-4">
          {ADMIN_MESSAGES.notFound("作品")}
        </AdminNotice>
        <AdminButton href="/admin/movies">映画一覧へ戻る</AdminButton>
      </>
    );
  }

  const isDirty = posterFile !== null || (Object.keys(values) as (keyof FormValues)[]).some((k) => values[k] !== initial[k]);

  const set = (key: keyof FormValues) => (e: ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
    setValues((v) => ({ ...v, [key]: e.target.value }));
    setErrors((er) => ({ ...er, [key]: undefined }));
  };

  // 画像選択：形式をチェックしてプレビュー表示
  const handleImage = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!IMAGE_TYPES.includes(file.type) && !IMAGE_EXT.test(file.name)) {
      setErrors((er) => ({ ...er, posterImage: ADMIN_MESSAGES.imageFormat }));
      e.target.value = "";
      return;
    }
    setErrors((er) => ({ ...er, posterImage: undefined }));
    setPosterFile(file);
    setPreviewUrl(URL.createObjectURL(file));
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const found = validate(values);
    if (errors.posterImage) found.posterImage = errors.posterImage;
    setErrors(found);
    if (Object.values(found).some(Boolean)) return;

    // API 未連携のため送信内容をログ出力するだけ
    console.log(isEdit ? "[admin] 映画更新" : "[admin] 映画登録", {
      movieId: movieId ?? "(新規)",
      ...values,
      runtimeMinutes: Number(values.runtimeMinutes),
      posterImage: posterFile ? posterFile.name : original?.posterImage ?? "",
    });
    router.push(`/admin/movies?saved=${isEdit ? "updated" : "created"}`);
  };

  // キャンセル：入力済みなら破棄確認
  const handleCancel = () => {
    if (isDirty) setConfirmOpen(true);
    else router.push("/admin/movies");
  };

  const hasErrors = Object.values(errors).some(Boolean);

  return (
    <>
      <AdminPageHeader
        title={isEdit ? "映画編集" : "映画追加"}
        screenNo={3}
        description={isEdit ? `作品ID ${movieId} の情報を編集します。` : "新しい作品を登録します。"}
      />

      {hasErrors && (
        <AdminNotice tone="error" className="mb-5">
          入力内容に誤りがあります。各項目のメッセージを確認してください。
        </AdminNotice>
      )}

      <form onSubmit={handleSubmit} noValidate className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_260px]">
        <div className="admin-panel grid grid-cols-1 gap-4 sm:grid-cols-2">
          <AdminField label="作品名" htmlFor="movieTitle" required error={errors.movieTitle}>
            <input id="movieTitle" name="movieTitle" value={values.movieTitle} onChange={set("movieTitle")} className={inputClass(errors.movieTitle)} />
          </AdminField>
          <AdminField label="作品名カナ" htmlFor="movieTitleKana">
            <input id="movieTitleKana" name="movieTitleKana" value={values.movieTitleKana} onChange={set("movieTitleKana")} className="admin-input" />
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
          <AdminField label="ジャンル" htmlFor="genre">
            <select id="genre" name="genre" value={values.genre} onChange={set("genre")} className="admin-input">
              <option value="">選択してください</option>
              {GENRE_OPTIONS.map((o) => (
                <option key={o}>{o}</option>
              ))}
            </select>
          </AdminField>
          <AdminField label="あらすじ" htmlFor="synopsis" className="sm:col-span-2">
            <textarea id="synopsis" name="synopsis" rows={4} value={values.synopsis} onChange={set("synopsis")} className="admin-input" />
          </AdminField>
          <AdminField label="監督" htmlFor="director">
            <input id="director" name="director" value={values.director} onChange={set("director")} className="admin-input" />
          </AdminField>
          <AdminField label="配給" htmlFor="distributor">
            <input id="distributor" name="distributor" value={values.distributor} onChange={set("distributor")} className="admin-input" />
          </AdminField>
          <AdminField label="キャスト" htmlFor="cast" hint="1行に1名ずつ入力" className="sm:col-span-2">
            <textarea id="cast" name="cast" rows={3} value={values.cast} onChange={set("cast")} className="admin-input" />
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
          <AdminField label="ポスター画像" htmlFor="posterImage" error={errors.posterImage} hint="jpg / png / webp">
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
          <AdminButton onClick={handleCancel}>キャンセル</AdminButton>
          <AdminButton type="submit" variant="primary">
            保存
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
