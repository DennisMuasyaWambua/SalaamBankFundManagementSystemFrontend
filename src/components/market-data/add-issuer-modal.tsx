"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Field, FormError, FormGrid, Input, Select } from "@/components/ui/form";
import { Modal } from "@/components/ui/modal";
import { PERMISSIONS } from "@/lib/api/endpoints";
import { createIssuer } from "@/lib/api/market-data";
import { ApiError } from "@/lib/api/http";
import { useAuth } from "@/lib/auth/auth-context";

/**
 * Adds an issuer. Short by design: an issuer is a name, a country and one
 * judgement — whether it is related to the firm — and that judgement is what
 * the Licensing Regs 2025 reg 39 cap of 10% of AUM is measured off, so it
 * cannot be left for later.
 */
export function AddIssuerModal() {
  const router = useRouter();
  const { can } = useAuth();
  const allowed = can(PERMISSIONS.securitiesWrite);

  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [countryCode, setCountryCode] = useState("KE");
  const [sector, setSector] = useState("");
  const [lei, setLei] = useState("");
  const [relatedParty, setRelatedParty] = useState(false);
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  if (!allowed) {
    return (
      <button
        type="button"
        className="btn-secondary"
        disabled
        title={`Requires the ${PERMISSIONS.securitiesWrite} permission`}
      >
        ＋ Add issuer
      </button>
    );
  }

  async function onSubmit() {
    setError(null);
    if (!name.trim()) return setError("The issuer's name is required");
    if (relatedParty && note.trim().length < 10) {
      return setError("Say how this issuer is related to the firm, in at least 10 characters");
    }

    setPending(true);
    try {
      await createIssuer({
        name: name.trim(),
        country_code: countryCode.trim() || undefined,
        sector: sector.trim() || undefined,
        lei: lei.trim() || undefined,
        is_related_party: relatedParty,
        related_party_note: relatedParty ? note.trim() : undefined,
      });
      setOpen(false);
      setName("");
      setSector("");
      setLei("");
      setRelatedParty(false);
      setNote("");
      router.refresh();
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "Could not add the issuer");
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <button type="button" className="btn-secondary" onClick={() => setOpen(true)}>
        ＋ Add issuer
      </button>

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Add an issuer"
        description="Issuer exposure is only meaningful if the same institution is one row, so names are unique. The related-party flag feeds a hard regulatory cap."
        footer={
          <>
            <button type="button" className="btn-secondary" onClick={() => setOpen(false)}>
              Cancel
            </button>
            <button type="button" className="btn-primary" onClick={onSubmit} disabled={pending}>
              {pending ? "Adding…" : "Add issuer"}
            </button>
          </>
        }
      >
        <FormGrid>
          <Field label="Name">
            <Input value={name} onChange={(event) => setName(event.target.value)} />
          </Field>
          <Field label="Country" hint="Two-letter ISO code; defaults to KE.">
            <Input
              value={countryCode}
              maxLength={2}
              onChange={(event) => setCountryCode(event.target.value.toUpperCase())}
            />
          </Field>
          <Field label="Sector">
            <Input value={sector} onChange={(event) => setSector(event.target.value)} />
          </Field>
          <Field label="LEI" hint="Legal Entity Identifier, where the issuer has one.">
            <Input value={lei} onChange={(event) => setLei(event.target.value.toUpperCase())} />
          </Field>
          <Field
            label="Related to the firm?"
            hint="Reg 39 caps investment in a related company at 10% of assets under management."
          >
            <Select
              value={relatedParty ? "YES" : "NO"}
              onChange={(event) => setRelatedParty(event.target.value === "YES")}
            >
              <option value="NO">No</option>
              <option value="YES">Yes — a related party</option>
            </Select>
          </Field>
          {relatedParty ? (
            <Field label="How it is related">
              <Input value={note} onChange={(event) => setNote(event.target.value)} />
            </Field>
          ) : null}
        </FormGrid>

        <FormError message={error} />
      </Modal>
    </>
  );
}
