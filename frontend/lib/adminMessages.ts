// 管理者画面で使うメッセージ定数
// 設計書ではメッセージID・文言が「要定義」のため、ここに日本語の仮文言をまとめておく
// 正式な文言が決まったらこのファイルだけを差し替えればよいようにしている

export const ADMIN_MESSAGES = {
  // ---- 共通 ----
  required: (label: string) => `${label}を入力してください。`,
  requiredSelect: (label: string) => `${label}を選択してください。`,
  invalidDate: (label: string) => `${label}に正しい日付を入力してください。`,
  dateRange: (from: string, to: string) => `${from}は${to}以前の日付を指定してください。`,
  selectRow: (target: string) => `${target}を一覧から選択してください。`,
  saved: "保存しました。",
  created: "登録しました。",
  updated: "更新しました。",
  discardConfirm: "入力内容が破棄されます。よろしいですか？",
  noData: "該当するデータはありません（0件）。",
  loadError: "データの取得に失敗しました。時間をおいて再度お試しください。",
  notFound: (target: string) => `指定された${target}が見つかりません。`,
  noPermission: "この操作を行う権限がありません。",
  saveError: "保存に失敗しました。時間をおいて再度お試しください。",

  // ---- 映画 ----
  runtimePositiveInt: "上映時間は1以上の整数で入力してください。",
  imageFormat: "画像は jpg / png / webp 形式のファイルを選択してください。",
  imageSize: "画像は5MB以下のファイルを選択してください。",
  movieHasShows: "上映回が紐づいている作品は削除できません。公開状態の変更で管理してください。",

  // ---- 上映予定作品 ----
  profileIncomplete: (items: string[]) => `作品情報が不足しています：${items.join("、")}`,

  // ---- 上映回 ----
  showOverlap: (detail: string) => `同じスクリーンの既存上映回と時間が重複しています（${detail}）。`,
  showMaintenance: (period: string) => `スクリーンの点検期間（${period}）と重複しています。`,
  salesRange: "販売開始日時は販売終了日時以前にしてください。",
  salesEndBeforeShow: "販売終了日時は上映開始より前にしてください。",
  screenNotOperating: "稼働中のスクリーンを選択してください。",

  // ---- スクリーン ----
  screenNoDuplicate: "このスクリーン番号は既に使用されています。",
  seatIdDuplicate: (ids: string[]) => `座席IDが重複しています：${ids.join("、")}`,
  seatLayoutEmpty: "座席配置に通常席が1席以上必要です。",
  seatLocked: (seatId: string) => `${seatId} は予約・販売済みのため、通路・無効席に変更できません。`,
  businessHoursRange: "営業時間の開始は終了より前にしてください。",

  // ---- 座席・予約状況 ----
  selectShow: "上映回を選択すると座席マップが表示されます。",
  operationReasonRequired: "販売停止・解除の理由を入力してください。",
  reservationNotFound: "該当する予約が見つかりません。",
  seatNotStoppable: "空席のみ販売停止にできます。",
  seatNotResumable: "販売停止中の座席のみ解除できます。",
} as const;
