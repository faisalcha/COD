import { ReactNode } from "react";

export function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <div className={`rounded-xl border border-line bg-panel/80 backdrop-blur ${className}`}>{children}</div>
  );
}

export function Badge({ tone = "muted", children }: { tone?: string; children: ReactNode }) {
  const map: Record<string, string> = {
    accent: "bg-accent/12 text-accent border-accent/30",
    warn: "bg-warn/12 text-warn border-warn/30",
    danger: "bg-danger/12 text-danger border-danger/30",
    info: "bg-info/12 text-info border-info/30",
    muted: "bg-white/5 text-muted border-line",
  };
  return (
    <span className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs font-medium ${map[tone] ?? map.muted}`}>
      {children}
    </span>
  );
}

export function Button({
  children, type = "button", variant = "primary", className = "", ...props
}: any) {
  const styles: Record<string, string> = {
    primary: "bg-accent text-ink hover:brightness-110",
    ghost: "border border-line text-white hover:bg-white/5",
    danger: "bg-danger text-white hover:brightness-110",
  };
  return (
    <button
      type={type}
      className={`rounded-lg px-3.5 py-2 text-sm font-semibold transition disabled:opacity-50 ${styles[variant]} ${className}`}
      {...props}
    >
      {children}
    </button>
  );
}

export function Field({ label, ...props }: any) {
  return (
    <label className="block">
      <span className="mb-1 block text-xs font-medium text-muted">{label}</span>
      <input
        className="w-full rounded-lg border border-line bg-ink px-3 py-2 text-sm outline-none focus:border-accent/60"
        {...props}
      />
    </label>
  );
}
