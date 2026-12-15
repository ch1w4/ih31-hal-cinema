import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  experimental: {
    // rewrites のプロキシは既定で30秒で接続を切る（socket hang up / ECONNRESET）。
    // チャットボットはOllamaのモデル読み込みや再考リトライで30秒を超えることがあるため延長する。
    // backend/chatbot.py の最悪ケース（120秒 × 最大3回）より長くしておく。
    proxyTimeout: 400_000,
  },
  // ブラウザからの /backend/* リクエストを、Next.js サーバー内部で
  // backend コンテナ（Docker内部ネットワーク）へ転送する。
  // これにより公開ドメインが何であっても、ブラウザは常に同一オリジンだけを見ればよくなる。
  async rewrites() {
    const backendUrl = process.env.INTERNAL_API_URL ?? "http://backend:5000";
    return [{ source: "/backend/:path*", destination: `${backendUrl}/:path*` }];
  },
};

export default nextConfig;
