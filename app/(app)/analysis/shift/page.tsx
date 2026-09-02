import { requirePermission } from '@/lib/auth';
import { prisma } from '@/lib/db';
import { getParams, getReportValuesBulk, getCurrentSpecVersion, getSpecIndex } from '@/lib/queries';
import { stats, judge, getSpec } from '@/lib/engine';
import { GRADES, SHIFTS } from '@/lib/constants';
import { Card, PageTitle, Hint, Tag } from '@/components/ui';
import { BarChart } from '@/components/charts';
import { FilterBar } from '@/components/actions-ui';

export const dynamic = 'force-dynamic';

export default async function ShiftPage({ searchParams }: { searchParams: { param?: string; grade?: string } }) {
  await requirePermission('trend');
  const params = await getParams();
  const numeric = params.filter((p) => p.direction !== 'text' && p.inTrend);
  const p = numeric.find((x) => x.code === (searchParams.param ?? 'NTU')) ?? numeric[0];
  const grade = searchParams.grade ?? '优级品';

  const specVersion = await getCurrentSpecVersion();
  const spec = getSpec(await getSpecIndex(specVersion.id), grade, p.code);

  const batches = await prisma.batch.findMany({ orderBy: { prodDate: 'asc' } });
  const values = await getReportValuesBulk(batches.map((b) => b.id));

  const group = (key: 'shift' | 'workshop' | 'team') => {
    const m: Record<string, number[]> = {};
    for (const b of batches) {
      const v = values[b.id]?.[p.code];
      if (typeof v !== 'number') continue;
      (m[b[key]] ??= []).push(v);
    }
    return m;
  };
  const byShift = group('shift'), byWorkshop = group('workshop'), byTeam = group('team');

  const block = (title: string, m: Record<string, number[]>, suffix = '') => {
    const keys = Object.keys(m).filter((k) => m[k].length).sort();
    return (
      <Card title={`${title} — ${p.name}`} key={title}>
        <BarChart height={220} digits={p.showDigits}
          data={keys.map((k) => {
            const st = stats(m[k])!;
            return {
              x: k + suffix, y: st.mean, label: st.mean.toFixed(p.showDigits),
              tip: `${k}\n均值 ${st.mean.toFixed(p.showDigits + 1)}\nSD ${st.sd.toFixed(p.showDigits + 2)}\n`
                 + `n=${st.n}\n范围 ${st.min.toFixed(p.showDigits)}~${st.max.toFixed(p.showDigits)}`,
            };
          })} />
        <table className="tb mt-2">
          <thead><tr><th>{title}</th><th className="num">n</th><th className="num">均值</th><th className="num">标准差</th>
            <th className="num">最小</th><th className="num">最大</th><th className="num">超标数</th></tr></thead>
          <tbody>
            {keys.map((k) => {
              const st = stats(m[k])!;
              const fails = m[k].filter((v) => judge(p, v, spec).verdict === '超标').length;
              return (
                <tr key={k}>
                  <td><b>{k}{suffix}</b></td>
                  <td className="num">{st.n}</td>
                  <td className="num">{st.mean.toFixed(p.showDigits + 1)}</td>
                  <td className="num">{st.sd.toFixed(p.showDigits + 2)}</td>
                  <td className="num">{st.min.toFixed(p.showDigits)}</td>
                  <td className="num">{st.max.toFixed(p.showDigits)}</td>
                  <td className="num">{fails ? <Tag tone="bad">{fails}</Tag> : '0'}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </Card>
    );
  };

  const shiftMeans = Object.fromEntries(
    Object.entries(byShift).filter(([, v]) => v.length).map(([k, v]) => [k, stats(v)!.mean]),
  );
  const keys = Object.keys(shiftMeans);
  let insight: React.ReactNode = null;
  if (keys.length >= 2) {
    const mx = keys.reduce((a, b) => (shiftMeans[a] > shiftMeans[b] ? a : b));
    const mn = keys.reduce((a, b) => (shiftMeans[a] < shiftMeans[b] ? a : b));
    const diff = Math.abs(shiftMeans[mx] - shiftMeans[mn]);
    const rel = shiftMeans[mn] !== 0 ? (diff / Math.abs(shiftMeans[mn])) * 100 : 0;
    insight = (
      <Hint tone={rel > 15 ? 'warn' : 'info'}>
        <b>分析提示：</b>{p.name} 在 <b>{mx}班</b>（均值 {shiftMeans[mx].toFixed(p.showDigits + 1)}）与
        <b> {mn}班</b>（均值 {shiftMeans[mn].toFixed(p.showDigits + 1)}）之间相差
        <b> {diff.toFixed(p.showDigits + 1)}{p.unit}</b>（相对差异 {rel.toFixed(1)}%）。
        {rel > 15
          ? '差异较明显，建议核查该班次的操作规程执行情况、设备参数设定与交接班记录。'
          : '班次间差异不显著。'}
      </Hint>
    );
  }

  return (
    <>
      <PageTitle title="成品班次 / 车间对比分析" sub="定位质量波动的组织来源 —— 三班制（早/中/夜）" />
      <Card noPad>
        <FilterBar fields={[
          { name: 'param', label: '检验项目', type: 'select', options: numeric.map((x) => x.code), value: p.code },
          { name: 'grade', label: '规格等级', type: 'select', options: [...GRADES], value: grade },
        ]} />
        <div className="bd text-[11.5px] text-ink-3">
          项目代码对照：{numeric.map((x) => `${x.code}=${x.name}`).join(' ｜ ')}
        </div>
      </Card>
      {insight}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-3.5">
        {block('按班次', byShift, '班')}
        {block('按车间', byWorkshop)}
      </div>
      {block('按操作班组', byTeam)}
    </>
  );
}
