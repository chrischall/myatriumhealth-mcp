#!/usr/bin/env node
// myatriumhealth-mcp — MyAtriumHealth (Atrium Health's Epic MyChart).
//
// Two transports, chosen by what is configured:
//
//   * credentials set  → bridge-less. Logs in server-side with a cookie jar.
//     No browser, no extension, and therefore hostable. MFA is human-in-the-loop:
//     the portal challenges, the USER picks a channel and supplies the code, and
//     the portal's own device-trust token is stored so later sign-ins skip it.
//   * otherwise        → the fetchproxy bridge, relaying through the user's
//     signed-in tab. Holds no credentials at all.
//
// Every data tool is read-only except mah_reply_message and
// mah_send_medical_question, which send a message a provider will see. Both ask
// the user to confirm first (MCP_CONFIRM_MODE), and MAH_READ_ONLY=true refuses
// them outright. The sign-in tools mutate only the
// local session.

import { loadDotenvSafely, parseBoolEnv, runMcp, readEnvVar, readPortEnv } from '@chrischall/mcp-utils';
import { FETCHPROXY_DEFAULT_PORT } from '@chrischall/mcp-utils/fetchproxy';
import { createFileStatePersistence, resolveStateFile } from '@chrischall/mcp-utils/session';
import { MyAtriumHealthAuth, type DeviceRecord } from './auth.js';
import { MyAtriumHealthClient } from './client.js';
import { ServerTransport } from './transport-server.js';
import { PatientContext } from './patient-context.js';
import { registerPatientTools } from './tools/patients.js';
import { FetchproxyTransport } from './transport-fetchproxy.js';
import type { MahTransport } from './transport.js';
import { registerAccountTools } from './tools/account.js';
import { registerAuthTools } from './tools/auth.js';
import { registerBillingTools } from './tools/billing.js';
import { registerFileTools } from './tools/files.js';
import { registerMessageTools } from './tools/messages.js';
import { registerMahHealthcheckTool } from './tools/healthcheck.js';
import { registerRecordTools } from './tools/records.js';
import { registerResultTools } from './tools/results.js';
import { registerVisitTools } from './tools/visits.js';
import { VERSION } from './version.js';

// Read a .env before deciding anything: without this the credentials most
// people put in one are invisible, and the server silently starts a browser
// bridge it does not need.
//
// Three locations, most specific first, because the server is usually launched
// by a client from some unrelated working directory — a cwd-only lookup finds
// nothing in exactly the case that matters. A real environment variable always
// wins over any file (`override` stays false).
const dotenvCandidates = [
  readEnvVar('MAH_DOTENV'),
  resolveStateFile({ subdir: '.myatriumhealth-mcp', envVar: 'MAH_DOTENV', fileName: '.env' }),
].filter((p): p is string => p !== undefined);
let dotenvLoaded = false;
for (const path of dotenvCandidates) {
  // Each candidate must be passed EXPLICITLY. An unset MAH_DOTENV that fell
  // through as `undefined` would make this first call dotenv's own cwd lookup,
  // so a stray ./.env would win over the state-directory file this ordering
  // exists to prefer.
  if (await loadDotenvSafely({ path })) {
    dotenvLoaded = true;
    break;
  }
}
// ./.env last, and only as a fallback.
if (!dotenvLoaded) await loadDotenvSafely({});

const username = readEnvVar('MAH_USERNAME');
const password = readEnvVar('MAH_PASSWORD');
const bridgeless = username !== undefined && password !== undefined;

// A typo'd variable name would otherwise fall back to bridge mode in silence,
// and the user would wonder why sign-in tools never appeared.
if (!bridgeless && (username !== undefined || password !== undefined)) {
  console.error(
    '[myatriumhealth-mcp] Only one of MAH_USERNAME / MAH_PASSWORD is set — both are ' +
      'required for bridge-less sign-in. Falling back to the browser bridge.',
  );
} else if (!bridgeless) {
  // Say WHY, because the fallback is otherwise silent: the bridge needs a
  // signed-in tab, and somebody who set credentials in a file the server never
  // read has no way to tell that from a bridge that was genuinely wanted.
  //
  // It does not say "starting", because nothing starts here. @fetchproxy/server
  // defers role election and the port bind to the first request, so a server
  // that is only asked for its tool list never touches the browser at all.
  console.error(
    '[myatriumhealth-mcp] No MAH_USERNAME / MAH_PASSWORD found, so requests will relay ' +
      'through your signed-in my.atriumhealth.org tab. Set both (env, or a .env beside the ' +
      'server / MAH_DOTENV) for bridge-less sign-in, which needs no tab.',
  );
}

