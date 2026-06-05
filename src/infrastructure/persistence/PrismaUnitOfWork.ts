import type { PrismaClient, Prisma } from "@prisma/client";
import { UnitOfWork, TxContext } from "@/application/ports/OrderRepository";
import { PrismaOrderRepository } from "./PrismaOrderRepository";
import { PrismaMiscRepositories } from "./PrismaMiscRepositories";

/** Adapts Prisma's $transaction to the abstract UnitOfWork port. */
export class PrismaUnitOfWork implements UnitOfWork {
  constructor(private prisma: PrismaClient) {}

  run<T>(work: (ctx: TxContext) => Promise<T>): Promise<T> {
    return this.prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      const misc = new PrismaMiscRepositories(tx);
      const ctx: TxContext = {
        orders: new PrismaOrderRepository(tx),
        reconciliations: misc,
        rtoLog: misc,
        outbox: misc,
        inbox: misc,
      };
      return work(ctx);
    });
  }
}
