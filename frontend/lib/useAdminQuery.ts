// 管理者画面：API からのデータ取得フック
// 読込中・取得失敗・再読込をまとめて扱う。key が変わると取得し直す（古いリクエストの結果は捨てる）

"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AdminApiError, errorMessage } from "./adminApi";
import { ADMIN_MESSAGES } from "./adminMessages";

export type AdminQuery<T> = {
  data: T | null;
  loading: boolean;
  error: string | null;
  /** 取得失敗時の HTTP ステータス（404 なら「見つかりません」として扱う。通信エラーは 0） */
  errorStatus: number | null;
  reload: () => void;
  setData: (updater: (prev: T | null) => T | null) => void;
};

export function useAdminQuery<T>(key: string | null, fetcher: () => Promise<T>): AdminQuery<T> {
  const [data, setDataState] = useState<T | null>(null);
  const [loading, setLoading] = useState(key !== null);
  const [error, setError] = useState<string | null>(null);
  const [errorStatus, setErrorStatus] = useState<number | null>(null);
  const [nonce, setNonce] = useState(0);
  const fetcherRef = useRef(fetcher);
  fetcherRef.current = fetcher;

  useEffect(() => {
    if (key === null) {
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);
    setErrorStatus(null);
    fetcherRef
      .current()
      .then((result) => {
        if (!cancelled) setDataState(result);
      })
      .catch((e: unknown) => {
        if (cancelled) return;
        setError(errorMessage(e, ADMIN_MESSAGES.loadError));
        setErrorStatus(e instanceof AdminApiError ? e.status : 0);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [key, nonce]);

  const reload = useCallback(() => setNonce((n) => n + 1), []);
  const setData = useCallback((updater: (prev: T | null) => T | null) => setDataState(updater), []);

  return { data, loading, error, errorStatus, reload, setData };
}
