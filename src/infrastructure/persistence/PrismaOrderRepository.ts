import type { Prisma } from "@prisma/client";
import { OrderRepository } from "@/application/ports/OrderRepository";
import { Order } from "@/domain/order/Order";
import { Money } from "@/domain/shared/Money";
import { OrderStatus } from "@/domain/order/OrderStatus";

/** Maps between the persistence row and the domain entity. */
export class PrismaOrderRepository implements OrderRepository {
  constructor(private tx: Prisma.TransactionClient) {}

  async findByCn(orgId: string, cn: string): Promise<Order | null> {
    const r = await this.tx.order.findFirst({
      where: { orgId, cn },
      select: { id: true, orgId: true, cn: true, status: true, paymentType: true, codAmount: true, phone: true, customerName: true },
    });
    if (!r) return null;
    return new Order({
      id: r.id, orgId: r.orgId, cn: r.cn, status: r.status as OrderStatus,
      paymentType: r.paymentType as "COD" | "PREPAID",
      codAmount: Money.fromRupees(r.codAmount.toString()),
      phone: r.phone, customerName: r.customerName,
    });
  }

  async save(order: Order): Promise<void> {
    const s = order.snapshot();
    await this.tx.order.update({
      where: { id: s.id },
      data: { status: s.status, statusAt: new Date() },
    });
  }
}
