/// <reference types="jest" />
import {
  RequestError,
  backoffDelay,
  fetchWithPolicy,
  parseRetryAfter,
  shouldRetry,
} from '../utils/requestCoordinator';

const originalFetch = globalThis.fetch;

function jsonResponse(body: unknown, status = 200, retryAfter: string | null = null): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: {
      get: (name: string) => (name.toLowerCase() === 'retry-after' ? retryAfter : null),
    },
    json: async () => body,
  } as unknown as Response;
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const noDelay = async (_ms?: number, _signal?: AbortSignal) => undefined;

beforeEach(() => {
  globalThis.fetch = jest.fn(async () => jsonResponse({})) as unknown as typeof fetch;
});

afterAll(() => {
  globalThis.fetch = originalFetch;
});

describe('pure policy helpers', () => {
  it('backoffDelay is exponential, 1-based, and zero for bad input', () => {
    expect(backoffDelay(1, 400)).toBe(400);
    expect(backoffDelay(2, 400)).toBe(800);
    expect(backoffDelay(3, 400)).toBe(1600);
    expect(backoffDelay(1, 0)).toBe(0);
    expect(backoffDelay(0, 400)).toBe(0);
    expect(backoffDelay(-1, 400)).toBe(0);
    expect(backoffDelay(1, Number.NaN)).toBe(0);
    expect(backoffDelay(30, 400)).toBe(30_000); // capped
  });

  it('shouldRetry allows only transport errors, 429 and 5xx', () => {
    expect(shouldRetry(0, 'network')).toBe(true);
    expect(shouldRetry(429, 'rate_limited')).toBe(true);
    expect(shouldRetry(503, 'server')).toBe(true);
    expect(shouldRetry(500, 'server')).toBe(true);
    expect(shouldRetry(400, 'http')).toBe(false);
    expect(shouldRetry(404, 'http')).toBe(false);
    expect(shouldRetry(403, 'http')).toBe(false);
    expect(shouldRetry(0, 'abort')).toBe(false);
    expect(shouldRetry(0, 'timeout')).toBe(false);
    expect(shouldRetry(200, 'parse')).toBe(false);
    expect(shouldRetry(599, 'parse')).toBe(false);
  });

  it('parseRetryAfter reads seconds and dates, clamps and rejects junk', () => {
    expect(parseRetryAfter('2')).toBe(2000);
    expect(parseRetryAfter('0.25')).toBe(250);
    expect(parseRetryAfter('999')).toBe(30_000);
    expect(parseRetryAfter('-3')).toBeNull();
    expect(parseRetryAfter('')).toBeNull();
    expect(parseRetryAfter(null)).toBeNull();
    expect(parseRetryAfter('nonsense')).toBeNull();
    expect(parseRetryAfter('Wed, 21 Oct 2015 07:28:10 GMT', Date.parse('Wed, 21 Oct 2015 07:28:00 GMT'))).toBe(10_000);
  });
});

