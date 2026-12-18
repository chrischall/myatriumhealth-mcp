import {
  asRecord,
  briefDate,
  briefFlat,
  briefLine,
  briefResult,
  briefViewParam,
  inBriefWindow,
  isRecord,
  NO_DATE,
  type JsonRecord,
} from '@chrischall/mcp-utils';
import { MAH_VIEWS, VIEW_NOTE } from './view.js';

/**
 * The `brief` rung, offered only on the canonical reads a context group asks
 * (mah_list_messages, mah_list_upcoming_visits, mah_list_billing_accounts):
 * one line per item in the fleet's brief-view contract (`briefLine`), after a
 * `-- patient: <label>` note line naming whose chart was read, inside the
 * untrusted-data envelope. The line format, cutting, escaping and dating are
 * `@chrischall/mcp-utils`'; what lives here is which portal fields feed them.
 */
export function briefViewArg(itemLine: string) {
  return briefViewParam(
    MAH_VIEWS,
    `${VIEW_NOTE} Brief lines here: ${itemLine}, after a "-- patient: <name>" note line naming whose chart was read.`,
  );
}

/**
 * The answer a brief read returns: the fleet's brief result whose first note
 * is `-- patient: <label>`. Every line's title is text the health system or
 * its staff wrote, never this server, so `whoWrote` names them. The patient
 * note is always there because a proxy login (a child's chart) reads as
 * another patient, and the other rungs carry `patient` beside the data — the
 * brief rung must not drop it. `notes` follow it (what a date range left out).
 */
export function patientBriefResult(
  patient: string,
  lines: string[],
  whoWrote: string,
  notes: readonly string[] = [],
) {
  const label = briefFlat(patient) ?? 'account holder';
  return briefResult(lines, { header: [`patient: ${label}`, ...notes], whoWrote });
}

/** The records in a list the portal sends as an array or as an id-keyed object. */
const records = (v: unknown): JsonRecord[] =>
  (Array.isArray(v) ? v : isRecord(v) ? Object.values(v) : []).filter(isRecord);

/**
 * Message Center conversations: subject, the LATEST message's delivery date
 * in the user's zone (`messages[]` is oldest first, captured 2026-09-21),
 * unread when any message in it is. Every field read here is in the captured payload.
 */
export function briefConversations(raw: unknown): string[] {
  const convs = records(asRecord(raw)?.['conversations']);
  return convs.map((c) => {
    const msgs = records(c['messages']);
    const last = msgs.at(-1) ?? {};
    return briefLine({
      title: briefFlat(c['subject']) ?? '(no subject)',
      date: briefDate(last['deliveryInstantISO']),
      status: msgs.some((m) => m['isUnread'] === true) ? 'unread' : 'read',
    });
  });
}

/** Two optional inclusive `YYYY-MM-DD` days. */
export interface DateRange {
  start?: string | undefined;
  end?: string | undefined;
}

const hasRange = ({ start, end }: DateRange): boolean => start !== undefined || end !== undefined;

const VISIT_BUCKETS = [
  ['InProgressVisits', 'in progress'],
  ['NextNDaysVisits', 'upcoming'],
  ['LaterVisitsList', 'upcoming'],
] as const;

/**
 * Upcoming visits. The three bucket keys are captured
 * (docs/MYATRIUMHEALTH-API.md); the per-visit fields are NOT, so this reads
 * only `PrimaryDate` and `Csn` (the fields the same endpoint family's past
 * list carries) and `VisitTypeName`, and falls back to `Appointment` /
 * `no date` rather than inventing more. A visit in two buckets (same `Csn`)
 * is listed once, in the first.
 */
function upcomingVisits(raw: unknown): { title: string; date: string; status: string }[] {
  const r = asRecord(raw) ?? {};
  const seen = new Set<string>();
  const out: { title: string; date: string; status: string }[] = [];
  for (const [key, status] of VISIT_BUCKETS) {
    for (const v of records(r[key])) {
      const csn = briefFlat(v['Csn']);
      if (csn !== undefined) {
        if (seen.has(csn)) continue;
        seen.add(csn);
      }
      out.push({ title: briefFlat(v['VisitTypeName']) ?? 'Appointment', date: briefDate(v['PrimaryDate']), status });
    }
  }
  return out;
}

/** One line per upcoming visit whose printed date is in the range; every visit when no range is given. */
export function briefUpcomingVisits(raw: unknown, range: DateRange = {}): string[] {
  return upcomingVisits(raw)
    .filter((v) => inBriefWindow(v.date, range.start, range.end))
    .map((v) => briefLine(v));
}

/**
 * What a date range hides that may still matter: an in-progress visit that
 * began before it (a hospital stay is dated by its first day), and visits with
 * no date to judge. No range, no notes.
 */
export function upcomingVisitNotes(raw: unknown, range: DateRange): string[] {
  if (!hasRange(range)) return [];
  const { start } = range;
  const visits = upcomingVisits(raw);
  const ongoing = visits.filter(
    (v) => v.status === 'in progress' && v.date !== NO_DATE && start !== undefined && v.date < start,
  ).length;
  const undated = visits.filter((v) => v.date === NO_DATE).length;
  const notes: string[] = [];
  if (ongoing > 0) {
    notes.push(`${ongoing} in-progress visit${ongoing === 1 ? '' : 's'} not shown: began before the range`);
  }
  if (undated > 0) {
    notes.push(`${undated} visit${undated === 1 ? '' : 's'} not shown: no date on ${undated === 1 ? 'it' : 'them'}`);
  }
  return notes;
}

/**
 * The upcoming-visits payload with the visits dated outside the range removed,
 * for the `compact` and `full` views, which have no note line to say what was
 * left out: so in-progress and undated visits stay. Everything else in the
 * payload is untouched, and without a range it is returned as it came.
 */
export function upcomingVisitsInRange(raw: unknown, range: DateRange): unknown {
  const r = asRecord(raw);
  if (!hasRange(range) || r === undefined || r === null) return raw;
  const keep = (v: unknown): boolean => {
    const date = briefDate(asRecord(v)?.['PrimaryDate']);
    return date === NO_DATE || inBriefWindow(date, range.start, range.end);
  };
  const out: JsonRecord = { ...r };
  for (const [key, status] of VISIT_BUCKETS) {
    const list = r[key];
    if (status === 'in progress') continue;
    if (Array.isArray(list)) out[key] = list.filter(keep);
    else if (isRecord(list)) out[key] = Object.fromEntries(Object.entries(list).filter(([, v]) => keep(v)));
  }
  return out;
}

/**
 * Billing accounts with something owed: the outstanding and
 * guarantor-authorized cards. Zero-balance accounts are left out — nothing on
 * them is due. The page prints no due date ("Amount due"), so the date is read
 * from the label only when it carries one.
 */
export function briefBillingAccounts(
  accounts: { accountName?: string; dueLabel?: string; amountDue?: string; bucket: string }[],
): string[] {
  return accounts
    .filter((a) => a.bucket !== 'zeroBalance')
    .map((a) =>
      briefLine({
        title: a.accountName ?? 'Billing account',
        date: briefDate(a.dueLabel),
        status: a.amountDue ? `${a.amountDue} due` : 'balance due',
      }),
    );
}
