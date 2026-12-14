import { AsyncLocalStorage } from 'node:async_hooks';
import { UpstreamError, AbortedError } from '../core/errors';
import type { FetchImpl } from '../core/request';
class Budget {
  left = 30;
  active = 0;
  perHost = new Map<string, number>();
  pending = new Set<() => void>();
  async run(url: string, fetcher: () => Promise<Response>, signal?: AbortSignal | null) {
    const host = new URL(url).hostname;
    while (this.active >= 4 || (this.perHost.get(host) ?? 0) >= 2) {
      if (signal?.aborted) throw new AbortedError();
      await new Promise<void>((done) => {
        const wake = () => {
          this.pending.delete(wake);
          signal?.removeEventListener('abort', wake);
          done();
        };
        this.pending.add(wake);
        signal?.addEventListener('abort', wake, { once: true });
      });
    }
    if (signal?.aborted) throw new AbortedError();
    if (this.left-- <= 0)
      throw new UpstreamError('Research request budget exceeded', undefined, undefined, {
        reason: 'budget_exhausted',
      });
    this.active++;
    this.perHost.set(host, (this.perHost.get(host) ?? 0) + 1);
    try {
      return await fetcher();
    } finally {
      this.active--;
      this.perHost.set(host, this.perHost.get(host)! - 1);
      for (const wake of this.pending) wake();
    }
  }
}
const scope = new AsyncLocalStorage<Budget>();
/** True only after the first denied attempt in the current query. */
export function budgetExhausted() {
  return (scope.getStore()?.left ?? 0) < 0;
}
export function boundedFetch(fetcher: FetchImpl): FetchImpl {
  return (input, init) => {
    const budget = scope.getStore();
    if (!budget) return fetcher(input, init);
    return budget.run(
      typeof input === 'string' ? input : input instanceof URL ? input.href : input.url,
      () => fetcher(input, init),
      init?.signal
    );
  };
}
export function bounded<A extends unknown[], T>(method: (...args: A) => Promise<T>) {
  return (...args: A) => scope.run(new Budget(), () => method(...args));
}
