import type { Metadata } from "next";
import { OrderCaptureModal } from "@/components/investments/order-capture-modal";
import { Card, Grid } from "@/components/ui/card";
import { AlertLine, DataSourceNote } from "@/components/ui/feedback";
import { PageHeader } from "@/components/ui/page-header";
import { Workflow } from "@/components/ui/workflow";
import { DEAL_WORKFLOW } from "@/lib/demo/dashboard";
import { PIPELINE } from "@/lib/demo/investments";

export const metadata: Metadata = { title: "Investment Pipeline | Salaam Fund Management" };

const STAGES = [
  { title: "New", items: PIPELINE.new },
  { title: "Under Review", items: PIPELINE.underReview },
  { title: "Awaiting Approval", items: PIPELINE.awaitingApproval },
];

export default function PipelinePage() {
  return (
    <>
      <PageHeader
        title="Investment Pipeline"
        description="Move every opportunity through due diligence, Shariah, risk and approval before execution."
        actions={
          <>
            <DataSourceNote endpoint="GET /api/pipeline" />
            <OrderCaptureModal label="＋ New Opportunity" title="Capture Opportunity" />
          </>
        }
      />

      <Grid cols={3}>
        {STAGES.map((stage) => (
          <Card key={stage.title} title={stage.title}>
            {stage.items.map((item) => (
              <AlertLine key={item.label} label={item.label} value={item.value} />
            ))}
          </Card>
        ))}
      </Grid>

      <Card title="Standard Deal Workflow" className="mt-3.5">
        <Workflow steps={DEAL_WORKFLOW} />
      </Card>
    </>
  );
}
