import { beforeEach, describe, expect, it, vi } from 'vitest';

const created: Record<string, unknown>[] = [];
vi.mock('@chrischall/mcp-utils/fetchproxy', () => ({
  createFetchproxyTransport: (opts: Record<string, unknown>) => {
    created.push(opts);
    return {};
  },
}));

const { FetchproxyTransport } = await import('../src/transport-fetchproxy.js');

describe('FetchproxyTransport port', () => {
  beforeEach(() => {
    created.length = 0;
  });

  it('forwards no port when none is configured, so FETCHPROXY_WS_PORT and the bridge default apply', () => {
    new FetchproxyTransport({ version: '0.0.0' });
    expect(created).toHaveLength(1);
    expect(created[0]!.port).toBeUndefined();
  });

  it('forwards an explicit MAH_WS_PORT override', () => {
    new FetchproxyTransport({ port: 40_001, version: '0.0.0' });
    expect(created[0]!.port).toBe(40_001);
  });
});
