import Link from 'next/link';
import { prisma } from '@/lib/db';
import { requirePagePermission } from '@/lib/auth';
import { getParams, evaluateBatches, getPlansBulk } from '@/lib/queries';
import { computeTat } from '@/lib/engine';
import { Card, Kpi, PageTitle, Tag, Hint } from '@/components/ui';
import { can } from '@/lib/constants';

export async function TaskList({ mine }: { mine: boolean }) {
  const user = await requirePagePermission('specView');
  const params = await getParams();

  const batches = await prisma.batch.findMany({
    where: { status: { in: ['检验中', '已退回', '复检中'] } },
    orderBy: { prodDate: 'desc' },
    include: { submittedBy: true, samples: true },
  });
  const plans = await getPlansBulk(batches.map((b) => b.id));
  const todayStr = new Date().toISOString().slice(0, 10);
  const submittedToday = await prisma.batch.count({
    where: { submittedAt: { gte: new Date(`${todayStr}T00:00:00`) } },
  });

  return (
    <>
      <div className="flex items-center justify-between flex-wrap gap-2">
        <PageTitle title={mine ? '我的检验任务' : '全部检验任务'}
          sub={mine ? `化验员：${user.name}` : '实验室全部待检任务'} />
        {can(user.role, 'sample') && (
          <Link href="/samples/new" className="btn btn-pri mb-3">＋ 登记新样品</Link>
        )}
      </div>
      <div className="grid grid-cols-2 lg:grid-cols-3 gap-3 mb-3.5">
        <Kpi label="待检任务" value={batches.length} sub="个批次" tone="warn" />
        <Kpi label="今日已提交" value={submittedToday} sub="个批次" tone="ok" />
        <Kpi label="全项并行周期"
             value={`${computeTat(params, Object.fromEntries(params.map((p) => [p.code, true]))).parallelH} h`}
             sub="关键路径：加热减量" tone="mute" />
      </div>

      {!batches.length && (
        <Hint>
          当前没有待检任务。
          {can(user.role, 'sample') && <> 可点击右上角「＋ 登记新样品」创建新批次。</>}
        </Hint>
      )}

      <Card title="检验任务列表" noPad>
        <div className="tbwrap">
          <table className="tb">
            <thead><tr>
              <th>批号</th><th>样品编号</th><th>目标等级</th><th className="num">检验项</th>
              <th className="num">预计完成</th><th>瓶颈项</th><th>生产日期</th><th>班次</th><th>状态</th><th>操作</th>
            </tr></thead>
            <tbody>
              {batches.map((b) => {
                const tat = computeTat(params, plans[b.id] ?? {});
                const sample = b.samples.find((s) => s.type === '待检样');
                return (
                  <tr key={b.id}>
                    <td className="font-mono">
                      <Link href={`/batches/${b.code}`} className="text-pri hover:underline">{b.code}</Link>
                    </td>
                    <td className="font-mono">{sample?.code ?? '—'}</td>
                    <td><Tag tone="info">{b.targetGrade}</Tag></td>
                    <td className="num">{tat.items.length}/{params.length}</td>
                    <td className="num">{tat.parallelH} h</td>
                    <td>{tat.bottleneck?.name ?? '—'}</td>
                    <td className="font-mono">{b.prodDate.toISOString().slice(0, 10)}</td>
                    <td>{b.shift}班 · {b.team}</td>
                    <td><Tag tone={b.status === '已退回' ? 'bad' : 'info'}>{b.status}</Tag></td>
                    <td className="whitespace-nowrap">
                      <Link href={`/tests/entry/${b.code}`} className="btn btn-sm btn-pri">录入结果</Link>{' '}
                      <Link href={`/batches/${b.code}`} className="btn btn-sm">详情</Link>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>

      <Card title="检验项目标准时长与方法" noPad>
        <div className="overflow-auto">
          <table className="tb">
            <thead><tr>
              <th>序</th><th>检验项目</th><th>英文名称</th><th>检测方法</th><th>仪器编号</th>
              <th className="num">标准时长</th><th>类别</th><th>判定方向</th><th className="num">修约位数</th>
            </tr></thead>
            <tbody>
              {params.map((p) => (
                <tr key={p.code}>
                  <td className="font-mono">{p.no}</td>
                  <td><b>{p.name}</b></td>
                  <td className="text-[11.5px] text-ink-3">{p.nameEn}</td>
                  <td>{p.method}</td>
                  <td className="font-mono">{p.instrument}</td>
                  <td className="num">{p.durationH} h</td>
                  <td><Tag tone={p.isBase ? 'info' : 'mute'}>{p.isBase ? '基本项' : '选择项'}</Tag></td>
                  <td>{({ ge: '≥ 下限型', le: '≤ 上限型', range: '区间型', text: '定性' } as const)[p.direction]}</td>
                  <td className="num">{p.direction === 'text' ? '—' : p.roundDigits}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </>
  );
}
