// Google OAuth の結果を保存し、おすすめを表示する上映中ページへ移動する。
"use client";

import { Suspense, useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";

function AuthSuccessContent() {
  const router = useRouter();
  const searchParams = useSearchParams();

  useEffect(() => {
    const token = searchParams.get("token");
    const userEncoded = searchParams.get("user");
    if (!token || !userEncoded) {
      router.replace("/login");
      return;
    }

    try {
      const user = JSON.parse(atob(userEncoded));
      localStorage.setItem("authToken", token);
      localStorage.setItem("userInfo", JSON.stringify(user));
      localStorage.removeItem("recommendedMovies");
      router.replace("/now-showing");
    } catch {
      router.replace("/login");
    }
  }, [searchParams, router]);

  return (
    <div className="min-h-screen bg-[#0f0f0f] flex items-center justify-center">
      <h1 className="text-xl font-medium text-white">ログイン中...</h1>
    </div>
  );
}

export default function AuthSuccessPage() {
  return (
    <Suspense fallback={
      <div className="min-h-screen bg-[#0f0f0f] flex items-center justify-center">
        <p className="text-gray-400">読み込み中...</p>
      </div>
    }>
      <AuthSuccessContent />
    </Suspense>
  );
}
