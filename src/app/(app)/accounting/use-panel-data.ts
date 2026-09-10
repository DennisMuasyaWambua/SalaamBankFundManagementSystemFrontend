"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { ApiError } from "@/lib/api/http";

export interface PanelState<T> {
  data: T | null;
  error: string | null;
  /** True when the caller's role lacks the permission the route demands. */
  forbidden: boolean;
  pending: boolean;
  reload: () => void;
}

interface Snapshot<T> {
  request: unknown;
  data: T | null;
  error: string | null;
  forbidden: boolean;
}

/**
 * Loads one accounting panel. Each tab fetches only when it is opened, so the
 * hub does not pull ten reports on first paint.
 *
 * `load` must be memoised by the caller (useCallback over its filters): its
 * identity is what marks a result stale. Rather than flipping a loading flag
 * from inside the effect, the hook compares the snapshot it holds against the
 * request currently in flight — so `pending` is derived, and a filter change
 * keeps the previous rows on screen instead of blanking the table.
 */
export function usePanelData<T>(load: () => Promise<T>): PanelState<T> {
  const [nonce, setNonce] = useState(0);
  const [snapshot, setSnapshot] = useState<Snapshot<T> | null>(null);

  // A fresh token whenever the loader changes or reload() is called.
  const request = useMemo(() => ({ load, nonce }), [load, nonce]);

  useEffect(() => {
    let cancelled = false;

    request
      .load()
      .then((data) => {
        if (!cancelled) setSnapshot({ request, data, error: null, forbidden: false });
      })
      .catch((cause: unknown) => {
        if (cancelled) return;
        const apiError = cause instanceof ApiError ? cause : null;
        setSnapshot({
          request,
          data: null,
          error: apiError?.message ?? "Could not load this view",
          forbidden: apiError?.status === 403,
        });
      });

    return () => {
      cancelled = true;
    };
  }, [request]);

  const reload = useCallback(() => setNonce((value) => value + 1), []);
  const current = snapshot?.request === request;

  return {
    // The previous result stays visible while a new one is in flight.
    data: snapshot?.data ?? null,
    error: current ? snapshot.error : null,
    forbidden: current ? snapshot.forbidden : false,
    pending: !current,
    reload,
  };
}
