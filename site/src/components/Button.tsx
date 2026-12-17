import type { ReactNode } from "react";
import { Link } from "react-router-dom";

type Props = {
  children: ReactNode;
  variant?: "primary" | "ghost";
  small?: boolean;
  to?: string;
  href?: string;
  onClick?: () => void;
  className?: string;
};

export function Button({ children, variant = "primary", small, to, href, onClick, className = "" }: Props) {
  const base =
    "inline-flex items-center justify-center gap-3 rounded-full font-medium no-underline cursor-pointer transition-[background-color,translate,box-shadow] duration-200 ease-out active:translate-y-px " +
    (small ? "min-h-10 px-4 text-sm " : "min-h-[50px] px-6 ");
  const look =
    variant === "primary"
      ? "bg-accent text-accent-ink hover:bg-heat-4 hover:-translate-y-0.5 hover:shadow-[0_18px_40px_-14px_color-mix(in_oklab,var(--color-accent)_70%,transparent)]"
      : "bg-transparent text-ink shadow-[inset_0_0_0_1px_var(--color-rule)] hover:bg-paper-2 hover:shadow-[inset_0_0_0_1px_color-mix(in_oklab,var(--color-ink)_30%,transparent)]";
  const cls = `${base}${look} ${className}`;
  if (to) return <Link to={to} className={cls}>{children}</Link>;
  if (href) return <a href={href} className={cls}>{children}</a>;
  return <button type="button" onClick={onClick} className={cls}>{children}</button>;
}
