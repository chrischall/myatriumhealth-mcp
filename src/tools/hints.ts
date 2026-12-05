import { mintMeta } from '@chrischall/mcp-utils/mint';

/**
 * `_meta.mint` context-group hints for every MyAtriumHealth tool: all of them
 * are in the `health` domain. The contract (types, vocabulary) lives in
 * `@chrischall/mcp-utils/mint`.
 *
 * No hint here names a `subject`. The patients this login can open ARE
 * listable (mah_list_patients), but no read takes a patient argument: the
 * active patient lives inside the portal session and is changed with
 * mah_set_active_patient, a write (see PatientContext). A subject the host
 * fanned out over would have to switch the session per value — through the
 * browser bridge, the person's own tab — so the reads stay bound to the
 * active patient and the group asks them without one.
 */
export const healthMeta = mintMeta('health');
