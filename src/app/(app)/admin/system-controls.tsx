"use client";

import { useEffect, useState } from "react";
import { Card } from "@/components/ui/card";
import { FormError } from "@/components/ui/form";
import { Pill } from "@/components/ui/pill";
import { PERMISSIONS } from "@/lib/api/endpoints";
import { ApiError } from "@/lib/api/http";
import { getSystemSettings, updateSystemSettings } from "@/lib/api/settings";
import { useAuth } from "@/lib/auth/auth-context";
import type { SystemSettings } from "@/lib/types";

/**
 * The template's Administration controls. Maker-checker decides whether
 * every journal waits for a second person; the figures source says whether
 * AUM and cash are read from the ledger yet, which is switched only once the
 * ledger-parity report has been reviewed.
 */
export function SystemControls() {
  const { can } = useAuth();
  const allowed = can(PERMISSIONS.adminSettings);
  const [settings, setSettings] = useState<SystemSettings | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    getSystemSettings()
      .then(setSettings)
      .catch((cause) =>
        setError(cause instanceof ApiError ? cause.message : "The settings could not be read"),
      );
  }, []);

  async function toggleMakerChecker() {
    if (!settings) return;
    setError(null);
    setSaving(true);
    try {
      setSettings(
        await updateSystemSettings({ maker_checker_enabled: !settings.maker_checker_enabled }),
      );
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "The setting could not be changed");
    } finally {
      setSaving(false);
    }
  }

  async function toggleAutoReceive() {
    if (!settings) return;
    setError(null);
    setSaving(true);
    try {
      setSettings(
        await updateSystemSettings({ profit_auto_receive: !(settings.profit_auto_receive ?? true) }),
      );
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "The setting could not be changed");
    } finally {
      setSaving(false);
    }
  }

  async function toggleAutoPush() {
    if (!settings) return;
    setError(null);
    setSaving(true);
    try {
      setSettings(
        await updateSystemSettings({ profit_auto_push_enabled: !(settings.profit_auto_push_enabled ?? true) }),
      );
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "The setting could not be changed");
    } finally {
      setSaving(false);
    }
  }

  const autoReceive = settings?.profit_auto_receive ?? true;
  const autoPush = settings?.profit_auto_push_enabled ?? true;

  return (
    <Card title="Controls" className="mb-3.5">
      <FormError message={error} />
      {settings ? (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line py-2">
            <div>
              <b>Maker-checker</b>
              <p className="muted m-0">
                {settings.maker_checker_enabled
                  ? "Every journal waits for a different person to approve it before it reaches the ledger."
                  : "Journals post as soon as they are captured. The exceptions list says so while this is off."}
              </p>
            </div>
            <div className="flex items-center gap-2">
              {settings.maker_checker_enabled ? <Pill tone="green">On</Pill> : <Pill tone="red">Off</Pill>}
              <button
                type="button"
                className="btn-secondary"
                disabled={!allowed || saving}
                title={allowed ? undefined : `Requires the ${PERMISSIONS.adminSettings} permission`}
                onClick={() => void toggleMakerChecker()}
              >
                {saving ? "Saving…" : settings.maker_checker_enabled ? "Turn off" : "Turn on"}
              </button>
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line py-2">
            <div>
              <b>Automatic profit accrual &amp; reception</b>
              <p className="muted m-0">
                {autoPush
                  ? "The daily run touches every open placement across every portfolio, accruing (and, per the setting below, receiving) whatever month has newly ended."
                  : "The daily run is paused everywhere. Nothing accrues or receives on its own — step placements through by hand with Accrue and Receive."}
              </p>
            </div>
            <div className="flex items-center gap-2">
              {autoPush ? <Pill tone="green">On</Pill> : <Pill tone="red">Paused</Pill>}
              <button
                type="button"
                className="btn-secondary"
                disabled={!allowed || saving}
                title={allowed ? undefined : `Requires the ${PERMISSIONS.adminSettings} permission`}
                onClick={() => void toggleAutoPush()}
              >
                {saving ? "Saving…" : autoPush ? "Pause" : "Resume"}
              </button>
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line py-2">
            <div>
              <b>Receive profit automatically</b>
              <p className="muted m-0">
                {autoReceive
                  ? "The daily run accrues each deposit's profit when its month ends and moves the cash in at the same time."
                  : "The daily run only accrues. Profit stays as accrued income until someone records the custodian's payment with Receive."}
              </p>
            </div>
            <div className="flex items-center gap-2">
              {autoReceive ? <Pill tone="green">On</Pill> : <Pill tone="amber">Accrue only</Pill>}
              <button
                type="button"
                className="btn-secondary"
                disabled={!allowed || saving}
                title={allowed ? undefined : `Requires the ${PERMISSIONS.adminSettings} permission`}
                onClick={() => void toggleAutoReceive()}
              >
                {saving ? "Saving…" : autoReceive ? "Accrue only" : "Turn on"}
              </button>
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 py-2">
            <div>
              <b>Figures source</b>
              <p className="muted m-0">
                {settings.figures_source === "ledger"
                  ? "AUM and cash are read from posted journal lines, and a journal that would overdraw a client's cash is refused."
                  : "AUM and cash are still read from the placement book. A journal that would overdraw a client's cash in the ledger is flagged for the checker rather than refused until the ledger is switched on."}
              </p>
            </div>
            <Pill tone={settings.figures_source === "ledger" ? "green" : "amber"}>
              {settings.figures_source === "ledger" ? "Ledger" : "Placement book"}
            </Pill>
          </div>
        </>
      ) : !error ? (
        <p className="muted m-0">Loading…</p>
      ) : null}
    </Card>
  );
}
