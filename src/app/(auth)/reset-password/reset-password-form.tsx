"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Field, FormError, Input } from "@/components/ui/form";
import { resetPassword } from "@/lib/api/auth";
import { ApiError } from "@/lib/api/http";

export function ResetPasswordForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const token = searchParams.get("token") ?? "";

  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);

    if (password !== confirm) {
      setError("Passwords do not match.");
      return;
    }

    setPending(true);
    try {
      await resetPassword({ token, password });
      // A successful reset signs the browser in, so go straight into the app.
      router.replace("/dashboard");
      router.refresh();
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "Unable to reset your password right now");
      setPending(false);
    }
  }

  if (!token) {
    return (
      <div className="card">
        <h1 className="text-xl font-semibold m-0">Link incomplete</h1>
        <FormError message="This reset link is missing its token. Request a new one." />
        <p className="muted mt-4 mb-0">
          <Link href="/forgot-password" className="text-gold font-semibold no-underline">
            Send a new reset link
          </Link>
        </p>
      </div>
    );
  }

  return (
    <div className="card">
      <h1 className="text-xl font-semibold m-0">Choose a new password</h1>
      <p className="muted mt-1.5 mb-5">Pick a password of at least 8 characters.</p>

      <FormError message={error} />

      <form onSubmit={onSubmit} className="grid gap-3">
        <Field label="New password">
          <Input
            type="password"
            required
            minLength={8}
            autoComplete="new-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
        </Field>

        <Field label="Confirm new password">
          <Input
            type="password"
            required
            autoComplete="new-password"
            value={confirm}
            onChange={(event) => setConfirm(event.target.value)}
          />
        </Field>

        <button type="submit" className="btn-primary mt-1" disabled={pending}>
          {pending ? "Saving…" : "Set new password"}
        </button>
      </form>

      <p className="muted mt-5 mb-0">
        Back to{" "}
        <Link href="/login" className="text-gold font-semibold no-underline">
          Sign in
        </Link>
      </p>
    </div>
  );
}
