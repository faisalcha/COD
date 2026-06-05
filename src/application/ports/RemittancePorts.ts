export interface RemittanceLine { cn: string; amountRupees: number; date?: string; }
export interface MatchWrite { cn: string; remittedPaisa: bigint; status: string; variancePaisa: bigint; date: Date; }

export interface RemittanceRepo {
  startOrResumeRun(orgId: string, fingerprint: string, lineCount: number): Promise<{ runId: string; alreadyDone: boolean }>;
  completeRun(runId: string, summary: object): Promise<void>;
}
export interface ReconRepo {
  findExpectedByCns(orgId: string, cns: string[]): Promise<Map<string, bigint>>;
  batchUpdateMatches(orgId: string, writes: MatchWrite[]): Promise<number>;
  sweepLeakage(orgId: string, cutoff: Date, limit: number): Promise<number>;
}
