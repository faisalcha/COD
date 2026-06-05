/** Pure remittance classification in integer paisa (no float drift). */
export const RemittancePolicy = {
  classify(expectedPaisa: bigint, remittedPaisa: bigint): { status: "MATCHED" | "SHORT" | "OVER"; variancePaisa: bigint } {
    const variancePaisa = expectedPaisa - remittedPaisa;
    if (variancePaisa > 0n) return { status: "SHORT", variancePaisa };
    if (variancePaisa < 0n) return { status: "OVER", variancePaisa };
    return { status: "MATCHED", variancePaisa: 0n };
  },
  toPaisa(rupees: number | string): bigint {
    const n = typeof rupees === "string" ? Number(rupees) : rupees;
    return Number.isFinite(n) && n >= 0 ? BigInt(Math.round(n * 100)) : 0n;
  },
};
