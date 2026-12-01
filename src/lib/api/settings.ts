"use client";

import { useEffect, useState } from "react";
import { api } from "./http";
import { APP_ROUTES, BACKEND_ROUTES } from "./endpoints";
import type { SystemSettings } from "@/lib/types";

/** The firm-wide switches: maker-checker, and where AUM and cash are read from. */
export function getSystemSettings() {
  return api.get<SystemSettings>(APP_ROUTES.proxy(BACKEND_ROUTES.admin.settings));
}

/** Changes whichever settings are given; admin:settings only. */
export function updateSystemSettings(changes: Partial<SystemSettings>) {
  return api.put<SystemSettings>(APP_ROUTES.proxy(BACKEND_ROUTES.admin.settings), changes);
}

/**
 * Whether journals wait for a second person. Screens that capture money read
 * it to say what will happen — posted at once, or sent for approval — and to
 * know whether a maker may post their own entry. Defaults to on while
 * loading, the stricter reading, so a button is never offered that the
 * service would refuse.
 */
export function useMakerChecker(): boolean {
  const [enabled, setEnabled] = useState(true);
  useEffect(() => {
    let live = true;
    getSystemSettings()
      .then((settings) => {
        if (live) setEnabled(settings.maker_checker_enabled);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, []);
  return enabled;
}
