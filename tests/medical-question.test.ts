import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { currentCallSignal } from '@chrischall/mcp-utils';
import { createTestHarness } from '@chrischall/mcp-utils/test';
import { MyAtriumHealthClient } from '../src/client.js';
import type { FetchInit, FetchResult, MahTransport } from '../src/transport.js';
import { PatientContext } from '../src/patient-context.js';
import { registerMessageTools } from '../src/tools/messages.js';

// Request shapes come from a live capture of the web app's "Ask a medical
// question" composer up to (not including) Send, and from its shipped bundle
// for Send itself (docs/MYATRIUMHEALTH-API.md, "Starting a medical question").
// Every id and name below is invented.
const SELF = 'WP-24selfviewer';
const COMPOSE = 'WP-24compose';
const DRAFT = 'WP-24draftconversation';

const signedInPage =
  `<html><head><title>MyAtriumHealth - Home</title></head><body>` +
  `<script id='cspScripts' nonce='0123456789abcdef0123456789abcdef'></script>` +
  `<input name="__RequestVerificationToken" type="hidden" value="${'a'.repeat(172)}" /></body></html>`;

const PCP = {
  recipientType: 1,
  pcpTypeDisplayName: 'General',
  displayName: 'Pat Doe, PA-C',
  specialty: '',
  userId: 'WP-24pcpuser',
  departmentId: '',
  poolId: '',
  oocContext: 0,
  photoUrl: '',
  photoBlobFileName: 'photo.png',
  providerId: 'WP-24pcpprovider',
  organizationId: '',
};
const PAST = {
  ...PCP,
  recipientType: 99,
  pcpTypeDisplayName: '',
  displayName: 'Casey Roe, NP',
  specialty: 'Internal Medicine',
  userId: 'WP-24pastuser',
  providerId: 'WP-24pastprovider',
};
const TOPICS = [
  { displayName: 'General Medical Question', value: '6' },
  { displayName: 'Test Results Question', value: '3' },
  { displayName: 'Visit Follow-Up Question', value: '1' },
  { displayName: 'Referral Request', value: '5' },
];
const composeSettings = {
  maxSubjectLength: 254,
  maxMessageLength: 500,
  attachmentSettings: { canAttach: true, maxNumberOfAttachments: 3 },
  isConfidentialMessagingOn: true,
  isUnicodeMessagingOn: true,
  showIndividualViewers: true,
};

interface Portal {
  calls: FetchInit[];
  transport: MahTransport;
  on: Record<string, () => void | Promise<void>>;
}

function portal(opts: {
  recipients?: unknown[];
  viewers?: unknown[];
  sendAnswer?: string;
  saveAnswer?: string;
  sendStatus?: number;
} = {}): Portal {
  const p: Portal = { calls: [], on: {}, transport: undefined as never };
  const json = (v: unknown): FetchResult => ({ status: 200, body: JSON.stringify(v) });
  p.transport = {
    start: async () => {},
    close: async () => {},
    fetch: async (init) => {
      p.calls.push(init);
      const path = init.path.split('?')[0] as string;
      await Object.entries(p.on).find(([k]) => path.endsWith(k))?.[1]();
      if (!path.startsWith('api/')) return { status: 200, body: signedInPage };
      if (path.endsWith('health-summary/FetchHealthSummary')) {
        return json({ patientFirstName: 'Alex', header: { patientAge: 45 } });
      }
      if (path.endsWith('GetMedicalAdviceRequestRecipients')) return json(opts.recipients ?? [PCP, PAST]);
      if (path.endsWith('medicaladvicerequests/GetSubtopics')) return json({ topicList: TOPICS, organizationId: '' });
      if (path.endsWith('medicaladvicerequests/GetViewers')) {
        return json({
          viewers: opts.viewers ?? [{ wprId: SELF, name: 'Alex', isSelf: true, isShown: false, isSelected: false, organizationId: '' }],
          showOtherViewersOption: false,
          isOtherViewersSelected: false,
        });
      }
      if (path.endsWith('GetComposeSettings')) return json(composeSettings);
      if (path.endsWith('GetComposeId')) return json(COMPOSE);
      if (path.endsWith('SaveMedicalAdviceRequestDraft')) {
        return { status: 200, body: opts.saveAnswer ?? JSON.stringify({ conversationId: DRAFT, error: 0 }) };
      }
      if (path.endsWith('SendMedicalAdviceRequest')) {
        return { status: opts.sendStatus ?? 200, body: opts.sendAnswer ?? JSON.stringify(DRAFT) };
      }
      if (path.endsWith('DeleteMedicalAdviceRequestDraft')) {
        return json({ conversationId: DRAFT, isSuccess: true });
      }
      if (path.endsWith('RemoveComposeId')) return json(COMPOSE);
      return { status: 500, body: '<title>Oops!</title>' };
    },
  };
  return p;
}

