import { api } from "./http";
import { APP_ROUTES, BACKEND_ROUTES } from "./endpoints";
import type { ClientOnboardingBatch, OnboardingValidationResult } from "@/lib/types";

/**
 * Client cutover: the four-CSV wizard (holdings.csv, lines.csv,
 * custodian_balances.csv, custodian_positions.csv) that replaces the
 * single-file opening balance import for bringing a client's pre-existing
 * investments onto the books at a cutover date. See
 * BACKEND_ROUTES.onboarding and internal/services/onboarding.go.
 */

export interface OnboardingUploadFiles {
  holdings?: File | null;
  lines?: File | null;
  custodianBalances?: File | null;
  custodianPositions?: File | null;
}

function onboardingForm(
  clientId: string,
  cutoverDate: string,
  files: OnboardingUploadFiles,
  extra?: Record<string, string>,
) {
  const form = new FormData();
  form.append("client_id", clientId);
  form.append("cutover_date", cutoverDate);
  if (files.holdings) form.append("holdings", files.holdings, files.holdings.name);
  if (files.lines) form.append("lines", files.lines, files.lines.name);
  if (files.custodianBalances) {
    form.append("custodian_balances", files.custodianBalances, files.custodianBalances.name);
  }
  if (files.custodianPositions) {
    form.append("custodian_positions", files.custodianPositions, files.custodianPositions.name);
  }
  for (const [key, value] of Object.entries(extra ?? {})) {
    if (value) form.append(key, value);
  }
  return form;
}

/** Nothing is saved — call as many times as needed while fixing the CSVs. */
export function validateOnboardingBatch(clientId: string, cutoverDate: string, files: OnboardingUploadFiles) {
  return api.upload<OnboardingValidationResult>(
    APP_ROUTES.proxy(BACKEND_ROUTES.onboarding.validate),
    onboardingForm(clientId, cutoverDate, files),
  );
}

export function submitOnboardingBatch(
  clientId: string,
  cutoverDate: string,
  files: OnboardingUploadFiles,
  options: { portfolioId?: string; note?: string; acknowledgements?: Record<string, string> },
) {
  const form = onboardingForm(clientId, cutoverDate, files, {
    portfolio_id: options.portfolioId ?? "",
    note: options.note ?? "",
  });
  if (options.acknowledgements && Object.keys(options.acknowledgements).length > 0) {
    form.append("acknowledgements", JSON.stringify(options.acknowledgements));
  }
  return api.upload<ClientOnboardingBatch>(APP_ROUTES.proxy(BACKEND_ROUTES.onboarding.batches()), form);
}

export function listOnboardingBatches(clientId: string) {
  return api.get<ClientOnboardingBatch[]>(
    APP_ROUTES.proxy(BACKEND_ROUTES.onboarding.batches({ client_id: clientId })),
  );
}

export function getOnboardingBatch(batchId: string) {
  return api.get<ClientOnboardingBatch>(APP_ROUTES.proxy(BACKEND_ROUTES.onboarding.batch(batchId)));
}

/**
 * Discards a batch's own staging rows — never anything already in the
 * ledger. Refused while any journal it captured has posted, or any holding
 * has already been raised as a live order or property; reverse or reject
 * first in either case. See DeleteOnboardingBatch on the Go side.
 */
export function deleteOnboardingBatch(batchId: string) {
  return api.delete<void>(APP_ROUTES.proxy(BACKEND_ROUTES.onboarding.batch(batchId)));
}

export function approveOnboardingBatch(batchId: string) {
  return api.post<ClientOnboardingBatch>(APP_ROUTES.proxy(BACKEND_ROUTES.onboarding.approveBatch(batchId)), {});
}

export function rejectOnboardingBatch(batchId: string, reason: string) {
  return api.post<ClientOnboardingBatch>(APP_ROUTES.proxy(BACKEND_ROUTES.onboarding.rejectBatch(batchId)), {
    reason,
  });
}

export function onboardingTemplateUrl(file: string) {
  return APP_ROUTES.proxy(BACKEND_ROUTES.onboarding.template(file));
}
