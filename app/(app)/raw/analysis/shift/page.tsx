import { requirePermission } from '@/lib/auth';
import { getMaterials, getRawSeries } from '@/lib/raw';
import { rawSpecText, judgeRaw, type RawParamRow } from '@/lib/raw-judge';
import { stats } from '@/lib/engine';
import { Card, PageTitle, Empty, Hint } from '@/components/ui';
import { BarChart, Legend } from '@/components/charts';
import { FilterBar } from '@/components/actions-ui';
import { ParamIcon, C } from '@/components/icons';

export const dynamic = 'force-dynamic';

/** 按某个键把序列分组，算每组的均值、超标数 */
function groupBy(
  points: { value: number; verdict: string; shift: string | null; workshop: string | null; prodDate: Date }[],
  key: 'shift' | 'workshop' | 'month',
) {
  const map = new Map<string, { vals: number[]; fails: number; warns: number }>();
  for (const x of points) {
    const k = key === 'month'
      ? x.prodDate.toISOString().slice(0, 7)
      : (x[key] ?? '未填');
    if (!map.has(k)) map.set(k, { vals: [], fails: 0, warns: 0 });
    const g = map.get(k)!;
    g.vals.push(x.value);
    if (x.verdict === '超标') g.fails++;
    else if (x.verdict === '预警') g.warns++;
  }
  return [...map.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([k, g]) => ({ key: k, ...g, st: stats(g.vals) }));
}

