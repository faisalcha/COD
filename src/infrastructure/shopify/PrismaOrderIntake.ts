import type { PrismaClient } from "@prisma/client";
import { OrderIntakePort, InboundOrder } from "@/application/ports/ShopifyPorts";

export class PrismaOrderIntake implements OrderIntakePort {
  constructor(private prisma: PrismaClient) {}

  async upsertConfirmedOrder(o: InboundOrder) {
    // Idempotent on (orgId, externalId) — re-sent orders/updated webhooks
    // don't create duplicates; they refresh mutable fields only.
    const existing = await this.prisma.order.findUnique({
      where: { orgId_externalId: { orgId: o.orgId, externalId: o.externalId } },
      select: { id: true },
    });
    if (existing) {
      await this.prisma.order.update({
        where: { id: existing.id },
        data: {
          customerName: o.customerName, phone: o.phone, address: o.address, city: o.city,
          // never overwrite cn/status — fulfillment may already be in flight
        },
      });
      return { orderId: existing.id, created: false };
    }
    const created = await this.prisma.order.create({
      data: {
        orgId: o.orgId, externalId: o.externalId, channel: "shopify",
        customerName: o.customerName, phone: o.phone, address: o.address, city: o.city,
        orderValue: (Number(o.orderValuePaisa) / 100).toString(),
        codAmount: (Number(o.codAmountPaisa) / 100).toString(),
        paymentType: o.paymentType, status: "NEW",
      },
      select: { id: true },
    });
    return { orderId: created.id, created: true };
  }
}
