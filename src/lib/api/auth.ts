import { api } from "./http";
import { APP_ROUTES } from "./endpoints";
import type { LoginPayload, RegisterPayload, User } from "@/lib/types";

export function login(payload: LoginPayload) {
  return api.post<{ user: User }>(APP_ROUTES.login, payload);
}

export function register(payload: RegisterPayload) {
  return api.post<{ message: string }>(APP_ROUTES.register, payload);
}

export function logout() {
  return api.post<{ message: string }>(APP_ROUTES.logout);
}
