"use client";

import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { PageHeader } from "@/components/ui/page-header";

export default function SignPage() {
  const searchParams = useSearchParams();
  const documentKind = searchParams.get("document") || "unknown";

  const [loading, setLoading] = useState(true);
  const [signingUrl, setSigningUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    async function createSession() {
      try {
    const res = await fetch("/api/proxy/sign/sessions", {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
        },
        body: JSON.stringify({ document_kind: documentKind }),
    });

        if (!res.ok) {
          throw new Error("Failed to create signing session");
        }

        const data = await res.json();
        setSigningUrl(data.signing_url);
      } catch (err: unknown) {
        setError(err instanceof Error ? err.message : "Something went wrong");
      } finally {
        setLoading(false);
      }
    }

    createSession();
  }, [documentKind]);

  return (
    <>
      <PageHeader
        title="Document Authorization & Sign-Off"
        description={`Secure signing session for report type: ${documentKind}`}
      />

      <div className="p-6 bg-white rounded-lg shadow-sm border border-gray-200 mt-4">
        {loading && <p className="text-gray-600">Initializing DocuSeal session...</p>}
        {error && <p className="text-red-600">Error: {error}</p>}
        {signingUrl && (
          <div className="flex flex-col gap-4">
            <p className="text-sm text-gray-700">Your secure signing link is ready:</p>
            <a
              href={signingUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="btn-primary inline-block text-center no-underline w-fit px-4 py-2"
            >
              Open DocuSeal Signing Window
            </a>
          </div>
        )}
      </div>
    </>
  );
}