interface ReportLetterheadProps {
  reportTitle: string;
  /** Defaults to today, formatted as "30 Jun 2026". */
  valuationDate?: Date;
}

const ACCENT = "#F2B98C"; // the peach bar from the letterhead
const BRAND_BLUE = "#1B3F8B"; // the wordmark's blue

function formatValuationDate(date: Date): string {
  return date.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
}

/**
 * Matches SIBK_LETTER_HEAD.docx: the logo top-left, and a report title with
 * its valuation date top-right, in the same layout as the custodian's own
 * "INTERNAL PORTFOLIO HOLDINGS REPORT" extracts, so this reads as the firm's
 * own equivalent of that document.
 */
export function ReportLetterhead({ reportTitle, valuationDate = new Date() }: ReportLetterheadProps) {
  return (
    <div className="mb-4">
      <div className="flex flex-wrap items-start justify-between gap-4">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/salaam-letterhead-logo.png"
          alt="Salaam Investment Bank"
          className="h-[52px] w-auto"
        />
        <div className="text-right">
          <div className="text-[15px] font-bold uppercase tracking-wide" style={{ color: BRAND_BLUE }}>
            {reportTitle}
          </div>
          <div className="mt-0.5 text-[13px] text-gray-600">
            Valuation Date · {formatValuationDate(valuationDate)}
          </div>
        </div>
      </div>
      <div className="mt-3 h-[3px] w-full rounded-full" style={{ backgroundColor: ACCENT }} />
    </div>
  );
}