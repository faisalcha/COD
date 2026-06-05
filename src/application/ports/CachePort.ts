export interface CachePort {
  invalidateTag(tag: string): Promise<void>;
}
