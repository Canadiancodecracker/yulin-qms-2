import Link from 'next/link';
import { requirePermission } from '@/lib/auth';
import { rawOverview } from '@/lib/raw';
import { rawSpecText, type RawParamRow } from '@/lib/raw-judge';
import { Card, PageTitle, Kpi, Hint, Empty } from '@/components/ui';
import { ParamIcon, VerdictBadge, Icon, TrafficCard, C } from '@/components/icons';
import { BarChart, Legend } from '@/components/charts';
import { FilterBar } from '@/components/actions-ui';

export const dynamic = 'force-dynamic';

export default async function RawAnalysisPage({
  searchParams,
}: { searchParams: { from?: string; to?: string } }) {
  await requirePermission('trend');
  const rows = await rawOverview(searchParams.from, searchParams.to);

  const totalLots = rows.reduce((a, r) => a + r.total, 0);
  const totalOk = rows.reduce((a, r) => a + r.ok, 0);
  const totalBad = rows.reduce((a, r) => a + r.bad, 0);
  const totalConc = rows.reduce((a, r) => a + r.concession, 0);
  const passRate = totalLots ? ((totalOk / totalLots) * 100).toFixed(1) : '—';

  return (
    <>
      <PageTitle
        title="原料质量总览"
        sub="石灰氮 / 二氧化碳气体 —— 只统计已审核完成的记录"
      />

      <Hint>
        原料在生产链条的最上游。<b>料的波动会一路传到成品</b> ——
        石灰氮有效氮偏低会拉低双氰胺收率，游离电石偏高会让水解工序剧烈放热，
        CO₂ 纯度不足会影响中和反应。所以这几条曲线值得天天看一眼。
      </Hint>

      <Card noPad>
        <FilterBar fields={[
          { name: 'from', label: '起始日期', type: 'date', value: searchParams.from ?? '' },
          { name: 'to', label: '结束日期', type: 'date', value: searchParams.to ?? '' },
        ]} />
      </Card>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-3.5">
        <Kpi label="已审核批次" value={totalLots} sub="条记录" />
        <Kpi label="一次合格率" value={<>{passRate}<small className="text-[12px] text-ink-3 ml-0.5">%</small></>}
             tone="ok" sub="检测合格占比" />
        <Kpi label="不合格" value={totalBad} tone={totalBad ? 'bad' : 'pri'} sub="含让步使用" />
        <Kpi label="让步使用" value={totalConc} tone={totalConc ? 'warn' : 'pri'} sub="超标但批准投用" />
      </div>

      {rows.map((r) => (
        <Card
          key={r.material.id}
          title={
            <span className="inline-flex items-center gap-2">
              <ParamIcon shape={r.material.code === 'CO2' ? 'gas' : 'carbide'} size={22} />
              {r.material.name}
              <span className="text-ink-3 font-normal text-[12px]">
                （{r.total} 条已审核记录 · 按{r.material.lotBy}）
              </span>
            </span>
          }
          right={
            <Link href={`/raw/analysis/trend?m=${r.material.code}`} className="text-pri text-[12px]">
              看趋势 ›
            </Link>
          }
        >
          {!r.total ? <Empty>这段时间没有已审核的记录</Empty> : (
            <>
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-3.5">
                <TrafficCard label="合格" count={r.ok} verdict="合格" />
                <TrafficCard label="不合格" count={r.bad} verdict="不合格" />
                <TrafficCard label="让步使用" count={r.concession} verdict="让步使用" sub="超标但批准投用" />
                <TrafficCard label="退库 / 报废" count={r.scrapped} verdict="退库处理" sub="没有投产" />
              </div>

              <div className="tbwrap">
                <table className="tb">
                  <thead><tr>
                    <th>检验项目</th><th>标准</th><th className="num">样本数</th>
                    <th className="num">平均值</th><th className="num">标准差</th>
                    <th className="num">最小</th><th className="num">最大</th>
                    <th className="num">超标</th><th className="num">预警</th><th className="num">合格率</th>
                  </tr></thead>
                  <tbody>
                    {r.byParam.map((s) => {
                      const d = s.param.showDigits;
                      const rate = s.passRate;
                      return (
                        <tr key={s.param.code}>
                          <td>
                            <span className="inline-flex items-center gap-2">
                              <ParamIcon code={s.param.code} size={22} />
                              <span>
                                <b>{s.param.name}</b>
                                {s.param.note && <div className="text-[11px] text-ink-3">{s.param.note}</div>}
                              </span>
                            </span>
                          </td>
                          <td className="font-mono">{rawSpecText(s.param as RawParamRow)}</td>
                          <td className="num font-mono">{s.n}</td>
                          <td className="num font-mono font-semibold">{s.mean === null ? '—' : s.mean.toFixed(d)}</td>
                          <td className="num font-mono">{s.sd === null ? '—' : s.sd.toFixed(d + 1)}</td>
                          <td className="num font-mono">{s.min === null ? '—' : s.min.toFixed(d)}</td>
                          <td className="num font-mono">{s.max === null ? '—' : s.max.toFixed(d)}</td>
                          <td className="num font-semibold" style={{ color: s.fails ? C.red : '#b9c0c9' }}>
                            {s.fails || '—'}
                          </td>
                          <td className="num font-semibold" style={{ color: s.warns ? C.yellow : '#b9c0c9' }}>
                            {s.warns || '—'}
                          </td>
                          <td className="num font-mono font-semibold"
                              style={{ color: rate === null ? undefined : rate >= 100 ? C.green : rate >= 90 ? C.yellow : C.red }}>
                            {rate === null ? '—' : `${rate.toFixed(1)}%`}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* 逐项合格率柱状图：不识字也看得出哪根矮 */}
              <div className="mt-3.5">
                <Legend items={[
                  { color: C.green, text: '合格率 100%' },
                  { color: C.yellow, text: '90–100%' },
                  { color: C.red, text: '低于 90%' },
                ]} />
                <BarChart height={190} digits={1}
                  data={r.byParam
                    .filter((s) => s.passRate !== null)
                    .map((s) => ({
                      x: s.param.name,
                      y: Number(s.passRate!.toFixed(1)),
                      color: s.passRate! >= 100 ? C.green : s.passRate! >= 90 ? C.yellow : C.red,
                      tip: `${s.param.name}\n样本 ${s.n} 个\n超标 ${s.fails} 次 · 预警 ${s.warns} 次`,
                    }))} />
              </div>
            </>
          )}
        </Card>
      ))}
    </>
  );
}
