import { describe, it, expect, beforeAll } from 'vitest';
import { spawn } from 'node:child_process';
import { mkdtempSync, copyFileSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import { connect } from 'node:net';
import { defineServerBootSuite, ensureBuilt, stdioHandshake } from '@chrischall/mcp-utils/test';

// End-to-end boot guard. Unit tests mock the transport, so they cannot catch
// the two failures that actually ship broken: an eager top-level import of an
// esbuild-externalized dep (which throws ERR_MODULE_NOT_FOUND the moment a host
// spawns the bundle, before it answers `initialize`), and a `bin` pointing at a
// path the build never emits. These spawn the REAL built artifact and run the
// handshake an MCP host runs at install time.
//
// package.json `bin` is dist/bundle.js — the build is `tsc --noEmit` plus
// the bundle, so there is no separate tsc-emitted entrypoint to test.

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const BUNDLE = join(ROOT, 'dist', 'bundle.js');

// Keep every boot off the shared fleet concentrator port (37149) so it can
// never disturb — or be disturbed by — a real bridge running on this machine.
const TEST_PORT_ENV = { MAH_WS_PORT: '39731' };

// The fleet suite: the bin (== the bundle here) boots beside node_modules, and
// the bundle alone in a bare directory boots WITHOUT them, with no credentials.
defineServerBootSuite({
  root: ROOT,
  bin: 'dist/bundle.js',
  minTools: 5,
  mustInclude: ['mah_healthcheck', 'mah_list_medications'],
  blankEnv: ['MAH_USERNAME', 'MAH_PASSWORD'],
  env: TEST_PORT_ENV,
});

beforeAll(() => {
  ensureBuilt(ROOT, { artifacts: ['dist/bundle.js'] });
}, 120_000);

/**
 * Spawn the stdio server, run initialize + tools/list, resolve the tool names.
 *
 * Kept (rather than the kit's `stdioHandshake`) for the one test that must
 * look at the LIVE process: `whileRunning` is awaited after the tool list
 * lands and BEFORE the child is killed, the only window in which a test can
 * observe what it is holding — a port checked after the kill has already been
 * released. It is handed an accessor for the child's stderr so far, which is
 * how the test pins WHICH mode the child booted in.
 */
function listToolsViaStdio(
  entry: string,
  cwd: string,
  extraEnv: Record<string, string> = {},
  whileRunning?: (stderr: () => string) => Promise<void>,
): Promise<string[]> {
  return new Promise((resolve, reject) => {
    let settled = false;
    const child = spawn('node', [entry], {
      cwd,
      env: { ...process.env, ...TEST_PORT_ENV, ...extraEnv },
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    let out = '';
    let err = '';
    const timer = setTimeout(() => {
      child.kill('SIGKILL');
      reject(new Error(`timed out; stderr:\n${err}`));
    }, 15_000);

    child.stdout.on('data', (d) => {
      out += d.toString();
      for (const line of out.split('\n')) {
        const t = line.trim();
        if (!t) continue;
        let msg: { id?: number; result?: { tools?: { name: string }[] } };
        try {
          msg = JSON.parse(t);
        } catch {
          continue;
        }
        if (msg.id === 1 && msg.result && !settled) {
          settled = true;
          clearTimeout(timer);
          const names = (msg.result.tools ?? []).map((x) => x.name);
          void (async () => {
            try {
              await whileRunning?.(() => err);
            } catch (e) {
              child.kill('SIGKILL');
              reject(e instanceof Error ? e : new Error(String(e)));
              return;
            }
            child.kill('SIGKILL');
            resolve(names);
          })();
          return;
        }
      }
    });
    child.stderr.on('data', (d) => {
      err += d.toString();
    });
    child.on('error', (e) => {
      clearTimeout(timer);
      reject(e);
    });
    // 'close' rather than 'exit' so stdout is fully drained first.
    child.on('close', (code) => {
      if (!out.includes('"id":1')) {
        clearTimeout(timer);
        reject(new Error(`server exited (code ${code}) before tools/list; stderr:\n${err}`));
      }
    });

    child.stdin.write(
      '{"jsonrpc":"2.0","id":0,"method":"initialize","params":{"protocolVersion":"2025-11-25","capabilities":{},"clientInfo":{"name":"boot-test","version":"1"}}}\n'
    );
    child.stdin.write('{"jsonrpc":"2.0","method":"notifications/initialized"}\n');
    child.stdin.write('{"jsonrpc":"2.0","id":1,"method":"tools/list"}\n');
  });
}

// Lower bound, not an exact count: PR CI runs the branch merged with main, so a
// hardcoded count breaks the moment another PR adds a tool.
const MIN_TOOLS = 5;

// index.ts branches on credentials. Bridge-less mode must boot WITHOUT binding
// the concentrator port at all, and must expose the sign-in tools — a host that
// spawns it with credentials set should see the MFA flow.
describe('server boot (credential mode)', () => {
  it('boots bridge-less when credentials are configured, and offers sign-in tools', async () => {
    const { names: tools } = await stdioHandshake(BUNDLE, {
      cwd: ROOT,
      env: {
        ...TEST_PORT_ENV,
        MAH_USERNAME: 'boot-test-user',
        MAH_PASSWORD: 'boot-test-pass',
        MAH_DEVICE_FILE: join(tmpdir(), `mah-boot-${Date.now()}.json`),
      },
    });
    expect(tools).toContain('mah_sign_in');
    expect(tools).toContain('mah_send_verification_code');
    expect(tools).toContain('mah_verify_code');
    // A healthcheck must exist in BOTH modes — it is the tool people reach for
    // when something is broken. Bridge-less registers the CREDENTIAL variant
    // (the bridge is not on the request path there), under the same name.
    expect(tools).toContain('mah_healthcheck');
  }, 30_000);
});

/** True when something accepts a TCP connection on 127.0.0.1:<port>. */
function isListening(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = connect({ host: '127.0.0.1', port });
    const settle = (answer: boolean) => {
      socket.destroy();
      resolve(answer);
    };
    socket.setTimeout(2_000);
    socket.on('connect', () => settle(true));
    socket.on('timeout', () => settle(false));
    socket.on('error', () => settle(false));
  });
}

// A host that spawns this server WITHOUT credentials is not thereby asking for
// a browser. mcp-host runs a principal-less child of a per-user registration on
// prewarm, auto-update, restart and every admin-portal tool listing: it
// handshakes, lists its tools, and never calls one.
//
// @fetchproxy/server defers role election and the port bind to the first verb
// (0.5.3+), so such a child costs nothing — but its boot banner still prints
// "listening on 127.0.0.1:<port>", which reads exactly like a bind that did not
// happen. This pins the behaviour the banner obscures: after a full handshake
// and tools/list, the concentrator port is still unowned.
describe('bridge mode binds nothing at boot', () => {
  it('handshakes and lists tools without opening the concentrator port', async () => {
    const port = 39_732;
    expect(await isListening(port)).toBe(false);
    // A bare directory: no .env of any kind can reach this child, so the
    // credential-free fallback is what is actually under test.
    const dir = mkdtempSync(join(tmpdir(), 'mah-nobind-'));
    try {
      copyFileSync(BUNDLE, join(dir, 'bundle.js'));
      let boundDuringBoot = true;
      let banner = '';
      const tools = await listToolsViaStdio(
        join(dir, 'bundle.js'),
        dir,
        {
          MAH_WS_PORT: String(port),
          MAH_DOTENV: join(dir, 'absent.env'),
          // The harness inherits this process's environment, which on a
          // maintainer's machine may carry real credentials. Blank reads as
          // unset, so this pins the fallback path rather than hoping for it.
          MAH_USERNAME: '',
          MAH_PASSWORD: '',
        },
        async (stderr) => {
          boundDuringBoot = await isListening(port);
          banner = stderr();
        },
      );
      expect(tools.length).toBeGreaterThanOrEqual(MIN_TOOLS);
      // Both modes list the same tools now, so the tool names cannot say which
      // one booted. The stderr line can, and without it an accidental
      // credential-mode boot would leave the port assertion below vacuous.
      expect(banner).toContain('requests will relay');
      expect(boundDuringBoot).toBe(false);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 30_000);
});

/** Boot in a bare directory so no ambient .env can reach the child. */
async function toolsForMode(extra: Record<string, string>): Promise<string[]> {
  const dir = mkdtempSync(join(tmpdir(), 'mah-mode-'));
  try {
    copyFileSync(BUNDLE, join(dir, 'bundle.js'));
    const { names } = await stdioHandshake(join(dir, 'bundle.js'), {
      cwd: dir,
      env: {
        ...TEST_PORT_ENV,
        MAH_DOTENV: join(dir, 'absent.env'),
        MAH_DEVICE_FILE: join(dir, 'device.json'),
        MAH_USERNAME: '',
        MAH_PASSWORD: '',
        ...extra,
      },
    });
    return names;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

// The tool surface must not depend on the environment the process started in.
//
// mcp-host collects this server's credentials per connector user, so a
// principal-less child — the one it spawns for prewarm, auto-update, restart
// and every admin-portal tool listing — starts with none and used to advertise
// four fewer tools than the child a real caller gets. That list is what the
// portal publishes as this connector's surface, and the tools missing from it
// were mah_sign_in, mah_send_verification_code and mah_verify_code: the exact
// three the registration's auth flow runs.
describe('tool surface is the same in both modes', () => {
  it('offers the same tools whether or not credentials are configured', async () => {
    const bridge = await toolsForMode({});
    const credential = await toolsForMode({ MAH_USERNAME: 'u', MAH_PASSWORD: 'p' });
    expect(credential).toContain('mah_sign_in');
    expect([...bridge].sort()).toEqual([...credential].sort());
  }, 40_000);
});