type Result = { content: { text: string }[]; isError?: boolean };
type Handler = (args: Record<string, unknown>, ctx: unknown) => Promise<Result>;

/** A client without elicitation: the two-phase confirm-token flow. */
const ctx = (): unknown => ({
  mcpReq: {
    envelope: {
      'io.modelcontextprotocol/protocolVersion': '2026-07-28',
      'io.modelcontextprotocol/clientCapabilities': { extensions: {} },
    },
    requestState: () => undefined,
  },
});

function tools(p: Portal, opts: { readOnly?: boolean } = {}) {
  const handlers = new Map<string, { def: { description: string; annotations?: Record<string, unknown> }; fn: Handler }>();
  const server = { registerTool: (name: string, def: never, fn: Handler) => handlers.set(name, { def, fn }) } as never;
  const client = new MyAtriumHealthClient({ minIntervalMs: 0, transport: p.transport });
  const patients = new PatientContext();
  registerMessageTools(server, client, patients, { readOnly: opts.readOnly ?? false, attachmentsSupported: true });
  const parse = (r: Result) => JSON.parse(r.content[0]!.text) as Record<string, unknown>;
  const opt = handlers.get('mah_list_medical_question_options')!;
  const send = handlers.get('mah_send_medical_question')!;
  return {
    optionsDef: opt.def,
    sendDef: send.def,
    patients,
    options: async () => parse(await opt.fn({}, ctx())),
    /** confirm: true is TEST shorthand for "preview, then the user approved the token". */
    send: async (args: Record<string, unknown>) => {
      const { confirm, ...rest } = args;
      const first = parse(await send.fn(rest, ctx()));
      if (confirm !== true) return first;
      p.calls.length = 0;
      return parse(await send.fn({ ...rest, confirmToken: (first.confirmToken as string) ?? 'none' }, ctx()));
    },
  };
}

