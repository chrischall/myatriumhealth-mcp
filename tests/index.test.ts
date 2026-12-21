import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { MyAtriumHealthClient } from '../src/client.js';
import type { MahTransport } from '../src/transport.js';
import { MyAtriumHealthAuth } from '../src/auth.js';
import { registerAccountTools } from '../src/tools/account.js';
import { registerAuthTools } from '../src/tools/auth.js';
import { registerBillingTools } from '../src/tools/billing.js';
import { registerFileTools } from '../src/tools/files.js';
import { registerMessageTools } from '../src/tools/messages.js';
import { registerPatientTools } from '../src/tools/patients.js';
import { PatientContext } from '../src/patient-context.js';
import { registerRecordTools } from '../src/tools/records.js';
import { registerResultTools } from '../src/tools/results.js';
import { registerVisitTools } from '../src/tools/visits.js';

const stubTransport: MahTransport = {
  start: async () => {},
  close: async () => {},
  fetch: async () => ({ status: 200, body: '' }),
};

/** The roster, minus mah_healthcheck (which needs the concrete transport). */
function registeredToolNames(): string[] {
  const names: string[] = [];
  const server = {
    registerTool: (name: string) => {
      names.push(name);
    },
  } as unknown as Parameters<typeof registerRecordTools>[0];
  const client = new MyAtriumHealthClient({ minIntervalMs: 0, transport: stubTransport });
  const patients = new PatientContext();
  registerRecordTools(server, client, patients);
  registerResultTools(server, client, patients);
  registerVisitTools(server, client, patients);
  registerAccountTools(server, client, patients);
  registerBillingTools(server, client, patients);
  registerPatientTools(server, client, patients);
  registerFileTools(server, client, patients, { readOnly: false });
  registerMessageTools(server, client, patients, { readOnly: false, attachmentsSupported: true });
  // Auth tools are conditional at runtime (credentials configured) but must be
  // in the manifest, or an mcpb host would never show the sign-in flow.
  const auth = new MyAtriumHealthAuth({
    credentials: () => ({ username: 'u', password: 'p' }),
    persistence: { load: () => null, save: () => {} },
  });
  registerAuthTools(server, auth);
  return names;
}

const manifestTools = (
  JSON.parse(
    readFileSync(fileURLToPath(new URL('../manifest.json', import.meta.url)), 'utf8'),
  ) as { tools: { name: string; description: string }[] }
).tools;

describe('tool roster', () => {
  it('registers the expected tools', () => {
    expect(registeredToolNames().sort()).toEqual([
      'mah_auth_status',
      'mah_download_attachment',
      'mah_get_document',
      'mah_get_health_summary',
      'mah_get_image',
      'mah_get_message',
      'mah_get_patient_context',
      'mah_get_test_result',
      'mah_list_allergies',
      'mah_list_billing_accounts',
      'mah_list_care_team',
      'mah_list_documents',
      'mah_list_goals',
      'mah_list_health_issues',
      'mah_list_immunizations',
      'mah_list_insurance',
      'mah_list_medical_question_options',
      'mah_list_medications',
      'mah_list_message_folders',
      'mah_list_messages',
      'mah_list_past_visits',
      'mah_list_patients',
      'mah_list_test_results',
      'mah_list_upcoming_visits',
      'mah_reply_message',
      'mah_send_medical_question',
      'mah_send_verification_code',
      'mah_set_active_patient',
      'mah_sign_in',
      'mah_upload_slots',
      'mah_verify_code',
    ]);
  });

  // Both directions. A tool registered but absent from manifest.json is
  // callable by name yet invisible to an mcpb host, and nothing else reads
  // that file — so only this assertion catches it.
  it('manifest.json lists every registered tool', () => {
    const registered = new Set([...registeredToolNames(), 'mah_healthcheck']);
    const listed = new Set(manifestTools.map((t) => t.name));
    expect([...registered].filter((n) => !listed.has(n)), 'registered but not in manifest').toEqual([]);
    expect([...listed].filter((n) => !registered.has(n)), 'in manifest but not registered').toEqual([]);
  });

  // The manifest is hand-maintained and only its NAMES are checked both ways,
  // so a description can go stale silently. This one did: it read "Report
  // fetchproxy bridge health…" for two releases after the tool stopped being
  // bridge-specific, which is the exact mode-dependent framing the merge
  // removed. mcpb hosts read this file and nothing else.
  it('describes the healthcheck as covering BOTH transports', () => {
    const d = manifestTools.find((t) => t.name === 'mah_healthcheck')?.description ?? '';
    expect(d).toMatch(/bridge/i);
    expect(d).toMatch(/credential/i);
  });

  it('gives every manifest tool a real description', () => {
    for (const t of manifestTools) {
      expect(t.description?.trim().length, `${t.name} has no description`).toBeGreaterThan(10);
    }
  });
});

describe('the view parameter', () => {
  /** name -> inputSchema keys, for every tool the readers register. */
  function schemas(): Map<string, string[]> {
    const out = new Map<string, string[]>();
    const server = {
      registerTool: (name: string, config: { inputSchema?: { shape?: Record<string, unknown> } }) => {
        out.set(name, Object.keys(config.inputSchema?.shape ?? {}));
      },
    } as unknown as Parameters<typeof registerRecordTools>[0];
    const client = new MyAtriumHealthClient({ minIntervalMs: 0, transport: stubTransport });
    const patients = new PatientContext();
    registerRecordTools(server, client, patients);
    registerResultTools(server, client, patients);
    registerVisitTools(server, client, patients);
    registerAccountTools(server, client, patients);
    registerBillingTools(server, client, patients);
    return out;
  }

  it('is taken by every reader, so one response shape governs them all', () => {
    // The inconsistency this migration removed: `view` on one visits tool and
    // `compact` on its sibling meant two words for one idea in one file.
    for (const [name, keys] of schemas()) {
      expect(keys, `${name} does not take view`).toContain('view');
    }
  });

  it('has no reader still taking the retired compact flag', () => {
    for (const [name, keys] of schemas()) {
      expect(keys, `${name} still takes compact`).not.toContain('compact');
    }
  });

  // mah_list_billing_accounts once took `raw: true`, which handed the model the
  // whole Billing/Summary page: unrelated PII in the headers plus the hidden
  // antiforgery token and CSP nonce. A debugging aid is not a tool parameter.
  it('has no reader offering a raw page-HTML escape hatch', () => {
    for (const [name, keys] of schemas()) {
      expect(keys, `${name} still takes raw`).not.toContain('raw');
    }
  });
});
