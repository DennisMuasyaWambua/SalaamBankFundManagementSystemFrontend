"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Field, FormError, FormGrid, Input, Select } from "@/components/ui/form";
import { Pill } from "@/components/ui/pill";
import { DataTable, type Column } from "@/components/ui/table";
import { PERMISSIONS } from "@/lib/api/endpoints";
import { updateIssuer } from "@/lib/api/market-data";
import { ApiError } from "@/lib/api/http";
import { useAuth } from "@/lib/auth/auth-context";
import type { Issuer } from "@/lib/types";

/**
 * The issuer register. Issuer exposure is only meaningful if the same
 * institution is one row, which is why names are unique — and the
 * related-party flag is the input to the Licensing Regs 2025 reg 39 cap of
 * 10% of assets under management, so it is shown on every row rather than
 * buried in a detail panel.
 */
export function IssuersTable({ issuers }: { issuers: Issuer[] }) {
  const router = useRouter();
  const { can } = useAuth();
  const [expanded, setExpanded] = useState<string | null>(null);

  const columns: Column<Issuer>[] = [
    { header: "Issuer", cell: (row) => row.name },
    { header: "Country", cell: (row) => row.country_code },
    { header: "Sector", cell: (row) => row.sector || "—" },
    { header: "LEI", cell: (row) => row.lei || "—" },
    {
      header: "Securities",
      align: "right",
      cell: (row) => row.securities ?? 0,
    },
    {
      header: "Standing",
      cell: (row) => (
        <span className="flex flex-wrap gap-1">
          {row.is_related_party ? <Pill tone="red">Related party</Pill> : null}
          <Pill tone={row.active ? "green" : "grey"}>{row.active ? "Active" : "Inactive"}</Pill>
        </span>
      ),
    },
  ];

  return (
    <DataTable
      columns={columns}
      rows={issuers}
      rowKey={(row) => row.id}
      empty="No issuers yet. Every security needs one, so start here."
      expandedKey={expanded}
      onRowClick={(row) => setExpanded(expanded === row.id ? null : row.id)}
      renderExpanded={(row) => (
        <IssuerActions
          issuer={row}
          canWrite={can(PERMISSIONS.securitiesWrite)}
          onDone={() => router.refresh()}
        />
      )}
    />
  );
}

function IssuerActions({
  issuer,
  canWrite,
  onDone,
}: {
  issuer: Issuer;
  canWrite: boolean;
  onDone: () => void;
}) {
  const [relatedParty, setRelatedParty] = useState(issuer.is_related_party);
  const [note, setNote] = useState(issuer.related_party_note ?? "");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const flagMoved = relatedParty !== issuer.is_related_party;

  async function save(payload: Parameters<typeof updateIssuer>[1], label: string) {
    setError(null);
    setPending(true);
    try {
      await updateIssuer(issuer.id, payload);
      onDone();
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : `Could not ${label}`);
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="text-xs">
      {issuer.related_party_note ? (
        <p className="mt-0">
          <strong>Related party:</strong> {issuer.related_party_note}
        </p>
      ) : null}

      <FormError message={error} />

      <FormGrid>
        <Field
          label="Related party"
          hint="Licensing Regs 2025 reg 39 caps investment in a related company at 10% of AUM. Moving this flag either way is audited with its before and after."
        >
          <Select
            value={relatedParty ? "YES" : "NO"}
            onChange={(event) => setRelatedParty(event.target.value === "YES")}
            disabled={!canWrite}
          >
            <option value="NO">Not a related party</option>
            <option value="YES">A related party</option>
          </Select>
        </Field>
        <Field
          label={relatedParty ? "How it is related" : "Why it is no longer related"}
          hint="At least 10 characters — the flag drives a hard regulatory cap, so somebody has to own the judgement."
        >
          <Input
            value={note}
            onChange={(event) => setNote(event.target.value)}
            disabled={!canWrite}
          />
        </Field>
      </FormGrid>

      <div className="flex gap-2 mt-2">
        <button
          type="button"
          className="btn-primary text-xs"
          disabled={!canWrite || pending || !flagMoved || note.trim().length < 10}
          onClick={() =>
            save(
              { is_related_party: relatedParty, related_party_note: note.trim() },
              "change the related-party flag",
            )
          }
        >
          {pending ? "Saving…" : "Save related-party status"}
        </button>
        <button
          type="button"
          className="btn-secondary text-xs"
          disabled={!canWrite || pending}
          title={
            issuer.active
              ? "An issuer still backing approved securities cannot be deactivated."
              : undefined
          }
          onClick={() => save({ active: !issuer.active }, "change the issuer's standing")}
        >
          {issuer.active ? "Deactivate" : "Reactivate"}
        </button>
      </div>
    </div>
  );
}
