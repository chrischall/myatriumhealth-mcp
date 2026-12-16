import { describe, expect, it, vi } from 'vitest';
import { MyAtriumHealthAuth, MfaRequiredError } from '../src/auth.js';
import { EdgeBlockedError } from '@chrischall/mcp-utils';

const USER = 'testuser';
const PASS = 'sup3r-s3cret-p@ssw0rd';
const TOKEN = 'a'.repeat(172);

const loginPage = `<html><head><title>MyAtriumHealth - Login Page</title></head>
  <input name="__RequestVerificationToken" value="${TOKEN}" /></html>`;

/** What a scripted reply may set; anything left out takes a 200 with an empty body. */
type ScriptedReply = { status?: number; headers?: Record<string, string>; body?: string };

/** Minimal fetch double: records calls, replies from a scripted table. */
function harness(script: (url: string, init?: RequestInit) => ScriptedReply) {
  const calls: { url: string; method: string; body: string; headers: Record<string, string> }[] = [];
  const fetchImpl = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    const body = typeof init?.body === 'string' ? init.body : '';
    calls.push({ url, method: init?.method ?? 'GET', body, headers: (init?.headers ?? {}) as Record<string, string> });
    const r = script(url, init);
    return {
      status: r.status ?? 200,
      headers: new Headers(r.headers ?? {}),
      text: async () => r.body ?? '',
      url,
    } as unknown as Response;
  }) as unknown as typeof fetch;
  return { calls, fetchImpl };
}

const memoryStore = () => {
  let rec: unknown = null;
  return { load: () => rec as never, save: (v: unknown) => { rec = v; }, clear: () => { rec = null; } };
};

const creds = () => ({ username: USER, password: PASS });

describe('server-side login', () => {
  it('posts LoginInfo with base64 credentials under LoginIdentifier', async () => {
    const { calls, fetchImpl } = harness((url) =>
      url.includes('DoLogin')
        ? { status: 302, headers: { location: '/myatriumhealth/Home' } }
        : { body: loginPage });
    const auth = new MyAtriumHealthAuth({ fetchImpl, credentials: creds, persistence: memoryStore() });
    await auth.login().catch(() => {});
    const post = calls.find((c) => c.url.includes('DoLogin'))!;
    const form = new URLSearchParams(post.body);
    const info = JSON.parse(form.get('LoginInfo')!);
    expect(info.Type).toBe('StandardLogin');
    expect(Buffer.from(info.Credentials.LoginIdentifier, 'base64').toString('utf8')).toBe(USER);
    expect(Buffer.from(info.Credentials.Password, 'base64').toString('utf8')).toBe(PASS);
    expect(form.get('__RequestVerificationToken')).toBe(TOKEN);
  });

  // Behaviour deliberately inverted after measurement: sending this portal's
  // RememberDeviceId does NOT skip verification, and it breaks the challenge —
  // the SecondaryValidation page then renders without its templateContext, so
  // the antiforgery token cannot be read and SendCode 500s. Session continuity
  // comes from the persisted cookie jar instead.
  it('does NOT send the device token on login, because it poisons the challenge', async () => {
    const store = memoryStore();
    store.save({ deviceId: 'DEV-123', username: USER } as never);
    const { calls, fetchImpl } = harness((url) =>
      url.includes('DoLogin')
        ? { status: 302, headers: { location: '/myatriumhealth/Home' } }
        : { body: loginPage });
    const auth = new MyAtriumHealthAuth({ fetchImpl, credentials: creds, persistence: store });
    await auth.login().catch(() => {});
    const form = new URLSearchParams(calls.find((c) => c.url.includes('DoLogin'))!.body);
    expect(form.get('DeviceId')).toBeNull();
  });

  it('raises a typed MfaRequiredError when redirected to SecondaryValidation', async () => {
    const { fetchImpl } = harness((url) => {
      if (url.includes('DoLogin')) return { status: 302, headers: { location: '/myatriumhealth/Home' } };
      if (url.includes('SecondaryValidation')) return { body: '<title>MyAtriumHealth - Extra Security Required</title>' };
      if (url.includes('/Home')) return { status: 302, headers: { location: '/myatriumhealth/Authentication/SecondaryValidation' } };
      return { body: loginPage };
    });
    const auth = new MyAtriumHealthAuth({ fetchImpl, credentials: creds, persistence: memoryStore() });
    await expect(auth.login()).rejects.toBeInstanceOf(MfaRequiredError);
  });

  // kiaaccess precedent: redaction helpers match secret SHAPES and do NOT catch
  // a password. Assert the OUTCOME (no password in the text), not the mechanism.
  it('never puts the password in an error message', async () => {
    const { fetchImpl } = harness((url) =>
      url.includes('DoLogin')
        ? { status: 500, body: `upstream exploded while handling ${PASS}` }
        : { body: loginPage });
    const auth = new MyAtriumHealthAuth({ fetchImpl, credentials: creds, persistence: memoryStore() });
    const err = await auth.login().then(() => null, (e: Error) => e);
    expect(err).toBeTruthy();
    expect(JSON.stringify(err)).not.toContain(PASS);
    expect(String((err as Error).message)).not.toContain(PASS);
  });

  it('scrubs the JSON-escaped spelling of the password from an echoed JSON body', async () => {
    const pass = 'quo"te\\slash';
    const { fetchImpl } = harness((url) =>
      url.includes('DoLogin')
        ? { status: 500, body: JSON.stringify({ error: 'bad', echoed: pass }) }
        : { body: loginPage });
    const auth = new MyAtriumHealthAuth({
      fetchImpl,
      credentials: () => ({ username: USER, password: pass }),
      persistence: memoryStore(),
    });
    const err = (await auth.login().then(() => null, (e: Error) => e)) as Error;
    expect(err.message).not.toContain(JSON.stringify(pass).slice(1, -1));
    expect(err.message).not.toContain(pass);
    expect(err.message).toContain('[redacted]');
  });

  it('also redacts credential shapes (a Bearer token) from the upstream body', async () => {
    const { fetchImpl } = harness((url) =>
      url.includes('DoLogin')
        ? { status: 500, body: 'failed: Authorization: Bearer abcdefghijklmnopqrstuvwxyz0123456789' }
        : { body: loginPage });
    const auth = new MyAtriumHealthAuth({ fetchImpl, credentials: creds, persistence: memoryStore() });
    const err = (await auth.login().then(() => null, (e: Error) => e)) as Error;
    expect(err.message).not.toContain('abcdefghijklmnopqrstuvwxyz0123456789');
  });

  it('caps the surfaced upstream body and marks the cut', async () => {
    const { fetchImpl } = harness((url) =>
      url.includes('DoLogin')
        ? { status: 500, body: 'x'.repeat(5000) }
        : { body: loginPage });
    const auth = new MyAtriumHealthAuth({ fetchImpl, credentials: creds, persistence: memoryStore() });
    const err = (await auth.login().then(() => null, (e: Error) => e)) as Error;
    expect(err.message).toContain('x'.repeat(200) + '… [truncated]');
    expect(err.message).not.toContain('x'.repeat(201));
  });
});

