"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Field, FormError, FormGrid, Input, Select, Textarea } from "@/components/ui/form";
import { Modal } from "@/components/ui/modal";
import { PERMISSIONS } from "@/lib/api/endpoints";
import { logComplaint } from "@/lib/api/governance";
import { ApiError } from "@/lib/api/http";
import { useAuth } from "@/lib/auth/auth-context";

const CHANNELS = [
  ["EMAIL", "Email"],
  ["PHONE", "Phone"],
  ["LETTER", "Letter"],
  ["IN_PERSON", "In person"],
  ["REGULATOR", "Referred by the CMA"],
  ["OTHER", "Other"],
] as const;

const CATEGORIES = [
  ["SERVICE", "Service"],
  ["FEES", "Fees and charges"],
  ["PERFORMANCE", "Performance"],
  ["STATEMENT", "Statement or reporting"],
  ["UNAUTHORISED_TRANSACTION", "Unauthorised transaction"],
  ["MISSELLING", "Mis-selling"],
  ["STAFF_CONDUCT", "Staff conduct"],
  ["DATA_PRIVACY", "Data privacy"],
  ["OTHER", "Other"],
] as const;

/**
 * Logs a complaint. Deliberately short: the point of this screen is that a
 * complaint gets onto the register at the moment it is taken, so it asks only
 * for what reg 16 counts from — who complained, what about, and the date it
 * was received. Everything else belongs on the file afterwards.
 *
 * The received date defaults to today but is editable, because the clock runs
 * from receipt and not from whenever somebody got to a keyboard.
 */
export function LogComplaintModal() {
  const router = useRouter();
  const { can, user } = useAuth();
  const allowed = can(PERMISSIONS.complaintsWrite);

  const [open, setOpen] = useState(false);
  const [complainantName, setComplainantName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [channel, setChannel] = useState<string>("EMAIL");
  const [category, setCategory] = useState<string>("SERVICE");
  const [severity, setSeverity] = useState("MEDIUM");
  const [summary, setSummary] = useState("");
  const [receivedOn, setReceivedOn] = useState(() => new Date().toISOString().slice(0, 10));
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  if (!allowed) {
    return (
      <button
        type="button"
        className="btn-primary"
        disabled
        title={`Requires the ${PERMISSIONS.complaintsWrite} permission`}
      >
        ＋ Log complaint
      </button>
    );
  }

  async function onSubmit() {
    setError(null);
    if (!complainantName.trim()) return setError("Name the person or entity complaining");
    if (summary.trim().length < 20) return setError("Describe the complaint in at least 20 characters");
    if (!receivedOn) return setError("Give the date the complaint was received");

    setPending(true);
    try {
      const complaint = await logComplaint({
        complainant_name: complainantName.trim(),
        complainant_email: email.trim() || undefined,
        complainant_phone: phone.trim() || undefined,
        channel,
        category,
        severity,
        summary: summary.trim(),
        received_on: receivedOn,
        // The person taking it owns it until somebody reassigns it: a
        // complaint logged ownerless is a complaint nobody answers for.
        owner_user_id: user.id,
        notifiable_breach: severity === "MATERIAL",
      });
      setOpen(false);
      router.push(`/complaints/${complaint.id}`);
      router.refresh();
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "Could not log the complaint");
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <button type="button" className="btn-primary" onClick={() => setOpen(true)}>
        ＋ Log complaint
      </button>

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Log a complaint"
        description="Reg 16 counts from the date the complaint was received, so record that date rather than today's if they differ. You will own the file until it is reassigned."
        size="wide"
        footer={
          <>
            <button type="button" className="btn-secondary" onClick={() => setOpen(false)}>
              Cancel
            </button>
            <button type="button" className="btn-primary" onClick={onSubmit} disabled={pending}>
              {pending ? "Logging…" : "Log complaint"}
            </button>
          </>
        }
      >
        <FormGrid>
          <Field label="Complainant">
            <Input
              value={complainantName}
              onChange={(event) => setComplainantName(event.target.value)}
              placeholder="Name of the person or entity"
            />
          </Field>
          <Field label="Received on">
            <Input
              type="date"
              value={receivedOn}
              onChange={(event) => setReceivedOn(event.target.value)}
            />
          </Field>
          <Field label="Email">
            <Input value={email} onChange={(event) => setEmail(event.target.value)} />
          </Field>
          <Field label="Phone">
            <Input value={phone} onChange={(event) => setPhone(event.target.value)} />
          </Field>
          <Field label="How it reached us">
            <Select value={channel} onChange={(event) => setChannel(event.target.value)}>
              {CHANNELS.map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="What it is about">
            <Select value={category} onChange={(event) => setCategory(event.target.value)}>
              {CATEGORIES.map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </Select>
          </Field>
          <Field
            label="Severity"
            hint="Material raises a reg 27 notification to legal and the CEO immediately."
          >
            <Select value={severity} onChange={(event) => setSeverity(event.target.value)}>
              <option value="LOW">Low</option>
              <option value="MEDIUM">Medium</option>
              <option value="HIGH">High</option>
              <option value="MATERIAL">Material</option>
            </Select>
          </Field>
        </FormGrid>

        <Field label="What they are complaining about">
          <Textarea
            rows={4}
            value={summary}
            onChange={(event) => setSummary(event.target.value)}
            placeholder="In the complainant's own terms where possible — this is the record of what was alleged."
          />
        </Field>

        <FormError message={error} />
      </Modal>
    </>
  );
}
