import { api } from "./http";
import { APP_ROUTES } from "./endpoints";
import type {
  ChangePasswordPayload,
  ForgotPasswordPayload,
  LoginPayload,
  RegisterPayload,
  ResetPasswordPayload,
  User,
} from "@/lib/types";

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

/** Emails a reset link. Always resolves the same way so it cannot probe who is registered. */
export function requestPasswordReset(payload: ForgotPasswordPayload) {
  return api.post<{ message: string }>(APP_ROUTES.forgotPassword, payload);
}

/** Redeems an emailed token; the route handler signs the browser in on success. */
export function resetPassword(payload: ResetPasswordPayload) {
  return api.post<{ user: User; permissions: string[] }>(APP_ROUTES.resetPassword, payload);
}

/** Changes the signed-in user's password; its route handler sets the fresh session cookie. */
export function changePassword(payload: ChangePasswordPayload) {
  return api.post<{ user: User; permissions: string[] }>(APP_ROUTES.changePassword, payload);
}
