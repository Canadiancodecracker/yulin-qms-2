import Link from 'next/link';
import { prisma } from '@/lib/db';
import { requirePagePermission } from '@/lib/auth';
import { getParams, evaluateBatches } from '@/lib/queries';
import { can } from '@/lib/constants';
import { Card, Kpi, PageTitle, Hint } from '@/components/ui';
import { BatchTable } from '@/components/BatchTable';
import { TableTools } from '@/components/actions-ui';

export async function ReleaseList({ kind }: { kind: 'pending' | 'done' | 'failed' }) {
  const user = await requirePagePermission('specView');
  const params = await getParams();
  const where = kind === 'pending' ? { status: '待放行' }
    : kind === 'done' ? { status: '已放行' }
    : { status: { in: ['不合格', 'OOS'] } };
  const batches = await prisma.batch.findMany({
    where, orderBy: { prodDate: 'desc' },
    include: { submittedBy: true, reviewedBy: true, releasedBy: true, samples: true },
  });
  const evals = await evaluateBatches(batches, params);

  const all = await prisma.batch.findMany({ select: { id: true, status: true, targetGrade: true, specVersionId: true } });
  const allEvals = await evaluateBatches(all, params);
  const downgrade = all.filter((b) => allEvals[b.id]?.verdict === '降级建议').length;

  const title = { pending: '待放行', done: '已放行', failed: '不合格批次' }[kind];

  return (
    <>
      <PageTitle title={`批次放行 · ${title}`} />
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-3.5">
        <Kpi label="待放行" value={all.filter((b) => b.status === '待放行').length} sub="需经理决定" tone="warn" />
        <Kpi label="已放行" value={all.filter((b) => b.status === '已放行').length} sub="批次" tone="ok" />
        <Kpi label="降级建议" value={downgrade} sub="需降级审批（非 OOS）" tone="warn" />
        <Kpi label="OOS / 不合格" value={all.filter((b) => ['OOS', '不合格'].includes(b.status)).length} sub="批次" tone="bad" />
      </div>
      {kind === 'pending' && !can(user.role, 'release') && (
        <Hint tone="warn">仅 QC&amp;QA 经理拥有最终放行权限。您的角色「{user.role}」为只读视图。</Hint>
      )}
      <Hint>放行人 ≠ 审核人：若批次由您本人审核，「放行」按钮将被禁用。</Hint>
      <Card title={`${title}（${batches.length}）`} noPad>
        <TableTools tableId="tb-rel" filename={title} />
        <BatchTable tableId="tb-rel" rows={batches} evals={evals}
          columns={['target', 'system', 'verdict', 'status', 'analyst', 'reviewer', 'releaser', 'prodDate', 'qty']}
          actions={(b) => (
            <Link href={`/batches/${b.code}?tab=grade`}
                  className={`btn btn-sm ${b.status === '待放行' && can(user.role, 'release') ? 'btn-ok' : ''}`}>
              {b.status === '待放行' && can(user.role, 'release') ? '放行处理' : '查看'}
            </Link>
          )} />
      </Card>
    </>
  );
}
