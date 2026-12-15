// 管理者画面 共通部品：ボタン
// 既存の .purchase-action 系クラス（チケット購入画面のボタン）をそのまま使い、
// 管理画面向けにサイズだけ小さくする（admin-action-compact / admin-action-small）
// href を渡すと Link として描画する

import Link from "next/link";
import type { ButtonHTMLAttributes, ReactNode } from "react";

type Variant = "primary" | "secondary" | "danger";
type Size = "md" | "sm";

const variantClass: Record<Variant, string> = {
  primary: "purchase-action-primary",
  secondary: "purchase-action-secondary",
  danger: "admin-action-danger",
};

function buttonClass(variant: Variant, size: Size, extra = "") {
  return `purchase-action ${variantClass[variant]} ${size === "sm" ? "admin-action-small" : "admin-action-compact"} ${extra}`.trim();
}

type Props = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: Variant;
  size?: Size;
  href?: string;
  children: ReactNode;
};

export default function AdminButton({ variant = "secondary", size = "md", href, className = "", children, type = "button", ...rest }: Props) {
  if (href && !rest.disabled) {
    return (
      <Link href={href} className={buttonClass(variant, size, className)}>
        {children}
      </Link>
    );
  }
  return (
    <button type={type} className={buttonClass(variant, size, className)} {...rest}>
      {children}
    </button>
  );
}
