import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { MyAtriumHealthClient } from '../src/client.js';
import type { FetchInit, FetchResult, MahTransport } from '../src/transport.js';

const TOKEN = 'a'.repeat(172);
const signedInPage = (token = TOKEN): string =>
  `<html><head><title>MyAtriumHealth - Home</title></head><body>` +
  `<script id='cspScripts' nonce='0123456789abcdef0123456789abcdef'></script>` +
  `<input name="__RequestVerificationToken" type="hidden" value="${token}" /></body></html>`;
const loginPage = `<html><head><title>MyAtriumHealth - Login Page</title></head><body>
  <input name="__RequestVerificationToken" value="${'b'.repeat(172)}" /></body></html>`;

class FakeTransport implements MahTransport {
  calls: FetchInit[] = [];
  constructor(private readonly responder: (init: FetchInit) => FetchResult) {}
  async start(): Promise<void> {}
  async close(): Promise<void> {}
  async fetch(init: FetchInit): Promise<FetchResult> {
    this.calls.push(init);
    return this.responder(init);
  }
}

const ok = (body: string): FetchResult => ({ status: 200, body });

describe('MyAtriumHealthClient', () => {
  it('scrapes the antiforgery token and sends it as a header', async () => {
    const t = new FakeTransport((i) =>
      i.path.startsWith('api/') ? ok('{"dataList":[]}') : ok(signedInPage()));
    const c = new MyAtriumHealthClient({ minIntervalMs: 0, transport: t });
    await c.api('allergies/LoadAllergies');
    const apiCall = t.calls.find((x) => x.path.startsWith('api/'))!;
    expect(apiCall.method).toBe('POST');
    expect(apiCall.headers?.__RequestVerificationToken).toBe(TOKEN);
    expect(apiCall.headers?.['Content-Type']).toBe('application/json');
    expect(apiCall.body).toBe('{}');
  });

  it('caches the token across calls — one page fetch, not one per request', async () => {
    const t = new FakeTransport((i) =>
      i.path.startsWith('api/') ? ok('{}') : ok(signedInPage()));
    const c = new MyAtriumHealthClient({ minIntervalMs: 0, transport: t });
    await c.api('allergies/LoadAllergies');
    await c.api('goals/LoadPatientGoals');
    expect(t.calls.filter((x) => !x.path.startsWith('api/'))).toHaveLength(1);
  });

  // MyChart answers an expired session with 200 + the login page, never a 401.
  it('treats a 200 login page as an expired session, not a success', async () => {
    const t = new FakeTransport(() => ok(loginPage));
    const c = new MyAtriumHealthClient({ minIntervalMs: 0, transport: t });
    await expect(c.api('allergies/LoadAllergies')).rejects.toThrow(/signed in|expired|session/i);
  });

  it('never sends the login page token', async () => {
    const t = new FakeTransport(() => ok(loginPage));
    const c = new MyAtriumHealthClient({ minIntervalMs: 0, transport: t });
    await c.api('allergies/LoadAllergies').catch(() => {});
    expect(t.calls.every((x) => x.headers?.__RequestVerificationToken !== 'b'.repeat(172))).toBe(true);
  });


  // An empty body means the bridge relayed nothing (no signed-in tab open),
  // NOT that the portal answered. Reporting that as a generic "did not return
  // JSON" sends people to look at the endpoint instead of their browser.
  it('names the bridge when the response body is empty', async () => {
    const t = new FakeTransport(() => ok(''));
    const c = new MyAtriumHealthClient({ minIntervalMs: 0, transport: t });
    await expect(c.api('allergies/LoadAllergies')).rejects.toThrow(/empty|no signed-in tab|bridge/i);
  });

  it('does not mistake an empty page for a signed-in one', async () => {
    const t = new FakeTransport(() => ok(''));
    const c = new MyAtriumHealthClient({ minIntervalMs: 0, transport: t });
    await expect(c.page('Home')).rejects.toThrow(/empty|no signed-in tab|bridge/i);
  });

  it('surfaces an HTML error page as an error rather than parsing it', async () => {
    const t = new FakeTransport((i) =>
      i.path.startsWith('api/')
        ? ok('<html><title>MyAtriumHealth - Oops!</title></html>')
        : ok(signedInPage()));
    const c = new MyAtriumHealthClient({ minIntervalMs: 0, transport: t });
    await expect(c.api('conversations/GetOrganizations')).rejects.toThrow(/did not return JSON|Oops/i);
  });

  it('reads the CSP nonce from single-quoted markup', async () => {
    const t = new FakeTransport(() => ok(signedInPage()));
    const c = new MyAtriumHealthClient({ minIntervalMs: 0, transport: t });
    expect(await c.pageNonce('app/communication-center')).toBe('0123456789abcdef0123456789abcdef');
  });

  it('posts legacy endpoints form-encoded with a noCache buster', async () => {
    const t = new FakeTransport((i) =>
      i.path.includes('VisitsList') ? ok('{"LaterVisitsList":[]}') : ok(signedInPage()));
    const c = new MyAtriumHealthClient({ minIntervalMs: 0, transport: t });
    await c.legacy('Visits/VisitsList/LoadUpcoming', { ComponentNumber: '5' });
    const call = t.calls.find((x) => x.path.includes('VisitsList'))!;
    expect(call.headers?.['Content-Type']).toBe('application/x-www-form-urlencoded');
    expect(call.path).toMatch(/ComponentNumber=5/);
    expect(call.path).toMatch(/noCache=/);
  });
});

