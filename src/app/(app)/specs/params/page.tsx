import { requirePermission } from '@/lib/auth';
import { getParams } from '@/lib/queries';
import { computeTat } from '@/lib/engine';
import { Card, PageTitle, Tag, Hint } from '@/components/ui';
import { BarChart } from '@/components/charts';
import { TableTools } from '@/components/actions-ui';

export const dynamic = 'force-dynamic';

export default async function ParamsPage() {
  await requirePermission('specView');
  const params = await getParams();
  const all = Object.fromEntries(params.map((p) => [p.code, true]));
  const tat = computeTat(params, all);

  return (
    <>
      <PageTitle title="检验项目与检测方法" sub="13 个项目：基本项 1–9 / 选择项 10–13" />
      <Hint>
        检验项目为独立主数据，可增删改；系统<b>不把规格写死在代码中</b>。
        基本项默认必检，选择项在样品登记时按客户要求勾选。
      </Hint>
      <Card title={`检验项目主数据（${params.length} 项）`} noPad>
        <TableTools tableId="tb-param" filename="检验项目主数据" />
        <div className="overflow-auto">
          <table className="tb" id="tb-param">
            <thead><tr>
              <th>序</th><th>项目名称</th><th>英文名称</th><th>代码</th><th>单位</th><th>数据类型</th><th>判定方向</th>
              <th>检测方法</th><th>检测仪器</th><th className="num">标准时长</th><th className="num">修约位数</th>
              <th className="num">显示位数</th><th>类别</th><th>必检</th><th>COA</th><th>趋势</th>
            </tr></thead>
            <tbody>
              {params.map((p) => (
                <tr key={p.code}>
                  <td className="font-mono">{p.no}</td>
                  <td><b>{p.name}</b></td>
                  <td className="text-[11.5px] text-ink-3">{p.nameEn}</td>
                  <td className="font-mono">{p.code}</td>
                  <td>{p.unit || '—'}</td>
                  <td>{p.direction === 'text' ? '文本 / 枚举' : '数值'}</td>
                  <td>{({ ge: '≥ 下限型', le: '≤ 上限型', range: '区间型', text: '定性' } as const)[p.direction]}</td>
                  <td>{p.method}</td>
                  <td className="font-mono">{p.instrument}</td>
                  <td className="num">{p.durationH} h</td>
                  <td className="num">{p.direction === 'text' ? '—' : p.roundDigits}</td>
                  <td className="num">{p.direction === 'text' ? '—' : p.showDigits}</td>
                  <td><Tag tone={p.isBase ? 'info' : 'mute'}>{p.isBase ? '基本项' : '选择项'}</Tag></td>
                  <td><Tag tone={p.isMust ? 'ok' : 'mute'}>{p.isMust ? '必检' : '可选'}</Tag></td>
                  <td>{p.showOnCoa ? '✓' : '—'}</td>
                  <td>{p.inTrend ? '✓' : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Card title="标准检测时间与排产">
        <BarChart height={250} digits={2}
          data={[...params].sort((a, b) => b.durationH - a.durationH).map((p) => ({
            x: p.name.slice(0, 4), y: p.durationH, label: `${p.durationH}h`,
            color: p.durationH >= 3 ? '#b3261e' : p.durationH >= 1 ? '#a76a00' : '#1f5fa8',
            tip: `${p.name}\n${p.durationH} h\n${p.method}`,
          }))} />
        <Hint>
          全项并行检测的<b>关键路径 = {tat.bottleneck?.name} {tat.parallelH} h</b>（串行合计 {tat.serialH} h）。
          系统据此计算每批预计完成时间与放行周期 KPI；实际耗时超标准 1.5 倍时向主任预警。
        </Hint>
        <Hint tone="warn">
          上述标准时长与检测方法名称依据贵司手绘检验流程与行业通用做法整理，
          <b>请按贵司 SOP 逐项校正</b>（方法名称建议填写正式方法编号）。修改后自动生效于排产与录入界面。
        </Hint>
      </Card>
    </>
  );
}