// Seen live 2026-12-14: a jar persisted mid-challenge (DoLogin done, code never
// verified) makes the login page answer 302 → Home/Logout instead of rendering,
// so no antiforgery token could be read and every mah_sign_in failed until the
// state file was removed by hand. A redirected login page means the jar is
// stale: drop it and ask once more with no cookies.
describe('a stale jar does not block signing in', () => {
  it('drops the jar and re-reads the login page when it redirects', async () => {
    const store = memoryStore();
    store.save({ deviceId: '', username: USER, savedAt: 1, cookies: [['MyChart_Session', 'stale']] } as never);
    const { calls, fetchImpl } = harness((url, init) => {
      const cookie = String((init?.headers as Record<string, string> | undefined)?.cookie ?? '');
      if (url.endsWith('/Authentication/Login') && cookie.includes('stale')) {
        return { status: 302, headers: { location: '/myatriumhealth/Home/Logout' }, body: 'Object moved' };
      }
      if (url.includes('DoLogin')) return { status: 302, headers: { location: '/myatriumhealth/Home' } };
      return { body: loginPage };
    });
    const auth = new MyAtriumHealthAuth({ fetchImpl, credentials: creds, persistence: store });
    await auth.login().catch(() => {});
    const post = calls.find((c) => c.url.includes('DoLogin'));
    expect(post, 'DoLogin was never reached').toBeDefined();
    expect(new URLSearchParams(post!.body).get('__RequestVerificationToken')).toBe(TOKEN);
    expect(calls.filter((c) => c.url.endsWith('/Authentication/Login'))).toHaveLength(2);
  });

  it('still reports a login page with no token after the retry', async () => {
    const { fetchImpl } = harness(() => ({ status: 302, headers: { location: '/myatriumhealth/Home/Logout' } }));
    const auth = new MyAtriumHealthAuth({ fetchImpl, credentials: creds, persistence: memoryStore() });
    await expect(auth.login()).rejects.toThrow(/antiforgery token/);
  });
});

