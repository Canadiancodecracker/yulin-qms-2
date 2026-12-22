import Link from 'next/link';
import { prisma } from '@/lib/db';
import { requirePagePermission } from '@/lib/auth';
import { getParams, evaluateBatches } from '@/lib/queries';
import { can } from '@/lib/constants';
import { Card, Kpi, PageTitle, Hint } from '@/components/ui';
import { BatchTable } from '@/components/BatchTable';
import { TableTools } from '@/components/actions-ui';

export async function ReviewList({ kind }: { kind: 'pending' | 'done' }) {
  const user = await requirePagePermission('specView');
  const params = await getParams();
  const where = kind === 'pending' ? { status: '待审核' } : { reviewedAt: { not: null } };
  const batches = await prisma.batch.findMany({
    where, orderBy: { submittedAt: 'desc' },
    include: { submittedBy: true, reviewedBy: true, releasedBy: true, samples: true },
  });
  const evals = await evaluateBatches(batches, params);

  const [pendingN, todayN, rejectN] = await Promise.all([
    prisma.batch.count({ where: { status: '待审核' } }),
    prisma.batch.count({ where: { reviewedAt: { gte: new Date(new Date().toISOString().slice(0, 10)) } } }),
    prisma.workflowEvent.count({ where: { action: '退回修改' } }),
  ]);
  const abnormal = batches.filter((b) => evals[b.id]?.verdict !== '合格' && evals[b.id]?.verdict !== '待检').length;

  return (
    <>
      <PageTitle title={`审核中心 · ${kind === 'pending' ? '待审核' : '已审核'}`} />
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-3.5">
        <Kpi label="待审核" value={pendingN} sub="个批次" tone="warn" />
        <Kpi label="今日已审核" value={todayN} sub="个批次" tone="ok" />
        <Kpi label="累计退回" value={rejectN} sub="次" />
        <Kpi label="异常批次" value={abnormal} sub="降级建议 + OOS" tone="bad" />
      </div>
      {!can(user.role, 'review') && (
        <Hint tone="warn">您的角色「{user.role}」没有审核权限，以下为只读视图。</Hint>
      )}
      <Hint>
        <b>强制规则：</b>审核人 ≠ 录入人。若批次由您本人录入，「审核」按钮将被禁用，须由 QC&amp;QA 经理审核。
      </Hint>
      <Card title={`${kind === 'pending' ? '待审核' : '已审核'}列表（${batches.length}）`} noPad>
        <TableTools tableId="tb-review" filename="审核列表" />
        <BatchTable tableId="tb-review" rows={batches} evals={evals}
          columns={['sample', 'target', 'system', 'verdict', 'analyst', 'submittedAt', 'blocker', 'status']}
          actions={(b) => (
            <Link href={`/batches/${b.code}?tab=grade`}
                  className={`btn btn-sm ${b.status === '待审核' && can(user.role, 'review') ? 'btn-pri' : ''}`}>
              {b.status === '待审核' && can(user.role, 'review') ? '审核' : '查看'}
            </Link>
          )} />
      </Card>
    </>
  );
}
