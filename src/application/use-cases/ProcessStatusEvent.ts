import { UnitOfWork } from "../ports/OrderRepository";
import { CourierGateway } from "../ports/CourierGateway";
import { CachePort } from "../ports/CachePort";
import { OrderStatus } from "@/domain/order/OrderStatus";

const DASHBOARD_AFFECTING = new Set<OrderStatus>(["DELIVERED", "RTO_INITIATED", "RTO_RECEIVED", "BOOKED"]);

/**
 * Processes one inbox row. Orchestration only: it asks the Order *entity* to
 * decide the transition (domain), then performs the resulting effects through
 * ports inside a single unit of work. No DB/Redis/HTTP types appear here.
 */
export class ProcessStatusEvent {
  constructor(
    private uow: UnitOfWork,
    private courier: CourierGateway,
    private cache: CachePort
  ) {}

  async execute(inboxId: string) {
    return this.uow.run(async (ctx) => {
      const row = await ctx.inbox.load(inboxId);
      if (!row || row.done) return { ok: true, skipped: true };

      const parsed = this.courier.parsePush(row.courier, row.payload);
      if (!parsed) { await ctx.inbox.markDone(inboxId, "malformed"); return { ok: false, reason: "MALFORMED" }; }

      const next = this.courier.normalizeStatus(row.courier, parsed.rawStatus);
      if (!next) { await ctx.inbox.markDone(inboxId, `unmapped:${parsed.rawStatus}`); return { ok: true, unmapped: true }; }

      const order = await ctx.orders.findByCn(row.orgId, parsed.cn);
      if (!order) { await ctx.inbox.markDone(inboxId, "orphan"); return { ok: true, orphan: true }; }

      // DOMAIN decides; application executes.
      const outcome = order.applyCourierStatus(next);

      if (outcome.changed) {
        await ctx.orders.save(order);
        if (outcome.notify) {
          await ctx.outbox.enqueue({
            type: "whatsapp",
            dedupKey: `wa:${order.id}:${next}`,
            payload: { phone: order.phone, template: next.toLowerCase(), vars: { name: order.customerName, cn: parsed.cn } },
          });
        }
      }
      if (outcome.isRto) await ctx.rtoLog.record(row.orgId, order.id, row.courier);
      if (outcome.startsReconciliation) {
        await ctx.reconciliations.ensurePending(row.orgId, order.id, parsed.cn, order.codAmount.toPaisa());
      }
      await ctx.inbox.markDone(inboxId);

      // Cache invalidation is a post-commit concern; only when it matters.
      if (outcome.changed && DASHBOARD_AFFECTING.has(next)) {
        // fire-and-forget outside the tx semantics
        this.cache.invalidateTag(`org:${row.orgId}`).catch(() => {});
      }
      return { ok: true, status: next, regressed: !outcome.changed };
    });
  }
}
