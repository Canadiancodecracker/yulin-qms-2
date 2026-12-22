import Link from 'next/link';
import { prisma } from '@/lib/db';
import { requirePagePermission } from '@/lib/auth';
import { can } from '@/lib/constants';
import { getParams, evaluateBatches, getPlansBulk } from '@/lib/queries';
import { computeTat } from '@/lib/engine';
import { Card, Kpi, PageTitle, Hint } from '@/components/ui';
import { BatchTable } from '@/components/BatchTable';
import { TableTools } from '@/components/actions-ui';

export const dynamic = 'force-dynamic';

export default async function PendingSamples() {
  const user = await requirePagePermission('specView');
  const params = await getParams();
  const batches = await prisma.batch.findMany({
    where: { status: { in: ['检验中', '已退回', '待分配', '复检中'] } },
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
      <div className="flex items-center justify-between flex-wrap gap-2">
        <PageTitle title="待检样品" sub="已取样、等待或正在检测的批次" />
        {can(user.role, 'sample') && (
          <Link href="/samples/new" className="btn btn-pri mb-3">＋ 登记新样品</Link>
        )}
      </div>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-3.5">
        <Kpi label="待检批次" value={batches.length} sub="个" tone="warn" />
        <Kpi label="留样标准量" value="300 g" sub="每批次" tone="mute" />
        <Kpi label="并行关键路径" value={`${computeTat(params, Object.fromEntries(params.map((p) => [p.code, true]))).parallelH} h`}
             sub="全项检测（瓶颈：加热减量）" tone="mute" />
        <Kpi label="检验项目" value={`${params.length}`} sub="基本项 9 + 选择项 4" tone="mute" />
      </div>
      <Hint>检验流程：<b>取样 → 留样 →（留样室 / 待检样）→ 检测</b>。检验项目按客户要求勾选后进行检测。</Hint>
      <Card title={`待检样品列表（${batches.length}）`}
            right={can(user.role, 'sample')
              ? <Link href="/samples/new" className="btn btn-sm btn-pri">＋ 登记新样品</Link>
              : null} noPad>
        <TableTools tableId="tb-pending" filename="待检样品" />
        <BatchTable tableId="tb-pending" rows={batches} evals={evals} planCounts={planCounts}
          columns={['sample', 'target', 'planCount', 'status', 'prodDate', 'workshop', 'shift', 'qty']}
          actions={(b) => <Link href={`/tests/entry/${b.code}`} className="btn btn-sm btn-pri">录入结果</Link>} />
        {!batches.length && can(user.role, 'sample') && (
          <div className="bd text-center">
            <div className="text-ink-3 text-[12.5px] mb-2">当前没有待检样品</div>
            <Link href="/samples/new" className="btn btn-pri">＋ 登记新样品</Link>
          </div>
        )}
      </Card>
    </>
  );
}
