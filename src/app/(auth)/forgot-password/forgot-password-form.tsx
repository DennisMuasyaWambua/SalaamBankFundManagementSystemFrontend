"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { Field, FormError, FormSuccess, Input } from "@/components/ui/form";
import { requestPasswordReset } from "@/lib/api/auth";
import { ApiError } from "@/lib/api/http";
import { STAFF_EMAIL_DOMAIN } from "@/lib/auth/constants";

export function ForgotPasswordForm() {
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [pending, setPending] = useState(false);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setPending(true);
    try {
      await requestPasswordReset({ email });
      // The service answers the same way whether or not the address is known,
      // so a confirmation is all we ever show.
      setDone(true);
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "Unable to send a reset link right now");
    } finally {
      setPending(false);
    }
  }

  if (done) {
    return (
      <div className="card">
        <h1 className="text-xl font-semibold m-0">Check your inbox</h1>
        <FormSuccess message="If that email belongs to a staff account, a reset link is on its way. The link is valid for one hour." />
        <p className="muted mt-4 mb-0">
          Back to{" "}
          <Link href="/login" className="text-gold font-semibold no-underline">
            Sign in
          </Link>
        </p>
      </div>
    );
  }

  return (
    <div className="card">
      <h1 className="text-xl font-semibold m-0">Reset your password</h1>
      <p className="muted mt-1.5 mb-5">
        Enter your work email and we&apos;ll send you a link to choose a new password.
      </p>

      <FormError message={error} />

      <form onSubmit={onSubmit} className="grid gap-3">
        <Field label="Work email">
          <Input
            type="email"
            required
            autoComplete="email"
            placeholder={`name${STAFF_EMAIL_DOMAIN}`}
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
        </Field>

        <button type="submit" className="btn-primary mt-1" disabled={pending}>
          {pending ? "Sending…" : "Send reset link"}
        </button>
      </form>

      <p className="muted mt-5 mb-0">
        Remembered it?{" "}
        <Link href="/login" className="text-gold font-semibold no-underline">
          Sign in
        </Link>
      </p>
    </div>
  );
}
