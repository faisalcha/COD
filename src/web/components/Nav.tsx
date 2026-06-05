"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";

const LINKS = [
  { href: "/dashboard", label: "Overview" },
  { href: "/orders", label: "Orders" },
  { href: "/reconciliation", label: "Reconciliation" },
  { href: "/settings", label: "Settings" },
];

export function Nav({ orgName }: { orgName: string }) {
  const path = usePathname();
  const router = useRouter();
  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
  }
  return (
    <aside className="flex w-60 shrink-0 flex-col border-r border-line bg-panel/60 p-5">
      <div className="mb-8 flex items-center gap-2">
        <div className="h-7 w-7 rounded-md bg-accent" />
        <div>
          <div className="font-display text-lg font-extrabold leading-none">COD Autopilot</div>
          <div className="text-[11px] text-muted">{orgName}</div>
        </div>
      </div>
      <nav className="flex flex-1 flex-col gap-1">
        {LINKS.map((l) => {
          const active = path === l.href || path.startsWith(l.href + "/");
          return (
            <Link
              key={l.href}
              href={l.href}
              className={`rounded-lg px-3 py-2 text-sm font-medium transition ${
                active ? "bg-accent/12 text-accent" : "text-muted hover:bg-white/5 hover:text-white"
              }`}
            >
              {l.label}
            </Link>
          );
        })}
      </nav>
      <button onClick={logout} className="mt-4 rounded-lg px-3 py-2 text-left text-sm text-muted hover:bg-white/5 hover:text-white">
        Sign out
      </button>
    </aside>
  );
}