export default async function RawShiftPage({
  searchParams,
}: { searchParams: { m?: string; param?: string; by?: string; from?: string; to?: string } }) {
  await requirePermission('trend');
  const materials = await getMaterials();
  const mat = materials.find((x) => x.code === searchParams.m) ?? materials[0];
  const s = await getRawSeries(mat.code, searchParams.param ?? mat.params[0].code, {
    from: searchParams.from, to: searchParams.to,
  });
  if (!s) return <Empty>找不到这个原料品种</Empty>;

  const { param: p, points } = s;
  const d = p.showDigits;
  const byOptions = mat.lotBy === '班次' ? ['班次', '月份'] : ['车间', '月份'];
  const by = byOptions.includes(searchParams.by ?? '') ? searchParams.by! : byOptions[0];
  const key: 'shift' | 'workshop' | 'month' =
    by === '班次' ? 'shift' : by === '车间' ? 'workshop' : 'month';

  const groups = groupBy(points, key);
  const overall = stats(points.map((x) => x.value));

  /* 组间差异是否值得追：最高组均值与最低组均值之差，跟整体标准差比 */
  const means = groups.filter((g) => g.st).map((g) => g.st!.mean);
  const spread = means.length > 1 ? Math.max(...means) - Math.min(...means) : 0;
  const notable = overall && overall.sd > 0 ? spread / overall.sd : 0;

  return (
    <>
      <PageTitle
        title="原料班次 / 车间对比"
        sub="同一个项目，不同班次或不同车间做出来的料，水平是不是一致"
      />

      <Card noPad>
        <FilterBar fields={[
          { name: 'm', label: '原料', type: 'select', options: materials.map((x) => x.code), value: mat.code },
          { name: 'param', label: '检验项目', type: 'select', options: mat.params.map((x) => x.code), value: p.code },
          { name: 'by', label: '对比维度', type: 'select', options: byOptions, value: by },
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
            标准 <b className="font-mono text-ink-2">{rawSpecText(p as RawParamRow)}</b> ·
            按{by}分组 · 共 {points.length} 条已审核记录
          </div>
        </div>
      </div>

      {!groups.length ? <Empty>这个条件下还没有已审核的数据</Empty> : (
        <>
          <Card title={`各${by}平均值对比`}>
            <Legend items={[
              { color: C.green, text: '该组无超标' },
              { color: C.yellow, text: '该组有预警' },
              { color: C.red, text: '该组有超标' },
            ]} />
            <BarChart height={240} digits={d}
              data={groups.filter((g) => g.st).map((g) => ({
                x: key === 'shift' ? `${g.key}班` : g.key,
                y: Number(g.st!.mean.toFixed(d)),
                color: g.fails ? C.red : g.warns ? C.yellow : C.green,
                tip: `${g.key}\n样本 ${g.st!.n} 个\n平均 ${g.st!.mean.toFixed(d)}${p.unit}\n`
                   + `范围 ${g.st!.min.toFixed(d)} ~ ${g.st!.max.toFixed(d)}\n`
                   + `超标 ${g.fails} 次 · 预警 ${g.warns} 次`,
              }))} />
          </Card>

          <Card title="分组明细" noPad>
            <div className="tbwrap">
              <table className="tb">
                <thead><tr>
                  <th>{by}</th><th className="num">样本数</th><th className="num">平均值</th>
                  <th className="num">标准差</th><th className="num">最小</th><th className="num">最大</th>
                  <th className="num">极差</th><th className="num">超标</th><th className="num">预警</th>
                  <th className="num">合格率</th>
                </tr></thead>
                <tbody>
                  {groups.map((g) => {
                    const rate = g.st ? ((g.st.n - g.fails) / g.st.n) * 100 : null;
                    return (
                      <tr key={g.key}>
                        <td><b>{key === 'shift' ? `${g.key}班` : g.key}</b></td>
                        <td className="num font-mono">{g.st?.n ?? 0}</td>
                        <td className="num font-mono font-semibold">{g.st?.mean.toFixed(d) ?? '—'}</td>
                        <td className="num font-mono">{g.st?.sd.toFixed(d + 1) ?? '—'}</td>
                        <td className="num font-mono">{g.st?.min.toFixed(d) ?? '—'}</td>
                        <td className="num font-mono">{g.st?.max.toFixed(d) ?? '—'}</td>
                        <td className="num font-mono">
                          {g.st ? (g.st.max - g.st.min).toFixed(d) : '—'}
                        </td>
                        <td className="num font-semibold" style={{ color: g.fails ? C.red : '#b9c0c9' }}>
                          {g.fails || '—'}
                        </td>
                        <td className="num font-semibold" style={{ color: g.warns ? C.yellow : '#b9c0c9' }}>
                          {g.warns || '—'}
                        </td>
                        <td className="num font-mono font-semibold"
                            style={{ color: rate === null ? undefined : rate >= 100 ? C.green : rate >= 90 ? C.yellow : C.red }}>
                          {rate === null ? '—' : `${rate.toFixed(1)}%`}
                        </td>
                      </tr>
                    );
                  })}
                  {overall && (
                    <tr className="bg-[#f7f9fb]">
                      <td><b>全部</b></td>
                      <td className="num font-mono">{overall.n}</td>
                      <td className="num font-mono font-semibold">{overall.mean.toFixed(d)}</td>
                      <td className="num font-mono">{overall.sd.toFixed(d + 1)}</td>
                      <td className="num font-mono">{overall.min.toFixed(d)}</td>
                      <td className="num font-mono">{overall.max.toFixed(d)}</td>
                      <td className="num font-mono">{(overall.max - overall.min).toFixed(d)}</td>
                      <td className="num" colSpan={3} />
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </Card>

          {means.length > 1 && (
            <Hint tone={notable > 1 ? 'warn' : 'info'}>
              <b>各{by}之间最大差 {spread.toFixed(d + 1)} {p.unit}</b>
              {overall && `，约为整体标准差的 ${notable.toFixed(1)} 倍。`}
              {notable > 1
                ? ` 这个差距已经超过日常波动，值得去查 —— ${
                    key === 'shift' ? '可能是某个班的操作手法或取样习惯不同' :
                    key === 'workshop' ? '可能是两个车间的设备状态或原料来源不同' :
                    '可能是季节、原料批次或工艺调整造成的'
                  }。`
                : ' 这个差距在日常波动范围内，暂时不必特别追。'}
            </Hint>
          )}
        </>
      )}
    </>
  );
}