// Off by default, like every other capability here: the send itself is already
// behind a confirmation. This is the switch for an install that must never send.
const readOnly = parseBoolEnv('MAH_READ_ONLY', { default: false });

// No fallback: an unset MAH_WS_PORT forwards no port, so @fetchproxy/server's
// own `FETCHPROXY_WS_PORT ?? 37149` default applies (a literal 37149 here would
// silently defeat FETCHPROXY_WS_PORT).
const port = readPortEnv('MAH_WS_PORT');
// For the banner only — the port the bridge will actually bind.
const shownPort = port ?? readPortEnv('FETCHPROXY_WS_PORT') ?? FETCHPROXY_DEFAULT_PORT;
let transport: MahTransport;
let auth: MyAtriumHealthAuth | undefined;
let bridge: FetchproxyTransport | undefined;

if (bridgeless) {
  auth = new MyAtriumHealthAuth({
    credentials: () => ({ username, password }),
    persistence: createFileStatePersistence<DeviceRecord>({
      filePath: resolveStateFile({
        subdir: '.myatriumhealth-mcp',
        envVar: 'MAH_DEVICE_FILE',
        fileName: 'device.json',
      }),
      // Bind the device token to the account that earned it: swapping accounts
      // must not silently reuse the previous one's trust.
      boundTo: username,
      validate: (raw) => {
        const r = raw as Partial<DeviceRecord> | null;
        return r && typeof r.deviceId === 'string' && typeof r.username === 'string'
          ? (r as DeviceRecord)
          : null;
      },
    }),
  });
  transport = new ServerTransport(auth);
} else {
  bridge = new FetchproxyTransport({ port, version: VERSION });
  transport = bridge;
  await bridge.start();
}

const client = new MyAtriumHealthClient({ transport, mode: bridgeless ? 'credentials' : 'bridge' });
// Which patient the readers serve. Its own store, re-asserted after any
// re-sign-in, because a fresh login puts the portal back on the account holder.
// Only bridge-less mode can announce a new session, so only there may a
// confirmed patient be cached (see PatientContext).
const patients = new PatientContext(auth !== undefined);
// A fresh sign-in puts the portal back on the account holder, so the cached
// "who is being served" must not outlive the session it was confirmed in —
// and nor may the antiforgery token, which a new session can replace.
// Subscribed on the AUTH object, which every sign-in path goes through —
// including mah_sign_in and mah_verify_code, which never touch the transport.
auth?.onSessionEstablished(() => {
  patients.invalidate();
  client.invalidateToken();
});

await runMcp({
  name: 'myatriumhealth-mcp',
  version: VERSION,
  banner: bridgeless
    ? `[myatriumhealth-mcp] v${VERSION} — bridge-less sign-in as the configured account. ` +
      'Verification codes go to the account holder; no browser required. ' +
      'This project was developed and is maintained by AI. Use at your own discretion.'
    : `[myatriumhealth-mcp] v${VERSION} — MyChart via @fetchproxy/server on 127.0.0.1:${shownPort}. ` +
      'Requests are relayed through your signed-in my.atriumhealth.org tab; the session cookie is never read. ' +
      'This project was developed and is maintained by AI. Use at your own discretion.',
  deps: client,
  tools: [
    (server) => registerRecordTools(server, client, patients),
    (server) => registerResultTools(server, client, patients),
    (server) => registerVisitTools(server, client, patients),
    (server) => registerAccountTools(server, client, patients),
    (server) => registerBillingTools(server, client, patients),
    // Uploads need a transport that carries binary — only the credential one.
    (server) =>
      registerMessageTools(server, client, patients, { readOnly, attachmentsSupported: bridgeless }),
    (server) => registerFileTools(server, client, patients, { readOnly }),
    (server) => registerPatientTools(server, client, patients),
    // Unconditional, in both modes. What varies is what they DO, not whether
    // they exist — see registerAuthTools for why a tool surface that follows
    // the environment is a bug rather than a tidiness.
    (server) => registerAuthTools(server, auth),
    (server) => registerMahHealthcheckTool(server, client, { auth, bridge }),
  ],
});