describe('conversation list body assembly', () => {
  const NONCE = '0123456789abcdef0123456789abcdef';
  const orgs = {
    organizations: {
      LOCALHANDLE: { isLocal: true, organizationName: 'Local', hasCommunicationCenter: true },
      EXT1: { isLocal: false, organizationName: 'Ext One', hasCommunicationCenter: true },
      EXT2: { isLocal: false, organizationName: 'Ext Two', hasCommunicationCenter: true },
    },
  };
  const page =
    `<html><head><title>MyAtriumHealth - Messages</title></head>` +
    `<script id='cspScripts' nonce='${NONCE}'></script>` +
    `<input name="__RequestVerificationToken" value="${TOKEN}" /></html>`;

  function harness() {
    const t = new FakeTransport((i) => {
      if (i.path.startsWith('api/conversations/GetOrganizations')) return ok(JSON.stringify(orgs));
      if (i.path.startsWith('api/conversations/GetConversationList')) return ok('{"conversations":[]}');
      return ok(page);
    });
    return { t, c: new MyAtriumHealthClient({ minIntervalMs: 0, transport: t }) };
  }

  it('sends only NON-local orgs in externalLoadParams', async () => {
    const { t, c } = harness();
    await c.listConversations(1);
    const call = t.calls.find((x) => x.path.startsWith('api/conversations/GetConversationList'))!;
    const body = JSON.parse(call.body as string);
    // The local org belongs in localLoadParams; including it makes the API 500.
    expect(Object.keys(body.externalLoadParams).sort()).toEqual(['EXT1', 'EXT2']);
  });

  it('sends all five required keys, including the page nonce', async () => {
    const { t, c } = harness();
    await c.listConversations(2);
    const body = JSON.parse(
      t.calls.find((x) => x.path.startsWith('api/conversations/GetConversationList'))!.body as string,
    );
    expect(Object.keys(body).sort()).toEqual([
      'PageNonce', 'externalLoadParams', 'localLoadParams', 'searchQuery', 'tag',
    ]);
    expect(body.PageNonce).toBe(NONCE);
    expect(body.tag).toBe(2);
    expect(body.localLoadParams).toEqual({
      loadStartInstantISO: '', loadEndInstantISO: '', pagingInfo: 1,
    });
  });
});