const endpoints = (p: Portal): string[] => p.calls.map((c) => c.path.split('?')[0]!.replace(/^api\//, ''));
const writes = /GetComposeId|SaveMedicalAdviceRequestDraft|SendMedicalAdviceRequest|DeleteMedicalAdviceRequestDraft|RemoveComposeId/;
const good = { recipientId: PCP.providerId, topic: 'General Medical Question', subject: 'Iron results', body: 'Hello,\nA question about my iron.' };

beforeEach(() => {
  vi.stubEnv('MCP_CONFIRM_MODE', 'ask-user');
});
afterEach(() => {
  vi.unstubAllEnvs();
});

describe('mah_list_medical_question_options', () => {
  it('lists recipients and question types, sending nothing', async () => {
    const p = portal();
    const out = await tools(p).options();
    expect(out.recipients).toEqual([
      { recipientId: PCP.providerId, name: 'Pat Doe, PA-C', kind: 'primary care provider (General)' },
      { recipientId: PAST.providerId, name: 'Casey Roe, NP', kind: 'Internal Medicine' },
    ]);
    expect(out.topics).toEqual(TOPICS.map((t) => t.displayName));
    expect(endpoints(p).filter((e) => writes.test(e))).toEqual([]);
  });

  it('keys a recipient with no provider id by its pool', async () => {
    const pool = { ...PCP, providerId: '', userId: '', poolId: 'WP-24pool', displayName: 'Nurse pool' };
    const out = await tools(portal({ recipients: [pool] })).options();
    expect(out.recipients).toEqual([{ recipientId: 'pool:WP-24pool', name: 'Nurse pool', kind: 'primary care provider (General)' }]);
  });

  it('tells apart one provider offered from two departments', async () => {
    const a = { ...PCP, departmentId: 'WP-24depta' };
    const b = { ...PAST, providerId: PCP.providerId, departmentId: 'WP-24deptb' };
    const out = await tools(portal({ recipients: [a, b] })).options();
    expect((out.recipients as { recipientId: string }[]).map((r) => r.recipientId)).toEqual([
      `${PCP.providerId}@WP-24depta`,
      `${PCP.providerId}@WP-24deptb`,
    ]);
  });

  it('is annotated read-only', () => {
    expect(tools(portal()).optionsDef.annotations?.readOnlyHint).toBe(true);
  });
});

describe('mah_send_medical_question — the preview', () => {
  it('previews from fresh portal data and writes nothing', async () => {
    const p = portal();
    const out = await tools(p).send(good);
    expect(out).toMatchObject({ dispatched: false, confirmed: false });
    expect(out.preview).toMatchObject({
      recipient: 'Pat Doe, PA-C',
      recipientKind: 'primary care provider (General)',
      topic: 'General Medical Question',
      subject: 'Iron results',
      body: good.body,
    });
    expect(typeof out.confirmToken).toBe('string');
    expect(endpoints(p).filter((e) => writes.test(e))).toEqual([]);
  });

  it('matches the topic by name or by value, case-insensitively', async () => {
    const topicOf = (o: Record<string, unknown>) => (o.preview as Record<string, unknown>).topic;
    expect(topicOf(await tools(portal()).send({ ...good, topic: 'test results question' }))).toBe('Test Results Question');
    expect(topicOf(await tools(portal()).send({ ...good, topic: '5' }))).toBe('Referral Request');
  });

  it.each([
    [{ recipientId: 'WP-24nobody' }, /not one of the recipients/i],
    [{ topic: 'Billing' }, /not a medical question type/i],
    [{ subject: '   ' }, /subject is empty/i],
    [{ subject: 'x'.repeat(255) }, /subject is 255 characters/i],
    [{ body: ' \n ' }, /body is empty/i],
    [{ body: 'x'.repeat(501) }, /501 characters/i],
  ])('refuses %o before anything is written', async (bad, msg) => {
    const p = portal();
    await expect(tools(p).send({ ...good, ...bad })).rejects.toThrow(msg);
    expect(endpoints(p).filter((e) => writes.test(e))).toEqual([]);
  });

  it('refuses a recipientId that two different entries share, rather than picking one', async () => {
    const p = portal({ recipients: [PCP, { ...PAST, providerId: PCP.providerId }] });
    await expect(tools(p).send(good)).rejects.toThrow(/more than one recipient/i);
    expect(endpoints(p).filter((e) => writes.test(e))).toEqual([]);
  });

  it('accepts the same recipient listed twice, since either entry sends the same thing', async () => {
    const p = portal({ recipients: [PCP, { ...PCP, recipientType: 4 }] });
    expect((await tools(p).send(good)).preview).toMatchObject({ recipient: 'Pat Doe, PA-C' });
  });

  it('refuses when the portal does not name exactly one viewer as you', async () => {
    const p = portal({ viewers: [] });
    await expect(tools(p).send(good)).rejects.toThrow(/exactly one viewer/i);
  });
});

describe('mah_send_medical_question — sending', () => {
  it('replays the composer: compose id, draft, send with the draft id, then releases the compose id', async () => {
    const p = portal();
    const out = await tools(p).send({ ...good, confirm: true });
    expect(out).toMatchObject({ sent: true, conversationId: DRAFT, recipient: 'Pat Doe, PA-C' });
    expect(endpoints(p).filter((e) => writes.test(e))).toEqual([
      'conversations/GetComposeId',
      'medicaladvicerequests/SaveMedicalAdviceRequestDraft',
      'medicaladvicerequests/SendMedicalAdviceRequest',
      'conversations/RemoveComposeId',
    ]);
    const save = JSON.parse(String(p.calls.find((c) => c.path.endsWith('SaveMedicalAdviceRequestDraft'))!.body));
    const send = JSON.parse(String(p.calls.find((c) => c.path.endsWith('SendMedicalAdviceRequest'))!.body));
    expect(save).toEqual({
      recipient: { displayName: PCP.displayName, userId: PCP.userId, poolId: '', providerId: PCP.providerId, departmentId: '' },
      topic: { title: 'General Medical Question', value: '6' },
      conversationId: '',
      organizationId: '',
      viewers: [{ wprId: SELF }],
      messageBody: ['Hello,', 'A question about my iron.'],
      messageSubject: 'Iron results',
      documentIds: [],
      includeOtherViewers: false,
      composeId: COMPOSE,
    });
    expect(send).toEqual({ ...save, conversationId: DRAFT });
  });

  it('sends to the department the recipientId names', async () => {
    const a = { ...PCP, departmentId: 'WP-24depta' };
    const b = { ...PCP, departmentId: 'WP-24deptb' };
    const p = portal({ recipients: [a, b] });
    await tools(p).send({ ...good, recipientId: `${PCP.providerId}@WP-24deptb`, confirm: true });
    const send = JSON.parse(String(p.calls.find((c) => c.path.endsWith('SendMedicalAdviceRequest'))!.body));
    expect(send.recipient.departmentId).toBe('WP-24deptb');
  });

  it('marks the draft save and the send so the transport never replays them', async () => {
    const p = portal();
    await tools(p).send({ ...good, confirm: true });
    const w = p.calls.filter((c) => /SaveMedicalAdviceRequestDraft|SendMedicalAdviceRequest/.test(c.path));
    expect(w.every((c) => c.replay === false && c.retryOnTimeout === undefined)).toBe(true);
  });

  it('still reports a non-string answer as sent, with its type (the one live send answered with a string)', async () => {
    const out = await tools(portal({ sendAnswer: JSON.stringify({ hthId: DRAFT }) })).send({ ...good, confirm: true });
    expect(out).toMatchObject({ sent: true, portalAnswerType: 'object' });
  });

  it('deletes the draft and the compose id when the draft is refused, and says nothing was sent', async () => {
    const p = portal({ saveAnswer: JSON.stringify({ conversationId: '', error: 2 }) });
    await expect(tools(p).send({ ...good, confirm: true })).rejects.toThrow(/nothing was sent/i);
    expect(endpoints(p).filter((e) => /SendMedicalAdviceRequest/.test(e))).toEqual([]);
    expect(endpoints(p)).toContain('conversations/RemoveComposeId');
  });

  it('reports an empty answer as UNCERTAIN, never retries, and leaves the draft alone', async () => {
    const p = portal({ sendAnswer: '""' });
    await expect(tools(p).send({ ...good, confirm: true })).rejects.toThrow(/may have been sent/i);
    expect(endpoints(p).filter((e) => e.endsWith('SendMedicalAdviceRequest'))).toHaveLength(1);
    expect(endpoints(p)).not.toContain('medicaladvicerequests/DeleteMedicalAdviceRequestDraft');
  });

  it('treats a sign-in page in answer to the send as not sent, and cleans up', async () => {
    const p = portal({ sendAnswer: '<html><head><title>MyAtriumHealth - Login Page</title></head></html>' });
    const err = await tools(p).send({ ...good, confirm: true }).catch((e: Error) => e);
    expect((err as Error).message).not.toMatch(/may have been sent/i);
    expect(endpoints(p)).toContain('medicaladvicerequests/DeleteMedicalAdviceRequestDraft');
  });

  it('never sends if the session re-authenticated after the patient was confirmed', async () => {
    const p = portal();
    const t = tools(p);
    p.on['GetComposeId'] = () => t.patients.invalidate();
    await expect(t.send({ ...good, confirm: true })).rejects.toThrow(/re-authenticated|nothing was sent/i);
    expect(endpoints(p).filter((e) => /SaveMedicalAdviceRequestDraft|SendMedicalAdviceRequest/.test(e))).toEqual([]);
  });

  it('refuses a token issued for a different message', async () => {
    const p = portal();
    const t = tools(p);
    const preview = await t.send(good);
    const out = await t.send({ ...good, body: 'something else', confirmToken: preview.confirmToken });
    expect(out).toMatchObject({ dispatched: false, error: 'DRAFT_CHANGED' });
    expect(endpoints(p).filter((e) => /SendMedicalAdviceRequest/.test(e))).toEqual([]);
  });
});

describe('mah_send_medical_question — the read-only gate', () => {
  it('previews with the reason and issues no token', async () => {
    const out = await tools(portal(), { readOnly: true }).send(good);
    expect(out.sent).toBe(false);
    expect(String(out.sendBlocked)).toMatch(/MAH_READ_ONLY/);
    expect(out.confirmToken).toBeUndefined();
  });

  it('refuses a call carrying a token, and writes nothing', async () => {
    const p = portal();
    await expect(tools(p, { readOnly: true }).send({ ...good, confirm: true })).rejects.toThrow(/MAH_READ_ONLY/);
    expect(endpoints(p).filter((e) => writes.test(e))).toEqual([]);
  });

  it('is annotated as an irreversible, non-read-only tool', () => {
    const a = tools(portal()).sendDef.annotations!;
    expect(a.readOnlyHint).toBe(false);
    expect(a.destructiveHint).toBe(true);
  });
});

// The SDK runs a cancelled call to completion and only drops its reply, so the
// send itself has to notice (mcp-utils#468). Driven through a real client, so
// this also covers the signal reaching the handler.
describe('mah_send_medical_question — a cancelled call', () => {
  /** Previews, then confirms with a call the client cancels while `endpoint` is in flight. */
  async function cancelDuring(p: Portal, endpoint: string | undefined): Promise<void> {
    const client = new MyAtriumHealthClient({ minIntervalMs: 0, transport: p.transport });
    const h = await createTestHarness((server) =>
      registerMessageTools(server, client, new PatientContext(), { readOnly: false, attachmentsSupported: true }),
    );
    try {
      const args = good;
      const preview = await h.callTool('mah_send_medical_question', args);
      const { confirmToken } = JSON.parse((preview.content[0] as { text: string }).text) as { confirmToken: string };
      expect(confirmToken).toEqual(expect.any(String));
      p.calls.length = 0;
      const controller = new AbortController();
      if (endpoint !== undefined) {
        p.on[endpoint] = async () => {
          delete p.on[endpoint];
          controller.abort(new Error('caller went away'));
          await vi.waitFor(() => expect(currentCallSignal()?.aborted).toBe(true));
        };
      }
      const call = h.client.callTool({ name: 'mah_send_medical_question', arguments: { ...args, confirmToken } }, { signal: controller.signal });
      if (endpoint === undefined) await call;
      else await expect(call).rejects.toThrow(/caller went away/);
      // The handler outlives the dropped reply: let it finish.
      await new Promise((resolve) => setTimeout(resolve, 50));
    } finally {
      await h.close();
    }
  }

  it('sends when the call is not cancelled', async () => {
    const p = portal();
    await cancelDuring(p, undefined);
    expect(endpoints(p)).toContain('medicaladvicerequests/SendMedicalAdviceRequest');
  });

  it('sends nothing and cleans up when cancelled while the draft is being saved', async () => {
    const p = portal();
    await cancelDuring(p, 'SaveMedicalAdviceRequestDraft');
    expect(endpoints(p)).not.toContain('medicaladvicerequests/SendMedicalAdviceRequest');
    expect(endpoints(p)).toContain('conversations/RemoveComposeId');
    expect(endpoints(p)).toContain('medicaladvicerequests/DeleteMedicalAdviceRequestDraft');
  });

  it('writes nothing at all when cancelled before the first write', async () => {
    const p = portal();
    await cancelDuring(p, 'GetComposeSettings');
    expect(endpoints(p).filter((e) => writes.test(e))).toEqual([]);
  });
});
