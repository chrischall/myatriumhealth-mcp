import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  checkManifestRoster,
  checkManifestSchema,
  checkPackaging,
  checkReleaseFiles,
  listBundleTools,
} from '@chrischall/mcp-utils/test';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p: string) => JSON.parse(readFileSync(join(ROOT, p), 'utf8')) as Record<string, unknown>;

// The publish-time invariants that only fail once a tag exists — provenance's
// repository.url, public scoped publish, `files` (an npm-sourced mcp-host
// registration reads the TARBALL, so a mint.yaml or skills dir outside it is
// silently absent), the plugin's `mcpServers`, `.mcp.json`'s npx launch, the
// server.json 100-char description and schema, and the mcpb manifest schema —
// are the @chrischall/mcp-utils/test kit's checks.
describe('packaging', () => {
  it('passes the fleet packaging checks', () => {
    expect(checkPackaging({ root: ROOT, requireFiles: ['server.json', '.claude-plugin'] })).toEqual([]);
  });

  it('keeps every version-bearing file registered with release-please and in step', () => {
    expect(checkReleaseFiles({ root: ROOT, versionFiles: ['src/version.ts'] })).toEqual([]);
  });

  it('lists exactly the served tools in manifest.json and the README', async () => {
    const tools = await listBundleTools({ root: ROOT, env: { MAH_WS_PORT: '39734' }, blankEnv: ['MAH_USERNAME', 'MAH_PASSWORD'] });
    expect(checkManifestRoster({ root: ROOT, registered: tools, readme: true, prefix: 'mah' })).toEqual([]);
  }, 60_000);

  it('points the plugin at the skills directory', () => {
    expect(read('.claude-plugin/plugin.json').skills).toBe('./skills/');
  });
});

describe('manifest.json is packable by mcpb', () => {
  // The mcpb manifest schema sets `additionalProperties: false`, so ONE stray
  // top-level key makes `mcpb pack` fail outright — and that failure is close
  // to invisible in CI. This repo shipped v0.1.0 with no .mcpb attached for
  // exactly that reason (a top-level `runtimes`).
  it('passes the fleet manifest schema checks', () => {
    expect(checkManifestSchema(read('manifest.json'))).toEqual([]);
  });

  it('keeps the node floor on an LTS so LTS users can install', () => {
    const node = (read('manifest.json').compatibility as { runtimes: { node: string } }).runtimes.node;
    expect(Number(node.replace(/^\D*/, '').split('.')[0])).toBeLessThanOrEqual(22);
  });
});
