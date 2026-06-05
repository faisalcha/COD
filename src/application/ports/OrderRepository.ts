import { Order } from "@/domain/order/Order";

export interface UnitOfWork {
  // a transactional boundary; the concrete impl wraps Prisma's $transaction
  run<T>(work: (ctx: TxContext) => Promise<T>): Promise<T>;
}

export interface TxContext {
  orders: OrderRepository;
  reconciliations: ReconciliationRepository;
  rtoLog: RtoLogRepository;
  outbox: OutboxPort;
  inbox: InboxRepository;
}

export interface OrderRepository {
  findByCn(orgId: string, cn: string): Promise<Order | null>;
  save(order: Order): Promise<void>;
}

export interface ReconciliationRepository {
  ensurePending(orgId: string, orderId: string, cn: string, expectedPaisa: bigint): Promise<void>;
}

export interface RtoLogRepository {
  record(orgId: string, orderId: string, courier: string): Promise<void>;
}

export interface InboxRepository {
  insertIfNew(orgId: string, courier: string, hash: string, payload: unknown): Promise<string | null>;
  load(id: string): Promise<{ id: string; orgId: string; courier: string; payload: unknown; done: boolean } | null>;
  markDone(id: string, note?: string): Promise<void>;
}
