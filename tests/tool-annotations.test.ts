import { describe, expect, it } from 'vitest';
import { annotationProblems, listRegisteredTools } from '@chrischall/mcp-utils/test';
import { MyAtriumHealthAuth } from '../src/auth.js';
import { MyAtriumHealthClient } from '../src/client.js';
import { PatientContext } from '../src/patient-context.js';
import type { MahTransport } from '../src/transport.js';
import { registerAccountTools } from '../src/tools/account.js';
import { registerAuthTools } from '../src/tools/auth.js';
import { registerBillingTools } from '../src/tools/billing.js';
import { registerMahHealthcheckTool } from '../src/tools/healthcheck.js';
import { registerFileTools } from '../src/tools/files.js';
import { registerMessageTools } from '../src/tools/messages.js';
import { registerPatientTools } from '../src/tools/patients.js';
import { registerRecordTools } from '../src/tools/records.js';
import { registerResultTools } from '../src/tools/results.js';
import { registerVisitTools } from '../src/tools/visits.js';

/**
 * Fleet annotation invariants, read off `tools/list` (what clients see) rather
 * than a hand-kept list. `destructiveHint` DEFAULTS TO TRUE whenever
 * readOnlyHint is not true, so a write that forgets to declare it publishes as
 * destructive and nothing fails — a considered `true` and a forgotten one look
 * identical. `openWorldHint` likewise defaults to true when absent.
 *
 * Every registrar index.ts runs is called here; the count assertion guards
 * against one being dropped from this file. The generic rules are the
 * @chrischall/mcp-utils/test kit's `annotationProblems`.
 */
const stubTransport: MahTransport = {
  start: async () => {},
  close: async () => {},
  fetch: async () => ({ status: 200, body: '' }),
};

async function servedTools() {
  const client = new MyAtriumHealthClient({ minIntervalMs: 0, transport: stubTransport });
  const patients = new PatientContext();
  const auth = new MyAtriumHealthAuth({
    credentials: () => ({ username: 'u', password: 'p' }),
    persistence: { load: () => null, save: () => {} },
  });
  return listRegisteredTools([
    (server) => registerRecordTools(server, client, patients),
    (server) => registerResultTools(server, client, patients),
    (server) => registerVisitTools(server, client, patients),
    (server) => registerAccountTools(server, client, patients),
    (server) => registerBillingTools(server, client, patients),
    (server) => registerMessageTools(server, client, patients, { readOnly: false, attachmentsSupported: true }),
    (server) => registerFileTools(server, client, patients, { readOnly: false }),
    (server) => registerPatientTools(server, client, patients),
    (server) => registerAuthTools(server, auth),
    (server) => registerMahHealthcheckTool(server, client, { auth, bridge: undefined }),
  ]);
}

describe('tool annotations', () => {
  it('covers the full served surface', async () => {
    expect(await servedTools()).toHaveLength(32);
  });

  // The fleet rules: boolean readOnlyHint and openWorldHint everywhere (every
  // tool here reaches the portal, directly or through the bridge; mah_upload_slots
  // hands out URLs into the host's upload store, an outside system), an
  // explicit destructiveHint on every write, and no destructive or
  // non-idempotent read.
  it('follows the fleet annotation rules', async () => {
    expect(annotationProblems(await servedTools())).toEqual([]);
  });

  it('marks every tool open-world', async () => {
    const notOpen = (await servedTools())
      .filter((t) => t.annotations?.openWorldHint !== true)
      .map((t) => t.name);
    expect(notOpen).toEqual([]);
  });

  it('pins which writes are destructive', async () => {
    // mah_reply_message and mah_send_medical_question reach a provider; mah_sign_in spends a login attempt
    // against an account that locks; mah_send_verification_code messages the
    // account holder; mah_verify_code spends a single-use code. None has an
    // inverse here. mah_set_active_patient does: calling it again restores the
    // previous selection.
    const writes = (await servedTools())
      .filter((t) => t.annotations?.readOnlyHint !== true)
      .map((t) => [t.name, t.annotations?.destructiveHint])
      .sort(([a], [b]) => String(a).localeCompare(String(b)));
    // mah_get_message reads, and writes only when asked to mark a thread read
    // — which marking unread would undo, so it is not destructive.
    expect(writes).toEqual([
      ['mah_get_message', false],
      ['mah_reply_message', true],
      ['mah_send_medical_question', true],
      ['mah_send_verification_code', true],
      ['mah_set_active_patient', false],
      ['mah_sign_in', true],
      ['mah_verify_code', true],
    ]);
  });
});
