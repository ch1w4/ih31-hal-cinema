FROM node:22-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

FROM node:22-alpine AS builder
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
# 管理画面が管理API に送る開発用トークン（NEXT_PUBLIC_* はビルド時に JS へ埋め込まれる）
# ※管理者ログイン未実装のための暫定。docker-compose.yml の build.args から渡す
ARG NEXT_PUBLIC_ADMIN_TOKEN=""
ARG NEXT_PUBLIC_ADMIN_SEAT_TOKEN=""
ENV NEXT_PUBLIC_ADMIN_TOKEN=$NEXT_PUBLIC_ADMIN_TOKEN
ENV NEXT_PUBLIC_ADMIN_SEAT_TOKEN=$NEXT_PUBLIC_ADMIN_SEAT_TOKEN
RUN npm run build

FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production

COPY --from=builder /app/.next/standalone ./
COPY --from=builder /app/.next/static ./.next/static
COPY --from=builder /app/public ./public

EXPOSE 3000

CMD ["node", "server.js"]
