import { prisma } from '@/lib/db';
import { requirePagePermission } from '@/lib/auth';
import { getParams, evaluateBatches, getPlansBulk } from '@/lib/queries';
import { Card, PageTitle } from '@/components/ui';
import { BatchTable } from '@/components/BatchTable';
import { TableTools } from '@/components/actions-ui';

export const dynamic = 'force-dynamic';

export default async function SampleHistory() {
  await requirePagePermission('specView');
  const params = await getParams();
  const batches = await prisma.batch.findMany({
    orderBy: { prodDate: 'desc' },
    include: { submittedBy: true, reviewedBy: true, releasedBy: true, samples: true },
  });
  const evals = await evaluateBatches(batches, params);
  const plans = await getPlansBulk(batches.map((b) => b.id));
  const planCounts = Object.fromEntries(
    Object.entries(plans).map(([id, plan]) => [id, params.filter((p) => plan[p.code]).length]),
  );

  return (
    <>
      <PageTitle title="样品历史" sub="全部批次与样品记录（质量数据不可物理删除）" />
      <Card title={`全部样品（${batches.length}）`} noPad>
        <TableTools tableId="tb-hist" filename="样品历史" />
        <BatchTable tableId="tb-hist" rows={batches} evals={evals} planCounts={planCounts}
          columns={['sample', 'target', 'system', 'verdict', 'status', 'planCount', 'prodDate', 'workshop', 'shift', 'qty', 'analyst']} />
      </Card>
    </>
  );
}