describe('MFA bootstrap', () => {
  it('sends a code on the chosen channel', async () => {
    const { calls, fetchImpl } = harness((url) =>
      url.includes('SendCode') ? { body: '{"Success":true}' } : { body: loginPage });
    const auth = new MyAtriumHealthAuth({ fetchImpl, credentials: creds, persistence: memoryStore() });
    await auth.sendCode('sms');
    const form = new URLSearchParams(calls.find((c) => c.url.includes('SendCode'))!.body);
    expect(form.get('deliveryMethodSMS')).toBe('true');
    expect(form.get('resendCode')).toBe('false');
  });

  it('verifies the code and persists the returned device token', async () => {
    const store = memoryStore();
    const { calls, fetchImpl } = harness((url) =>
      url.includes('Validate')
        ? { body: '{"Success":true,"RememberDeviceId":"NEW-DEVICE-TOKEN"}' }
        : { body: loginPage });
    const auth = new MyAtriumHealthAuth({ fetchImpl, credentials: creds, persistence: store });
    const res = await auth.verifyCode('123456');
    expect(res.remembered).toBe(true);
    const form = new URLSearchParams(calls.find((c) => c.url.includes('Validate'))!.body);
    expect(form.get('TwoFactorCode')).toBe('123456');
    expect(form.get('RememberMe')).toBe('checked');
    expect((store.load() as unknown as { deviceId: string }).deviceId).toBe('NEW-DEVICE-TOKEN');
  });

  it('reports a rejected code without persisting anything', async () => {
    const store = memoryStore();
    const { fetchImpl } = harness((url) =>
      url.includes('Validate') ? { body: '{"Success":false}' } : { body: loginPage });
    const auth = new MyAtriumHealthAuth({ fetchImpl, credentials: creds, persistence: store });
    await expect(auth.verifyCode('000000')).rejects.toThrow(/code/i);
    expect(store.load()).toBeNull();
  });
});

describe('challenge context parsing', () => {
  // Shape copied from the live page: a JS literal with .NET-style True/False
  // and unquoted keys — NOT valid JSON, so JSON.parse cannot be used.
  const page = `<html><script>
    var templateContext = {
    TwoFactorSettings : {
    Enabled : True,
    AllowEmail : True,
    AllowSMS: False,
    AllowTotp:True,
    AllowMultiple:True,
    ShowRecip: True,
    DisplayEmail: "ch****l@example.com",
    DisplayPhone: "***-***-6609",
    Workflow: 3,
    },
    RememberMeSettings : { Enabled : True, EnrollDeviceTracking: False },
    };</script></html>`;

  it('reads the channels the account actually allows', async () => {
    const { parseChallengeContext } = await import('../src/auth.js');
    const ctx = parseChallengeContext(page)!;
    expect(ctx.channels.sort()).toEqual(['email', 'totp']);   // SMS is False here
    expect(ctx.displayEmail).toBe('ch****l@example.com');
    expect(ctx.displayPhone).toBe('***-***-6609');
  });

  it('captures Workflow, without which SendCode is refused', async () => {
    const { parseChallengeContext } = await import('../src/auth.js');
    expect(parseChallengeContext(page)!.workflow).toBe(3);
  });

  it('reads the remember-device settings', async () => {
    const { parseChallengeContext } = await import('../src/auth.js');
    const ctx = parseChallengeContext(page)!;
    expect(ctx.rememberMeEnabled).toBe(true);
    expect(ctx.enrollDeviceTracking).toBe(false);
  });

  it('returns null when the page carries no context', async () => {
    const { parseChallengeContext } = await import('../src/auth.js');
    expect(parseChallengeContext('<html>nothing</html>')).toBeNull();
  });
});

describe('a pending challenge is not re-attempted', () => {
  it('does not re-submit credentials once verification is already required', async () => {
    let logins = 0;
    const { fetchImpl } = harness((url) => {
      if (url.includes('DoLogin')) { logins++; return { status: 302, headers: { location: '/myatriumhealth/Home' } }; }
      if (url.includes('SecondaryValidation')) return { body: '<title>Extra Security Required</title>' };
      if (url.endsWith('/Home')) return { status: 302, headers: { location: '/myatriumhealth/Authentication/SecondaryValidation' } };
      return { body: loginPage };
    });
    const auth = new MyAtriumHealthAuth({ fetchImpl, credentials: creds, persistence: memoryStore() });
    const { ServerTransport } = await import('../src/transport-server.js');
    const t = new ServerTransport(auth);
    // Three tool calls while unverified must cost ONE credential submission,
    // not three: repeated logins are wasteful and look like an attack.
    for (let i = 0; i < 3; i++) await t.fetch({ method: 'GET', path: 'Home' }).catch(() => {});
    expect(logins).toBe(1);
  });

  it('clears the pending challenge once a code is verified', async () => {
    const { fetchImpl } = harness((url) =>
      url.includes('Validate')
        ? { body: '{"Success":true,"RememberDeviceId":"D1"}' }
        : { body: loginPage });
    const auth = new MyAtriumHealthAuth({ fetchImpl, credentials: creds, persistence: memoryStore() });
    (auth as unknown as { mfaPending: boolean }).mfaPending = true;
    await auth.verifyCode('123456');
    expect((auth as unknown as { mfaPending: boolean }).mfaPending).toBe(false);
  });
});

