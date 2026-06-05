import { redirect } from "next/navigation";
import { readSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { Nav } from "@/components/Nav";

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const session = await readSession();
  if (!session) redirect("/login");
  const org = await db.org.findUnique({ where: { id: session.orgId } });
  return (
    <div className="flex min-h-screen">
      <Nav orgName={org?.name ?? "Workspace"} />
      <main className="grid-tex flex-1 overflow-x-hidden p-8">{children}</main>
    </div>
  );
}
