import { APP_ROUTES } from "@/lib/api/endpoints";
import { STAFF_EMAIL_DOMAIN } from "@/lib/auth/constants";

/**
 * Plain link, not a fetch: the provider round-trip is a top-level navigation.
 * Entra ID is asked for the bank's directory via domain_hint, and the Go
 * callback re-checks the address that actually comes back.
 */
export function MicrosoftButton({ label }: { label: string }) {
  return (
    <>
      <div className="flex items-center gap-3 my-4">
        <span className="h-px flex-1 bg-line" />
        <span className="muted">or</span>
        <span className="h-px flex-1 bg-line" />
      </div>

      <a
        href={APP_ROUTES.oauthStart}
        className="btn-secondary flex items-center justify-center gap-2.5 no-underline w-full"
      >
        <MicrosoftMark />
        {label}
      </a>

      <p className="muted mt-2 mb-0 text-center">
        Only {STAFF_EMAIL_DOMAIN} accounts are accepted.
      </p>
    </>
  );
}

function MicrosoftMark() {
  return (
    <svg width="16" height="16" viewBox="0 0 23 23" aria-hidden>
      <path fill="#f35325" d="M1 1h10v10H1z" />
      <path fill="#81bc06" d="M12 1h10v10H12z" />
      <path fill="#05a6f0" d="M1 12h10v10H1z" />
      <path fill="#ffba08" d="M12 12h10v10H12z" />
    </svg>
  );
}