describe('auto-review findings (PR #8)', () => {
  const homeLogin = { status: 200, body: '<html><head><title>MyAtriumHealth - Login Page</title></head></html>' };

  it('does not report success when the landing page is the login page', async () => {
    // A rejected password can land here with no error marker; returning
    // signedIn:true made a failed login look like a working session.
    let logins = 0;
    const { fetchImpl } = harness((url) => {
      if (url.includes('DoLogin')) { logins++; return { status: 302, headers: { location: '/myatriumhealth/Home' } }; }
      if (url.endsWith('/Home')) return homeLogin;
      return { body: loginPage };
    });
    const auth = new MyAtriumHealthAuth({ fetchImpl, credentials: creds, persistence: memoryStore() });
    await expect(auth.login()).rejects.toThrow(/rejected|credential/i);
    expect(logins).toBe(1);
  });

  it('persists the cookie jar on an unchallenged login, not only after verifying', async () => {
    const store = memoryStore();
    const { fetchImpl } = harness((url) => {
      if (url.includes('DoLogin')) {
        return { status: 302, headers: { location: '/myatriumhealth/Home', 'set-cookie': 'SESS=abc; Path=/' } };
      }
      if (url.endsWith('/Home')) return { status: 200, body: '<title>MyAtriumHealth - Home</title>' };
      return { body: loginPage };
    });
    const auth = new MyAtriumHealthAuth({ fetchImpl, credentials: creds, persistence: store });
    await auth.login();
    const rec = store.load() as unknown as { cookies?: [string, string][] } | null;
    expect(rec?.cookies?.length ?? 0).toBeGreaterThan(0);
  });

  it('treats an empty stored device token as absent', async () => {
    const store = memoryStore();
    store.save({ deviceId: '', username: USER } as never);
    const { fetchImpl } = harness(() => ({ body: loginPage }));
    const auth = new MyAtriumHealthAuth({ fetchImpl, credentials: creds, persistence: store });
    expect(auth.deviceId()).toBeUndefined();
  });

  it('clears a pending challenge when a login succeeds without one', async () => {
    const { fetchImpl } = harness((url) => {
      if (url.includes('DoLogin')) return { status: 302, headers: { location: '/myatriumhealth/Home' } };
      if (url.endsWith('/Home')) return { status: 200, body: '<title>MyAtriumHealth - Home</title>' };
      return { body: loginPage };
    });
    const auth = new MyAtriumHealthAuth({ fetchImpl, credentials: creds, persistence: memoryStore() });
    (auth as unknown as { mfaPending: boolean }).mfaPending = true;
    await auth.login();
    expect((auth as unknown as { mfaPending: boolean }).mfaPending).toBe(false);
  });

  it('does not treat IsEnabled as Enabled when reading remember-me settings', async () => {
    const { parseChallengeContext } = await import('../src/auth.js');
    const page = `<script>var templateContext = {
      TwoFactorSettings : { AllowEmail : True, Workflow: 1, },
      RememberMeSettings : { IsEnabled : True, Enabled : False, EnrollDeviceTracking: False },
    };</script>`;
    expect(parseChallengeContext(page)!.rememberMeEnabled).toBe(false);
  });
});

