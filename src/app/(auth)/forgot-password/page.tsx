import type { Metadata } from "next";
import { ForgotPasswordForm } from "./forgot-password-form";

export const metadata: Metadata = { title: "Reset password | Salaam Fund Management" };

export default function ForgotPasswordPage() {
  return <ForgotPasswordForm />;
}
