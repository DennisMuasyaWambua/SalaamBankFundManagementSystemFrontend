"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState, type FormEvent } from "react";
import { MicrosoftButton } from "@/components/auth/microsoft-button";
import { Field, FormError, Input } from "@/components/ui/form";
import { login } from "@/lib/api/auth";
import { ApiError } from "@/lib/api/http";

export function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  // Set when the Go OAuth callback bounces back, e.g. a non-staff Google account.
  const providerError = searchParams.get("error");

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setPending(true);
    try {
      await login({ email, password });
      router.replace(searchParams.get("next") ?? "/dashboard");
      router.refresh();
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "Unable to sign in right now");
      setPending(false);
    }
  }

  return (
    <div className="card">
      <h1 className="text-xl font-semibold m-0">Sign in</h1>
      <p className="muted mt-1.5 mb-5">
        Use your Salaam Investment Bank staff account to continue.
      </p>

      <FormError message={error ?? providerError} />

      <form onSubmit={onSubmit} className="grid gap-3">
        <Field label="Work email">
          <Input
            type="email"
            required
            autoComplete="email"
            placeholder="name@salaaminvestments.com"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
        </Field>

        <Field label="Password">
          <Input
            type="password"
            required
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
        </Field>

        <div className="text-right -mt-1">
          <Link href="/forgot-password" className="text-[12px] text-gold font-medium no-underline">
            Forgot password?
          </Link>
        </div>

        <button type="submit" className="btn-primary mt-1" disabled={pending}>
          {pending ? "Signing in…" : "Sign in"}
        </button>
      </form>

      <MicrosoftButton label="Continue with Microsoft" />

      <p className="muted mt-5 mb-0">
        No account yet?{" "}
        <Link href="/register" className="text-gold font-semibold no-underline">
          Register
        </Link>
      </p>
    </div>
  );
}
