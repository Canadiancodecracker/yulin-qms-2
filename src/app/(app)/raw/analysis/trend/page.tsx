import { requirePermission } from '@/lib/auth';
import { getMaterials, getRawSeries } from '@/lib/raw';
import { rawSpecText, type RawParamRow } from '@/lib/raw-judge';
import { stats, movingAverage } from '@/lib/engine';
import { SHIFTS } from '@/lib/constants';
import { Card, PageTitle, Kpi, Empty, Hint, fmtDate } from '@/components/ui';
import { LineChart, Legend } from '@/components/charts';
import { FilterBar } from '@/components/actions-ui';
import { ParamIcon, VerdictBadge, C } from '@/components/icons';

export const dynamic = 'force-dynamic';

export default async function RawTrendPage({
  searchParams,
}: {
  searchParams: { m?: string; param?: string; shift?: string; workshop?: string; from?: string; to?: string };
}) {
  await requirePermission('trend');
  const materials = await getMaterials();
  const mat = materials.find((x) => x.code === searchParams.m) ?? materials[0];
  const s = await getRawSeries(mat.code, searchParams.param ?? mat.params[0].code, {
    shift: searchParams.shift, workshop: searchParams.workshop,
    from: searchParams.from, to: searchParams.to,
  });

  if (!s) return <Empty>找不到这个原料品种</Empty>;
  const { param: p, points } = s;
  const vals = points.map((x) => x.value);
  const st = stats(vals);
  const ma = movingAverage(vals, 5);
  const d = p.showDigits;

  const fails = points.filter((x) => x.verdict === '超标').length;
  const warns = points.filter((x) => x.verdict === '预警').length;

  /* 标准线与内控预警线 —— 图上一定要画出来，不然工人看不出「离红线还有多远」 */
  const refs = [
    ...(p.limitLow !== null
      ? [{ y: p.limitLow, color: C.red, label: `标准下限 ${p.limitLow.toFixed(d)}`, dash: '0' }] : []),
    ...(p.limitHigh !== null
      ? [{ y: p.limitHigh, color: C.red, label: `标准上限 ${p.limitHigh.toFixed(d)}`, dash: '0' }] : []),
    ...(p.warnLow !== null
      ? [{ y: p.warnLow, color: C.yellow, label: `内控预警 ${p.warnLow.toFixed(d)}`, dash: '6,4' }] : []),
    ...(p.warnHigh !== null
      ? [{ y: p.warnHigh, color: C.yellow, label: `内控预警 ${p.warnHigh.toFixed(d)}`, dash: '6,4' }] : []),
    ...(st ? [{ y: st.mean, color: C.green, label: `平均 ${st.mean.toFixed(d)}`, dash: '2,3' }] : []),
  ];

  return (
    <>
      <PageTitle title="原料趋势分析" sub="实测值 + 标准线 + 内控预警线 + 5 点移动平均" />

      <Card noPad>
        <FilterBar fields={[
          { name: 'm', label: '原料', type: 'select', options: materials.map((x) => x.code), value: mat.code },
          { name: 'param', label: '检验项目', type: 'select', options: mat.params.map((x) => x.code), value: p.code },
          ...(mat.lotBy === '班次'
            ? [{ name: 'shift', label: '班次', type: 'select' as const, options: ['全部', ...SHIFTS], value: searchParams.shift ?? '全部' }]
            : [{ name: 'workshop', label: '车间', type: 'select' as const, options: ['全部', '一车间 电石炉工段', '二车间 制气工段'], value: searchParams.workshop ?? '全部' }]),
          { name: 'from', label: '起始日期', type: 'date', value: searchParams.from ?? '' },
          { name: 'to', label: '结束日期', type: 'date', value: searchParams.to ?? '' },
        ]} />
        <div className="bd text-[11.5px] text-ink-3">
          原料代码对照：{materials.map((x) => `${x.code}=${x.name}`).join(' ｜ ')}
          项目代码对照：{mat.params.map((x) => `${x.code}=${x.name}`).join(' ｜ ')}
        </div>
      </Card>

      <div className="flex items-center gap-3 mb-3.5 px-4 py-3 bg-white border border-line rounded-[5px]">
        <ParamIcon code={p.code} size={38} />
        <div>
          <div className="text-[16px] font-semibold leading-tight">{mat.name} · {p.name}</div>
          <div className="text-[12px] text-ink-3 mt-0.5">
            标准 <b className="font-mono text-ink-2">{rawSpecText(p as RawParamRow)}</b>
            {p.note ? ` · ${p.note}` : ''} · {p.method}
          </div>
        </div>
      </div>

      {!st ? <Empty>这个条件下还没有已审核的数据</Empty> : (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3 mb-3.5">
            <Kpi label="样本数" value={st.n} sub="条已审核记录" />
            <Kpi label="平均值" value={st.mean.toFixed(d)} sub={p.unit} />
            <Kpi label="标准差" value={st.sd.toFixed(d + 1)} sub="波动大小" />
            <Kpi label="最小 / 最大" value={<span className="text-[17px]">{st.min.toFixed(d)} / {st.max.toFixed(d)}</span>} sub={p.unit} />
            <Kpi label="超标次数" value={fails} tone={fails ? 'bad' : 'ok'} sub="判定超出标准" />
            <Kpi label="预警次数" value={warns} tone={warns ? 'warn' : 'ok'} sub="进内控预警区" />
          </div>

          <Card title={`${p.name} 走势`}>
            <Legend items={[
              { color: C.blue, text: '实测值' },
              { color: C.red, text: '标准限（红线，越过即不合格）' },
              { color: C.yellow, text: '内控预警线（比标准严，提前提醒）' },
              { color: C.green, text: '本期平均' },
              { color: '#8a5a2b', text: '5 点移动平均（看长期漂移）' },
            ]} />
            <LineChart height={340} digits={d} rightPad={150} refLines={refs}
              data={points.map((x) => ({
                x: mat.lotBy === '班次' ? `${x.prodDate.toISOString().slice(5, 10)}${x.shift ?? ''}` : x.code.slice(-8),
                x2: mat.lotBy === '班次' ? undefined : x.prodDate.toISOString().slice(5, 10),
                y: x.value,
                color: x.verdict === '超标' ? C.red : x.verdict === '预警' ? C.yellow : C.blue,
                flagged: x.verdict === '超标',
                tip: `${x.code}\n${x.prodDate.toISOString().slice(0, 10)}${x.shift ? ` ${x.shift}班` : ''}\n`
                   + `实测 ${x.value.toFixed(d)}${p.unit} → 修约 ${x.rounded?.toFixed(d) ?? '—'}\n`
                   + `判定 ${x.verdict}${x.disposition ? ` · ${x.disposition}` : ''}\n化验 ${x.analyst}`,
              }))} />
          </Card>

          {vals.length >= 5 && (
            <Card title="5 点移动平均（滤掉单批波动，看整体是不是在漂）">
              <LineChart height={230} digits={d + 1} rightPad={150} color="#8a5a2b"
                refLines={refs.filter((r) => r.color !== C.green)}
                data={ma.map((v, i) => ({
                  x: points[i].code.slice(-8), y: Number(v.toFixed(d + 2)),
                  tip: `截至 ${points[i].code}\n5 点均值 ${v.toFixed(d + 2)}${p.unit}`,
                }))} />
            </Card>
          )}

          <Card title={`明细（${points.length} 条）`} noPad>
            <div className="tbwrap">
              <table className="tb">
                <thead><tr>
                  <th>记录编号</th><th>批号 / 班次</th><th>日期</th>
                  {mat.lotBy === '批号' && <th>车间</th>}
                  <th className="num">实测值</th><th className="num">修约值</th>
                  <th>判定</th><th>整批结论</th><th>处置</th><th>化验员</th>
                </tr></thead>
                <tbody>
                  {[...points].reverse().map((x) => (
                    <tr key={x.code}>
                      <td className="font-mono">
                        <a href={`/raw/${x.code}`} className="text-pri hover:underline">{x.code}</a>
                      </td>
                      <td className="font-mono text-[12px]">{x.lotNo}{x.shift ? ` · ${x.shift}班` : ''}</td>
                      <td className="font-mono text-[12px]">{fmtDate(x.prodDate)}</td>
                      {mat.lotBy === '批号' && <td className="text-[11.5px]">{x.workshop ?? '—'}</td>}
                      <td className="num font-mono">{x.value.toFixed(d)}</td>
                      <td className="num font-mono font-semibold">{x.rounded?.toFixed(d) ?? '—'}</td>
                      <td><VerdictBadge verdict={x.verdict} size="sm" /></td>
                      <td><VerdictBadge verdict={x.status} size="sm" /></td>
                      <td>{x.disposition ? <VerdictBadge verdict={x.disposition} size="sm" /> : '—'}</td>
                      <td className="text-[11.5px] text-ink-3">{x.analyst}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </>
      )}

      <Hint tone="warn">
        <b>怎么看这张图：</b>
        点<span style={{ color: C.blue }}>蓝</span>就是正常；
        点<span style={{ color: C.yellow }}>黄</span>说明已经压到内控线，虽然还合格，但工艺该调了；
        点<span style={{ color: C.red }}>红</span>就是超标。
        比单点更要紧的是<b>棕色那条移动平均线</b> —— 它要是一路往红线方向爬，
        说明不是偶然波动，是工艺在系统性漂移，等它撞线就晚了。
      </Hint>
    </>
  );
}
