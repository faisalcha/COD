/**
 * Money value object. Integer minor units (paisa) internally to avoid float
 * drift entirely. Pure — no dependency on Prisma.Decimal or any framework.
 */
export class Money {
  private constructor(private readonly paisa: bigint) {}

  static fromRupees(v: number | string): Money {
    const n = typeof v === "string" ? Number(v) : v;
    if (!Number.isFinite(n) || n < 0) return new Money(0n);
    return new Money(BigInt(Math.round(n * 100)));
  }
  static fromPaisa(p: bigint): Money { return new Money(p < 0n ? 0n : p); }
  static zero(): Money { return new Money(0n); }

  minus(o: Money): Money { return new Money(this.paisa - o.paisa); }
  plus(o: Money): Money { return new Money(this.paisa + o.paisa); }
  gt(o: Money): boolean { return this.paisa > o.paisa; }
  lt(o: Money): boolean { return this.paisa < o.paisa; }
  eq(o: Money): boolean { return this.paisa === o.paisa; }

  toPaisa(): bigint { return this.paisa; }
  toRupees(): number { return Number(this.paisa) / 100; }
}
