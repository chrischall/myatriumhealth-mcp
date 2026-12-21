// MyAtriumHealth (Epic MyChart) client.
//
// Every MyChart cookie is HttpOnly and login is MFA-gated, so the session
// cannot be reproduced outside the browser: requests are relayed through the
// user's signed-in tab. This client never sees or stores the session cookie.
//
// Two endpoint generations coexist (see docs/MYATRIUMHEALTH-API.md):
//   modern  POST api/<area>/<Action>          JSON body, `{}` for most
//   legacy  POST <Area>/<Controller>/<Action> form-encoded, empty body
// Both require the ASP.NET antiforgery token scraped from a signed-in page.


import {
  cancellableSleep,
  createThrottle,
  currentCallSignal,
  McpToolError,
  parseRetryAfterMs,
  RateLimitedError,
  sniffMimeBytes,
  withCallSignal,
  type Throttle,
} from '@chrischall/mcp-utils';
import {
  binaryAsHtml,
  NotAcceptedError,
  type BinaryResult,
  type FetchInit,
  type FetchResult,
  type MahTransport,
} from './transport.js';
import { imageLoadPath, portalPath } from './portal-path.js';

/** A file read from the portal. */
export interface PortalFile {
  bytes: Uint8Array;
  /** Sniffed from the bytes first; the response's content-type only when that fails. */
  mimeType: string;
  /** From content-disposition, when the portal sent one. */
  fileName?: string;
}

/** What GetDocumentDetails answers for an attachment or a document (read off the app bundle). */
export interface DocumentDetails {
  downloadUrl?: string;
  previewUrl?: string;
  mimeType?: string;
  displayName?: string;
  userFriendlyDisplayName?: string;
  fileDescription?: string;
  allowPreview?: boolean;
  legacyEncryption?: boolean;
}

/** Magic bytes for the two image types `sniffMimeBytes` does not name, both portal upload types. */
function sniffMime(bytes: Uint8Array): string | undefined {
  const known = sniffMimeBytes(bytes);
  if (known !== undefined) return known;
  const [a, b, c, d] = bytes;
  if ((a === 0x49 && b === 0x49 && c === 0x2a && d === 0x00) || (a === 0x4d && b === 0x4d && c === 0x00 && d === 0x2a)) {
    return 'image/tiff';
  }
  if (a === 0x42 && b === 0x4d) return 'image/bmp';
  return undefined;
}

/** The file name a content-disposition header names, if any. */
export function dispositionFileName(header: string | undefined): string | undefined {
  if (header === undefined) return undefined;
  const star = /filename\*\s*=\s*(?:UTF-8|utf-8)''([^;]+)/.exec(header)?.[1];
  if (star !== undefined) {
    try {
      return decodeURIComponent(star.trim());
    } catch {
      /* fall through to the plain form */
    }
  }
  const plain = /filename\s*=\s*"?([^";]+)"?/i.exec(header)?.[1]?.trim();
  return plain !== undefined && plain !== '' ? plain : undefined;
}

/**
 * The upload context the message composer uses (`dcsSource` 820 = Message
 * Center), sent as form fields on upload and as `ContextData` on delete.
 * Captured from the app, not inferred.
 */
const UPLOAD_CONTEXT = (organizationId: string) => ({
  form: {
    AddDCSToCache: 'true',
    IsPending: 'true',
    DCSSource: '820',
    OrganizationId: organizationId,
    EncryptDCSOnRemote: '',
  },
  context: { isPending: true, addDCSToCache: true, dcsSource: '820', organizationId },
});

/**
 * Options for a POST. `retryOnTimeout` marks the call as a READ that the
 * browser bridge may re-send after a timeout; leave it off anything that
 * writes (see {@link FetchInit.retryOnTimeout}).
 */
export interface PostOptions {
  replay?: false;
  retryOnTimeout?: true;
}

/** Marks a POST that only reads, so the bridge may re-send it after a timeout. */
const READ = { retryOnTimeout: true } as const;

