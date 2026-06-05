import { OrderStatus } from "@/domain/order/OrderStatus";

/** Outbound courier integration contract. Infra implements per courier. */
export interface CourierGateway {
  parsePush(courier: string, body: unknown): { cn: string; rawStatus: string } | null;
  normalizeStatus(courier: string, rawStatus: string): OrderStatus | null;
}
