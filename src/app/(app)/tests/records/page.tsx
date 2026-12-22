import { prisma } from '@/lib/db';
import { requirePagePermission } from '@/lib/auth';
import { getParams } from '@/lib/queries';
import { formatValue } from '@/lib/engine';
import { Card, PageTitle, Tag, Hint, fmtDate } from '@/components/ui';
import { TableTools } from '@/components/actions-ui';

export const dynamic = 'force-dynamic';

export default async function Records() {
  await requirePagePermission('specView');
  const params = await getParams();
  const rows = await prisma.testResult.findMany({
    orderBy: [{ createdAt: 'desc' }], take: 500,
    include: { batch: true, analyst: true },
  });

  return (
    <>
      <PageTitle title="检验记录" sub="全部检测结果原始记录（含多轮次）" />
      <Hint tone="warn">
        <b>数据完整性：</b>检测结果<b>禁止物理删除</b>。复检与更正以新轮次追加保存，
        首检原始值永久保留；同一项目同一时刻只有一条记录标记为「报告值」。
      </Hint>
      <Card title={`检测结果记录（最近 ${rows.length} 条）`} noPad>
        <TableTools tableId="tb-rec" filename="检验记录" />
        <div className="tbwrap">
          <table className="tb" id="tb-rec">
            <thead><tr>
              <th>批号</th><th>检验项目</th><th className="num">结果</th><th>单位</th><th className="num">修约值</th>
              <th className="num">轮次</th><th>类型</th><th>报告值</th><th>判定</th>
              <th>化验员</th><th>检测日期</th><th>仪器</th><th>检测方法</th><th>关联 OOS</th><th>备注</th>
            </tr></thead>
            <tbody>
              {rows.map((r) => {
                const p = params.find((x) => x.code === r.paramCode);
                if (!p) return null;
                return (
                  <tr key={r.id} className={r.round > 1 ? 'bg-[#fffdf5]' : ''}>
                    <td className="font-mono">{r.batch.code}</td>
                    <td>{p.name}</td>
                    <td className="num"><b>{formatValue(p, r.textValue ?? r.rawValue)}</b></td>
                    <td>{p.unit || '—'}</td>
                    <td className="num">{r.roundedValue !== null ? r.roundedValue.toFixed(p.roundDigits) : '—'}</td>
                    <td className="num">{r.round}</td>
                    <td><Tag tone={r.round > 1 ? 'warn' : 'mute'}>{r.resultType}</Tag></td>
                    <td><Tag tone={r.isReportable ? 'ok' : 'mute'}>{r.isReportable ? '是' : '保留'}</Tag></td>
                    <td><Tag tone={r.verdict === '合格' ? 'ok' : r.verdict === '预警' ? 'warn' : r.verdict === '超标' ? 'bad' : 'mute'}>{r.verdict}</Tag></td>
                    <td>{r.analyst.name}</td>
                    <td className="font-mono">{fmtDate(r.testedAt)}</td>
                    <td className="font-mono text-[11px]">{r.instrument}</td>
                    <td className="text-[11px]">{r.method}</td>
                    <td className="font-mono text-[11px]">{r.oosNo ?? '—'}</td>
                    <td className="text-[11px]">{r.note ?? '—'}</td>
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
