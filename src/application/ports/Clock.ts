// Injecting the clock keeps use cases deterministic and testable.
export interface Clock { now(): Date; }