/**
 * Light pacing between request starts. MyChart portals lock accounts that look
 * automated, so a burst of tool calls reaches the portal spaced rather than
 * together.
 */
export const DEFAULT_MIN_INTERVAL_MS = 250;
/** Retries of a READ after a 429. Bounded so a call still finishes promptly. */
export const MAX_RATE_LIMIT_RETRIES = 2;
/** Longest single wait before a retry, whatever `Retry-After` asks for. */
export const MAX_RATE_LIMIT_WAIT_MS = 5_000;
/** Wait before retry N (1-based) is N times this when no `Retry-After` is sent. */
const RATE_LIMIT_BACKOFF_MS = 1_000;
/** A signal that never fires, for scheduling a throttle slot no cancellation may drop. */
const NEVER_CANCELLED = new AbortController().signal;

/** Path under the app root that reliably renders for a signed-in user. */
const TOKEN_PAGE = 'Home';

const TOKEN_RE = /name="__RequestVerificationToken"[^>]*value="([^"]+)"/;
// The CSP nonce is SINGLE-quoted in Epic's markup; accept either quoting.
const NONCE_RE =
  /id=['"]cspScripts['"][^>]*nonce=['"]([0-9a-f]{32})['"]/;

/**
 * MyChart answers an EXPIRED session with HTTP 200 whose body is the login
 * page — never a 401 — and the JSON endpoints then return `{}`. Detecting this
 * by status code would report success forever, so detect it by content.
 *
 * This deployment also has two-factor authentication enabled (the shipped
 * resources include EnableTwoFactorAuthentication / ContinueTwoFactorFormButton),
 * so a session can in principle be interrupted by a verification step-up rather
 * than a plain login page. The MCP never authenticates — the human completes
 * MFA in the browser — but it must not MISREPORT such an interstitial as a
 * broken endpoint, which is what a login-page-only check does.
 *
 * The exact step-up markup has NOT been observed: triggering a real MFA
 * challenge to capture it would mean repeated auth attempts against a live
 * health account, which is how these systems escalate. The markers below are
 * therefore deliberately broad, and the generic HTML fallback in `parse` names
 * authentication as a possible cause regardless.
 */
export function isAuthWall(html: string): boolean {
  const title = /<title>([^<]*)<\/title>/i.exec(html)?.[1] ?? '';
  if (/Login Page/i.test(title)) return true;
  // Title-scoped on purpose. Matching `twoFactor` anywhere in the BODY looks
  // right and is catastrophically wrong: every signed-in page links to
  // two-factor setup under Settings, so a body-wide match reports "not signed
  // in" for every request. Verified against a real signed-in Home page, which
  // contains both `twoFactor` and `two-factor` while being perfectly valid.
  if (/verify|verification|two[- ]?factor/i.test(title)) return true;
  return /name=["']verificationCode["']/i.test(html);
}

/**
 * How requests reach the portal, which decides what "sign in again" means:
 * `bridge` relays through the user's signed-in Chrome tab; `credentials` signs
 * in server-side with MAH_USERNAME / MAH_PASSWORD (including a hosted
 * deployment), where there is no tab to open and the fix is mah_sign_in.
 */
export type TransportMode = 'bridge' | 'credentials';

/**
 * An empty body through the bridge means it relayed nothing — almost always no
 * signed-in my.atriumhealth.org tab is open, since fetchproxy runs the request
 * INSIDE a tab on the target host. Reporting this as "did not return JSON"
 * points people at the endpoint when the fix is in their browser. Worse, a
 * naive "is this the login page?" check treats an empty body as signed-in,
 * because the login marker is absent from empty text as surely as from a real
 * page. In credential mode there is no tab, so the advice is the session flow.
 */
function emptyBody(what: string, mode: TransportMode): McpToolError {
  if (mode === 'credentials') {
    return new McpToolError(`MyAtriumHealth returned an empty response for ${what}.`, {
      hint:
        'The session may have lapsed or be waiting on verification. Call mah_auth_status; ' +
        'if it is not signed in, call mah_sign_in (and mah_verify_code if a code is ' +
        'required), then retry.',
    });
  }
  return new McpToolError(
    `MyAtriumHealth returned an empty response for ${what} — the browser bridge relayed nothing.`,
    {
      hint:
        'Open https://my.atriumhealth.org/ in a Chrome tab and sign in, then retry. ' +
        'fetchproxy issues requests from inside that tab, so it needs one open on the site.',
    },
  );
}

function notSignedIn(mode: TransportMode): McpToolError {
  return new NotAcceptedError(
    'Not signed in to MyAtriumHealth — the portal returned a sign-in or verification page.',
    {
      hint:
        mode === 'credentials'
          ? 'Call mah_sign_in, then mah_verify_code with the code the user receives if ' +
            'verification is required, and retry. mah_auth_status reports where the ' +
            'session stands.'
          : 'Open https://my.atriumhealth.org/ in Chrome and sign in, completing any ' +
            'verification prompt, then retry. MyChart sessions are short-lived, so this ' +
            'recurs between uses.',
    },
  );
}

/**
 * The portal answered with an HTML page where JSON was expected. One cause is
 * an antiforgery token from an earlier session, so the client reacts to this
 * one specifically — never to a transport failure or a malformed body.
 */
class HtmlAnswerError extends McpToolError {}

export interface MyAtriumHealthClientOptions {
  transport: MahTransport;
  /** Which transport is in use, for sign-in remediation hints. Default `bridge`. */
  mode?: TransportMode;
  /** Minimum spacing between request starts (default {@link DEFAULT_MIN_INTERVAL_MS}). */
  minIntervalMs?: number;
  /** Wait used between rate-limit retries — injectable for tests. */
  sleep?: (ms: number) => Promise<void>;
}

export class MyAtriumHealthClient {
  private readonly transport: MahTransport;
  private readonly mode: TransportMode;
  /**
   * Cached antiforgery token — one page fetch per SESSION, not per request.
   * Dropped by {@link invalidateToken} and whenever a POST is answered with an
   * HTML page, because a new session can mint a new token.
   */
  private token: string | undefined;
  private inFlightToken: Promise<string> | undefined;

  /** Spaces every request start, retries included. */
  private readonly throttle: Throttle;
  private readonly sleep: (ms: number) => Promise<void>;

  constructor(opts: MyAtriumHealthClientOptions) {
    this.transport = opts.transport;
    this.mode = opts.mode ?? 'bridge';
    this.throttle = createThrottle({ minIntervalMs: opts.minIntervalMs ?? DEFAULT_MIN_INTERVAL_MS });
    this.sleep = (ms) => cancellableSleep(ms, opts.sleep);
  }

  /**
   * Send one request through the throttle. A 429 on a READ (a GET, or a POST
   * marked `retryOnTimeout`) waits — `Retry-After` when the transport carries
   * it, capped — and is re-sent at most {@link MAX_RATE_LIMIT_RETRIES} times.
   * A 429 on anything that writes is reported at once and never re-sent.
   */
  private async paced<R extends { status: number; retryAfter?: string }>(
    init: FetchInit,
    call: (init: FetchInit) => Promise<R>,
  ): Promise<R> {
    const isRead = init.method === 'GET' || init.retryOnTimeout === true;
    // The throttle drops a queued slot when the ambient call is cancelled. That
    // is not this client's call to make: a cancelled send still has to discard
    // its draft (RemoveComposeId), and each tool decides for itself what a
    // cancellation stops. So the slot is scheduled under a signal that never
    // fires, and the request itself runs under the call's own signal.
    const outer = currentCallSignal();
    const send = () => withCallSignal(NEVER_CANCELLED, () =>
      this.throttle(() => withCallSignal(outer, () => call(init))));
    let res = await send();
    for (let attempt = 1; res.status === 429; attempt++) {
      if (!isRead || attempt > MAX_RATE_LIMIT_RETRIES) {
        const seconds = Number(res.retryAfter ?? Number.NaN);
        throw new RateLimitedError('MyAtriumHealth', Number.isFinite(seconds) && seconds >= 0 ? seconds * 1000 : undefined);
      }
      await this.sleep(parseRetryAfterMs(res.retryAfter, {
        defaultMs: RATE_LIMIT_BACKOFF_MS * attempt,
        capMs: MAX_RATE_LIMIT_WAIT_MS,
      }));
      res = await send();
    }
    return res;
  }

  async start(): Promise<void> {
    await this.transport.start();
  }

  async close(): Promise<void> {
    await this.transport.close();
  }

  /** Fetch a page under the app root, rejecting an expired session. */
  async page(path: string): Promise<string> {
    const res: FetchResult = await this.paced(
      { method: 'GET', path: path.replace(/^\/+/, '') },
      (init) => this.transport.fetch(init),
    );
    if (res.body.trim() === '') throw emptyBody(path, this.mode);
    if (isAuthWall(res.body)) throw notSignedIn(this.mode);
    return res.body;
  }

  /** Forget the cached token, e.g. after a new session was established. */
  invalidateToken(): void {
    this.token = undefined;
  }

  /**
   * The antiforgery token, cached. Concurrent callers share one page fetch —
   * a burst of tool calls must not each pull a 137 KB page.
   */
  async getToken(): Promise<string> {
    if (this.token !== undefined) return this.token;
    this.inFlightToken ??= (async () => {
      try {
        const html = await this.page(TOKEN_PAGE);
        const m = TOKEN_RE.exec(html);
        if (!m) {
          throw new McpToolError(
            'Could not find the antiforgery token on a signed-in MyAtriumHealth page.',
            { hint: 'The portal markup may have changed; see docs/MYATRIUMHEALTH-API.md.' },
          );
        }
        this.token = m[1] as string;
        return this.token;
      } finally {
        this.inFlightToken = undefined;
      }
    })();
    return this.inFlightToken;
  }

  /**
   * The page CSP nonce ($$WPUtil.GetPageNonce), required by the conversations
   * endpoints. Only `/app/*` SPA pages carry one.
   */
  async pageNonce(path = 'app/communication-center'): Promise<string> {
    const html = await this.page(path);
    const m = NONCE_RE.exec(html);
    if (!m) {
      throw new McpToolError(`No CSP nonce on ${path}.`, {
        hint: 'Only /app/* SPA pages carry a nonce.',
      });
    }
    return m[1] as string;
  }

  /** Parse a JSON response, turning an HTML error page into a real error. */
  private parse<T>(body: string, endpoint: string): T {
    const trimmed = body.trimStart();
    if (trimmed === '') throw emptyBody(endpoint, this.mode);
    // A bare JSON string is a real answer too: GetComposeId and SendReply
    // return one (an id), captured from the app.
    if (!trimmed.startsWith('{') && !trimmed.startsWith('[') && !trimmed.startsWith('"')) {
      if (isAuthWall(body)) throw notSignedIn(this.mode);
      const oops = /<title>([^<]*)</.exec(body)?.[1]?.trim();
      throw new HtmlAnswerError(
        `${endpoint} did not return JSON${oops ? ` — the portal returned "${oops}"` : ''}.`,
        {
          // Two very different causes surface identically as non-JSON HTML: a
          // missing parameter, and an authentication or verification
          // interstitial. Naming only the first sends people to debug the
          // endpoint when the fix is in their browser.
          hint:
            'Either the endpoint needs parameters that have not been captured ' +
            '(see docs/MYATRIUMHEALTH-API.md), or the portal is showing a sign-in or ' +
            'verification page — open https://my.atriumhealth.org/ in Chrome and check.',
        },
      );
    }
    return JSON.parse(body) as T;
  }

  private async send<T>(init: FetchInit, endpoint: string): Promise<T> {
    const res = await this.paced(init, (i) => this.transport.fetch(i));
    return this.parse<T>(res.body, endpoint);
  }

  /** POST a modern `api/<area>/<Action>` endpoint. Body defaults to `{}`. */
  async api<T = unknown>(
    endpoint: string,
    body: unknown = {},
    opts: PostOptions = {},
  ): Promise<T> {
    return this.postJson<T>(`api/${endpoint.replace(/^\/+/, '')}`, body, endpoint, opts);
  }

  /** POST a JSON body to any path under the app root, as the web app does. */
  private async postJson<T>(
    path: string,
    body: unknown,
    endpoint: string,
    opts: PostOptions = {},
  ): Promise<T> {
    return this.post<T>(
      (token) => ({
        method: 'POST',
        path,
        headers: {
          __RequestVerificationToken: token,
          Accept: 'application/json',
          'Content-Type': 'application/json',
        },
        body: typeof body === 'string' ? body : JSON.stringify(body),
        ...(opts.replay === false ? { replay: false as const } : {}),
        ...(opts.retryOnTimeout === true ? { retryOnTimeout: true as const } : {}),
      }),
      endpoint,
      opts.retryOnTimeout === true,
    );
  }

  /**
   * Send a token-bearing POST, recovering from a token a new session replaced.
   *
   * An HTML answer or a sign-in page drops the cached token, so the next call
   * fetches a fresh one. A READ is also re-sent once — but only when the fresh
   * token actually differs, since otherwise the token was not the problem. A
   * write is never re-sent: it may have been acted on.
   */
  private async post<T>(
    build: (token: string) => FetchInit,
    endpoint: string,
    isRead: boolean,
  ): Promise<T> {
    const token = await this.getToken();
    try {
      return await this.send<T>(build(token), endpoint);
    } catch (e) {
      const html = e instanceof HtmlAnswerError;
      if (!html && !(e instanceof NotAcceptedError)) throw e;
      if (this.token === token) this.token = undefined;
      if (!html || !isRead) throw e;
      const fresh = await this.getToken();
      if (fresh === token) throw e;
      return this.send<T>(build(fresh), endpoint);
    }
  }

  /**
   * One conversation with its messages, viewers and reply flags. The thread id
   * is the `hthId` from GetConversationList; the body is what the app sends
   * when a thread is opened.
   */
  async conversationDetails(id: string, organizationId = ''): Promise<unknown> {
    return this.api('conversations/GetConversationDetails', {
      id,
      messageId: '',
      organizationId,
      PageNonce: await this.pageNonce(),
    }, READ);
  }

  /**
   * Upload one file for a message, exactly as the composer does. The file is
   * held PENDING: it reaches nobody until a send names its DocumentId, and
   * {@link deleteDocument} discards it.
   *
   * Multipart, so it needs a transport that carries binary — the browser bridge
   * refuses it.
   */
  async uploadDocument(
    file: { filename: string; mimeType: string; bytes: Uint8Array<ArrayBuffer> },
    organizationId = '',
  ): Promise<{ documentId: string; filename: string; fileExtension: string }> {
    const token = await this.getToken();
    const form = new FormData();
    form.append('__file__[]', new Blob([file.bytes], { type: file.mimeType }), file.filename);
    for (const [k, v] of Object.entries(UPLOAD_CONTEXT(organizationId).form)) form.append(k, v);
    form.append('__RequestVerificationToken', token);
    const res = await this.send<{
      Success?: boolean;
      Data?: { DocumentId?: string; FileDisplayName?: string; FileExtension?: string }[];
    }>(
      {
        method: 'POST',
        path: 'DocumentUpload/UploadFile',
        headers: { __RequestVerificationToken: token },
        body: form,
      },
      'DocumentUpload/UploadFile',
    );
    const doc = res.Success === true ? res.Data?.[0] : undefined;
    if (doc?.DocumentId === undefined) {
      throw new McpToolError(`MyAtriumHealth did not accept the upload of ${file.filename}.`, {
        hint: 'Nothing was sent. Check the file type and size against the portal limits.',
      });
    }
    return {
      documentId: doc.DocumentId,
      filename: doc.FileDisplayName ?? file.filename,
      fileExtension: doc.FileExtension ?? '',
    };
  }

  /** Discard a pending upload, with the context the composer sends. */
  async deleteDocument(
    doc: { documentId: string; filename: string; fileExtension: string },
    organizationId = '',
  ): Promise<void> {
    await this.postJson(
      'DocumentUpload/DeleteFile',
      {
        DocumentId: doc.documentId,
        ContextData: UPLOAD_CONTEXT(organizationId).context,
        FileDisplayName: doc.filename,
        FileExtension: doc.fileExtension.replace(/^\./, ''),
        FileReference: '',
        AllowPreview: false,
      },
      'DocumentUpload/DeleteFile',
    );
  }

  /**
   * List Message Center conversations for a folder tag.
   *
   * This endpoint is fussier than the rest and every part was established by
   * capturing the app's own request:
   *  - it needs FIVE keys; omitting `searchQuery` or `PageNonce` fails,
   *  - `PageNonce` is the CSP nonce of an `/app/*` page (see {@link pageNonce}),
   *  - `externalLoadParams` must contain the NON-local organizations only.
   *    Passing the local org (or organization handles taken from the visits
   *    response, which include it) returns HTTP 500.
   */
  async listConversations(tag = 1): Promise<unknown> {
    const [orgsRes, nonce] = await Promise.all([
      this.api<{ organizations?: Record<string, { isLocal?: boolean }> }>(
        'conversations/GetOrganizations',
        {},
        READ,
      ),
      this.pageNonce(),
    ]);
    const load = { loadStartInstantISO: '', loadEndInstantISO: '', pagingInfo: 1 };
    const externalLoadParams: Record<string, { communicationCenter: typeof load }> = {};
    for (const [handle, org] of Object.entries(orgsRes.organizations ?? {})) {
      if (org?.isLocal !== true) externalLoadParams[handle] = { communicationCenter: { ...load } };
    }
    return this.api('conversations/GetConversationList', {
      tag,
      localLoadParams: { ...load },
      externalLoadParams,
      searchQuery: '',
      PageNonce: nonce,
    }, READ);
  }

  /**
   * Care team providers. The page issues TWO calls — `Load` for providers at
   * this organization and `LoadExternal` for those at linked outside ones — and
   * shows the union, so a single tool must too.
   */
  async careTeam(): Promise<{ internal: unknown; external: unknown }> {
    const common = { hfrId: '', sources: '', actions: '', ComponentNumber: '2' };
    const [internal, external] = await Promise.all([
      this.legacy('Clinical/CareTeam/Load', { ...common, isPrimaryStandalone: 'true' }, {}, READ),
      this.legacy('Clinical/CareTeam/LoadExternal', { ...common }, {}, READ),
    ]);
    return { internal, external };
  }

  /** POST a legacy form-encoded endpoint, with the cache-buster Epic expects. */
  async legacy<T = unknown>(
    path: string,
    query: Record<string, string> = {},
    form: Record<string, string> = {},
    opts: Pick<PostOptions, 'retryOnTimeout'> = {},
  ): Promise<T> {
    return this.post<T>(
      (token) => ({
        method: 'POST',
        path: `${path.replace(/^\/+/, '')}?${new URLSearchParams({
          ...query,
          noCache: String(Math.random()),
        }).toString()}`,
        headers: {
          __RequestVerificationToken: token,
          'X-Requested-With': 'XMLHttpRequest',
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: new URLSearchParams(form).toString(),
        ...(opts.retryOnTimeout === true ? { retryOnTimeout: true as const } : {}),
      }),
      path,
      opts.retryOnTimeout === true,
    );
  }

  /**
   * Read a file under the app root as bytes. A sign-in or verification page
   * in place of the file is reported as such — never handed back as the file —
   * and so is any other HTML page.
   */
  async file(path: string): Promise<PortalFile> {
    const out = await this.readFile(path, false);
    if (out === null) throw emptyBody(path.split('?')[0] ?? path, this.mode);
    return out;
  }

  /**
   * {@link file}, but an empty 200 answers `null` rather than throwing, and an
   * HTML body is the file itself when `acceptHtml` (a document whose type the
   * portal says is text/html) — still never a sign-in page.
   */
  private async readFile(path: string, acceptHtml: boolean): Promise<PortalFile | null> {
    const fetchBytes = this.transport.fetchBytes?.bind(this.transport);
    if (fetchBytes === undefined) {
      throw new McpToolError('This connection cannot read files from MyAtriumHealth.', {
        hint: 'Files need the browser bridge (fetchproxy) or bridge-less sign-in.',
      });
    }
    const r: BinaryResult = await this.paced(
      { method: 'GET', path: path.replace(/^\/+/, ''), retryOnTimeout: true },
      fetchBytes,
    );
    const where = path.split('?')[0] ?? path;
    if (r.status >= 300 && r.status < 400) {
      if (/Authentication\/Login|SecondaryValidation/i.test(r.location ?? '')) throw notSignedIn(this.mode);
      throw new McpToolError(`MyAtriumHealth redirected the request for ${where} instead of returning the file.`, {
        hint: 'The file may no longer be available; open it in the portal to check.',
      });
    }
    const html = binaryAsHtml(r);
    if (html !== undefined) {
      if (isAuthWall(html)) throw notSignedIn(this.mode);
      if (html.trim() === '') return null;
      if (acceptHtml && r.status < 400) {
        const doc: PortalFile = { bytes: r.bytes, mimeType: 'text/html' };
        const n = dispositionFileName(r.contentDisposition);
        if (n !== undefined) doc.fileName = n;
        return doc;
      }
      const oops = /<title>([^<]*)</.exec(html)?.[1]?.trim();
      throw new McpToolError(
        `${where} returned a web page, not a file${oops ? ` ("${oops}")` : ''}.`,
        { hint: 'The file may have been removed, or the portal is showing an error page.' },
      );
    }
    if (r.status >= 400) {
      throw new McpToolError(`MyAtriumHealth answered HTTP ${r.status} for ${where}.`, {
        hint: 'The file may no longer be available, or it belongs to another patient than the active one.',
      });
    }
    if (r.bytes.length === 0) return null;
    const declared = r.contentType?.split(';')[0]?.trim().toLowerCase();
    const out: PortalFile = {
      bytes: r.bytes,
      mimeType: sniffMime(r.bytes) ?? (declared !== undefined && declared !== '' ? declared : 'application/octet-stream'),
    };
    const name = dispositionFileName(r.contentDisposition);
    if (name !== undefined) out.fileName = name;
    return out;
  }

  /** An inline message image (`Image/Load?fileName=`), as the web app loads it. */
  async image(fileName: string): Promise<PortalFile> {
    return this.file(imageLoadPath(fileName));
  }

  /**
   * Where an attachment or document can be downloaded from. The request is
   * the app's own (document-viewer bundle): message attachments pass
   * `useOldMobileLink: false`, Document Center items `true`.
   */
  async documentDetails(args: {
    dcsId: string;
    fileExtension: string;
    organizationId?: string;
    useOldMobileLink: boolean;
  }): Promise<DocumentDetails> {
    return this.api<DocumentDetails>('documents/viewer/GetDocumentDetails', {
      dcsId: args.dcsId,
      fileExtension: args.fileExtension,
      organizationId: args.organizationId ?? '',
      useOldMobileLink: args.useOldMobileLink,
    }, READ);
  }

  /**
   * Download an attachment or Document Center document, as the portal's
   * document viewer does: ask GetDocumentDetails where it lives, then GET its
   * `downloadUrl` (`/Documents/ViewDocument/DownloadOrStream?…`).
   *
   * Live 2026-11-23: for a thread from an EXTERNAL organization that URL
   * answers 200 with an empty body, while GetDocumentDetailsLegacy (same
   * request) names `/Documents/ViewDocument/Download?…`, which serves the
   * file. So an empty first answer falls back to the legacy details. The URLs
   * come from the portal but are still checked: only its own app paths are
   * fetched with the patient's session.
   */
  async documentFile(args: {
    dcsId: string;
    fileExtension: string;
    organizationId?: string;
    useOldMobileLink: boolean;
  }): Promise<{ file: PortalFile; details: DocumentDetails }> {
    const details = await this.documentDetails(args);
    const first = await this.download(details);
    if (first !== null) return { file: first, details };
    const legacy = await this.api<DocumentDetails>('documents/viewer/GetDocumentDetailsLegacy', {
      dcsId: args.dcsId,
      fileExtension: args.fileExtension,
      organizationId: args.organizationId ?? '',
      useOldMobileLink: args.useOldMobileLink,
    }, READ);
    const second = await this.download(legacy);
    if (second !== null) return { file: second, details: legacy };
    throw new McpToolError('MyAtriumHealth returned an empty file for this document.', {
      hint: 'Open it in the portal at https://my.atriumhealth.org/ to check it is still available.',
    });
  }

  /** GET a details answer's downloadUrl; `null` when the portal answers empty. */
  private async download(details: DocumentDetails): Promise<PortalFile | null> {
    const url = details.downloadUrl;
    if (typeof url !== 'string' || url.trim() === '') {
      throw new McpToolError('MyAtriumHealth offers no download for this file.', {
        hint: 'The portal shows some files only in its own viewer; open it at https://my.atriumhealth.org/.',
      });
    }
    const html = (details.mimeType ?? '').toLowerCase().startsWith('text/html');
    return this.readFile(portalPath(url, { allowAppRelative: true }), html);
  }

  /**
   * One result order's detail page data: header, components, study text,
   * comments, scans (`api/test-results/GetDetails`). UNVERIFIED on this
   * portal: the body is the one public MyChart clients send. An unknown key
   * answers a well-formed but empty envelope, not an error.
   */
  async testResultDetails(orderKey: string, organizationID = ''): Promise<unknown> {
    return this.api('test-results/GetDetails', { orderKey, organizationID, PageNonce: '' }, READ);
  }

  /** The trend for an order's components (`api/past-results/...`). UNVERIFIED. */
  async testResultHistory(orderID: string): Promise<unknown> {
    return this.api('past-results/GetMultipleHistoricalResultComponents', {
      orderID,
      selectedComponentIDs: [],
      isInitialLoad: true,
      startTime: '',
      endTime: '',
      organizationID: '',
      isCustomFilterEnabled: false,
      PageNonce: '',
    }, READ);
  }

  /**
   * A result's rendered report (`api/report-content/LoadReportContent`).
   * `reportID` names a report TEMPLATE; `ordId` / `ordDat` pick the report.
   * UNVERIFIED.
   */
  async reportContent(reportID: string, vars: { ordId: string; ordDat: string }): Promise<unknown> {
    return this.api('report-content/LoadReportContent', {
      reportID,
      assumedVariables: { ordId: vars.ordId, ordDat: vars.ordDat },
      isFullReportPage: false,
      uniqueClass: 'EID-4',
      nonce: '',
    }, READ);
  }

  /** Letters (app bundle: `letters`). `{letters[], users, departments}`. */
  async letters(): Promise<unknown> {
    return this.api('letters/GetLettersList', {}, READ);
  }

  /** One letter's HTML (`bodyHTML`). Needs the page nonce, as the app sends it. */
  async letterDetails(hnoId: string, csn: string): Promise<unknown> {
    return this.api('letters/GetLetterDetails', { hnoId, csn, PageNonce: await this.pageNonce() }, READ);
  }

  /**
   * One page (25) of Document Center documents. The portal keeps the cursor:
   * `isInitialLoad: true` starts over, `false` returns the next page.
   */
  async otherDocuments(initial: boolean): Promise<unknown> {
    return this.api('documents/viewer/LoadOtherDocuments', { isInitialLoad: initial }, READ);
  }

  /**
   * Mark conversations read, as the Message Center's bulk "Mark as read" does
   * (`BulkConversationAction`, `actionType: "BulkRead"`). A write: never re-sent.
   */
  async markConversationsRead(items: { conversationId: string; organizationId: string }[]): Promise<unknown> {
    return this.api('conversations/BulkConversationAction', {
      Conversations: items,
      actionType: 'BulkRead',
    });
  }
}

