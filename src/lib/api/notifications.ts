import { api } from "./http";
import { APP_ROUTES, BACKEND_ROUTES } from "./endpoints";
import type { NotificationList } from "@/lib/types";

/**
 * What the desks have handed the signed-in user. Every call here is scoped to
 * the caller by the backend, so none of them is gated on a permission — and
 * one officer can never mark a colleague's copy read.
 */

/** GET /api/notifications — newest first, unread only unless asked otherwise. */
export function listNotifications(includeRead = false, limit = 0) {
  return api.get<NotificationList>(
    APP_ROUTES.proxy(BACKEND_ROUTES.notifications.list(includeRead, limit)),
  );
}

/** POST /api/notifications/{id}/read */
export function markNotificationRead(notificationID: string) {
  return api.post<void>(
    APP_ROUTES.proxy(BACKEND_ROUTES.notifications.read(notificationID)),
    {},
  );
}

/** POST /api/notifications/read-all — clears the caller's unread count. */
export function markAllNotificationsRead() {
  return api.post<void>(APP_ROUTES.proxy(BACKEND_ROUTES.notifications.readAll), {});
}
