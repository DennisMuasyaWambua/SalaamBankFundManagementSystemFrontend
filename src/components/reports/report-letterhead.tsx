interface ReportLetterheadProps {
  reportTitle: string;
  /** Defaults to today, formatted as "30 Jun 2026". */
  valuationDate?: Date;
  /** Replaces the "Valuation Date" line where a report is read over a span. */
  dateLabel?: string;
}

const ACCENT = "#F2B98C"; // the peach bar from the letterhead
const BRAND_BLUE = "#1B3F8B"; // the wordmark's blue

/** The firm as it is registered, and where. Printed in the footer. */
export const FIRM_LEGAL_NAME = "Salaam Investment Bank (K) Ltd";

export const FIRM_ADDRESS = [
  "Britam Tower, 19th Floor",
  "Hospital Road, Upperhill",
  "P.O. BOX 1405 - 00100",
  "Nairobi, Kenya",
];

export const FIRM_CONTACT = [
  "M: +254 711 11 60 06",
  "T: +254 (020) 780 5660",
  "E: info@salaaminvestments.com",
  "W: www.salaaminvestments.com",
];

function formatValuationDate(date: Date): string {
  return date.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
}

/**
 * The head of a report: the firm's mark on the left, the report's title and
 * date on the right. The mark alone — where the firm is registered and how to
 * reach it belong at the foot of the page, which ReportFooter sets out, so the
 * top of a statement carries the brand and nothing else.
 */
export function ReportLetterhead({ reportTitle, valuationDate = new Date(), dateLabel }: ReportLetterheadProps) {
  return (
    <div className="mb-4">
      <div className="flex flex-wrap items-start justify-between gap-4">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/salaam-logo.png" alt="Salaam Investment Bank" className="h-[52px] w-auto" />
        <div className="text-right">
          <div className="text-[15px] font-bold uppercase tracking-wide" style={{ color: BRAND_BLUE }}>
            {reportTitle}
          </div>
          <div className="mt-0.5 text-[13px] text-gray-600">
            {dateLabel ?? `Valuation Date · ${formatValuationDate(valuationDate)}`}
          </div>
        </div>
      </div>
      <div className="mt-3 h-[3px] w-full rounded-full" style={{ backgroundColor: ACCENT }} />
    </div>
  );
}

/**
 * The foot of a report: the registered address and the contacts that used to
 * sit beside the mark at the top of the page. Shown on screen under the
 * report and repeated by the print stylesheet on every printed page.
 */
export function ReportFooter() {
  return (
    <div className="report-footer mt-6 border-t pt-3 text-center" style={{ borderColor: ACCENT }}>
      <div className="text-[11px] font-semibold" style={{ color: BRAND_BLUE }}>
        {FIRM_LEGAL_NAME} · {FIRM_ADDRESS.join(", ")}
      </div>
      <div className="mt-0.5 text-[11px] text-gray-500">{FIRM_CONTACT.join("  ·  ")}</div>
    </div>
  );
}
