import { describe, expect, it } from 'vitest';
import { RateLimitedError } from '@chrischall/mcp-utils';
import {
  MyAtriumHealthClient, DEFAULT_MIN_INTERVAL_MS, MAX_RATE_LIMIT_RETRIES, MAX_RATE_LIMIT_WAIT_MS,
} from '../src/client.js';
import { MyAtriumHealthAuth } from '../src/auth.js';
import { ServerTransport } from '../src/transport-server.js';
import type { BinaryResult, FetchInit, FetchResult, MahTransport } from '../src/transport.js';

const TOKEN = 'a'.repeat(172);
const signedInPage =
  `<html><head><title>MyAtriumHealth - Home</title></head><body>` +
  `<input name="__RequestVerificationToken" type="hidden" value="${TOKEN}" /></body></html>`;

class FakeTransport implements MahTransport {
  calls: FetchInit[] = [];
  starts: number[] = [];
  constructor(
    private readonly responder: (init: FetchInit, n: number) => FetchResult,
    private readonly bytes?: (init: FetchInit, n: number) => BinaryResult,
  ) {}
  async start(): Promise<void> {}
  async close(): Promise<void> {}
  async fetch(init: FetchInit): Promise<FetchResult> {
    this.calls.push(init);
    this.starts.push(Date.now());
    return this.responder(init, this.calls.filter((c) => c.path === init.path).length);
  }
  async fetchBytes(init: FetchInit): Promise<BinaryResult> {
    this.calls.push(init);
    return this.bytes!(init, this.calls.filter((c) => c.path === init.path).length);
  }
}

const ok = (body: string): FetchResult => ({ status: 200, body });
const limited = (retryAfter?: string): FetchResult => ({
  status: 429, body: '<html><title>Too Many Requests</title></html>', ...(retryAfter !== undefined ? { retryAfter } : {}),
});

/** A client whose waits are recorded instead of slept, with no pacing. */
function client(t: MahTransport) {
  const sleeps: number[] = [];
  const c = new MyAtriumHealthClient({ transport: t, minIntervalMs: 0, sleep: async (ms) => { sleeps.push(ms); } });
  return { c, sleeps };
}

const apiCalls = (t: FakeTransport, path = 'api/allergies/LoadAllergies') => t.calls.filter((c) => c.path === path);

describe('MyAtriumHealthClient — 429 on a read', () => {
  it('honours Retry-After and retries', async () => {
    const t = new FakeTransport((i, n) =>
      i.path.startsWith('api/') ? (n === 1 ? limited('2') : ok('{"ok":true}')) : ok(signedInPage));
    const { c, sleeps } = client(t);
    await expect(c.api('allergies/LoadAllergies', {}, { retryOnTimeout: true })).resolves.toEqual({ ok: true });
    expect(apiCalls(t)).toHaveLength(2);
    expect(sleeps).toEqual([2000]);
  });

  it('backs off when no Retry-After is given, within the cap', async () => {
    const t = new FakeTransport((i, n) =>
      i.path.startsWith('api/') ? (n === 1 ? limited() : ok('{}')) : ok(signedInPage));
    const { c, sleeps } = client(t);
    await c.api('allergies/LoadAllergies', {}, { retryOnTimeout: true });
    expect(sleeps).toHaveLength(1);
    expect(sleeps[0]).toBeGreaterThan(0);
    expect(sleeps[0]).toBeLessThanOrEqual(MAX_RATE_LIMIT_WAIT_MS);
  });

  it('caps a long Retry-After', async () => {
    const t = new FakeTransport((i, n) =>
      i.path.startsWith('api/') ? (n === 1 ? limited('3600') : ok('{}')) : ok(signedInPage));
    const { c, sleeps } = client(t);
    await c.api('allergies/LoadAllergies', {}, { retryOnTimeout: true });
    expect(sleeps[0]).toBeLessThanOrEqual(MAX_RATE_LIMIT_WAIT_MS);
  });

  it('gives up after a bounded number of retries with a rate-limit error', async () => {
    const t = new FakeTransport((i) => (i.path.startsWith('api/') ? limited('1') : ok(signedInPage)));
    const { c, sleeps } = client(t);
    const err = (await c.api('allergies/LoadAllergies', {}, { retryOnTimeout: true }).catch((e: unknown) => e)) as RateLimitedError;
    expect(err).toBeInstanceOf(RateLimitedError);
    expect(err.retryAfterMs).toBe(1000);
    expect(MAX_RATE_LIMIT_RETRIES).toBeLessThanOrEqual(2);
    expect(apiCalls(t)).toHaveLength(MAX_RATE_LIMIT_RETRIES + 1);
    expect(sleeps).toHaveLength(MAX_RATE_LIMIT_RETRIES);
  });

  it('retries a rate-limited page GET (the token page)', async () => {
    const t = new FakeTransport((i, n) => (i.path.startsWith('api/') ? ok('{}') : n === 1 ? limited() : ok(signedInPage)));
    const { c } = client(t);
    await expect(c.getToken()).resolves.toBe(TOKEN);
    expect(t.calls.filter((x) => !x.path.startsWith('api/'))).toHaveLength(2);
  });

  it('retries a rate-limited file read', async () => {
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const t = new FakeTransport(
      () => ok(signedInPage),
      (_i, n) => (n === 1 ? { status: 429, bytes: new Uint8Array(0), retryAfter: '1' } : { status: 200, bytes: png, contentType: 'image/png' }),
    );
    const { c, sleeps } = client(t);
    const f = await c.file('Image/Load?id=1');
    expect(f.bytes).toEqual(png);
    expect(sleeps).toEqual([1000]);
  });
});

