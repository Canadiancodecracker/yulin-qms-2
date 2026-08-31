import Link from 'next/link';
import { requirePermission } from '@/lib/auth';
import { getParams, getSeries, getCurrentSpecVersion, getSpecIndex } from '@/lib/queries';
import { stats, capability, capabilityLevel, imr, nelson, movingAverage, getSpec, specText } from '@/lib/engine';
import { GRADES, SHIFTS } from '@/lib/constants';
import { Card, PageTitle, Tag, Hint, Empty, GradeTag } from '@/components/ui';
import { LineChart, Legend } from '@/components/charts';
import { FilterBar, TableTools } from '@/components/actions-ui';

export const dynamic = 'force-dynamic';

export default async function TrendPage({ searchParams }: {
  searchParams: { param?: string; grade?: string; shift?: string; workshop?: string; from?: string; to?: string };
}) {
  await requirePermission('trend');
  const params = await getParams();
  const numeric = params.filter((p) => p.direction !== 'text' && p.inTrend);
  const code = searchParams.param ?? 'CA';
  const grade = searchParams.grade ?? '优级品';
  const p = numeric.find((x) => x.code === code) ?? numeric[0];

  const specVersion = await getCurrentSpecVersion();
  const specIndex = await getSpecIndex(specVersion.id);
  const spec = getSpec(specIndex, grade, p.code);

  const series = await getSeries(p.code, {
    grade, shift: searchParams.shift, workshop: searchParams.workshop,
    from: searchParams.from, to: searchParams.to,
  });
  const arr = series.map((s) => s.value);
  const st = stats(arr);
  const cap = capability(p, spec, arr);
  const c = imr(arr);
  const flags = nelson(arr, c);

  const filterFields = [
    { name: 'param', label: '检验项目', type: 'select' as const, options: numeric.map((x) => x.code), value: p.code },
    { name: 'grade', label: '规格等级', type: 'select' as const, options: [...GRADES], value: grade },
    { name: 'shift', label: '班次', type: 'select' as const, options: ['全部', ...SHIFTS], value: searchParams.shift ?? '全部' },
    { name: 'workshop', label: '车间', type: 'select' as const, options: ['全部', '一车间', '二车间'], value: searchParams.workshop ?? '全部' },
    { name: 'from', label: '起始日期', type: 'date' as const, value: searchParams.from ?? '' },
    { name: 'to', label: '结束日期', type: 'date' as const, value: searchParams.to ?? '' },
  ];

  return (
    <>
      <PageTitle title="成品质量趋势分析" sub={`${p.name}${p.unit ? `（${p.unit}）` : ''} · 规格等级 ${grade}`} />

      <Card noPad>
        <FilterBar fields={filterFields} />
        <div className="bd">
          <div className="text-[11.5px] text-ink-3 mb-1">
            项目代码对照：{numeric.map((x) => `${x.code}=${x.name}`).join(' ｜ ')}
          </div>
          {!st ? <Empty>该筛选条件下无数据</Empty> : (
            <>
              <Legend items={[
                { color: '#1f5fa8', text: '检测值' },
                { color: '#9aa7b8', text: '5 点移动平均' },
                { color: '#b3261e', text: '规格限' },
                { color: '#a76a00', text: '内部预警线' },
                { color: '#2f7d4f', text: '均值' },
                { text: <span className="text-bad">○ 红圈 = SPC 判异点</span> },
              ]} />
              <LineChart height={330} digits={p.showDigits} movingAvg={movingAverage(arr, 5)}
                refLines={[
                  ...(spec?.limitLow != null ? [{ y: spec.limitLow, color: '#b3261e', label: `LSL ${spec.limitLow}` }] : []),
                  ...(spec?.limitHigh != null ? [{ y: spec.limitHigh, color: '#b3261e', label: `USL ${spec.limitHigh}` }] : []),
                  ...(spec?.warnLow != null ? [{ y: spec.warnLow, color: '#a76a00', label: `预警 ${spec.warnLow}` }] : []),
                  ...(spec?.warnHigh != null ? [{ y: spec.warnHigh, color: '#a76a00', label: `预警 ${spec.warnHigh}` }] : []),
                  { y: st.mean, color: '#2f7d4f', label: `均值 ${st.mean.toFixed(p.showDigits)}`, dash: '2,3' },
                ]}
                data={series.map((s, i) => {
                  const f = flags.find((x) => x.index === i);
                  return {
                    x: s.batchCode.slice(-4), x2: s.prodDate.toISOString().slice(5, 10), y: s.value,
                    flagged: !!f,
                    color: s.verdict === '超标' ? '#b3261e' : s.verdict === '预警' ? '#a76a00' : '#1f5fa8',
                    tip: `批号 ${s.batchCode}\n日期 ${s.prodDate.toISOString().slice(0, 10)} ${s.shift}班 ${s.workshop}\n`
                       + `${p.name} ${s.value}${p.unit}\n规格 ${specText(p, spec)}\n判定 ${s.verdict}\n化验员 ${s.analyst}`
                       + (f ? `\n⚠ ${f.text}` : ''),
                  };
                })} />
              <Hint>
                规格版本 <b>{specVersion.code} {specVersion.version}</b>（{specVersion.effectiveFrom.toISOString().slice(0, 10)} 起生效）
                全程未变更，故规格线为单一水平线。若期间发生版本切换，系统将在图上以竖线标注切换点并分段绘制规格线。
              </Hint>
            </>
          )}
        </div>
      </Card>

      {st && (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-3.5">
          <Card title={`描述性统计 — ${p.name}`}>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {([
                ['样本数 N', st.n], ['平均值', st.mean.toFixed(p.showDigits + 1)],
                ['最大值', st.max.toFixed(p.showDigits)], ['最小值', st.min.toFixed(p.showDigits)],
                ['极差', st.range.toFixed(p.showDigits)], ['标准差 SD', st.sd.toFixed(p.showDigits + 2)],
                ['方差', st.variance.toFixed(p.showDigits + 3)], ['中位数', st.median.toFixed(p.showDigits)],
                ['P25', st.p25.toFixed(p.showDigits)], ['P75', st.p75.toFixed(p.showDigits)],
                ['四分位距', (st.p75 - st.p25).toFixed(p.showDigits)], ['变异系数 CV', `${st.cv.toFixed(2)}%`],
              ] as [string, string | number][]).map(([k, v]) => (
                <div key={k} className="border border-line-2 rounded-[2px] px-2 py-1.5">
                  <div className="text-[10.5px] text-ink-3">{k}</div>
                  <div className="text-[15px] font-semibold font-mono">{v}</div>
                </div>
              ))}
            </div>
          </Card>

          <Card title={`过程能力 — 规格等级 ${grade}`}>
            {!cap ? (
              <Empty>该等级下此项目规格为「/」（不检测），无规格限，不计算过程能力</Empty>
            ) : (
              <>
                <table className="w-full text-[12px]">
                  <tbody>
                    {cap.Cp !== undefined && <Row k="Cp" v={cap.Cp.toFixed(3)} />}
                    {cap.CPU !== undefined && <Row k="CPU（上限侧）" v={cap.CPU.toFixed(3)} />}
                    {cap.CPL !== undefined && <Row k="CPL（下限侧）" v={cap.CPL.toFixed(3)} />}
                    <Row k="Cpk" v={cap.Cpk.toFixed(3)} />
                    <Row k="Ppk" v={cap.Ppk.toFixed(3)} />
                    <tr>
                      <td className="text-ink-3 py-1.5 w-[130px]">能力评价</td>
                      <td><Tag tone={capabilityLevel(cap.Cpk).tone}>{capabilityLevel(cap.Cpk).label}</Tag></td>
                    </tr>
                  </tbody>
                </table>
                <Hint>{cap.note}</Hint>
                <Hint tone="warn">
                  过程能力指数仅在过程<b>处于统计受控状态</b>时有意义。请先在
                  <Link href={`/analysis/spc?param=${p.code}&grade=${grade}`} className="text-pri underline mx-1">SPC 控制图</Link>
                  确认无判异信号，再解读此处 Cpk。
                </Hint>
              </>
            )}
          </Card>
        </div>
      )}

      <Card title={`本项目全部检测记录（${series.length}）`} noPad>
        <TableTools tableId="tb-trend" filename={`${p.name}趋势数据`} />
        <div className="tbwrap">
          <table className="tb" id="tb-trend">
            <thead><tr>
              <th>批号</th><th>生产日期</th><th>车间</th><th>班次</th><th>班组</th>
              <th className="num">检测值</th><th>单位</th><th>规格({grade})</th><th>判定</th><th>化验员</th>
            </tr></thead>
            <tbody>
              {series.map((s) => (
                <tr key={s.batchCode}>
                  <td className="font-mono">
                    <Link href={`/batches/${s.batchCode}`} className="text-pri hover:underline">{s.batchCode}</Link>
                  </td>
                  <td className="font-mono">{s.prodDate.toISOString().slice(0, 10)}</td>
                  <td>{s.workshop}</td><td>{s.shift}班</td><td>{s.team}</td>
                  <td className="num"><b>{s.value.toFixed(p.showDigits)}</b></td>
                  <td>{p.unit || '—'}</td>
                  <td className="font-mono">{specText(p, spec)}</td>
                  <td><Tag tone={s.verdict === '合格' ? 'ok' : s.verdict === '预警' ? 'warn' : s.verdict === '超标' ? 'bad' : 'mute'}>{s.verdict}</Tag></td>
                  <td>{s.analyst}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <tr>
      <td className="text-ink-3 py-1.5 w-[130px]">{k}</td>
      <td className="font-mono text-[15px] font-semibold">{v}</td>
    </tr>
  );
}
