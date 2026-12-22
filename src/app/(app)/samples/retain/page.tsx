import { prisma } from '@/lib/db';
import { requirePagePermission } from '@/lib/auth';
import { Card, Kpi, PageTitle, Tag, Hint, fmtDate } from '@/components/ui';
import { TableTools, ReasonButton } from '@/components/actions-ui';
import { retainCheckAction } from '@/app/actions';

export const dynamic = 'force-dynamic';

export default async function RetainPage() {
  await requirePagePermission('specView');
  const retains = await prisma.sample.findMany({
    where: { type: '留样' },
    orderBy: { sampledAt: 'desc' },
    include: { batch: true, sampler: true },
  });
  const soon = retains.filter((r) => r.retainExpireAt && r.retainExpireAt.getTime() - Date.now() < 90 * 86400000).length;

  return (
    <>
      <PageTitle title="留样管理" sub="留样室台账 · 到期提醒 · 复查记录" />
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-3.5">
        <Kpi label="留样总数" value={retains.length} sub="份 · 在库" />
        <Kpi label="90 天内到期" value={soon} sub="需安排处置" tone={soon ? 'warn' : 'mute'} />
        <Kpi label="标准留样量" value="300 g" sub="每批次" tone="mute" />
        <Kpi label="留存期限" value="24 个月" sub="自生产日期起" tone="mute" />
      </div>
      <Hint>留样到期后须走销毁审批流程；销毁记录进入审计追踪，不可删除。</Hint>
      <Card title="留样台账" noPad>
        <TableTools tableId="tb-retain" filename="留样台账" />
        <div className="tbwrap">
          <table className="tb" id="tb-retain">
            <thead><tr>
              <th>批号</th><th>留样编号</th><th>货位</th><th>留样量</th><th>留样日期</th>
              <th>到期日期</th><th>状态</th><th>留样人</th><th>最近复查</th><th>操作</th>
            </tr></thead>
            <tbody>
              {retains.map((r) => (
                <tr key={r.id}>
                  <td className="font-mono">{r.batch.code}</td>
                  <td className="font-mono">{r.code}</td>
                  <td>{r.retainPosition ?? '—'}</td>
                  <td className="num">{r.retainQty ?? '—'}</td>
                  <td className="font-mono">{fmtDate(r.sampledAt)}</td>
                  <td className="font-mono">{fmtDate(r.retainExpireAt)}</td>
                  <td><Tag tone={r.retainStatus === '已复查' ? 'info' : 'ok'}>{r.retainStatus ?? '在库'}</Tag></td>
                  <td>{r.sampler.name}</td>
                  <td className="font-mono text-[11.5px]">{r.lastCheckedAt ? fmtDate(r.lastCheckedAt) : '—'}</td>
                  <td>
                    <ReasonButton label="登记复查" title={`留样复查 — ${r.code}`}
                      hint="复查记录将写入审计追踪。" placeholder="例：外观正常，包装完好，无结块"
                      fields={<input type="hidden" name="sampleCode" value={r.code} />}
                      action={retainCheckAction} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </>
  );
}
