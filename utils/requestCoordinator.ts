/**
 * Shared reliability policy for the app's keyless JSON providers.
 *
 * Every provider used by MU Weather is public, unauthenticated and occasionally
 * slow or flaky. This module keeps ONE implementation of the boring parts:
 * in-flight de-duplication (so a cache stampede cannot double-bill a provider),
 * bounded retries with exponential backoff, Retry-After handling, timeouts, and
 * typed failures that callers can translate into their own error vocabulary.
 *
 * It is deliberately GET/JSON-only: no request bodies, no credentials and no
 * logging of URLs that might carry a future key. Keys are caller-supplied (the
 * URL itself is a good default) so two logically identical requests with
 * differently ordered query parameters can still share one network call.
 */

/** Classification of a failed attempt. `status` is 0 when no response arrived. */
export type RequestErrorKind =
  | 'network'
  | 'server'
  | 'rate_limited'
  | 'http'
  | 'timeout'
  | 'abort'
  | 'parse';

export const MAX_RETRY_DELAY_MS = 30_000;
export const DEFAULT_TIMEOUT_MS = 15_000;
export const DEFAULT_RETRY_BASE_MS = 400;
export const DEFAULT_MAX_RETRIES = 2;

/** A failure that carries both a stable kind and the HTTP status (0 if none). */
export class RequestError extends Error {
  readonly kind: RequestErrorKind;
  readonly status: number;
  readonly url: string;
  /** Delay suggested by the provider's Retry-After header, already capped. */
  readonly retryAfterMs: number | null;
  /** Optional logical name supplied by the caller for diagnostics. */
  readonly traceName?: string;

  constructor(
    message: string,
    kind: RequestErrorKind,
    status = 0,
    url = '',
    retryAfterMs: number | null = null,
    traceName?: string,
  ) {
    super(message);
    this.name = kind === 'abort' || kind === 'timeout' ? 'AbortError' : 'RequestError';
    this.kind = kind;
    this.status = status;
    this.url = url;
    this.retryAfterMs = retryAfterMs;
    this.traceName = traceName;
  }
}

/**
 * Retry decision, pure and side-effect free. A transport failure is retryable;
 * an abort (caller or deadline), a parse failure and a definitive 4xx are not.
 * 429 and 5xx are the only retryable response statuses.
 */
export function shouldRetry(status: number, errorKind: RequestErrorKind): boolean {
  if (errorKind === 'network') return true;
  if (errorKind === 'abort' || errorKind === 'timeout' || errorKind === 'parse' || errorKind === 'http') {
    return false;
  }
  if (errorKind === 'rate_limited') return status === 429;
  if (errorKind === 'server') return status >= 500 && status <= 599;
  return false;
}

/**
 * Exponential backoff for a 1-based retry attempt: baseMs, 2×baseMs, 4×baseMs…
 * Invalid inputs yield 0 and the result is capped at 30 s. No timers, no clock.
 */
export function backoffDelay(attempt: number, baseMs: number): number {
  if (!Number.isFinite(attempt) || !Number.isFinite(baseMs) || attempt < 1 || baseMs <= 0) return 0;
  const exponent = Math.min(Math.floor(attempt) - 1, 16);
  return Math.min(MAX_RETRY_DELAY_MS, baseMs * 2 ** exponent);
}

/**
 * Numeric Retry-After is seconds; HTTP-dates are supported with an injectable
 * `nowMs` so the helper stays deterministic in tests. Returns null when the
 * header is absent or unreadable; never negative, never above 30 s.
 */
export function parseRetryAfter(
  value: string | null | undefined,
  nowMs: number = Date.now(),
): number | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (/^\d+(?:\.\d+)?$/.test(trimmed)) {
    const seconds = Number(trimmed);
    if (!Number.isFinite(seconds)) return null;
    return Math.min(MAX_RETRY_DELAY_MS, Math.max(0, Math.round(seconds * 1000)));
  }
  // Date.parse accepts oddities like "-3" as a year; a signed plain number is
  // never a valid Retry-After value.
  if (/^[+-]\d/.test(trimmed)) return null;
  const at = Date.parse(trimmed);
  if (!Number.isFinite(at)) return null;
  return Math.min(MAX_RETRY_DELAY_MS, Math.max(0, at - nowMs));
}

/** Injectable sleep: tests pass a no-op so retry policy is deterministic. */
export type DelayFn = (ms: number, signal?: AbortSignal) => Promise<void>;

export interface FetchPolicyOptions {
  /** De-duplication identity. Defaults to `url`; callers may canonicalise it. */
  key?: string;
  /** First caller: cancels the shared request. Joiners: cancels only their wait. */
  signal?: AbortSignal;
  headers?: Record<string, string>;
  timeoutMs?: number;
  /** Backoff base for retry #1; retry #2 doubles it. Default 400 ms. */
  baseMs?: number;
  /** Extra attempts after the first, capped at 2. Default 2. */
  maxRetries?: number;
  /** Logical provider/operation name kept on RequestError for diagnostics. */
  traceName?: string;
  /** Test seam for the retry wait; production uses a real, abortable timer. */
  delay?: DelayFn;
}

interface SharedState<T> {
  promise: Promise<T>;
}

const inFlight = new Map<string, SharedState<unknown>>();