describe('ServerTransport session handling', () => {
  const signedInHome = { status: 200, body: '<title>MyAtriumHealth - Home</title>' };

  it('resumes a stored session without logging in at all', async () => {
    let logins = 0;
    const store = memoryStore();
    store.save({ deviceId: '', username: USER, cookies: [['SESS', 'abc']] } as never);
    const { fetchImpl } = harness((url) => {
      if (url.includes('DoLogin')) { logins++; return { status: 302, headers: { location: '/myatriumhealth/Home' } }; }
      return signedInHome;
    });
    const auth = new MyAtriumHealthAuth({ fetchImpl, credentials: creds, persistence: store });
    const { ServerTransport } = await import('../src/transport-server.js');
    await new ServerTransport(auth).fetch({ method: 'GET', path: 'Home' });
    expect(logins).toBe(0);
  });

  it('a live session beats a stale pending-challenge flag', async () => {
    const store = memoryStore();
    store.save({ deviceId: '', username: USER, cookies: [['SESS', 'abc']] } as never);
    const { fetchImpl } = harness(() => signedInHome);
    const auth = new MyAtriumHealthAuth({ fetchImpl, credentials: creds, persistence: store });
    (auth as unknown as { mfaPending: boolean }).mfaPending = true;
    const { ServerTransport } = await import('../src/transport-server.js');
    await expect(
      new ServerTransport(auth).fetch({ method: 'GET', path: 'Home' }),
    ).resolves.toBeTruthy();
  });

  // Seen live 2026-12-15: once the portal session lapses, a page GET (Home, for
  // the antiforgery token) answers 302 → Authentication/Login with an "Object
  // moved" body. That is not the login page's title, so it went through as a
  // page and surfaced as "Could not find the antiforgery token on a signed-in
  // MyAtriumHealth page" instead of signing in again.
  it('treats a redirect to the login page as an expired session: re-logs in and replays once', async () => {
    let logins = 0;
    let homeHits = 0;
    const store = memoryStore();
    store.save({ deviceId: '', username: USER, cookies: [['SESS', 'abc']] } as never);
    const { fetchImpl } = harness((url) => {
      if (url.includes('DoLogin')) { logins++; return { status: 302, headers: { location: '/myatriumhealth/Home' } }; }
      if (url.endsWith('/Authentication/Login')) return { body: loginPage };
      if (url.endsWith('/Home')) {
        homeHits++;
        // Live on the startup probe; lapsed on the real request and on the
        // re-probe; live again after sign-in.
        if (homeHits === 2 || homeHits === 3) return { status: 302, headers: { location: '/myatriumhealth/Authentication/Login' }, body: 'Object moved' };
        return signedInHome;
      }
      return { body: '' };
    });
    const auth = new MyAtriumHealthAuth({ fetchImpl, credentials: creds, persistence: store });
    const { ServerTransport } = await import('../src/transport-server.js');
    const out = await new ServerTransport(auth).fetch({ method: 'GET', path: 'Home' });
    expect(out.body).toMatch(/MyAtriumHealth - Home/);
    expect(logins).toBe(1);
  });

  it('does not replay a replay:false request answered by a redirect to the login page', async () => {
    const store = memoryStore();
    store.save({ deviceId: '', username: USER, cookies: [['SESS', 'abc']] } as never);
    const { fetchImpl } = harness((url) => {
      if (url.endsWith('/Home')) return signedInHome;
      return { status: 302, headers: { location: '/myatriumhealth/Authentication/Login' }, body: 'Object moved' };
    });
    const auth = new MyAtriumHealthAuth({ fetchImpl, credentials: creds, persistence: store });
    const { ServerTransport } = await import('../src/transport-server.js');
    await expect(
      new ServerTransport(auth).fetch({ method: 'POST', path: 'api/x/Send', body: '{}', replay: false }),
    ).rejects.toThrow(/nothing was sent/i);
  });

  it('reports a redirect to the verification step as needing sign-in, not as a markup change', async () => {
    const store = memoryStore();
    store.save({ deviceId: '', username: USER, cookies: [['SESS', 'abc']] } as never);
    let homeHits = 0;
    const { fetchImpl } = harness((url) => {
      if (url.endsWith('/Home') && ++homeHits === 1) return signedInHome;
      return { status: 302, headers: { location: '/myatriumhealth/Authentication/SecondaryValidation' }, body: 'Object moved' };
    });
    const auth = new MyAtriumHealthAuth({ fetchImpl, credentials: creds, persistence: store });
    const { ServerTransport } = await import('../src/transport-server.js');
    await expect(new ServerTransport(auth).fetch({ method: 'GET', path: 'Home' })).rejects.toThrow(/mah_sign_in/);
  });

  it('re-logs in and replays EXACTLY once when a response is the login page', async () => {
    let logins = 0;
    let dataHits = 0;
    const { fetchImpl } = harness((url) => {
      if (url.includes('Authentication/Login') && !url.includes('DoLogin')) return { body: loginPage };
      if (url.includes('DoLogin')) { logins++; return { status: 302, headers: { location: '/myatriumhealth/Home' } }; }
      if (url.endsWith('/Home')) return signedInHome;
      dataHits++;
      // Always the login page: the transport must give up, not loop, because
      // each retry is another credential submission.
      return { status: 200, body: '<title>MyAtriumHealth - Login Page</title>' };
    });
    const auth = new MyAtriumHealthAuth({ fetchImpl, credentials: creds, persistence: memoryStore() });
    const { ServerTransport } = await import('../src/transport-server.js');
    await expect(
      new ServerTransport(auth).fetch({ method: 'GET', path: 'api/x/Y' }),
    ).rejects.toThrow(/could not be re-established/i);
    expect(dataHits).toBe(2);      // original + exactly one replay
    expect(logins).toBeLessThanOrEqual(2);
  });

  // A reply must never be replayed after a silent re-login: the fresh session
  // serves the account holder, not the patient the reply was confirmed for.
  // The login-page answer proves the first attempt was not accepted, so the
  // honest report is "not sent, sign in again" — not a second submission.
  it('does not re-login and replay a request marked replay:false', async () => {
    let logins = 0;
    let dataHits = 0;
    const { fetchImpl } = harness((url) => {
      if (url.includes('Authentication/Login') && !url.includes('DoLogin')) return { body: loginPage };
      if (url.includes('DoLogin')) { logins++; return { status: 302, headers: { location: '/myatriumhealth/Home' } }; }
      if (url.endsWith('/Home')) return signedInHome;
      dataHits++;
      return { status: 200, body: '<title>MyAtriumHealth - Login Page</title>' };
    });
    const store = memoryStore();
    store.save({ deviceId: '', username: USER, cookies: [['SESS', 'abc']] } as never);
    const auth = new MyAtriumHealthAuth({ fetchImpl, credentials: creds, persistence: store });
    const { ServerTransport } = await import('../src/transport-server.js');
    await expect(
      new ServerTransport(auth).fetch({ method: 'POST', path: 'api/conversations/SendReply', body: '{}', replay: false }),
    ).rejects.toThrow(/nothing was sent/i);
    expect(dataHits).toBe(1);
    expect(logins).toBe(0);
  });

  // A SecondaryValidation step-up is not a login page, so it used to leave
  // loggedIn=true: every later call skipped the session check and kept hitting
  // the same wall. It must be treated like an expired session — the next call
  // re-probes, and so can surface the verification-code flow.
  it('re-checks the session after a verification interstitial', async () => {
    let homeProbes = 0;
    const store = memoryStore();
    store.save({ deviceId: '', username: USER, cookies: [['SESS', 'abc']] } as never);
    const { fetchImpl } = harness((url) => {
      if (url.endsWith('/Home')) { homeProbes++; return signedInHome; }
      return { status: 200, body: '<title>MyAtriumHealth - Verify Your Identity</title>' };
    });
    const auth = new MyAtriumHealthAuth({ fetchImpl, credentials: creds, persistence: store });
    const { ServerTransport } = await import('../src/transport-server.js');
    const t = new ServerTransport(auth);
    await t.fetch({ method: 'POST', path: 'api/x/Y', body: '{}' });
    await t.fetch({ method: 'POST', path: 'api/x/Y', body: '{}' });
    expect(homeProbes).toBe(2);
  });
});

