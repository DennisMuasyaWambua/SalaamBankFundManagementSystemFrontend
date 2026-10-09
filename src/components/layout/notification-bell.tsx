"use client";

import { useCallback, useEffect, useRef, useState, type MouseEvent as ReactMouseEvent } from "react";
import { useRouter } from "next/navigation";
import {
  clearReadNotifications,
  deleteNotification,
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from "@/lib/api/notifications";
import type { Notification } from "@/lib/types";

/**
 * What the desks have handed this officer.
 *
 * The onboarding chain is the reason this is in the topbar rather than on a
 * page of its own: a risk officer learns that a file is waiting on them by
 * being told, not by going to look. The count is what makes that work, so it
 * is polled — the alternative is an officer who sees the handoff whenever
 * they next happen to reload.
 *
 * Read ones are fetched alongside the unread so the panel still says what
 * arrived recently once the count has been cleared; `unread` comes from the
 * server rather than being counted here, so it is right even when the list is
 * truncated.
 */

/** Often enough that a handoff feels immediate, rarely enough to be cheap. */
const POLL_MS = 60_000;

export function NotificationBell() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [unread, setUnread] = useState(0);
  const [items, setItems] = useState<Notification[]>([]);
  const [error, setError] = useState<string | null>(null);
  const panel = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    try {
      const list = await listNotifications(true, 25);
      setUnread(list?.unread ?? 0);
      setItems(list?.notifications ?? []);
      setError(null);
    } catch {
      // A failed poll is not worth shouting about — the badge simply does not
      // move. Only say so once the officer has opened the panel to look.
      setError("Could not load notifications");
    }
  }, []);

  useEffect(() => {
    void load();
    const timer = setInterval(() => void load(), POLL_MS);
    return () => clearInterval(timer);
  }, [load]);

  // Close on a click outside or on Escape, the way the rest of the app's
  // transient surfaces behave.
  useEffect(() => {
    if (!open) return;
    function onPointerDown(event: MouseEvent) {
      if (panel.current && !panel.current.contains(event.target as Node)) setOpen(false);
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  async function onOpenItem(item: Notification) {
    setOpen(false);
    if (!item.read_at) {
      setUnread((count) => Math.max(0, count - 1));
      setItems((rows) =>
        rows.map((row) =>
          row.id === item.id ? { ...row, read_at: new Date().toISOString() } : row,
        ),
      );
      try {
        await markNotificationRead(item.id);
      } catch {
        void load();
      }
    }
    if (item.link) router.push(item.link);
  }

  async function onMarkAll() {
    const now = new Date().toISOString();
    setUnread(0);
    setItems((rows) => rows.map((row) => (row.read_at ? row : { ...row, read_at: now })));
    try {
      await markAllNotificationsRead();
    } catch {
      void load();
    }
  }

  /** Removes one notification outright — read or not — not just marks it read. */
  async function onDeleteOne(event: ReactMouseEvent, item: Notification) {
    event.stopPropagation();
    if (!item.read_at) setUnread((count) => Math.max(0, count - 1));
    setItems((rows) => rows.filter((row) => row.id !== item.id));
    try {
      await deleteNotification(item.id);
    } catch {
      void load();
    }
  }

  /** Sweeps away everything already read, leaving unread handoffs in place. */
  async function onClearRead() {
    setItems((rows) => rows.filter((row) => !row.read_at));
    try {
      await clearReadNotifications();
    } catch {
      void load();
    }
  }

  return (
    <div className="relative" ref={panel}>
      <button
        type="button"
        className="btn-secondary relative"
        aria-haspopup="true"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        title={unread > 0 ? `${unread} unread` : "Notifications"}
      >
        <span aria-hidden="true">🔔</span>
        <span className="sr-only">Notifications</span>
        {unread > 0 ? (
          <span className="pill pill-red ml-2">{unread > 99 ? "99+" : unread}</span>
        ) : null}
      </button>

      {open ? (
        <div className="absolute right-0 top-[calc(100%+8px)] w-[380px] max-h-[60vh] overflow-y-auto bg-white border border-line rounded-lg shadow-lg z-10">
          <div className="flex items-center justify-between px-4 py-3 border-b border-line gap-2">
            <b>Notifications</b>
            <span className="flex gap-2">
              {unread > 0 ? (
                <button type="button" className="btn-secondary !py-1 !px-2" onClick={onMarkAll}>
                  Mark all read
                </button>
              ) : null}
              {items.some((item) => item.read_at) ? (
                <button
                  type="button"
                  className="btn-secondary !py-1 !px-2"
                  title="Removes every notification already marked read; unread ones are left alone"
                  onClick={() => void onClearRead()}
                >
                  Clear read
                </button>
              ) : null}
            </span>
          </div>

          {error ? <p className="muted px-4 py-3">{error}</p> : null}

          {!error && items.length === 0 ? (
            <p className="muted px-4 py-3">Nothing waiting on you.</p>
          ) : null}

          <ul className="list-none m-0 p-0">
            {items.map((item) => (
              <li
                key={item.id}
                className={`flex items-stretch border-b border-line last:border-b-0 ${
                  item.read_at ? "" : "bg-blue-50"
                }`}
              >
                <button
                  type="button"
                  className="block flex-1 min-w-0 text-left px-4 py-3 bg-transparent border-0 cursor-pointer"
                  onClick={() => void onOpenItem(item)}
                >
                  <span className="flex items-baseline justify-between gap-2">
                    <b className="leading-tight">{item.title}</b>
                    <span className="muted whitespace-nowrap">{sinceLabel(item.created_at)}</span>
                  </span>
                  <span className="block muted leading-tight mt-1">{item.message}</span>
                  {item.emailed_at ? null : (
                    <span className="block muted mt-1 text-xs">In-app only — no email went out</span>
                  )}
                </button>
                <button
                  type="button"
                  className="bg-transparent border-0 px-2 muted cursor-pointer hover:text-negative"
                  title="Remove this notification"
                  aria-label="Remove this notification"
                  onClick={(event) => void onDeleteOne(event, item)}
                >
                  ✕
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}

/** "4m", "3h", "2d" — enough to tell a fresh handoff from a stale one. */
function sinceLabel(timestamp: string): string {
  const then = new Date(timestamp).getTime();
  if (Number.isNaN(then)) return "";
  const minutes = Math.floor((Date.now() - then) / 60_000);
  if (minutes < 1) return "now";
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h`;
  return `${Math.floor(hours / 24)}d`;
}
