import { requirePermission } from '@/lib/auth';
import { getMaterials, getRawSeries } from '@/lib/raw';
import { rawSpecText, type RawParamRow } from '@/lib/raw-judge';
import { imr, nelson, capability, capabilityLevel, type ParamDef, type SpecDef } from '@/lib/engine';
import { SHIFTS } from '@/lib/constants';
import { Card, PageTitle, Kpi, Tag, Hint, Empty } from '@/components/ui';
import { LineChart, Legend } from '@/components/charts';
import { FilterBar } from '@/components/actions-ui';
import { ParamIcon, C } from '@/components/icons';

export const dynamic = 'force-dynamic';

export default async function RawSpcPage({
  searchParams,
}: {
  searchParams: { m?: string; param?: string; shift?: string; from?: string; to?: string };
}) {
  await requirePermission('spc');
  const materials = await getMaterials();
  const mat = materials.find((x) => x.code === searchParams.m) ?? materials[0];
  const s = await getRawSeries(mat.code, searchParams.param ?? mat.params[0].code, {
    shift: searchParams.shift, from: searchParams.from, to: searchParams.to,
  });
  if (!s) return <Empty>找不到这个原料品种</Empty>;

  const { param: p, points } = s;
  const vals = points.map((x) => x.value);
  const c = imr(vals);
  const flags = c ? nelson(vals, c, [1, 2, 3, 4, 5, 6, 7, 8]) : [];
  const d = p.showDigits;

  /* 过程能力：原料这四项全是单边规格（只有上限或只有下限），
     所以只能算 CPU 或 CPL，算 Cp 没有意义 —— 引擎会自动判断。 */
  const pdef: ParamDef = {
    code: p.code, no: p.order, name: p.name, nameEn: '', unit: p.unit,
    direction: p.direction as ParamDef['direction'], method: p.method, instrument: '',
    durationH: 0, roundDigits: p.roundDigits, showDigits: p.showDigits,
    isBase: true, isMust: true, showOnCoa: false, inTrend: true,
  };
  const sdef: SpecDef = {
    gradeName: '原料标准', paramCode: p.code,
    limitLow: p.limitLow, limitHigh: p.limitHigh, textValue: null,
    warnLow: p.warnLow, warnHigh: p.warnHigh, notTested: false,
  };
  const cap = capability(pdef, sdef, vals);
  const capLevel = cap ? capabilityLevel(cap.Cpk) : null;

  return (
    <>
      <PageTitle title="原料 SPC 控制图" sub="I-MR 单值移动极差图 · Nelson 判异准则 · 过程能力" />

      <Card noPad>
        <FilterBar fields={[
          { name: 'm', label: '原料', type: 'select', options: materials.map((x) => x.code), value: mat.code },
          { name: 'param', label: '检验项目', type: 'select', options: mat.params.map((x) => x.code), value: p.code },
          ...(mat.lotBy === '班次'
            ? [{ name: 'shift', label: '班次', type: 'select' as const, options: ['全部', ...SHIFTS], value: searchParams.shift ?? '全部' }]
            : []),
          { name: 'from', label: '起始日期', type: 'date', value: searchParams.from ?? '' },
          { name: 'to', label: '结束日期', type: 'date', value: searchParams.to ?? '' },
        ]} />
        <div className="bd text-[11.5px] text-ink-3">
          原料代码：{materials.map((x) => `${x.code}=${x.name}`).join(' ｜ ')}
          　项目代码：{mat.params.map((x) => `${x.code}=${x.name}`).join(' ｜ ')}
        </div>
      </Card>

      <div className="flex items-center gap-3 mb-3.5 px-4 py-3 bg-white border border-line rounded-[5px]">
        <ParamIcon code={p.code} size={38} />
        <div>
          <div className="text-[16px] font-semibold leading-tight">{mat.name} · {p.name}</div>
          <div className="text-[12px] text-ink-3 mt-0.5">
            标准 <b className="font-mono text-ink-2">{rawSpecText(p as RawParamRow)}</b> · 样本 {vals.length} 个
          </div>
        </div>
      </div>

      {!c ? <Empty>数据不足，至少需要 2 条已审核记录</Empty> : (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-3.5">
            <Kpi label="中心线 CL" value={c.CL.toFixed(d + 1)} sub={p.unit} />
            <Kpi label="过程标准差 σ̂" value={c.sigma.toFixed(d + 2)} sub="由 MR̄/1.128 估计" />
            <Kpi label="判异点" value={flags.length} tone={flags.length ? 'bad' : 'ok'} sub="Nelson 8 条准则" />
            <Kpi label={cap ? `过程能力 ${cap.kind === 'single-upper' ? 'CPU' : cap.kind === 'single-lower' ? 'CPL' : 'Cpk'}` : '过程能力'}
                 value={cap ? cap.Cpk.toFixed(2) : '—'}
                 tone={capLevel?.tone ?? 'mute'}
                 sub={capLevel?.label ?? '样本不足'} />
          </div>

          <Hint>
            <b>控制限 ≠ 标准限。</b>
            红色的 UCL / LCL 是<b>工艺自己算出来的</b>（CL ± 2.66×MR̄），反映的是「这套工艺平时能稳到什么程度」；
            紫色虚线才是<b>质量标准</b>。点子跑出控制限说明工艺出现异常波动 ——
            哪怕它还在标准以内，也该去查原因，因为它已经不是平时那个工艺了。
          </Hint>

          <Card title={`I 图（单值控制图）— ${p.name}`}>
            <Legend items={[
              { color: C.green, text: '中心线 CL' },
              { color: C.red, text: '控制限 UCL / LCL（CL ± 2.66×MR̄）' },
              { color: '#5b3ca8', text: '质量标准限（非控制限）' },
              { text: <span className="text-bad">○ 判异点</span> },
            ]} />
            <LineChart height={340} digits={d + 1} rightPad={150}
              refLines={[
                { y: c.CL, color: C.green, label: `CL ${c.CL.toFixed(d + 1)}`, dash: '0' },
                { y: c.UCL, color: C.red, label: `UCL ${c.UCL.toFixed(d + 1)}` },
                { y: c.LCL, color: C.red, label: `LCL ${c.LCL.toFixed(d + 1)}` },
                { y: c.CL + c.sigma, color: '#c9d3de', label: '+1σ', dash: '2,4' },
                { y: c.CL - c.sigma, color: '#c9d3de', label: '-1σ', dash: '2,4' },
                { y: c.CL + 2 * c.sigma, color: '#dcc9a0', label: '+2σ', dash: '2,4' },
                { y: c.CL - 2 * c.sigma, color: '#dcc9a0', label: '-2σ', dash: '2,4' },
                ...(p.limitHigh !== null
                  ? [{ y: p.limitHigh, color: '#5b3ca8', label: `标准上限 ${p.limitHigh.toFixed(d)}`, dash: '8,3' }] : []),
                ...(p.limitLow !== null
                  ? [{ y: p.limitLow, color: '#5b3ca8', label: `标准下限 ${p.limitLow.toFixed(d)}`, dash: '8,3' }] : []),
              ]}
              data={points.map((x, i) => {
                const f = flags.find((y) => y.index === i);
                return {
                  x: mat.lotBy === '班次'
                    ? `${x.prodDate.toISOString().slice(5, 10)}${x.shift ?? ''}`
                    : x.code.slice(-8),
                  y: x.value,
                  flagged: !!f, color: f ? C.red : C.blue,
                  tip: `${x.code}\n${x.prodDate.toISOString().slice(0, 10)}${x.shift ? ` ${x.shift}班` : ''}\n`
                     + `值 ${x.value.toFixed(d)}${p.unit}\nCL ${c.CL.toFixed(d + 1)}  σ ${c.sigma.toFixed(d + 2)}`
                     + (f ? `\n⚠ ${f.text}` : ''),
                };
              })} />
          </Card>

          <Card title="MR 图（移动极差 —— 看批与批之间跳得厉害不厉害）">
            <LineChart height={210} digits={d + 2} rightPad={140} color="#4a5768"
              refLines={[
                { y: c.mrCL, color: C.green, label: `MR̄ ${c.mrCL.toFixed(d + 2)}`, dash: '0' },
                { y: c.mrUCL, color: C.red, label: `UCL ${c.mrUCL.toFixed(d + 2)}` },
              ]}
              data={c.mr.map((v, i) => ({
                x: points[i + 1].code.slice(-8), y: v,
                color: v > c.mrUCL ? C.red : '#4a5768',
                flagged: v > c.mrUCL,
                tip: `${points[i].code} → ${points[i + 1].code}\n移动极差 ${v.toFixed(d + 2)}${p.unit}`,
              }))} />
          </Card>

          <Card title={`判异点（${flags.length}）`} noPad>
            {flags.length ? (
              <div className="tbwrap">
                <table className="tb">
                  <thead><tr>
                    <th>记录编号</th><th>日期</th><th className="num">值</th>
                    <th>Nelson 准则</th><th>说明</th>
                  </tr></thead>
                  <tbody>
                    {flags.map((f, i) => {
                      const x = points[f.index];
                      return (
                        <tr key={`${f.index}-${f.rule}-${i}`}>
                          <td className="font-mono">
                            <a href={`/raw/${x.code}`} className="text-pri hover:underline">{x.code}</a>
                          </td>
                          <td className="font-mono text-[12px]">
                            {x.prodDate.toISOString().slice(0, 10)}{x.shift ? ` ${x.shift}班` : ''}
                          </td>
                          <td className="num font-mono">{x.value.toFixed(d)}</td>
                          <td><Tag tone="bad">准则 {f.rule}</Tag></td>
                          <td className="text-[12px]">{f.text}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="bd text-[13px] text-ok">
                ✓ 八条判异准则全部通过 —— 这段时间的工艺处于统计受控状态。
              </div>
            )}
          </Card>

          {cap && (
            <Hint tone={capLevel?.tone === 'bad' ? 'bad' : capLevel?.tone === 'warn' ? 'warn' : 'ok'}>
              <b>过程能力 {cap.kind === 'single-upper' ? 'CPU' : cap.kind === 'single-lower' ? 'CPL' : 'Cpk'} = {cap.Cpk.toFixed(2)}（{capLevel?.label}）。</b>
              {' '}
              {p.name}是<b>单边规格</b>（只有{p.direction === 'ge' ? '下限' : '上限'}），
              所以只算得出 {cap.kind === 'single-upper' ? 'CPU' : 'CPL'}，算 Cp 没有意义 ——
              Cp 要求规格有上下两条边，把单边规格硬算成 Cp 会得出一个好看但没有含义的数。
            </Hint>
          )}
        </>
      )}
    </>
  );
}
