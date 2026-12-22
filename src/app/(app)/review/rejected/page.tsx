import Link from 'next/link';
import { prisma } from '@/lib/db';
import { requirePagePermission } from '@/lib/auth';
import { Card, PageTitle, Empty, fmtDateTime } from '@/components/ui';

export const dynamic = 'force-dynamic';

export default async function Rejected() {
  await requirePagePermission('specView');
  const events = await prisma.workflowEvent.findMany({
    where: { action: { in: ['退回修改', '拒绝放行'] } },
    orderBy: { createdAt: 'desc' },
    include: { actor: true, batch: true },
  });

  return (
    <>
      <PageTitle title="退回记录" sub="退回与拒绝放行的完整记录（不可删除）" />
      <Card title={`退回 / 拒绝记录（${events.length}）`} noPad>
        {events.length ? (
          <table className="tb">
            <thead><tr><th>时间</th><th>操作</th><th>处理人</th><th>角色</th><th>批号</th><th>状态变化</th><th>原因</th></tr></thead>
            <tbody>
              {events.map((e) => (
                <tr key={e.id}>
                  <td className="font-mono">{fmtDateTime(e.createdAt)}</td>
                  <td><b>{e.action}</b></td>
                  <td>{e.actor.name}</td><td>{e.actor.role}</td>
                  <td className="font-mono">
                    <Link href={`/batches/${e.batch.code}`} className="text-pri hover:underline">{e.batch.code}</Link>
                  </td>
                  <td className="font-mono">{e.fromStatus} → {e.toStatus}</td>
                  <td>{e.reason ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : <Empty>暂无退回记录</Empty>}
      </Card>
    </>
  );
}