describe('healthcheck must not authenticate', () => {
  it('probing a signed-out session submits no credentials', async () => {
    let logins = 0;
    const { fetchImpl } = harness((url) => {
      if (url.includes('DoLogin')) { logins++; return { status: 302, headers: { location: '/myatriumhealth/Home' } }; }
      return { body: loginPage };
    });
    const auth = new MyAtriumHealthAuth({ fetchImpl, credentials: creds, persistence: memoryStore() });
    // What the healthcheck's probeFn does: a raw request on the auth jar.
    await auth.request('Home');
    expect(logins).toBe(0);
  });
});

describe('a refused credential latches', () => {
  const rejecting = (count: { n: number }) =>
    harness((url) => {
      if (url.includes('Authentication/Login') && !url.includes('DoLogin')) return { body: loginPage };
      if (url.includes('DoLogin')) {
        count.n++;
        return { status: 302, headers: { location: '/myatriumhealth/Authentication/Login?error=1' } };
      }
      return { body: loginPage };
    });

  it('spends ONE login across many sequential tool calls, not one each', async () => {
    // The lockout scenario: a typo'd password, six sequential tool calls. Each
    // must report the failure without spending another credential submission —
    // six would pass the usual MyChart lockout threshold and break BOTH
    // transports, since the bridge shares the account.
    const count = { n: 0 };
    const { fetchImpl } = rejecting(count);
    const auth = new MyAtriumHealthAuth({ fetchImpl, credentials: creds, persistence: memoryStore() });
    const { ServerTransport } = await import('../src/transport-server.js');
    const t = new ServerTransport(auth);
    for (let i = 0; i < 6; i++) {
      await expect(t.fetch({ method: 'GET', path: 'api/x/Y' })).rejects.toThrow(/credential|rejected|accept/i);
    }
    expect(count.n).toBe(1);
  });

  it('an explicit sign-in clears the latch so a corrected password can be tried', async () => {
    const count = { n: 0 };
    const { fetchImpl } = rejecting(count);
    const auth = new MyAtriumHealthAuth({ fetchImpl, credentials: creds, persistence: memoryStore() });
    await auth.login().catch(() => {});
    expect((auth as unknown as { credentialsRejected: boolean }).credentialsRejected).toBe(true);
    await auth.login().catch(() => {});   // explicit retry is allowed
    expect(count.n).toBe(2);
  });
});

describe('auto-review round 2 (PR #8)', () => {
  it('clears a pending challenge when a live session is discovered', async () => {
    // Otherwise mah_healthcheck reports sessionResumable:true next to
    // verificationPending:true — two statements that cannot both be useful.
    const store = memoryStore();
    store.save({ deviceId: '', username: USER, cookies: [['SESS', 'abc']] } as never);
    const { fetchImpl } = harness(() => ({ status: 200, body: '<title>MyAtriumHealth - Home</title>' }));
    const auth = new MyAtriumHealthAuth({ fetchImpl, credentials: creds, persistence: store });
    (auth as unknown as { mfaPending: boolean }).mfaPending = true;
    const { ServerTransport } = await import('../src/transport-server.js');
    await new ServerTransport(auth).fetch({ method: 'GET', path: 'Home' });
    expect((auth as unknown as { mfaPending: boolean }).mfaPending).toBe(false);
  });

  it('persists cookies rotated during ordinary traffic, not just at sign-in', async () => {
    // A jar frozen at sign-in goes stale the moment the portal rotates a
    // cookie, and the restart silently resumes from the old one.
    const store = memoryStore();
    store.save({ deviceId: '', username: USER, cookies: [['SESS', 'old']] } as never);
    const { fetchImpl } = harness(() => ({
      status: 200,
      headers: { 'set-cookie': 'SESS=rotated; Path=/' },
      body: '<title>MyAtriumHealth - Home</title>',
    }));
    const auth = new MyAtriumHealthAuth({ fetchImpl, credentials: creds, persistence: store });
    const { ServerTransport } = await import('../src/transport-server.js');
    await new ServerTransport(auth).fetch({ method: 'GET', path: 'api/x/Y' });
    const rec = store.load() as unknown as { cookies: [string, string][] };
    expect(Object.fromEntries(rec.cookies)['SESS']).toBe('rotated');
  });
});