describe('legacy form bodies', () => {
  it('sends form fields in the body, not the query string', async () => {
    const t = new FakeTransport((i) =>
      i.path.includes('GetCoverages') ? ok('{"ActiveCoverages":[]}') : ok(signedInPage()));
    const c = new MyAtriumHealthClient({ minIntervalMs: 0, transport: t });
    await c.legacy('Insurance/Coverages/GetCoverages', {}, { isStandAlone: 'true' });
    const call = t.calls.find((x) => x.path.includes('GetCoverages'))!;
    expect(call.body).toBe('isStandAlone=true');
    expect(call.path).not.toContain('isStandAlone');
  });
});

describe('authentication interstitials', () => {
  const wrap = (title: string, body = ''): string =>
    `<html><head><title>${title}</title></head><body>${body}</body></html>`;

  it('treats a two-factor verification page as needing sign-in, not a bad endpoint', async () => {
    const t = new FakeTransport(() =>
      ok(wrap('MyAtriumHealth - Verify Your Identity',
        '<form id="twoFactorForm"><input name="verificationCode" /></form>')));
    const c = new MyAtriumHealthClient({ minIntervalMs: 0, transport: t });
    await expect(c.page('Home')).rejects.toThrow(/sign in|verif/i);
  });

  it('still reports a genuine non-JSON error page as such', async () => {
    const t = new FakeTransport((i) =>
      i.path.startsWith('api/') ? ok(wrap('MyAtriumHealth - Oops!')) : ok(signedInPage()));
    const c = new MyAtriumHealthClient({ minIntervalMs: 0, transport: t });
    await expect(c.api('conversations/GetOrganizations')).rejects.toThrow(/Oops/i);
  });

  // The generic HTML fallback must not assert a single cause: an auth
  // interstitial and a missing parameter both surface as non-JSON HTML.
  it('does not blame parameters alone when HTML comes back', async () => {
    const t = new FakeTransport((i) =>
      i.path.startsWith('api/') ? ok(wrap('MyAtriumHealth - Something')) : ok(signedInPage()));
    const c = new MyAtriumHealthClient({ minIntervalMs: 0, transport: t });
    await expect(c.api('x/Y')).rejects.toMatchObject({
      hint: expect.stringMatching(/sign|verif|browser/i),
    });
  });
});

describe('auth-wall detection must not false-positive', () => {
  // Regression: a body-wide `twoFactor` match reports "not signed in" for EVERY
  // request, because every signed-in page links to two-factor setup under
  // Settings. Confirmed against the real portal Home page.
  it('accepts a signed-in page that links to two-factor settings', async () => {
    const page =
      `<html><head><title>MyAtriumHealth - Home</title></head><body>` +
      `<a href="/Settings/TwoFactor">Enable two-factor authentication</a>` +
      `<span>twoFactorEnabled</span>` +
      `<input name="__RequestVerificationToken" value="${TOKEN}" /></body></html>`;
    const t = new FakeTransport((i) => (i.path.startsWith('api/') ? ok('{"ok":true}') : ok(page)));
    const c = new MyAtriumHealthClient({ minIntervalMs: 0, transport: t });
    await expect(c.api('allergies/LoadAllergies')).resolves.toEqual({ ok: true });
  });
});

describe('JSON string answers', () => {
  // GetComposeId and SendReply answer with a bare JSON string (an id), not an
  // object — captured from the app. Treating that as "not JSON" broke the send.
  it('parses a bare JSON string as a real answer', async () => {
    const t = new FakeTransport((i) =>
      i.path.startsWith('api/') ? ok('"WP-24compose"') : ok(signedInPage()));
    const c = new MyAtriumHealthClient({ minIntervalMs: 0, transport: t });
    await expect(c.api('conversations/GetComposeId')).resolves.toBe('WP-24compose');
  });
});

