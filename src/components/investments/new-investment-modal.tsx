"use client";

import { useState } from "react";
import { Field, FormGrid, Input, Select, Textarea } from "@/components/ui/form";
import { CheckLine } from "@/components/ui/feedback";
import { Modal } from "@/components/ui/modal";
import { Pill } from "@/components/ui/pill";

const PRE_TRADE_CHECKS = [
  "IPS & allocation check",
  "Shariah eligibility check",
  "Counterparty / risk check",
];

/**
 * Pre-trade capture from the prototype. Submission is disabled until the order
 * endpoint exists — models.Order is defined but has no handler yet.
 */
export function NewInvestmentModal({ label = "＋ New Investment" }: { label?: string }) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <button type="button" className="btn-primary" onClick={() => setOpen(true)}>
        {label}
      </button>

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="New Investment — Pre-Trade Workflow"
        description="Captured against models.Order and routed through maker, checker and approver."
        footer={
          <>
            <button type="button" className="btn-secondary" onClick={() => setOpen(false)}>
              Cancel
            </button>
            <button type="button" className="btn-primary" disabled title="Awaiting POST /api/orders">
              Submit for Approval
            </button>
          </>
        }
      >
        <FormGrid>
          <Field label="Client / Portfolio">
            <Select defaultValue="ABC Shariah Pension">
              <option>ABC Shariah Pension</option>
              <option>XYZ Investment Portfolio</option>
              <option>Private Wealth A</option>
            </Select>
          </Field>

          <Field label="Investment Type">
            <Select defaultValue="Sukuk">
              <option>Sukuk</option>
              <option>Fixed Deposit</option>
              <option>Property</option>
              <option>Mansa X</option>
              <option>Private Financing</option>
            </Select>
          </Field>

          <Field label="Amount">
            <Input type="text" defaultValue="100,000,000" inputMode="numeric" />
          </Field>

          <Field label="Expected Yield / Profit">
            <Input placeholder="e.g. 11.8%" />
          </Field>

          <Field label="Investment / ISIN / Counterparty" full>
            <Input placeholder="Enter security, issuer, property or counterparty" />
          </Field>

          <Field label="Investment Rationale" full>
            <Textarea
              rows={3}
              placeholder="Purpose, expected return, liquidity and strategic rationale"
            />
          </Field>
        </FormGrid>

        <div className="mt-4">
          {PRE_TRADE_CHECKS.map((check) => (
            <CheckLine key={check} trailing={<Pill tone="grey">Not wired</Pill>}>
              {check}
            </CheckLine>
          ))}
        </div>

        <p className="muted mt-3 mb-0">
          Order capture is UI-only until the Go service exposes an orders endpoint.
        </p>
      </Modal>
    </>
  );
}
