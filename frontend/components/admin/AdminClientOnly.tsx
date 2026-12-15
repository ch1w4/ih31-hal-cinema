// 管理者画面 共通部品：ブラウザ側でのみ描画するラッパー
// モックデータは「今日」「現在時刻」を基準に生成しているため、
// サーバーでの事前描画とブラウザでの描画で日付がずれると hydration エラーになる。
// API 連携するまでは、管理画面の中身をブラウザでのみ描画してこれを防ぐ。

"use client";

import { useSyncExternalStore, type ReactNode } from "react";

const subscribe = () => () => {};

export default function AdminClientOnly({ children }: { children: ReactNode }) {
  // サーバー側では false、ブラウザ側では true になる
  const isClient = useSyncExternalStore(subscribe, () => true, () => false);
  if (!isClient) {
    return <div className="text-sm text-gray-400 animate-pulse">読み込み中...</div>;
  }
  return <>{children}</>;
}
