import Link from 'next/link';
import { requirePermission } from '@/lib/auth';
import { getParams, getSeries, getCurrentSpecVersion, getSpecIndex } from '@/lib/queries';
import { imr, nelson, getSpec } from '@/lib/engine';
import { GRADES, SHIFTS } from '@/lib/constants';
import { Card, PageTitle, Tag, Hint, Empty } from '@/components/ui';
import { LineChart, Legend } from '@/components/charts';
import { FilterBar } from '@/components/actions-ui';

export const dynamic = 'force-dynamic';

export default async function SPCPage({ searchParams }: {
  searchParams: { param?: string; grade?: string; shift?: string; workshop?: string; from?: string; to?: string };
}) {
  await requirePermission('spc');
  const params = await getParams();
  const numeric = params.filter((p) => p.direction !== 'text' && p.inTrend);
  const p = numeric.find((x) => x.code === (searchParams.param ?? 'CA')) ?? numeric[0];
  const grade = searchParams.grade ?? '优级品';

  const specVersion = await getCurrentSpecVersion();
  const specIndex = await getSpecIndex(specVersion.id);
  const spec = getSpec(specIndex, grade, p.code);

  const series = await getSeries(p.code, {
    grade, shift: searchParams.shift, workshop: searchParams.workshop,
    from: searchParams.from, to: searchParams.to,
  });
  const arr = series.map((s) => s.value);
  const c = imr(arr);
  const flags = c ? nelson(arr, c, [1, 2, 3, 4, 5, 6, 7, 8]) : [];

  return (
    <>
      <PageTitle title="成品 SPC 控制图" sub="I-MR 单值移动极差图 · Nelson 判异准则" />
      <Card noPad>
        <FilterBar fields={[
          { name: 'param', label: '检验项目', type: 'select', options: numeric.map((x) => x.code), value: p.code },
          { name: 'grade', label: '规格等级', type: 'select', options: [...GRADES], value: grade },
          { name: 'shift', label: '班次', type: 'select', options: ['全部', ...SHIFTS], value: searchParams.shift ?? '全部' },
          { name: 'workshop', label: '车间', type: 'select', options: ['全部', '一车间', '二车间'], value: searchParams.workshop ?? '全部' },
          { name: 'from', label: '起始日期', type: 'date', value: searchParams.from ?? '' },
          { name: 'to', label: '结束日期', type: 'date', value: searchParams.to ?? '' },
        ]} />
        <div className="bd text-[11.5px] text-ink-3">
          项目代码对照：{numeric.map((x) => `${x.code}=${x.name}`).join(' ｜ ')}
        </div>
      </Card>

      {!c ? <Empty>数据不足，至少需 2 个批次</Empty> : (
        <>
          <Card title={`I 图（单值控制图）— ${p.name}`}>
            <Legend items={[
              { color: '#2f7d4f', text: '中心线 CL' },
              { color: '#b3261e', text: '控制限 UCL / LCL（CL ± 2.66×MR̄）' },
              { color: '#5b3ca8', text: '规格限（非控制限）' },
              { text: <span className="text-bad">○ 判异点</span> },
            ]} />
            <LineChart height={330} digits={p.showDigits + 1} rightPad={130}
              refLines={[
                { y: c.CL, color: '#2f7d4f', label: `CL ${c.CL.toFixed(p.showDigits + 1)}`, dash: '0' },
                { y: c.UCL, color: '#b3261e', label: `UCL ${c.UCL.toFixed(p.showDigits + 1)}` },
                { y: c.LCL, color: '#b3261e', label: `LCL ${c.LCL.toFixed(p.showDigits + 1)}` },
                { y: c.CL + c.sigma, color: '#c9d3de', label: '+1σ', dash: '2,4' },
                { y: c.CL - c.sigma, color: '#c9d3de', label: '-1σ', dash: '2,4' },
                { y: c.CL + 2 * c.sigma, color: '#dcc9a0', label: '+2σ', dash: '2,4' },
                { y: c.CL - 2 * c.sigma, color: '#dcc9a0', label: '-2σ', dash: '2,4' },
                ...(spec?.limitHigh != null ? [{ y: spec.limitHigh, color: '#5b3ca8', label: `USL ${spec.limitHigh}`, dash: '8,3' }] : []),
                ...(spec?.limitLow != null ? [{ y: spec.limitLow, color: '#5b3ca8', label: `LSL ${spec.limitLow}`, dash: '8,3' }] : []),
              ]}
              data={series.map((s, i) => {
                const f = flags.find((x) => x.index === i);
                return {
                  x: s.batchCode.slice(-4), x2: s.prodDate.toISOString().slice(5, 10), y: s.value,
                  flagged: !!f, color: f ? '#b3261e' : '#1f5fa8',
                  tip: `${s.batchCode}\n${s.prodDate.toISOString().slice(0, 10)} ${s.shift}班\n值 ${s.value}${p.unit}\n`
                     + `CL ${c.CL.toFixed(3)}  σ ${c.sigma.toFixed(4)}` + (f ? `\n⚠ ${f.text}` : ''),
                };
              })} />
          </Card>

          <Card title="MR 图（移动极差）">
            <LineChart height={210} digits={p.showDigits + 1} rightPad={120} color="#4a5768"
              refLines={[
                { y: c.mrCL, color: '#2f7d4f', label: `MR̄ ${c.mrCL.toFixed(3)}`, dash: '0' },
                { y: c.mrUCL, color: '#b3261e', label: `UCL ${c.mrUCL.toFixed(3)}` },
              ]}
              data={c.mr.map((v, i) => ({
                x: series[i + 1].batchCode.slice(-4), y: v,
                color: v > c.mrUCL ? '#b3261e' : '#4a5768',
                tip: `MR ${v.toFixed(4)}\nUCL ${c.mrUCL.toFixed(4)}`,
              }))} />
          </Card>

          <Card title="判异分析（Nelson 准则）"
                right={<span className="text-ink-3 text-[11.5px] font-normal">已启用规则 1–8（可在系统设置中调整）</span>}>
            {!flags.length ? (
              <Hint tone="ok">✓ 未检出判异信号，过程处于统计受控状态。</Hint>
            ) : (
              <>
                <Hint tone="warn">
                  共检出 <b>{flags.length}</b> 个判异信号。最新信号：<b>{flags[flags.length - 1].text}</b>
                  （批号 {series[flags[flags.length - 1].index].batchCode}）
                </Hint>
                <div className="tbwrap">
                  <table className="tb">
                    <thead><tr><th>序号</th><th>批号</th><th>日期</th><th className="num">检测值</th>
                      <th>触发规则</th><th>说明</th><th>是否超规格</th></tr></thead>
                    <tbody>
                      {flags.map((f, k) => {
                        const s = series[f.index];
                        return (
                          <tr key={`${f.index}-${f.rule}`}>
                            <td className="num">{k + 1}</td>
                            <td className="font-mono">
                              <Link href={`/batches/${s.batchCode}`} className="text-pri hover:underline">{s.batchCode}</Link>
                            </td>
                            <td className="font-mono">{s.prodDate.toISOString().slice(0, 10)}</td>
                            <td className="num">{s.value.toFixed(p.showDigits)}</td>
                            <td><Tag tone="warn">规则 {f.rule}</Tag></td>
                            <td className="text-[11.5px]">{f.text}</td>
                            <td>{s.verdict === '超标' ? <Tag tone="bad">已超规格</Tag> : <Tag tone="info">未超规格</Tag>}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                <Hint>
                  <b>系统提示：</b>
                  {flags.some((f) => f.rule === 3) && <>检测值虽未全部超出规格，但过程存在<b>连续上升 / 下降趋势</b>，提示工艺参数发生系统性漂移，建议核查原料批次与工序控制。<br /></>}
                  {flags.some((f) => f.rule === 2) && <>存在<b>连续 9 点位于中心线同一侧</b>，提示过程均值发生偏移。<br /></>}
                  {flags.some((f) => f.rule === 1) && <>存在<b>单点超出 ±3σ</b>，建议核查该批次原始记录与仪器状态。<br /></>}
                  控制限由过程自身数据算出，与规格限无关；<b>点在控制限内不代表合格，超出控制限也不等于超规格</b>，两者须分别判读。
                </Hint>
              </>
            )}
          </Card>
        </>
      )}
    </>
  );
}