describe('MyAtriumHealthClient — what is never retried', () => {
  it('never re-sends a write answered 429: it reports the rate limit at once', async () => {
    const t = new FakeTransport((i) => (i.path.startsWith('api/') ? limited('1') : ok(signedInPage)));
    const { c, sleeps } = client(t);
    await expect(c.api('conversations/SendReply', { x: 1 }, { replay: false })).rejects.toBeInstanceOf(RateLimitedError);
    expect(apiCalls(t, 'api/conversations/SendReply')).toHaveLength(1);
    expect(sleeps).toEqual([]);
  });

  it.each([401, 403])('never backs off on a %i', async (status) => {
    const t = new FakeTransport((i) =>
      i.path.startsWith('api/') ? { status, body: '{"error":"no"}' } : ok(signedInPage));
    const { c, sleeps } = client(t);
    await c.api('allergies/LoadAllergies', {}, { retryOnTimeout: true }).catch(() => undefined);
    expect(apiCalls(t)).toHaveLength(1);
    expect(sleeps).toEqual([]);
  });
});

describe('MyAtriumHealthClient — pacing', () => {
  it('uses a light default spacing', () => {
    expect(DEFAULT_MIN_INTERVAL_MS).toBeGreaterThanOrEqual(200);
    expect(DEFAULT_MIN_INTERVAL_MS).toBeLessThanOrEqual(300);
  });

  it('spaces concurrent requests by the interval', async () => {
    const t = new FakeTransport((i) => (i.path.startsWith('api/') ? ok('{}') : ok(signedInPage)));
    const c = new MyAtriumHealthClient({ transport: t, minIntervalMs: 40 });
    await Promise.all([c.page('Home'), c.page('Home'), c.page('Home')]);
    expect(t.starts).toHaveLength(3);
    for (let i = 1; i < t.starts.length; i++) expect(t.starts[i]! - t.starts[i - 1]!).toBeGreaterThanOrEqual(35);
  });
});

describe('ServerTransport — Retry-After', () => {
  it('hands the portal\'s Retry-After to the client', async () => {
    let rec: unknown = { deviceId: '', username: 'u', cookies: [['SESS', 'abc']] };
    const store = { load: () => rec as never, save: (v: unknown) => { rec = v; }, clear: () => { rec = null; } };
    const fetchImpl = (async (input: string | URL | Request) => {
      const url = String(input);
      const limitedHere = url.includes('api/');
      return {
        status: limitedHere ? 429 : 200,
        headers: new Headers(limitedHere ? { 'retry-after': '4' } : {}),
        text: async () => (limitedHere ? '' : '<title>MyAtriumHealth - Home</title>'),
        url,
      } as unknown as Response;
    }) as unknown as typeof fetch;
    const auth = new MyAtriumHealthAuth({ fetchImpl, credentials: () => ({ username: 'u', password: 'p' }), persistence: store });
    const out = await new ServerTransport(auth).fetch({ method: 'POST', path: 'api/allergies/LoadAllergies' });
    expect(out.status).toBe(429);
    expect(out.retryAfter).toBe('4');
  });
});