function abortFailure(traceName?: string): RequestError {
  return new RequestError('The request was cancelled.', 'abort', 0, '', null, traceName);
}

/** Abortable sleep; the timer is always cleared on resolve, abort or error. */
function defaultDelay(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    if (signal?.aborted) {
      reject(abortFailure());
      return;
    }
    if (ms <= 0) {
      resolve();
      return;
    }
    const onAbort = () => {
      clearTimeout(timer);
      reject(abortFailure());
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

/**
 * One network attempt. Owns its AbortController and deadline timer and clears
 * both in `finally`, including when fetch throws or the JSON parse fails.
 */
async function attemptFetch<T>(
  url: string,
  options: FetchPolicyOptions,
  timeoutMs: number,
): Promise<T> {
  const controller = new AbortController();
  const signal = options.signal;
  let callerAborted = false;
  let timedOut = false;
  const onCallerAbort = () => {
    callerAborted = true;
    controller.abort();
  };
  let timer: ReturnType<typeof setTimeout> | null = null;

  if (signal?.aborted) throw abortFailure(options.traceName);
  signal?.addEventListener('abort', onCallerAbort, { once: true });
  if (timeoutMs > 0) {
    timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, timeoutMs);
  }

  try {
    const response = await fetch(url, {
      method: 'GET',
      headers: options.headers,
      signal: controller.signal,
    });
    if (!response.ok) {
      const status = response.status;
      const kind: RequestErrorKind =
        status === 429
          ? 'rate_limited'
          : status >= 500 && status <= 599
            ? 'server'
            : 'http';
      const retryHeader = response.headers?.get?.('Retry-After') ?? null;
      const retryAfterMs = kind === 'http' ? null : parseRetryAfter(retryHeader);
      throw new RequestError(
        `Provider responded with ${status}.`,
        kind,
        status,
        url,
        retryAfterMs,
        options.traceName,
      );
    }
    try {
      return (await response.json()) as T;
    } catch {
      throw new RequestError(
        'Received malformed data.',
        'parse',
        response.status,
        url,
        null,
        options.traceName,
      );
    }
  } catch (error) {
    if (error instanceof RequestError) throw error;
    if (callerAborted) throw abortFailure(options.traceName);
    if (timedOut) {
      throw new RequestError(
        'The request timed out.',
        'timeout',
        0,
        url,
        null,
        options.traceName,
      );
    }
    throw new RequestError(
      'No internet connection.',
      'network',
      0,
      url,
      null,
      options.traceName,
    );
  } finally {
    if (timer !== null) clearTimeout(timer);
    signal?.removeEventListener('abort', onCallerAbort);
  }
}

async function runWithPolicy<T>(url: string, options: FetchPolicyOptions): Promise<T> {
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const baseMs = options.baseMs ?? DEFAULT_RETRY_BASE_MS;
  const maxRetries = Math.max(0, Math.min(DEFAULT_MAX_RETRIES, options.maxRetries ?? DEFAULT_MAX_RETRIES));
  const delay = options.delay ?? defaultDelay;
  let lastFailure: RequestError | null = null;

  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    try {
      return await attemptFetch<T>(url, options, timeoutMs);
    } catch (error) {
      const failure =
        error instanceof RequestError
          ? error
          : new RequestError('Request failed.', 'network', 0, url, null, options.traceName);
      if (attempt >= maxRetries || !shouldRetry(failure.status, failure.kind)) throw failure;
      lastFailure = failure;
      const waitMs = failure.retryAfterMs ?? backoffDelay(attempt + 1, baseMs);
      await delay(waitMs, options.signal);
    }
  }
  // Unreachable: the loop either returns or throws on the final attempt.
  throw lastFailure ?? new RequestError('Request failed.', 'network', 0, url);
}

/**
 * Join a shared request. A caller's signal rejects only that caller; the
 * underlying request keeps running for the other subscribers. Listeners are
 * removed on every settle path so an aborted join cannot leak.
 */
function joinShared<T>(shared: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return shared;
  if (signal.aborted) return Promise.reject(abortFailure());
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(abortFailure());
    signal.addEventListener('abort', onAbort, { once: true });
    shared.then(
      (value) => {
        signal.removeEventListener('abort', onAbort);
        resolve(value);
      },
      (error: unknown) => {
        signal.removeEventListener('abort', onAbort);
        reject(error);
      },
    );
  });
}

/**
 * GET a JSON resource with de-duplication, bounded retries and timeouts.
 *
 * Concurrent callers sharing `key` share one network request and the same
 * parsed value. The FIRST caller owns that request: its URL, timeout, signal
 * and headers define it. Later callers joining the same key can abort their own
 * wait without cancelling the shared request. The in-flight entry is removed
 * on success, failure and cancellation, and all timers (including retry waits)
 * are cleared.
 */
export function fetchWithPolicy<T>(url: string, options: FetchPolicyOptions = {}): Promise<T> {
  const key = options.key ?? url;
  const existing = inFlight.get(key);
  if (existing) return joinShared(existing.promise as Promise<T>, options.signal);

  const task = runWithPolicy<T>(url, options).finally(() => {
    if (inFlight.get(key)?.promise === task) inFlight.delete(key);
  });
  inFlight.set(key, { promise: task as Promise<unknown> });
  return joinShared(task, options.signal);
}