describe('fetchWithPolicy', () => {
  it('de-duplicates concurrent callers by key and cleans up after settling', async () => {
    const pending = deferred<Response>();
    const fetchMock = jest.fn(async () => pending.promise);
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const first = fetchWithPolicy<{ value: number }>('https://example.test/a?n=1', { key: 'same' });
    const second = fetchWithPolicy<{ value: number }>('https://example.test/a?n=2', { key: 'same' });
    expect(fetchMock).toHaveBeenCalledTimes(1);

    pending.resolve(jsonResponse({ value: 42 }));
    await expect(first).resolves.toEqual({ value: 42 });
    await expect(second).resolves.toEqual({ value: 42 });

    // The entry was removed: a later call starts a fresh request.
    await fetchWithPolicy('https://example.test/a?n=3', { key: 'same' });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('retries a 429 and honours a numeric Retry-After', async () => {
    const fetchMock = jest
      .fn()
      .mockResolvedValueOnce(jsonResponse({ error: 'slow down' }, 429, '1'))
      .mockResolvedValueOnce(jsonResponse({ ok: true }));
    globalThis.fetch = fetchMock as unknown as typeof fetch;
    const delay = jest.fn(noDelay);

    await expect(
      fetchWithPolicy('https://example.test/rate', { key: 'rate', delay }),
    ).resolves.toEqual({ ok: true });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(delay).toHaveBeenCalledTimes(1);
    expect(delay).toHaveBeenCalledWith(1000, undefined);
  });

  it('retries a 500 with exponential backoff and stops after two retries', async () => {
    const alwaysFails = jest.fn(async () => jsonResponse({ error: 'boom' }, 500));
    globalThis.fetch = alwaysFails as unknown as typeof fetch;
    const delay = jest.fn(noDelay);

    await expect(
      fetchWithPolicy('https://example.test/down', { key: 'down', baseMs: 400, delay }),
    ).rejects.toMatchObject({ kind: 'server', status: 500 });
    expect(alwaysFails).toHaveBeenCalledTimes(3); // initial + 2 retries
    expect(delay.mock.calls.map((call) => call[0])).toEqual([400, 800]);

    const recovers = jest
      .fn()
      .mockResolvedValueOnce(jsonResponse({ error: 'boom' }, 503))
      .mockResolvedValueOnce(jsonResponse({ error: 'boom' }, 502))
      .mockResolvedValueOnce(jsonResponse({ ok: true }));
    globalThis.fetch = recovers as unknown as typeof fetch;
    const recoveredDelay = jest.fn(noDelay);
    await expect(
      fetchWithPolicy('https://example.test/flaky', { key: 'flaky', baseMs: 400, delay: recoveredDelay }),
    ).resolves.toEqual({ ok: true });
    expect(recovers).toHaveBeenCalledTimes(3);
    expect(recoveredDelay.mock.calls.map((call) => call[0])).toEqual([400, 800]);
  });

  it('does not retry a 400 and preserves the typed error', async () => {
    const fetchMock = jest.fn(async () => jsonResponse({ error: 'bad request' }, 400));
    globalThis.fetch = fetchMock as unknown as typeof fetch;
    const delay = jest.fn(noDelay);

    await expect(
      fetchWithPolicy('https://example.test/bad', { key: 'bad', delay }),
    ).rejects.toMatchObject({ kind: 'http', status: 400, name: 'RequestError' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(delay).not.toHaveBeenCalled();

    // The failed key was evicted, so a later attempt is allowed through.
    globalThis.fetch = jest.fn(async () => jsonResponse({ ok: true })) as unknown as typeof fetch;
    await expect(fetchWithPolicy('https://example.test/bad', { key: 'bad' })).resolves.toEqual({ ok: true });
  });

  it('does not retry once the caller aborts', async () => {
    const fetchMock = jest.fn(
      (_url: unknown, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            const error = new Error('aborted by caller');
            error.name = 'AbortError';
            reject(error);
          });
        }),
    );
    globalThis.fetch = fetchMock as unknown as typeof fetch;
    const delay = jest.fn(noDelay);
    const controller = new AbortController();

    const promise = fetchWithPolicy('https://example.test/abort', {
      key: 'abort',
      signal: controller.signal,
      delay,
    });
    controller.abort();

    await expect(promise).rejects.toMatchObject({ kind: 'abort', status: 0 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(delay).not.toHaveBeenCalled();
  });

  it('a caller abort does not cancel the request shared with another caller', async () => {
    const pending = deferred<Response>();
    globalThis.fetch = jest.fn(async () => pending.promise) as unknown as typeof fetch;
    const controller = new AbortController();

    const abandoned = fetchWithPolicy<{ value: string }>('https://example.test/join', {
      key: 'join',
      signal: controller.signal,
    });
    const kept = fetchWithPolicy<{ value: string }>('https://example.test/join', { key: 'join' });
    controller.abort();
    await expect(abandoned).rejects.toMatchObject({ kind: 'abort' });

    pending.resolve(jsonResponse({ value: 'shared' }));
    await expect(kept).resolves.toEqual({ value: 'shared' });
  });

  it('clears the deadline timer on timeout and releases the in-flight key', async () => {
    jest.useFakeTimers();
    try {
      const fetchMock = jest.fn(
        (_url: unknown, init?: RequestInit) =>
          new Promise<Response>((_resolve, reject) => {
            init?.signal?.addEventListener('abort', () => {
              const error = new Error('deadline');
              error.name = 'AbortError';
              reject(error);
            });
          }),
      );
      globalThis.fetch = fetchMock as unknown as typeof fetch;
      const delay = jest.fn(noDelay);

      const promise = fetchWithPolicy('https://example.test/slow', {
        key: 'slow',
        timeoutMs: 100,
        delay,
      });
      const assertion = expect(promise).rejects.toMatchObject({ kind: 'timeout', status: 0 });
      await jest.advanceTimersByTimeAsync(100);
      await assertion;
      expect(delay).not.toHaveBeenCalled();
      expect(jest.getTimerCount()).toBe(0);

      globalThis.fetch = jest.fn(async () => jsonResponse({ ok: true })) as unknown as typeof fetch;
      await expect(fetchWithPolicy('https://example.test/slow', { key: 'slow' })).resolves.toEqual({ ok: true });
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(jest.getTimerCount()).toBe(0);
    } finally {
      jest.useRealTimers();
    }
  });

  it('classifies transport and malformed JSON failures without retrying parse errors', async () => {
    const networkFetch = jest.fn(async () => {
      throw new TypeError('offline');
    });
    globalThis.fetch = networkFetch as unknown as typeof fetch;
    const delay = jest.fn(noDelay);
    await expect(
      fetchWithPolicy('https://example.test/offline', { key: 'offline', delay }),
    ).rejects.toMatchObject({ kind: 'network', status: 0 });
    expect(networkFetch).toHaveBeenCalledTimes(3);
    expect(delay).toHaveBeenCalledTimes(2);

    const badJson = {
      ok: true,
      status: 200,
      headers: { get: () => null },
      json: async () => {
        throw new SyntaxError('bad JSON');
      },
    } as unknown as Response;
    globalThis.fetch = jest.fn(async () => badJson) as unknown as typeof fetch;
    await expect(
      fetchWithPolicy('https://example.test/malformed', { key: 'malformed', delay }),
    ).rejects.toBeInstanceOf(RequestError);
    await expect(
      fetchWithPolicy('https://example.test/malformed-2', { key: 'malformed-2', delay }),
    ).rejects.toMatchObject({ kind: 'parse', status: 200 });
  });
});
