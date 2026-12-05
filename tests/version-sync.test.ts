import { describe, it, expect } from 'vitest';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { versionSyncTest } from '@chrischall/mcp-utils/test';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

// The manifests (manifest.json, server.json, the plugin and marketplace files,
// .release-please-manifest.json) and their release-please `extra-files`
// registration are checked by `checkReleaseFiles` in packaging.test.ts.
describe('version sync', () => {
  it('every x-release-please-version marker in src matches package.json', () => {
    expect(
      versionSyncTest({ srcDir: join(ROOT, 'src'), pkgPath: join(ROOT, 'package.json') })
    ).toEqual([]);
  });
});
