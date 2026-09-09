import type { Metadata } from "next";
import { RegisterForm } from "./register-form";

export const metadata: Metadata = { title: "Register | Salaam Fund Management" };

export default function RegisterPage() {
  return <RegisterForm />;
}