describe('auto-review round 3 (PR #10)', () => {
  const live = { status: 200, body: '<title>MyAtriumHealth - Home</title>' };
  const withSession = () => {
    const store = memoryStore();
    store.save({ deviceId: '', username: USER, cookies: [['SESS', 'abc']] } as never);
    return store;
  };

  it('clears a stale challenge flag via isSignedIn itself, not just via the transport', async () => {
    // mah_auth_status and mah_healthcheck call isSignedIn() DIRECTLY. Clearing
    // the flag only inside ServerTransport left them able to report
    // sessionResumable:true beside verificationPending:true.
    const { fetchImpl } = harness(() => live);
    const auth = new MyAtriumHealthAuth({ fetchImpl, credentials: creds, persistence: withSession() });
    (auth as unknown as { mfaPending: boolean }).mfaPending = true;
    expect(await auth.isSignedIn()).toBe(true);
    expect((auth as unknown as { mfaPending: boolean }).mfaPending).toBe(false);
  });

  it('leaves the flag set when the session is NOT live', async () => {
    const { fetchImpl } = harness(() => ({
      status: 302,
      headers: { location: '/myatriumhealth/Authentication/SecondaryValidation' },
      body: '',
    }));
    const auth = new MyAtriumHealthAuth({ fetchImpl, credentials: creds, persistence: withSession() });
    (auth as unknown as { mfaPending: boolean }).mfaPending = true;
    expect(await auth.isSignedIn()).toBe(false);
    expect((auth as unknown as { mfaPending: boolean }).mfaPending).toBe(true);
  });
});

describe('a raised challenge survives a restart', () => {
  it('persists the jar when verification is required, not only on success', async () => {
    // The code the portal sends is bound to THIS session. If the jar lives only
    // in memory, a hosted child that idles out between send and verify takes the
    // session with it and the user's code fails for no visible reason.
    const store = memoryStore();
    const { fetchImpl } = harness((url): ScriptedReply => {
      if (url.includes('Authentication/Login') && !url.includes('DoLogin')) return { body: loginPage };
      if (url.includes('DoLogin')) {
        return { status: 302, headers: { location: '/myatriumhealth/Home', 'set-cookie': 'SESS=mid; Path=/' } };
      }
      if (url.includes('SecondaryValidation')) return { body: '<title>Extra Security Required</title>' };
      return { status: 302, headers: { location: '/myatriumhealth/Authentication/SecondaryValidation' }, body: '' };
    });
    const auth = new MyAtriumHealthAuth({ fetchImpl, credentials: creds, persistence: store });
    await expect(auth.login()).rejects.toBeInstanceOf(MfaRequiredError);
    const rec = store.load() as unknown as { cookies?: [string, string][] } | null;
    expect(Object.fromEntries(rec?.cookies ?? [])['SESS']).toBe('mid');
  });
});

