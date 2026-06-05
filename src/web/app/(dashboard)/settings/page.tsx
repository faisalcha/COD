import { db } from "@/lib/db";
import { requireOrg } from "@/lib/tenant";
import { Card, Badge } from "@/components/ui";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const { orgId } = await requireOrg();
  const org = await db.org.findUnique({ where: { id: orgId }, include: { couriers: true } });
  const base = process.env.APP_URL || "https://your-domain";
  const webhookUrl = `${base}/api/webhooks/courier/${org?.webhookId}`;

  return (
    <div className="rise max-w-3xl">
      <h1 className="mb-1 font-display text-3xl font-extrabold">Settings</h1>
      <p className="mb-6 text-sm text-muted">Connect couriers and wire up status callbacks.</p>

      <Card className="mb-5 p-5">
        <h2 className="mb-2 font-display text-lg font-bold">Courier status webhook</h2>
        <p className="mb-3 text-sm text-muted">
          Register this URL as your callback in each courier's merchant panel (PostEx webhook / Leopards LCS-Push).
          Status updates flow in automatically — idempotent and deduplicated.
        </p>
        <code className="num block break-all rounded-lg border border-line bg-ink p-3 text-sm text-accent">
          {webhookUrl}
        </code>
      </Card>

      <Card className="p-5">
        <h2 className="mb-3 font-display text-lg font-bold">Couriers</h2>
        <div className="space-y-3">
          {org?.couriers.map((c) => (
            <div key={c.id} className="flex items-center justify-between rounded-lg border border-line bg-panel2 px-4 py-3">
              <div>
                <div className="font-medium">{c.courier}</div>
                <div className="text-xs text-muted">
                  settlement: {c.settlementModel === "ADVANCE" ? "advance (upfront COD)" : "on delivery"}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <Badge tone={c.apiKey ? "accent" : "warn"}>{c.apiKey ? "live" : "mock"}</Badge>
                <Badge tone={c.enabled ? "accent" : "muted"}>{c.enabled ? "enabled" : "off"}</Badge>
              </div>
            </div>
          ))}
        </div>
        <p className="mt-4 text-xs text-muted">
          In mock mode (no API key set), bookings generate test consignment numbers so you can run the full flow
          before wiring real courier credentials.
        </p>
      </Card>
    </div>
  );
}
