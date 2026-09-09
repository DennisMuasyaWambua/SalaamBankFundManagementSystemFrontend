import { api } from "./http";
import { APP_ROUTES } from "./endpoints";
import type { LoginPayload, RegisterPayload, User } from "@/lib/types";

/** Both sign the browser in: the route handler sets the session cookie. */
export function login(payload: LoginPayload) {
  return api.post<{ user: User; permissions: string[] }>(APP_ROUTES.login, payload);
}

export function register(payload: RegisterPayload) {
  return api.post<{ user: User; permissions: string[] }>(APP_ROUTES.register, payload);
}

export function logout() {
  return api.post<{ message: string }>(APP_ROUTES.logout);
}
