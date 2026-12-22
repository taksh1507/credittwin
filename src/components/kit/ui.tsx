"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { ArrowRight, ArrowUpRight, ChevronRight, CircleCheck, Info, TriangleAlert } from "lucide-react";

export function PageHead({ title, sub, action }: { title: string; sub: ReactNode; action?: ReactNode }) {
  return (
    <div className="head between">
      <div>
        <h1>{title}</h1>
        <p>{sub}</p>
      </div>
      {action}
    </div>
  );
}

export function Tabs({ label, items }: { label: string; items: { href: string; label: string; icon: ReactNode }[] }) {
  const path = usePathname();
  return (
    <nav className="scen" aria-label={label}>
      {items.map((t) => (
        <Link key={t.href} href={t.href} className={path === t.href ? "sel" : ""} aria-current={path === t.href ? "page" : undefined}>
          {t.icon}
          {t.label}
        </Link>
      ))}
    </nav>
  );
}

export function Notice({ tone = "good", children, role }: { tone?: "good" | "warn" | "tip"; children: ReactNode; role?: "status" | "alert" }) {
  const Icon = tone === "good" ? CircleCheck : tone === "warn" ? TriangleAlert : Info;
  return (
    <div className={`notice ${tone === "warn" ? "warn" : tone === "tip" ? "tip" : ""}`} role={role}>
      <Icon size={18} aria-hidden="true" />
      <div>{children}</div>
    </div>
  );
}

export function Pill({ children, icon, tone }: { children: ReactNode; icon?: ReactNode; tone?: "warn" | "plain" }) {
  return (
    <span className={tone === "plain" ? "tag" : tone === "warn" ? "pill warn" : "pill"}>
      {icon}
      {children}
    </span>
  );
}

export function RowLink({ href, icon, tone, title, note }: { href: string; icon: ReactNode; tone?: "blue" | "orange" | "purple"; title: string; note: ReactNode }) {
  return (
    <Link href={href} className="item rowlink between">
      <span className="row">
        <span className={`ico ${tone ?? ""}`} aria-hidden="true">{icon}</span>
        <span>
          <b>{title}</b>
          <small>{note}</small>
        </span>
      </span>
      <ChevronRight size={18} aria-hidden="true" />
    </Link>
  );
}

export const Line = ({ label, value, tone }: { label: ReactNode; value: ReactNode; tone?: "red" | "green" }) => (
  <div className="item between">
    <small>{label}</small>
    <b className={tone}>{value}</b>
  </div>
);

export const Arrow = () => <ArrowRight size={18} aria-hidden="true" />;
export const OutArrow = () => <ArrowUpRight size={17} aria-hidden="true" />;

export function Skeleton({ label = "Working out your figures…" }: { label?: string }) {
  return (
    <div className="stack" role="status">
      <span className="sr-only">{label}</span>
      <div className="skeleton tall" />
      <div className="skeleton" />
      <div className="skeleton" />
    </div>
  );
}

export function ErrorBox({ message, retry }: { message: string; retry?: () => void }) {
  return (
    <div className="notice warn" role="alert">
      <TriangleAlert size={18} aria-hidden="true" />
      <div className="fill">{message}</div>
      {retry && <button type="button" className="btn out mini" onClick={retry}>Retry</button>}
    </div>
  );
}
