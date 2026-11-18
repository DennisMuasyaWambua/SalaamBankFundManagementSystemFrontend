import { api } from "./http";
import { APP_ROUTES, BACKEND_ROUTES } from "./endpoints";
import type {
  Complaint,
  ComplaintsOverview,
  ConflictOfInterest,
  ConflictsOverview,
} from "@/lib/types";

/**
 * The two governance registers the Capital Markets Authority requires a
 * market intermediary to keep.
 *
 * Complaints (Conduct of Business reg 16): the complainant is updated at
 * least every three months, anything unresolved after three months is
 * reported to the CMA within 24 hours, and a file cannot be closed until the
 * outcome has gone to the complainant. Every one of those is enforced in the
 * service, so these functions only carry the request — a screen that forgot
 * a rule cannot get round it.
 *
 * Conflicts of interest (reg 12): identified, then managed, then disclosed,
 * each a state of its own so the register can show which has actually
 * happened rather than only that somebody ticked a box.
 */

/* ---- Complaints ------------------------------------------------------- */

/** GET /api/complaints — `status` takes a single status, "OPEN" for the
 *  working set, or "ALL"; `owner=MINE` narrows to the caller's own files. */
export function listComplaints(params?: { status?: string; owner?: string }) {
  const query = new URLSearchParams();
  if (params?.status) query.set("status", params.status);
  if (params?.owner) query.set("owner", params.owner);
  const suffix = query.size > 0 ? `?${query.toString()}` : "";
  return api.get<Complaint[]>(APP_ROUTES.proxy(BACKEND_ROUTES.complaints.list) + suffix);
}

/** GET /api/complaints/overview — counts, plus how many files are behind. */
export function getComplaintsOverview() {
  return api.get<ComplaintsOverview>(APP_ROUTES.proxy(BACKEND_ROUTES.complaints.overview));
}

/** GET /api/complaints/{id} — the file with its whole history. */
export function getComplaint(id: string) {
  return api.get<Complaint>(APP_ROUTES.proxy(BACKEND_ROUTES.complaints.detail(id)));
}

/** POST /api/complaints — the reg 16 clock starts from `received_on`, not
 *  from the moment this is called, so a complaint taken on Friday and typed
 *  in on Monday is still three days old. */
export function logComplaint(payload: {
  complainant_name: string;
  complainant_email?: string;
  complainant_phone?: string;
  client_id?: string | null;
  portfolio_id?: string | null;
  channel: string;
  category: string;
  severity?: string;
  summary: string;
  received_on: string;
  acknowledged_on?: string;
  owner_user_id?: number;
  notifiable_breach?: boolean;
}) {
  return api.post<Complaint>(APP_ROUTES.proxy(BACKEND_ROUTES.complaints.create), payload);
}

/** POST /api/complaints/{id}/updates — only an update with
 *  `sent_to_complainant` moves the three-monthly clock forward. */
export function addComplaintUpdate(
  id: string,
  payload: {
    update_type?: string;
    note: string;
    sent_to_complainant?: boolean;
    sent_on?: string;
    channel?: string;
  },
) {
  return api.post<Complaint>(APP_ROUTES.proxy(BACKEND_ROUTES.complaints.updates(id)), payload);
}

/** POST /api/complaints/{id}/status */
export function setComplaintStatus(id: string, payload: { status: string; note?: string }) {
  return api.post<Complaint>(APP_ROUTES.proxy(BACKEND_ROUTES.complaints.status(id)), payload);
}

/** POST /api/complaints/{id}/resolve — the outcome may be recorded before it
 *  has been communicated; closing is what needs it to have gone out. */
export function resolveComplaint(
  id: string,
  payload: { outcome: string; outcome_sent_on?: string; channel?: string; resolved_on?: string },
) {
  return api.post<Complaint>(APP_ROUTES.proxy(BACKEND_ROUTES.complaints.resolve(id)), payload);
}

/** POST /api/complaints/{id}/close — refused unless the outcome has reached
 *  the complainant, and refused for the complaint's own owner. */
export function closeComplaint(id: string, payload: { outcome_sent_on?: string; note?: string }) {
  return api.post<Complaint>(APP_ROUTES.proxy(BACKEND_ROUTES.complaints.close(id)), payload);
}

