import Link from 'next/link';
import { prisma } from '@/lib/db';
import { requirePagePermission } from '@/lib/auth';
import { getParams } from '@/lib/queries';
import { formatValue } from '@/lib/engine';
import { Card, PageTitle, Tag, Hint, fmtDate } from '@/components/ui';

export const dynamic = 'force-dynamic';

export default async function RetestPage() {
  await requirePagePermission('specView');
  const params = await getParams();
  const inProgress = await prisma.batch.findMany({ where: { status: '复检中' }, include: { samples: true } });
  const rounds = await prisma.testResult.findMany({
    where: { round: { gt: 1 } }, orderBy: { createdAt: 'desc' },
    include: { batch: true, analyst: true },
  });
  const firsts = await prisma.testResult.findMany({ where: { round: 1 } });

  return (
    <>
      <PageTitle title="复检任务" sub="复检结果作为新一轮记录，不覆盖首检原始值" />
      {inProgress.length ? (
        <Card title={`复检中的批次（${inProgress.length}）`} noPad>
          <table className="tb">
            <thead><tr><th>批号</th><th>目标等级</th><th>生产日期</th><th>状态</th><th>操作</th></tr></thead>
            <tbody>
              {inProgress.map((b) => (
                <tr key={b.id}>
                  <td className="font-mono">{b.code}</td>
                  <td><Tag tone="info">{b.targetGrade}</Tag></td>
                  <td className="font-mono">{fmtDate(b.prodDate)}</td>
                  <td><Tag tone="warn">{b.status}</Tag></td>
                  <td><Link href={`/batches/${b.code}`} className="btn btn-sm btn-pri">处理</Link></td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      ) : <Hint>当前没有进行中的复检任务。</Hint>}

      <Card title={`历史复检 / 更正记录（${rounds.length}）`}
            right={<span className="text-ink-3 text-[11.5px] font-normal">首检原始值均完整保留</span>} noPad>
        <div className="tbwrap">
          <table className="tb">
            <thead><tr>
              <th>批号</th><th>检验项目</th><th className="num">首检值（保留）</th><th className="num">本轮值</th>
              <th className="num">轮次</th><th>类型</th><th>报告值</th><th>检验人</th><th>日期</th><th>关联 OOS</th><th>说明</th>
            </tr></thead>
            <tbody>
              {rounds.map((r) => {
                const p = params.find((x) => x.code === r.paramCode);
                const first = firsts.find((f) => f.batchId === r.batchId && f.paramCode === r.paramCode);
                if (!p) return null;
                return (
                  <tr key={r.id}>
                    <td className="font-mono">{r.batch.code}</td>
                    <td>{p.name}</td>
                    <td className="num text-bad"><b>{first ? formatValue(p, first.textValue ?? first.rawValue) : '—'}</b></td>
                    <td className="num text-ok"><b>{formatValue(p, r.textValue ?? r.rawValue)}</b></td>
                    <td className="num">{r.round}</td>
                    <td><Tag tone="warn">{r.resultType}</Tag></td>
                    <td><Tag tone={r.isReportable ? 'ok' : 'mute'}>{r.isReportable ? '是' : '保留'}</Tag></td>
                    <td>{r.analyst.name}</td>
                    <td className="font-mono">{fmtDate(r.testedAt)}</td>
                    <td className="font-mono text-[11px]">{r.oosNo ?? '—'}</td>
                    <td className="text-[11.5px]">{r.note ?? '—'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>
    </>
  );
}
