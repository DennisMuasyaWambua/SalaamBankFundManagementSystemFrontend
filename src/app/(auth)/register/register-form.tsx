"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { MicrosoftButton } from "@/components/auth/microsoft-button";
import { Field, FormError, FormSuccess, Input } from "@/components/ui/form";
import { register } from "@/lib/api/auth";
import { ApiError } from "@/lib/api/http";
import { STAFF_EMAIL_DOMAIN } from "@/lib/auth/constants";

export function RegisterForm() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setSuccess(null);

    if (!email.toLowerCase().endsWith(STAFF_EMAIL_DOMAIN)) {
      setError(`Registration is limited to ${STAFF_EMAIL_DOMAIN} addresses.`);
      return;
    }
    if (password !== confirm) {
      setError("Passwords do not match.");
      return;
    }

    setPending(true);
    try {
      await register({ name, email, password });
      // Registration returns a session, so go straight into the app.
      setSuccess("Account created. Taking you in…");
      router.replace("/dashboard");
      router.refresh();
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "Unable to register right now");
      setPending(false);
    }
  }

  return (
    <div className="card">
      <h1 className="text-xl font-semibold m-0">Create your account</h1>
      <p className="muted mt-1.5 mb-5">
        New accounts start on the DEFAULT USER role. An administrator assigns your working role
        afterwards.
      </p>

      <form onSubmit={onSubmit} className="grid gap-3">
        <Field label="Full name">
          <Input
            required
            autoComplete="name"
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
        </Field>

        <Field label="Work email" hint={`Must end in ${STAFF_EMAIL_DOMAIN}`}>
          <Input
            type="email"
            required
            autoComplete="email"
            placeholder={`name${STAFF_EMAIL_DOMAIN}`}
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
        </Field>

        <Field label="Password">
          <Input
            type="password"
            required
            minLength={8}
            autoComplete="new-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
        </Field>

        <Field label="Confirm password">
          <Input
            type="password"
            required
            autoComplete="new-password"
            value={confirm}
            onChange={(event) => setConfirm(event.target.value)}
          />
        </Field>

        <FormError message={error} />
        <FormSuccess message={success} />

        <button type="submit" className="btn-primary mt-1" disabled={pending}>
          {pending ? "Creating account…" : "Create account"}
        </button>
      </form>

      <MicrosoftButton label="Sign up with Microsoft" />

      <p className="muted mt-5 mb-0">
        Already registered?{" "}
        <Link href="/login" className="text-gold font-semibold no-underline">
          Sign in
        </Link>
      </p>
    </div>
  );
}
