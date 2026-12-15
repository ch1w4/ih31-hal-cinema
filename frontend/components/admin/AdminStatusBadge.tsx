// 管理者画面 共通部品：ステータスバッジ
// 状態の文字列から色（ゴールド／青／赤／グレー）を決める
// 配色は既存画面で使われている色（アクセントのゴールド、座席の青、エラーの赤）に限定している

type Tone = "gold" | "blue" | "red" | "gray";

// 状態 → 色の対応表。ここに無い状態はグレーで表示する
const TONE_MAP: Record<string, Tone> = {
  // 公開・上映状態
  公開中: "gold",
  上映中: "gold",
  公開予定: "blue",
  上映予定: "blue",
  上映前: "blue",
  公開終了: "gray",
  上映終了: "gray",
  上映回なし: "red",
  非公開: "gray",
  準備中: "gray",
  // 販売状態
  販売中: "gold",
  販売前: "blue",
  満席: "red",
  販売終了: "gray",
  // 稼働状態
  稼働中: "gold",
  停止中: "red",
  点検中: "blue",
  // 準備状況
  準備完了: "gold",
  作成中: "blue",
  未着手: "gray",
  未作成: "gray",
  情報不足: "red",
  登録済: "gold",
  不足あり: "red",
  // 座席・発券
  空席: "gray",
  販売済: "blue",
  予約中: "gold",
  販売停止: "red",
  未発券: "gray",
  発券済: "blue",
  入場済: "gold",
};

type Props = {
  status: string;
  tone?: Tone;
};

export default function AdminStatusBadge({ status, tone }: Props) {
  const t = tone ?? TONE_MAP[status] ?? "gray";
  return <span className={`admin-badge admin-badge-${t}`}>{status}</span>;
}
