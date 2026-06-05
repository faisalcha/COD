import type { PrismaClient } from "@prisma/client";
import { RiskSignalProvider } from "@/application/ports/RiskPorts";
import { RiskContext } from "@/domain/risk/RiskPolicy";

const AREA_MARKER = /\b(block|sector|street|st\b|road|rd\b|phase|house|flat|plot|gali|mohalla|town|colony|scheme|f-\d|g-\d|h-\d)\b/i;
const DISPOSABLE = /(mailinator|tempmail|guerrillamail|10minutemail|trashmail|yopmail)/i;

/** Gathers the risk signals from existing tables. The only layer touching Prisma. */
export class PrismaRiskSignalProvider implements RiskSignalProvider {
  constructor(private prisma: PrismaClient) {}

  async gather(input: {
    orgId: string; phone: string; address: string; city: string;
    email?: string | null; codAmountPaisa: bigint; isCod: boolean;
  }): Promise<RiskContext> {
    const since1h = new Date(Date.now() - 3_600_000);
    const since24h = new Date(Date.now() - 86_400_000);

    // History keyed on the verified phone, scoped to this org.
    const [delivered, rto, fraud, avg, phoneLastHour, addrLast24h] = await Promise.all([
      this.prisma.order.count({ where: { orgId: input.orgId, phone: input.phone, status: "DELIVERED" } }),
      this.prisma.rtoLog.count({ where: { orgId: input.orgId, order: { phone: input.phone } } }),
      this.prisma.rtoLog.count({ where: { orgId: input.orgId, reason: "FRAUD_SUSPECTED", order: { phone: input.phone } } }),
      this.prisma.order.aggregate({ where: { orgId: input.orgId, paymentType: "COD" }, _avg: { codAmount: true } }),
      this.prisma.order.count({ where: { orgId: input.orgId, phone: input.phone, createdAt: { gte: since1h } } }),
      this.prisma.order.count({ where: { orgId: input.orgId, address: input.address, createdAt: { gte: since24h } } }),
    ]);

    const orgAvgCodPaisa = avg._avg.codAmount ? BigInt(Math.round(Number(avg._avg.codAmount) * 100)) : 0n;
    const phone = input.phone || "";
    const email = (input.email || "").trim();

    return {
      priorDelivered: delivered,
      priorRto: rto,
      priorFraud: fraud,
      codAmountPaisa: input.codAmountPaisa,
      isCod: input.isCod,
      orgAvgCodPaisa,
      phoneValid: /^\+92(3\d{9})$/.test(phone),       // canonical PK mobile
      phoneIsLandline: /^\+92(2|4|5|6|7|8|9)\d{7,9}$/.test(phone), // PK area-code landline shape
      addressLength: input.address.trim().length,
      addressHasAreaMarker: AREA_MARKER.test(input.address),
      cityPresent: !!input.city.trim(),
      emailPresent: email.length > 0,
      emailLooksReal: /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) && !DISPOSABLE.test(email),
      ordersFromPhoneLastHour: phoneLastHour,
      ordersToAddressLast24h: addrLast24h,
    };
  }
}
