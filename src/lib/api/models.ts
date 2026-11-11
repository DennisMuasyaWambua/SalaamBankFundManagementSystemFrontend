import { api } from "./http";
import { APP_ROUTES, BACKEND_ROUTES } from "./endpoints";
import type {
  ModelPortfolio,
  Portfolio,
  PortfolioDrift,
  RebalanceProposal,
} from "@/lib/types";

/**
 * Model portfolios, drift and rebalancing.
 *
 * A model is a target allocation many mandates follow; drift measures how
 * far one has moved from whatever target governs it; a proposal says what
 * it would take to close the gap.
 *
 * Nothing here places an order, and that is deliberate rather than
 * unfinished: a model is stated at asset-class level, so "buy 1.3m of fixed
 * deposit" still leaves which bank, which term and which rate to a dealer,
 * on the orders screen, under the approval every other order gets.
 */

export interface ModelAllocationPayload {
  asset_class_id: string;
  target_pct: number;
  min_pct?: number;
  max_pct?: number;
}

/** GET /api/models */
export function listModelPortfolios(activeOnly = false) {
  return api.get<ModelPortfolio[]>(
    APP_ROUTES.proxy(BACKEND_ROUTES.models.list(activeOnly ? "active=true" : undefined)),
  );
}

/** GET /api/models/{id} */
export function getModelPortfolio(id: string) {
  return api.get<ModelPortfolio>(APP_ROUTES.proxy(BACKEND_ROUTES.models.detail(id)));
}

/** POST /api/models — opens a draft. A model drives what many clients' money
 *  is traded towards, so it is approved by a second person before use. */
export function createModelPortfolio(payload: {
  code: string;
  name: string;
  description?: string;
  risk_tolerance?: string;
  drift_tolerance_pct?: number;
  lines: ModelAllocationPayload[];
}) {
  return api.post<ModelPortfolio>(APP_ROUTES.proxy(BACKEND_ROUTES.models.create), payload);
}

/** PUT /api/models/{id}/allocation — drafts only. An approved model is
 *  retired and replaced rather than edited, because mandates are already
 *  being traded against it. */
export function replaceModelAllocation(id: string, lines: ModelAllocationPayload[]) {
  return api.put<ModelPortfolio>(APP_ROUTES.proxy(BACKEND_ROUTES.models.allocation(id)), {
    lines,
  });
}

/** POST /api/models/{id}/approve — refuses the author. */
export function approveModelPortfolio(id: string) {
  return api.post<ModelPortfolio>(APP_ROUTES.proxy(BACKEND_ROUTES.models.approve(id)), {});
}

/** POST /api/models/{id}/retire — keeps the model, takes it out of use. */
export function retireModelPortfolio(id: string) {
  return api.post<ModelPortfolio>(APP_ROUTES.proxy(BACKEND_ROUTES.models.retire(id)), {});
}

/** GET /api/models/drift — every mandate, worst drift first. */
export function fetchDrift(modelID?: string) {
  const query = modelID ? `model_id=${encodeURIComponent(modelID)}` : undefined;
  return api.get<PortfolioDrift[]>(APP_ROUTES.proxy(BACKEND_ROUTES.models.drift(query)));
}

/** GET /api/models/rebalance — what it would take to bring them back. */
export function fetchRebalanceProposal(modelID?: string) {
  const query = modelID ? `model_id=${encodeURIComponent(modelID)}` : undefined;
  return api.get<RebalanceProposal>(APP_ROUTES.proxy(BACKEND_ROUTES.models.rebalance(query)));
}

/** PUT /api/portfolios/{id}/model — a blank id takes the mandate off its
 *  model, which then falls back to its own approved allocation. */
export function assignPortfolioModel(portfolioID: string, modelID: string) {
  return api.put<Portfolio>(APP_ROUTES.proxy(BACKEND_ROUTES.models.assign(portfolioID)), {
    model_id: modelID,
  });
}
