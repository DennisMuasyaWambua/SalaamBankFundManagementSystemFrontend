"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Field, FormError, FormGrid, Input, Select, Textarea } from "@/components/ui/form";
import { Modal } from "@/components/ui/modal";
import { PERMISSIONS } from "@/lib/api/endpoints";
import { recordConflict } from "@/lib/api/governance";
import { ApiError } from "@/lib/api/http";
import { useAuth } from "@/lib/auth/auth-context";

const CATEGORIES = [
  ["RELATED_PARTY", "Related party"],
  ["PERSONAL_INTEREST", "Personal interest"],
  ["GIFT_HOSPITALITY", "Gift or hospitality"],
  ["OUTSIDE_BUSINESS", "Outside business interest"],
  ["CROSS_CLIENT", "Between two clients"],
  ["REMUNERATION", "Remuneration"],
  ["DIRECTORSHIP", "Directorship"],
  ["OTHER", "Other"],
] as const;

const PARTY_TYPES = [
  ["STAFF", "A member of staff"],
  ["DIRECTOR", "A director"],
  ["CLIENT", "A client"],
  ["COUNTERPARTY", "A counterparty"],
  ["RELATED_COMPANY", "A related company"],
] as const;

/**
 * Declares a conflict. Open to anyone who can write to the register, because
 * most conflicts are spotted by the person who is in one, and a register that
 * only a compliance officer could write to would record only the conflicts
 * compliance happened to notice.
 *
 * The measure is optional here: where it is already in place — a recusal that
 * has always applied — stating it now opens the entry as managed rather than
 * leaving a gap for somebody to come back and fill.
 */
export function RecordConflictModal() {
  const router = useRouter();
  const { can, user } = useAuth();
  const allowed = can(PERMISSIONS.conflictsWrite);

  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState<string>("PERSONAL_INTEREST");
  const [partyType, setPartyType] = useState<string>("STAFF");
  const [partyName, setPartyName] = useState("");
  const [severity, setSeverity] = useState("MEDIUM");
  const [measure, setMeasure] = useState("");
  const [aboutMe, setAboutMe] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  if (!allowed) {
    return (
      <button
        type="button"
        className="btn-primary"
        disabled
        title={`Requires the ${PERMISSIONS.conflictsWrite} permission`}
      >
        ＋ Declare conflict
      </button>
    );
  }

  async function onSubmit() {
    setError(null);
    if (!title.trim()) return setError("Give the conflict a short title");
    if (description.trim().length < 20) {
      return setError("Describe the conflict in at least 20 characters");
    }
    if (!partyName.trim()) return setError("Name the party the conflict is with");

    setPending(true);
    try {
      await recordConflict({
        title: title.trim(),
        description: description.trim(),
        category,
        severity,
        party_type: partyType,
        party_name: partyName.trim(),
        // Naming the member of staff lets the register be read per person at a
        // review, and is what stops that person reviewing their own entry.
        staff_user_id: aboutMe ? user.id : undefined,
        mitigation_measure: measure.trim() || undefined,
      });
      setOpen(false);
      router.refresh();
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "Could not record the conflict");
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <button type="button" className="btn-primary" onClick={() => setOpen(true)}>
        ＋ Declare conflict
      </button>

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Declare a conflict of interest"
        description="Reg 12 asks for conflicts identified, documented with how each is managed, and disclosed. This records the first, and the second where it is already settled; disclosure is recorded on the entry afterwards."
        size="wide"
        footer={
          <>
            <button type="button" className="btn-secondary" onClick={() => setOpen(false)}>
              Cancel
            </button>
            <button type="button" className="btn-primary" onClick={onSubmit} disabled={pending}>
              {pending ? "Recording…" : "Record conflict"}
            </button>
          </>
        }
      >
        <FormGrid>
          <Field label="Title">
            <Input
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              placeholder="Short enough to read in a register"
            />
          </Field>
          <Field label="Kind">
            <Select value={category} onChange={(event) => setCategory(event.target.value)}>
              {CATEGORIES.map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="The conflict is with">
            <Select
              value={partyType}
              onChange={(event) => {
                setPartyType(event.target.value);
                if (event.target.value !== "STAFF") setAboutMe(false);
              }}
            >
              {PARTY_TYPES.map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Their name">
            <Input value={partyName} onChange={(event) => setPartyName(event.target.value)} />
          </Field>
          <Field label="Severity">
            <Select value={severity} onChange={(event) => setSeverity(event.target.value)}>
              <option value="LOW">Low</option>
              <option value="MEDIUM">Medium</option>
              <option value="HIGH">High</option>
              <option value="MATERIAL">Material</option>
            </Select>
          </Field>
          {partyType === "STAFF" ? (
            <Field
              label="Is this your own conflict?"
              hint="Recorded against you, so the register reads per person at a review — and so you cannot review this entry yourself."
            >
              <Select
                value={aboutMe ? "YES" : "NO"}
                onChange={(event) => {
                  const mine = event.target.value === "YES";
                  setAboutMe(mine);
                  if (mine && !partyName.trim()) setPartyName(user.name);
                }}
              >
                <option value="NO">No — another member of staff</option>
                <option value="YES">Yes — this is mine</option>
              </Select>
            </Field>
          ) : null}
        </FormGrid>

        <Field label="What the conflict is">
          <Textarea
            rows={3}
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            placeholder="Whose interest is at stake, in what decision, and why the two pull against each other."
          />
        </Field>

        <Field
          label="How it is managed"
          hint="Optional. Leave blank if the measure has yet to be decided — the entry will show as unmanaged until it is recorded."
        >
          <Textarea rows={2} value={measure} onChange={(event) => setMeasure(event.target.value)} />
        </Field>

        <FormError message={error} />
      </Modal>
    </>
  );
}
