import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { Card, Grid, KpiCard } from "@/components/ui/card";
import { ApiErrorPanel, DataSourceNote } from "@/components/ui/feedback";
import { PageHeader } from "@/components/ui/page-header";
import { Pill, StatusPill } from "@/components/ui/pill";
import { BACKEND_ROUTES } from "@/lib/api/endpoints";
import { getFromBackend } from "@/lib/api/server";
import { clientDisplayName, formatDate } from "@/lib/format";
import { stageLabel } from "@/lib/onboarding";
import type { AmlAssessmentView, ClientKyc, ClientProfile, Eligibility } from "@/lib/types";
import { ClientDocuments } from "./client-documents";
import { DeleteClientButton } from "./decision-actions";
import { EditClientButton, KycPanel } from "./kyc-panel";
import { OnboardingActions } from "./onboarding-actions";
import { OnboardingProgress } from "./onboarding-progress";
import { RiskPanel } from "./risk-panel";

export const metadata: Metadata = { title: "Client | Salaam Fund Management" };

/**
 * One client's file, laid out the way the onboarding form is: the identity
 * disclosures, the bank account, the investment profile, the signatures and
 * the bank's decision — then the KYC assessment the approval gate scores,
 * the documents on file with a preview of each, and any open alerts.
 */
export default async function ClientPage({ params }: { params: Promise<{ clientId: string }> }) {
  const { clientId } = await params;
  const [profile, kyc, eligibility, amlRisk] = await Promise.all([
    getFromBackend<ClientProfile>(BACKEND_ROUTES.clients.detail(clientId)),
    getFromBackend<ClientKyc>(BACKEND_ROUTES.clients.kyc(clientId)),
    getFromBackend<Eligibility>(BACKEND_ROUTES.clients.eligibility(clientId)),
    getFromBackend<AmlAssessmentView[]>(BACKEND_ROUTES.amlRisk.forClient(clientId)),
  ]);

  if (profile.forbidden || !profile.data) {
    return (
      <>
        <PageHeader title="Client" description="Client file." />
        <ApiErrorPanel error={profile.error ?? "Client not found"} forbidden={profile.forbidden} />
      </>
    );
  }

  const client = profile.data;
  const assessment = kyc.data;
  const name = clientDisplayName(client);
  const individual = client.individual_details;
  const corporate = client.corporate_details;
  const isIndividual = client.client_type === "INDIVIDUAL";
  const hardCopy = client.onboarding_source === "HARD_COPY";

  return (
    <>
      <PageHeader
        title={name}
        description={`${client.client_number ? `${client.client_number} · ` : ""}${titleCase(client.client_type)} client · ${hardCopy ? `pre-existing, captured from hard-copy file${client.legacy_file_reference ? ` ${client.legacy_file_reference}` : ""}` : "onboarded here"} · account officer ${client.account_officer?.name ?? "—"}`}
        actions={
          <>
            <DataSourceNote live endpoint={`GET /api/clients/${clientId}`} />
            <Link className="btn-secondary no-underline" href="/clients">
              ← All clients
            </Link>
            <DeleteClientButton client={client} />
            <EditClientButton client={client} />
          </>
        }
      />

      <OnboardingProgress client={client} />

      <Grid cols={4}>
        <KpiCard
          label="Decision"
          value={<StatusPill status={client.onboarding_status} />}
          hint={
            client.date_received
              ? `Form received ${formatDate(client.date_received)}`
              : "Form date not recorded"
          }
        />
        <KpiCard
          label="KYC completeness"
          value={assessment ? `${Math.round(assessment.score)}%` : "—"}
          tone={
            assessment ? (assessment.status === "COMPLETE" ? "positive" : "negative") : "neutral"
          }
          hint={
            assessment
              ? `${assessment.met} of ${assessment.total} requirements · needs ${assessment.threshold}% to approve`
              : kyc.error
          }
        />
        <KpiCard
          label="Documents on file"
          value={client.documents?.length ?? 0}
          hint={`${client.documents?.filter((d) => d.is_verified).length ?? 0} verified · ${assessment?.expired ?? 0} expired · ${assessment?.expiring ?? 0} expiring`}
        />
        <KpiCard
          label="Open KYC alerts"
          value={assessment?.alerts.length ?? 0}
          tone={assessment && assessment.alerts.length > 0 ? "negative" : "neutral"}
          hint={hardCopy ? "Hard-copy client: not gated, monitored" : "Raised by the daily sweep"}
        />
      </Grid>

      <div className="mt-3.5">
        <RiskPanel
          clientID={clientId}
          eligibility={eligibility.data}
          amlAssessments={amlRisk.data ?? []}
        />
      </div>

      {assessment && assessment.alerts.length > 0 ? (
        <Card className="mt-3.5" title="Open alerts">
          <ul className="list-none m-0 p-0 divide-y divide-line">
            {assessment.alerts.map((alert) => (
              <li key={alert.id} className="py-2 flex items-center gap-2 flex-wrap">
                <Pill tone={alert.kind === "MISSING" ? "amber" : "red"}>
                  {titleCase(alert.kind)}
                </Pill>
                <span>{alert.message}</span>
                <span className="muted ml-auto">
                  raised {formatDate(alert.created_at)}
                  {alert.notified_at
                    ? ` · officer notified ${formatDate(alert.notified_at)}`
                    : " · not yet notified"}
                </span>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}

      <div className="grid gap-3.5 grid-cols-1 lg:grid-cols-2 mt-3.5">
        <Card
          title={
            isIndividual
              ? "Section 2 · Individual client details"
              : "Section 3 · Corporate client details"
          }
        >
          {isIndividual ? (
            <Details
              rows={[
                ["Full legal name", individual?.full_legal_name],
                ["Date of birth", formatDate(individual?.date_of_birth)],
                ["Nationality", individual?.nationality],
                ["Residency", residencyLabel(individual?.residency_status)],
                ["KRA PIN", individual?.kra_pin],
                ["National ID / passport", individual?.id_passport_number],
                ["Issuing authority & date", individual?.issuing_authority_and_date],
                [
                  "Residential address",
                  join(individual?.residential_address, individual?.city, individual?.county),
                ],
                [
                  "Mailing address",
                  join(
                    individual?.mailing_address,
                    individual?.mailing_city,
                    individual?.mailing_postal_code,
                  ),
                ],
                ["Mobile", individual?.mobile_number],
                ["Email", individual?.email_address],
                ["Occupation", individual?.occupation],
                ["Employer", individual?.employer_name],
                ["Source of funds", individual?.source_of_funds],
              ]}
            />
          ) : (
            <>
              <Details
                rows={[
                  [
                    client.client_type === "PENSION" ? "Scheme name" : "Company name",
                    corporate?.company_name,
                  ],
                  [
                    client.client_type === "PENSION"
                      ? "RBA registration number"
                      : "Registration number",
                    corporate?.registration_number,
                  ],
                  ["Date of incorporation", formatDate(corporate?.date_of_incorporation)],
                  ["Place of incorporation", corporate?.place_of_incorporation],
                  ["KRA PIN", corporate?.kra_pin],
                  [
                    "Registered office",
                    join(
                      corporate?.registered_office_address,
                      corporate?.registered_office_city,
                      corporate?.registered_office_county,
                    ),
                  ],
                  [
                    "Business address",
                    join(
                      corporate?.business_address,
                      corporate?.business_city,
                      corporate?.business_postal_code,
                    ),
                  ],
                  [
                    "Primary contact",
                    join(corporate?.primary_contact_name, corporate?.primary_contact_designation),
                  ],
                  ["Contact mobile", corporate?.primary_contact_mobile],
                  ["Contact email", corporate?.primary_contact_email],
                  ["Nature of business", corporate?.nature_of_business],
                  ["Source of funds", corporate?.source_of_funds],
                ]}
              />
              <h4 className="text-[12px] font-semibold mt-4 mb-1">Directors / beneficial owners</h4>
              {corporate?.beneficial_owners?.length ? (
                <table className="table">
                  <thead>
                    <tr>
                      <th>Name</th>
                      <th>Nationality</th>
                      <th>KRA PIN</th>
                      <th>ID / passport</th>
                      <th className="text-right">Ownership</th>
                    </tr>
                  </thead>
                  <tbody>
                    {corporate.beneficial_owners.map((owner) => (
                      <tr key={owner.owner_id}>
                        <td>
                          {owner.full_legal_name}
                          {owner.residential_address ? (
                            <div className="muted">{owner.residential_address}</div>
                          ) : null}
                        </td>
                        <td>{owner.nationality || "—"}</td>
                        <td>{owner.kra_pin || "—"}</td>
                        <td>{owner.id_passport_number || "—"}</td>
                        <td className="text-right">{owner.ownership_percentage ?? 0}%</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <p className="muted m-0">None listed.</p>
              )}
            </>
          )}
        </Card>

        <div className="grid gap-3.5 content-start">
          <Card title="Bank account for fund transfers">
            {client.bank_accounts?.length ? (
              <Details
                rows={client.bank_accounts.flatMap((account) => [
                  [account.is_primary ? "Bank (primary)" : "Bank", account.bank_name],
                  ["Account name", account.account_name],
                  ["Account number", account.account_number],
                  ["SWIFT / BIC", account.swift_bic_code],
                ])}
              />
            ) : (
              <p className="muted m-0">No account recorded.</p>
            )}
          </Card>

          <Card title="Section 4 · Investment objectives and risk profile">
            <Details
              rows={[
                [
                  "Objectives",
                  client.investment_goals?.length
                    ? client.investment_goals
                        .map((goal) =>
                          goal.details
                            ? `${goal.objective_name} (${goal.details})`
                            : goal.objective_name,
                        )
                        .join(", ")
                    : undefined,
                ],
                ["Investment horizon", horizonLabel(client.investment_horizon)],
                ["Risk tolerance", client.risk_tolerance],
                [
                  "Prior investment experience",
                  client.has_prior_investment_experience
                    ? client.prior_investment_experience || "Yes"
                    : "No",
                ],
              ]}
            />
          </Card>

          <Card title="Parts B and C · Declaration and terms">
            <Details
              rows={[
                [
                  "Declaration",
                  signature(
                    client.declaration_accepted,
                    client.declaration_signatory_name,
                    client.declaration_signed_on,
                  ),
                ],
                ...(isIndividual
                  ? []
                  : ([
                      [
                        "Authorised signatory confirmed",
                        client.authorised_signatory_confirmed ? "Yes" : "No",
                      ],
                      ["Company seal / stamp", client.company_seal_affixed ? "Affixed" : "No"],
                    ] as Array<[string, ReactNode]>)),
                [
                  "Terms and conditions",
                  signature(
                    client.terms_accepted,
                    client.terms_signatory_name,
                    client.terms_signed_on,
                  ),
                ],
              ]}
            />
          </Card>

          <Card title="Part D · Bank use only">
            <Details
              rows={[
                ["Account officer", client.account_officer?.name],
                ["Date received", formatDate(client.date_received)],
                [
                  "Onboarding",
                  hardCopy
                    ? `Pre-existing client, hard-copy file ${client.legacy_file_reference || "—"}`
                    : "Onboarded through the system",
                ],
                [
                  "Local or foreign",
                  client.client_origin === "FOREIGN" ? (
                    <Pill key="origin" tone="blue">
                      {isIndividual ? "Foreign — non-resident" : "Foreign — incorporated abroad"}
                    </Pill>
                  ) : (
                    <Pill key="origin" tone="grey">
                      {isIndividual ? "Local — resident" : "Local — incorporated in Kenya"}
                    </Pill>
                  ),
                ],
                ...(hardCopy
                  ? ([
                      ["Originally onboarded", formatDate(client.original_onboarding_date)],
                    ] as Array<[string, ReactNode]>)
                  : []),
                ["Remarks", client.remarks],
                ["Decision", <StatusPill key="status" status={client.onboarding_status} />],
                ...(hardCopy
                  ? []
                  : ([["Onboarding stage", stageLabel(client.onboarding_stage)]] as Array<
                      [string, ReactNode]
                    >)),
                ...(client.agreement_recorded_at
                  ? ([
                      ["Client agreement", client.agreement_reference],
                      ["Agreement signed by", client.agreement_signatory],
                      ["Agreement executed", formatDate(client.agreement_executed_on)],
                      ["Customer mandate", client.mandate_reference],
                    ] as Array<[string, ReactNode]>)
                  : []),
              ]}
            />
            <div className="mt-3">
              <OnboardingActions
                client={client}
                kyc={assessment}
                eligibility={eligibility.data}
              />
            </div>
          </Card>
        </div>
      </div>

      <div className="grid gap-3.5 grid-cols-1 lg:grid-cols-[1fr_1.35fr] mt-3.5">
        <Card title="KYC assessment">
          {assessment ? (
            <KycPanel client={client} assessment={assessment} />
          ) : (
            <ApiErrorPanel error={kyc.error ?? "The assessment could not be loaded"} />
          )}
        </Card>

        <Card title="Part D · Documents checklist">
          <ClientDocuments
            clientId={clientId}
            clientType={client.client_type}
            documents={client.documents ?? []}
          />
        </Card>
      </div>
    </>
  );
}

function Details({ rows }: { rows: Array<[string, ReactNode | string | null | undefined]> }) {
  return (
    <dl className="grid grid-cols-[minmax(140px,auto)_1fr] gap-x-4 gap-y-1.5 m-0 text-[12px]">
      {rows.map(([label, value]) => (
        <div key={label} className="contents">
          <dt className="muted">{label}</dt>
          <dd className="m-0">
            {value === undefined || value === null || value === "" || value === "—" ? (
              <span className="muted">—</span>
            ) : (
              value
            )}
          </dd>
        </div>
      ))}
    </dl>
  );
}

function join(...parts: Array<string | null | undefined>): string | undefined {
  const filled = parts.map((part) => part?.trim()).filter(Boolean);
  return filled.length ? filled.join(", ") : undefined;
}

function signature(
  accepted: boolean | undefined,
  name: string | undefined,
  date: string | null | undefined,
): ReactNode {
  if (!accepted) return <Pill tone="amber">Not signed</Pill>;
  return (
    <>
      <Pill tone="green">Signed</Pill> {name || ""}
      {date ? <span className="muted"> · {formatDate(date)}</span> : null}
    </>
  );
}

function horizonLabel(value: string | undefined): string | undefined {
  switch (value) {
    case "SHORT_TERM":
      return "Short-term (less than 1 year)";
    case "MEDIUM_TERM":
      return "Medium-term (1–5 years)";
    case "LONG_TERM":
      return "Long-term (more than 5 years)";
    default:
      return value || undefined;
  }
}

function residencyLabel(value: string | undefined): string | undefined {
  switch (value) {
    case "RESIDENT":
      return "Resident";
    case "FOREIGN_NATIONAL":
      return "Foreign national";
    default:
      return value || undefined;
  }
}

function titleCase(value: string): string {
  return value
    .toLowerCase()
    .replace(/_/g, " ")
    .split(" ")
    .map((word) => (word ? word[0].toUpperCase() + word.slice(1) : word))
    .join(" ");
}
