"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Field, FormError, FormSuccess, Input } from "@/components/ui/form";
import { changePassword } from "@/lib/api/auth";
import { ApiError } from "@/lib/api/http";

export function ChangePasswordCard() {
  const router = useRouter();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setSuccess(null);

    if (next !== confirm) {
      setError("New passwords do not match.");
      return;
    }

    setPending(true);
    try {
      await changePassword({ current_password: current, new_password: next });
      setSuccess("Password changed. Any other sessions have been signed out.");
      setCurrent("");
      setNext("");
      setConfirm("");
      // The session cookie was reissued; pull server components in step with it.
      router.refresh();
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "Could not change your password right now");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="card max-w-[520px]">
      <h2 className="text-base font-semibold m-0">Change password</h2>
      <p className="muted mt-1.5 mb-4">
        Enter your current password, then choose a new one of at least 8 characters.
      </p>

      <FormError message={error} />
      <FormSuccess message={success} />

      <form onSubmit={onSubmit} className="grid gap-3">
        <Field label="Current password">
          <Input
            type="password"
            required
            autoComplete="current-password"
            value={current}
            onChange={(event) => setCurrent(event.target.value)}
          />
        </Field>

        <Field label="New password">
          <Input
            type="password"
            required
            minLength={8}
            autoComplete="new-password"
            value={next}
            onChange={(event) => setNext(event.target.value)}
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

        <button type="submit" className="btn-primary mt-1 justify-self-start" disabled={pending}>
          {pending ? "Saving…" : "Change password"}
        </button>
      </form>
    </div>
  );
}