// fetchproxy 3.2 no longer re-sends a POST after a transport timeout. Every
// MyChart read is a POST, so a read must opt back in — and a write never may.
describe('retryOnTimeout', () => {
  it('marks an api read as safe to retry after a timeout', async () => {
    const t = new FakeTransport((i) => (i.path.startsWith('api/') ? ok('{}') : ok(signedInPage())));
    const c = new MyAtriumHealthClient({ minIntervalMs: 0, transport: t });
    await c.api('allergies/LoadAllergies', {}, { retryOnTimeout: true });
    expect(t.calls.find((x) => x.path.startsWith('api/'))!.retryOnTimeout).toBe(true);
  });

  it('leaves an api call unmarked by default, so a write is never re-sent', async () => {
    const t = new FakeTransport((i) => (i.path.startsWith('api/') ? ok('"WP-24compose"') : ok(signedInPage())));
    const c = new MyAtriumHealthClient({ minIntervalMs: 0, transport: t });
    await c.api('conversations/GetComposeId', {});
    expect(t.calls.find((x) => x.path.startsWith('api/'))!.retryOnTimeout).toBeUndefined();
  });

  it('marks a legacy read as safe to retry after a timeout', async () => {
    const t = new FakeTransport((i) => (i.path.includes('VisitsList') ? ok('{}') : ok(signedInPage())));
    const c = new MyAtriumHealthClient({ minIntervalMs: 0, transport: t });
    await c.legacy('Visits/VisitsList/LoadUpcoming', {}, {}, { retryOnTimeout: true });
    expect(t.calls.find((x) => x.path.includes('VisitsList'))!.retryOnTimeout).toBe(true);
  });

  it('marks both care-team reads and the conversation reads', async () => {
    const t = new FakeTransport((i) =>
      i.path.includes('GetOrganizations') ? ok('{"organizations":{}}') : i.path.startsWith('api/') || i.path.includes('CareTeam') ? ok('{}') : ok(signedInPage()));
    const c = new MyAtriumHealthClient({ minIntervalMs: 0, transport: t });
    await c.careTeam();
    await c.listConversations(1);
    await c.conversationDetails('WP-24thread');
    const posts = t.calls.filter((x) => x.method === 'POST');
    expect(posts.length).toBeGreaterThan(0);
    expect(posts.every((x) => x.retryOnTimeout === true)).toBe(true);
  });

  it('never marks an upload or an upload deletion', async () => {
    const t = new FakeTransport((i) =>
      i.path.startsWith('DocumentUpload/UploadFile')
        ? ok('{"Success":true,"Data":[{"DocumentId":"D","FileDisplayName":"a.png","FileExtension":".png"}]}')
        : i.path.startsWith('DocumentUpload/') ? ok('{"Success":true}') : ok(signedInPage()));
    const c = new MyAtriumHealthClient({ minIntervalMs: 0, transport: t });
    const doc = await c.uploadDocument({ filename: 'a.png', mimeType: 'image/png', bytes: new Uint8Array(1) });
    await c.deleteDocument(doc);
    const writes = t.calls.filter((x) => x.path.startsWith('DocumentUpload/'));
    expect(writes).toHaveLength(2);
    expect(writes.every((x) => x.retryOnTimeout === undefined)).toBe(true);
  });
});