/** POST /api/complaints/{id}/reopen */
export function reopenComplaint(id: string, reason: string) {
  return api.post<Complaint>(APP_ROUTES.proxy(BACKEND_ROUTES.complaints.reopen(id)), { reason });
}

/** POST /api/complaints/{id}/owner */
export function reassignComplaint(id: string, ownerUserID: number) {
  return api.post<Complaint>(APP_ROUTES.proxy(BACKEND_ROUTES.complaints.owner(id)), {
    owner_user_id: ownerUserID,
  });
}

/** POST /api/complaints/{id}/escalate — records the report that went to the
 *  CMA, which is the act reg 16 requires within 24 hours. */
export function escalateComplaint(id: string, payload: { note: string; reported_on?: string }) {
  return api.post<Complaint>(APP_ROUTES.proxy(BACKEND_ROUTES.complaints.escalate(id)), payload);
}

/** POST /api/complaints/sweep — re-reads the clock now rather than waiting
 *  for the daily pass. */
export function runComplaintSweep() {
  return api.post<{ ran_at: string; complaints_checked: number; updates_overdue: number; escalations_raised: number }>(
    APP_ROUTES.proxy(BACKEND_ROUTES.complaints.sweep),
    {},
  );
}

/* ---- Conflicts of interest -------------------------------------------- */

/** GET /api/conflicts */
export function listConflicts(params?: { status?: string; category?: string }) {
  const query = new URLSearchParams();
  if (params?.status) query.set("status", params.status);
  if (params?.category) query.set("category", params.category);
  const suffix = query.size > 0 ? `?${query.toString()}` : "";
  return api.get<ConflictOfInterest[]>(APP_ROUTES.proxy(BACKEND_ROUTES.conflicts.list) + suffix);
}

/** GET /api/conflicts/overview */
export function getConflictsOverview() {
  return api.get<ConflictsOverview>(APP_ROUTES.proxy(BACKEND_ROUTES.conflicts.overview));
}

/** GET /api/conflicts/{id} */
export function getConflict(id: string) {
  return api.get<ConflictOfInterest>(APP_ROUTES.proxy(BACKEND_ROUTES.conflicts.detail(id)));
}

/** POST /api/conflicts — a measure stated here opens the entry at MITIGATED
 *  rather than needing a second call to say what was already true. */
export function recordConflict(payload: {
  title: string;
  description: string;
  category: string;
  severity?: string;
  party_type: string;
  party_name: string;
  staff_user_id?: number | null;
  client_id?: string | null;
  portfolio_id?: string | null;
  counterparty?: string;
  identified_on?: string;
  mitigation_measure?: string;
}) {
  return api.post<ConflictOfInterest>(APP_ROUTES.proxy(BACKEND_ROUTES.conflicts.create), payload);
}

/** POST /api/conflicts/{id}/mitigate */
export function mitigateConflict(
  id: string,
  payload: { mitigation_measure: string; mitigated_on?: string },
) {
  return api.post<ConflictOfInterest>(
    APP_ROUTES.proxy(BACKEND_ROUTES.conflicts.mitigate(id)),
    payload,
  );
}

/** POST /api/conflicts/{id}/disclose — refused until a measure is recorded:
 *  disclosing a conflict while saying nothing about how it is managed tells
 *  the affected party half of what reg 12 entitles them to. */
export function discloseConflict(
  id: string,
  payload: {
    disclosed_to: string;
    disclosed_on?: string;
    disclosure_method: string;
    disclosure_note?: string;
  },
) {
  return api.post<ConflictOfInterest>(
    APP_ROUTES.proxy(BACKEND_ROUTES.conflicts.disclose(id)),
    payload,
  );
}

/** POST /api/conflicts/{id}/review — refused for whoever identified the entry,
 *  and for the person it concerns. */
export function reviewConflict(id: string, payload: { note: string; review_due?: string }) {
  return api.post<ConflictOfInterest>(
    APP_ROUTES.proxy(BACKEND_ROUTES.conflicts.review(id)),
    payload,
  );
}

/** POST /api/conflicts/{id}/close */
export function closeConflict(id: string, payload: { closure_note: string; closed_on?: string }) {
  return api.post<ConflictOfInterest>(
    APP_ROUTES.proxy(BACKEND_ROUTES.conflicts.close(id)),
    payload,
  );
}
