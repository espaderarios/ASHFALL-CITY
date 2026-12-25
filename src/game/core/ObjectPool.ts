/** Configuration for a reusable object pool. */
export interface ObjectPoolOptions<T> {
  /** Number of instances created up front. */
  initialSize?: number;
  /** Maximum number of instances the pool may own. */
  maxSize?: number;
  /** Restore an instance to its reusable state after it is released. */
  onRelease?: (item: T) => void;
}

/**
 * Small, dependency-free object pool for frequently reused runtime objects.
 *
 * `acquire` returns null when the configured maximum is already in use.
 * `release` returns false when the item is not currently owned by this pool,
 * which prevents accidental double-release and duplicate entries.
 */
export class ObjectPool<T> {
  private readonly available: T[] = [];
  private readonly active = new Set<T>();
  private readonly maxSize: number;
  private disposed = false;

  constructor(
    private readonly factory: () => T,
    private readonly options: ObjectPoolOptions<T> = {},
  ) {
    this.maxSize = Math.max(0, Math.floor(options.maxSize ?? Number.POSITIVE_INFINITY));
    const requestedInitialSize = Math.max(0, Math.floor(options.initialSize ?? 0));
    const initialSize = Math.min(requestedInitialSize, this.maxSize);

    for (let index = 0; index < initialSize; index += 1) {
      this.available.push(this.factory());
    }
  }

  acquire(): T | null {
    this.assertNotDisposed();

    if (this.available.length > 0) {
      const reused = this.available.pop() as T;
      this.active.add(reused);
      return reused;
    }

    if (this.active.size >= this.maxSize) return null;

    const created = this.factory();
    this.active.add(created);
    return created;
  }

  release(item: T): boolean {
    if (this.disposed || !this.active.has(item)) return false;

    this.active.delete(item);
    try {
      this.options.onRelease?.(item);
    } catch (error) {
      // Keep ownership explicit if the reset callback fails. The caller can
      // still inspect or dispose the item rather than silently losing it.
      this.active.add(item);
      throw error;
    }

    this.available.push(item);
    return true;
  }

  /** Number of instances currently checked out. */
  get activeCount(): number {
    return this.active.size;
  }

  /** Number of reusable instances waiting in the pool. */
  get availableCount(): number {
    return this.available.length;
  }

  /** Dispose all owned instances and permanently close this pool. */
  dispose(disposeItem?: (item: T) => void): void {
    if (this.disposed) return;
    this.disposed = true;

    const ownedItems = new Set<T>([...this.available, ...this.active]);
    this.available.length = 0;
    this.active.clear();

    if (disposeItem) {
      for (const item of ownedItems) disposeItem(item);
    }
  }

  private assertNotDisposed(): void {
    if (this.disposed) {
      throw new Error("Cannot acquire an item from a disposed ObjectPool.");
    }
  }
}