describe('antiforgery token rotation', () => {
  // The token was cached for the life of the process with no way to drop it.
  // A new session (a re-login, or signing out and in again in the bridged tab)
  // can mint a new one, and every POST then failed with "did not return JSON"
  // until the server was restarted.
  const oops = '<html><head><title>Oops!</title></head><body>error</body></html>';

  function rotatingPortal() {
    const state = { token: 'old', minted: 0 };
    const t = new FakeTransport((i) => {
      if (!i.path.startsWith('api/') && !i.path.includes('/')) {
        state.minted++;
        return ok(signedInPage(state.token));
      }
      return i.headers?.__RequestVerificationToken === state.token ? ok('{"ok":true}') : ok(oops);
    });
    return { state, t };
  }

  it('refetches the token after invalidateToken()', async () => {
    const { state, t } = rotatingPortal();
    const c = new MyAtriumHealthClient({ minIntervalMs: 0, transport: t });
    await c.api('allergies/LoadAllergies', {}, { retryOnTimeout: true });
    state.token = 'new';
    c.invalidateToken();
    await expect(c.api('goals/LoadPatientGoals')).resolves.toEqual({ ok: true });
    expect(state.minted).toBe(2);
  });

  it('recovers a READ from a rotated token by refetching it once', async () => {
    const { state, t } = rotatingPortal();
    const c = new MyAtriumHealthClient({ minIntervalMs: 0, transport: t });
    await c.api('allergies/LoadAllergies', {}, { retryOnTimeout: true });
    state.token = 'new';
    await expect(c.api('goals/LoadPatientGoals', {}, { retryOnTimeout: true })).resolves.toEqual({
      ok: true,
    });
    await expect(
      c.legacy('Clinical/CareTeam/Load', {}, {}, { retryOnTimeout: true }),
    ).resolves.toEqual({ ok: true });
  });

  it('never re-sends a WRITE, but drops the stale token for the next call', async () => {
    const { state, t } = rotatingPortal();
    const c = new MyAtriumHealthClient({ minIntervalMs: 0, transport: t });
    await c.api('allergies/LoadAllergies', {}, { retryOnTimeout: true });
    state.token = 'new';
    const before = t.calls.filter((x) => x.path === 'api/conversations/SendReply').length;
    await expect(c.api('conversations/SendReply', {})).rejects.toThrow(/did not return JSON/);
    expect(t.calls.filter((x) => x.path === 'api/conversations/SendReply').length - before).toBe(1);
    await expect(c.api('conversations/SendReply', {})).resolves.toEqual({ ok: true });
  });

  it('does not retry a read when the token did not change', async () => {
    const t = new FakeTransport((i) => (i.path.startsWith('api/') ? ok(oops) : ok(signedInPage())));
    const c = new MyAtriumHealthClient({ minIntervalMs: 0, transport: t });
    await expect(
      c.api('allergies/LoadAllergies', {}, { retryOnTimeout: true }),
    ).rejects.toThrow(/did not return JSON/);
    expect(t.calls.filter((x) => x.path.startsWith('api/'))).toHaveLength(1);
  });

  it('drops the token whenever a new sign-in is established', () => {
    const src = readFileSync(fileURLToPath(new URL('../src/index.ts', import.meta.url)), 'utf8');
    expect(src).toMatch(/onSessionEstablished\([^)]*\)\s*=>\s*\{[^}]*client\.invalidateToken\(\)/s);
  });
});

// The sign-in remediation depends on the transport. "Open Chrome" is the fix
// only when requests relay through a browser tab; with MAH_USERNAME/PASSWORD
// (including a hosted deployment) there is no tab, and the fix is the
// mah_sign_in / mah_verify_code flow.
describe('sign-in remediation by transport mode', () => {
  const hintOf = async (p: Promise<unknown>): Promise<string> => {
    const err = await p.then(() => undefined, (e: unknown) => e as { hint?: string });
    return String(err?.hint ?? '');
  };

  it('names mah_sign_in, not a Chrome tab, in credential mode', async () => {
    const c = new MyAtriumHealthClient({ minIntervalMs: 0, transport: new FakeTransport(() => ok(loginPage)), mode: 'credentials' });
    const hint = await hintOf(c.api('allergies/LoadAllergies'));
    expect(hint).toMatch(/mah_sign_in/);
    expect(hint).toMatch(/mah_verify_code/);
    expect(hint).not.toMatch(/Chrome/i);
  });

  it('does not blame the browser bridge for an empty body in credential mode', async () => {
    const c = new MyAtriumHealthClient({ minIntervalMs: 0, transport: new FakeTransport(() => ok('')), mode: 'credentials' });
    const err = await c.page('Home').then(() => undefined, (e: unknown) => e as { message: string; hint?: string });
    expect(err?.message).not.toMatch(/bridge/i);
    expect(err?.hint ?? '').not.toMatch(/Chrome/i);
    expect(err?.hint ?? '').toMatch(/mah_auth_status|mah_sign_in/);
  });

  it('keeps the Chrome-tab advice for the browser bridge (the default)', async () => {
    const c = new MyAtriumHealthClient({ minIntervalMs: 0, transport: new FakeTransport(() => ok(loginPage)) });
    expect(await hintOf(c.api('allergies/LoadAllergies'))).toMatch(/Chrome/);
  });
});