// chrischall/mcp-host#1015: a CDN/WAF refusal page never reached the portal, so
// it says nothing about the credentials or the session. It must surface as an
// edge block — never as a signed-in session, never as a rejected password, and
// never by rewriting the stored session.
describe('a CDN/WAF block page is reported as edge_blocked', () => {
  const cloudFront = {
    status: 403,
    headers: { 'content-type': 'text/html', server: 'CloudFront', 'x-cache': 'Error from cloudfront' },
    body:
      '<!DOCTYPE HTML PUBLIC "-//W3C//DTD HTML 4.01 Transitional//EN"><HTML><HEAD>' +
      '<TITLE>ERROR: The request could not be satisfied</TITLE></HEAD><BODY>' +
      '<H1>403 ERROR</H1><H2>The request could not be satisfied.</H2><HR noshade size="1px">' +
      'Request blocked. We can\'t connect to the server for this app or website at this time.' +
      '<BR clear="all">Generated by cloudfront (CloudFront)<BR>Request ID: abc123==</BODY></HTML>',
  };
  const cloudflare = {
    status: 403,
    headers: { 'content-type': 'text/html', server: 'cloudflare', 'cf-mitigated': 'challenge' },
    body:
      '<!DOCTYPE html><html lang="en-US"><head><title>Just a moment...</title></head><body>' +
      '<div id="challenge-error-text">Enable JavaScript and cookies to continue</div>' +
      '<script src="/cdn-cgi/challenge-platform/h/g/orchestrate/chl_page/v1"></script></body></html>',
  };

  it('a blocked DoLogin + landing is not reported as a signed-in session', async () => {
    const store = memoryStore();
    store.save({ deviceId: 'DEV-1', username: USER, cookies: [['SESS', 'keep-me']] } as never);
    const before = JSON.stringify(store.load());
    const { fetchImpl } = harness((url) => {
      if (url.includes('DoLogin') || url.endsWith('/Home')) return cloudFront;
      return { body: loginPage };
    });
    const auth = new MyAtriumHealthAuth({ fetchImpl, credentials: creds, persistence: store });
    const announced = vi.fn();
    auth.onSessionEstablished(announced);
    const err = await auth.login().catch((e: unknown) => e);
    expect(err).toBeInstanceOf(EdgeBlockedError);
    expect((err as EdgeBlockedError).vendor).toBe('CloudFront');
    expect(announced).not.toHaveBeenCalled();
    expect(auth.credentialsRejected).toBe(false);
    expect(JSON.stringify(store.load())).toBe(before);
  });

  it('a blocked landing page alone (DoLogin redirected normally) is still a block', async () => {
    const { fetchImpl } = harness((url) => {
      if (url.includes('DoLogin')) return { status: 302, headers: { location: '/myatriumhealth/Home' } };
      if (url.endsWith('/Home')) return cloudflare;
      return { body: loginPage };
    });
    const auth = new MyAtriumHealthAuth({ fetchImpl, credentials: creds, persistence: memoryStore() });
    await expect(auth.login()).rejects.toBeInstanceOf(EdgeBlockedError);
    expect(auth.credentialsRejected).toBe(false);
  });

  it('a blocked login page is a block, not "could not read the antiforgery token"', async () => {
    const { fetchImpl } = harness(() => cloudflare);
    const auth = new MyAtriumHealthAuth({ fetchImpl, credentials: creds, persistence: memoryStore() });
    await expect(auth.login()).rejects.toBeInstanceOf(EdgeBlockedError);
  });

  it('a blocked Home probe does not read as a resumable session', async () => {
    const store = memoryStore();
    store.save({ deviceId: '', username: USER, cookies: [['SESS', 'keep-me']] } as never);
    const before = JSON.stringify(store.load());
    const { fetchImpl } = harness(() => cloudFront);
    const auth = new MyAtriumHealthAuth({ fetchImpl, credentials: creds, persistence: store });
    await expect(auth.isSignedIn()).rejects.toBeInstanceOf(EdgeBlockedError);
    expect(JSON.stringify(store.load())).toBe(before);
  });

  it('mah_sign_in surfaces the block as an error, not signedIn:true', async () => {
    const { fetchImpl } = harness((url) => {
      if (url.includes('DoLogin') || url.endsWith('/Home')) return cloudFront;
      return { body: loginPage };
    });
    const auth = new MyAtriumHealthAuth({ fetchImpl, credentials: creds, persistence: memoryStore() });
    const { McpServer } = await import('@modelcontextprotocol/server');
    const { registerAuthTools } = await import('../src/tools/auth.js');
    const server = new McpServer({ name: 't', version: '0' });
    const handlers: Record<string, (a: unknown) => Promise<unknown>> = {};
    const real = server.registerTool.bind(server);
    (server as unknown as { registerTool: unknown }).registerTool = (n: string, c: unknown, h: (a: unknown) => Promise<unknown>) => {
      handlers[n] = h;
      return real(n as never, c as never, h as never);
    };
    registerAuthTools(server, auth);
    await expect(handlers['mah_sign_in']!({})).rejects.toBeInstanceOf(EdgeBlockedError);
  });

  // Controls: genuine outcomes still read as what they are.
  it('control: a genuine rejection (error marker) still reports rejected credentials', async () => {
    const { fetchImpl } = harness((url) =>
      url.includes('DoLogin')
        ? { status: 302, headers: { location: '/myatriumhealth/Authentication/Login?error=genericloginfailed' } }
        : { body: loginPage });
    const auth = new MyAtriumHealthAuth({ fetchImpl, credentials: creds, persistence: memoryStore() });
    const err = await auth.login().catch((e: unknown) => e);
    expect(err).not.toBeInstanceOf(EdgeBlockedError);
    expect(String((err as Error).message)).toMatch(/rejected the credentials/);
    expect(auth.credentialsRejected).toBe(true);
  });

  it('control: an origin 403 that is not a block page is not called a block', async () => {
    const store = memoryStore();
    store.save({ deviceId: '', username: USER, cookies: [['SESS', 'abc']] } as never);
    const { fetchImpl } = harness(() => ({ status: 403, body: '{"error":"forbidden"}', headers: { 'content-type': 'application/json' } }));
    const auth = new MyAtriumHealthAuth({ fetchImpl, credentials: creds, persistence: store });
    await expect(auth.isSignedIn()).resolves.toBe(true);
  });

  it('control: a genuine successful sign-in still resolves', async () => {
    const { fetchImpl } = harness((url) => {
      if (url.includes('DoLogin')) return { status: 302, headers: { location: '/myatriumhealth/Home' } };
      if (url.endsWith('/Home')) return { status: 200, body: '<title>MyAtriumHealth - Home</title>' };
      return { body: loginPage };
    });
    const auth = new MyAtriumHealthAuth({ fetchImpl, credentials: creds, persistence: memoryStore() });
    await expect(auth.login()).resolves.toEqual({ signedIn: true });
  });
});
