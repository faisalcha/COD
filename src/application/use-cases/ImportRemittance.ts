import { RemittancePolicy } from "@/domain/reconciliation/RemittancePolicy";
import { RemittanceLine, MatchWrite, RemittanceRepo, ReconRepo } from "../ports/RemittancePorts";
import { CachePort } from "../ports/CachePort";
import { Clock } from "../ports/Clock";

const GRACE_DAYS = Number(process.env.LEAKAGE_GRACE_DAYS ?? 14);
const CHUNK = 500;
const LEAKAGE_BATCH = 1000;

export class ImportRemittance {
  constructor(
    private remit: RemittanceRepo,
    private recon: ReconRepo,
    private cache: CachePort,
    private clock: Clock
  ) {}

  async execute(orgId: string, fingerprint: string, lines: RemittanceLine[]) {
    const summary = { matched: 0, short: 0, over: 0, unremitted: 0, unknown: 0, skipped: 0 };

    // R1: resume a non-DONE run; only a genuinely completed run is a no-op.
    const { runId, alreadyDone } = await this.remit.startOrResumeRun(orgId, fingerprint, lines.length);
    if (alreadyDone) return { duplicate: true, summary };

    // Validate + dedup (last write wins per cn).
    const clean = new Map<string, RemittanceLine>();
    for (const l of lines) {
      const cn = String(l?.cn ?? "").trim();
      const amt = Number(l?.amountRupees);
      if (!cn || !Number.isFinite(amt) || amt < 0) { summary.skipped++; continue; }
      clean.set(cn, { cn, amountRupees: amt, date: l.date });
    }

    const cns = [...clean.keys()];
    const expected = await this.recon.findExpectedByCns(orgId, cns);

    // R2: build writes, flush in chunks (batched, not per-line).
    let buffer: MatchWrite[] = [];
    const flush = async () => {
      if (buffer.length === 0) return;
      await this.recon.batchUpdateMatches(orgId, buffer);
      buffer = [];
    };

    for (const line of clean.values()) {
      const exp = expected.get(line.cn);
      if (exp === undefined) { summary.unknown++; continue; } // R3: absence = unknown, never silent
      const remitted = RemittancePolicy.toPaisa(line.amountRupees);
      const { status, variancePaisa } = RemittancePolicy.classify(exp, remitted);
      summary[status === "MATCHED" ? "matched" : status === "SHORT" ? "short" : "over"]++;
      buffer.push({ cn: line.cn, remittedPaisa: remitted, status, variancePaisa, date: line.date ? new Date(line.date) : this.clock.now() });
      if (buffer.length >= CHUNK) await flush();
    }
    await flush();

    // R5: bounded, age-based leakage sweep — loop in batches until drained.
    const cutoff = new Date(this.clock.now().getTime() - GRACE_DAYS * 86_400_000);
    let leaked = 0, n = 0;
    do { n = await this.recon.sweepLeakage(orgId, cutoff, LEAKAGE_BATCH); leaked += n; } while (n === LEAKAGE_BATCH);
    summary.unremitted = leaked;

    await this.remit.completeRun(runId, summary);
    await this.cache.invalidateTag(`org:${orgId}`).catch(() => {});
    return { runId, summary };
  }
}
