import Link from 'next/link';
import { requirePermission } from '@/lib/auth';
import {
  getParams, getBatchesByDateRange, getReportValuesBulk, evaluateBatches,
  getCurrentSpecVersion, getSpecIndex,
} from '@/lib/queries';
import { stats, capability, capabilityLevel, judge, specText, getSpec } from '@/lib/engine';
import { GRADES } from '@/lib/constants';
import { Card, PageTitle, Tag, Hint, Kpi, Empty } from '@/components/ui';
import { BarChart } from '@/components/charts';
import { FilterBar } from '@/components/actions-ui';

export const dynamic = 'force-dynamic';

export default async function Overview({
  searchParams,
}: {
  searchParams: { grade?: string; from?: string; to?: string };
}) {
  await requirePermission('trend');
  const grade = searchParams.grade ?? '优级品';
  const from = searchParams.from ?? '';
  const to = searchParams.to ?? '';

  const params = await getParams();
  const specVersion = await getCurrentSpecVersion();
  const specIndex = await getSpecIndex(specVersion.id);
  const batches = await getBatchesByDateRange({ from: from || undefined, to: to || undefined });
  const values = await getReportValuesBulk(batches.map((b) => b.id));
  const evals = await evaluateBatches(batches, params);

  const tested = batches.filter((b) => evals[b.id]?.verdict !== '待检');
  const passed = tested.filter((b) => evals[b.id]?.verdict === '合格').length;
  const down = tested.filter((b) => evals[b.id]?.verdict === '降级建议').length;
  const oos = tested.filter((b) => evals[b.id]?.verdict === 'OOS').length;

  const gradeCount: Record<string, number> = Object.fromEntries(GRADES.map((g) => [g, 0]));
  let ungraded = 0;
  for (const b of tested) { const g = evals[b.id].achieved; if (g) gradeCount[g]++; else ungraded++; }

  const numeric = params.filter((p) => p.direction !== 'text' && p.inTrend);
  const paramRows = numeric
    .map((p) => {
      const arr = batches.map((b) => values[b.id]?.[p.code]).filter((v): v is number => typeof v === 'number');
      const st = stats(arr);
      if (!st) return null;
      const spec = getSpec(specIndex, grade, p.code);
      const cap = st.n >= 2 ? capability(p, spec, arr) : null;
      const fails = arr.filter((v) => judge(p, v, spec).verdict === '超标').length;
      const warns = arr.filter((v) => judge(p, v, spec).verdict === '预警').length;
      const lvl = cap ? capabilityLevel(cap.Cpk) : null;
      return { p, st, spec, cap, fails, warns, lvl };
    })
    .filter((row): row is NonNullable<typeof row> => row !== null);

  const rangeNote = from || to ? ` · 筛选日期 ${from || '不限'} ~ ${to || '不限'}` : '';

  return (
    <>
      <PageTitle title="成品质量总览" sub={`规格版本 ${specVersion.code} ${specVersion.version}${rangeNote}`} />
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-3.5">
        <Kpi label="已完成检验批次" value={tested.length} sub={`共 ${batches.length} 批`} />
        <Kpi label="达到目标等级" value={passed} tone="ok"
             sub={`一次达标率 ${tested.length ? ((passed / tested.length) * 100).toFixed(2) : '—'}%`} />
        <Kpi label="降级建议" value={down} tone="warn" sub="非 OOS，走降级审批" />
        <Kpi label="OOS" value={oos} tone="bad" sub="未达最低等级标准" />
      </div>

      <Card title="按规格等级统计各检验项目" noPad>
        <FilterBar fields={[
          { name: 'grade', label: '规格等级', type: 'select', options: [...GRADES], value: grade },
          { name: 'from', label: '起始日期', type: 'date', value: from },
          { name: 'to', label: '结束日期', type: 'date', value: to },
        ]} />
        {paramRows.length === 0 ? (
          <Empty>该筛选条件下无数据</Empty>
        ) : (
          <div className="tbwrap">
            <table className="tb">
              <thead><tr>
                <th>检验项目</th><th>规格({grade})</th><th className="num">N</th><th className="num">平均值</th>
                <th className="num">最小</th><th className="num">最大</th><th className="num">极差</th><th className="num">标准差</th>
                <th className="num">中位数</th><th className="num">P25</th><th className="num">P75</th><th className="num">CV%</th>
                <th className="num">CPU / CPL</th><th className="num">Cpk</th><th>过程能力</th><th>超标 / 预警</th>
              </tr></thead>
              <tbody>
                {paramRows.map(({ p, st, spec, cap, fails, warns, lvl }) => {
                  const hasSpread = st.n >= 2;
                  return (
                    <tr key={p.code}>
                      <td><b>{p.name}</b></td>
                      <td className="font-mono">{specText(p, spec)}</td>
                      <td className="num">{st.n}</td>
                      <td className="num">{st.mean.toFixed(p.showDigits)}</td>
                      <td className="num">{st.min.toFixed(p.showDigits)}</td>
                      <td className="num">{st.max.toFixed(p.showDigits)}</td>
                      <td className="num">{st.range.toFixed(p.showDigits)}</td>
                      <td className="num">{hasSpread ? st.sd.toFixed(p.showDigits + 1) : '—'}</td>
                      <td className="num">{st.median.toFixed(p.showDigits)}</td>
                      <td className="num">{st.p25.toFixed(p.showDigits)}</td>
                      <td className="num">{st.p75.toFixed(p.showDigits)}</td>
                      <td className="num">{hasSpread && Number.isFinite(st.cv) ? st.cv.toFixed(2) : '—'}</td>
                      <td className="num">
                        {cap ? [
                          cap.Cp !== undefined ? `Cp ${cap.Cp.toFixed(2)}` : null,
                          cap.CPU !== undefined ? `CPU ${cap.CPU.toFixed(2)}` : null,
                          cap.CPL !== undefined ? `CPL ${cap.CPL.toFixed(2)}` : null,
                        ].filter(Boolean).join(' / ') : '—'}
                      </td>
                      <td className="num"><b>{cap ? cap.Cpk.toFixed(2) : '—'}</b></td>
                      <td>
                        {lvl ? <Tag tone={lvl.tone}>{lvl.label}</Tag>
                          : !hasSpread ? <Tag tone="mute">样本不足</Tag>
                          : <Tag tone="mute">不适用</Tag>}
                      </td>
                      <td>
                        {fails > 0 && <Tag tone="bad">{fails} 超标</Tag>}{' '}
                        {warns > 0 && <Tag tone="warn">{warns} 预警</Tag>}
                        {!fails && !warns && <Tag tone="ok">全部合格</Tag>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Hint tone="warn">
        <b>过程能力指数说明（已按统计学修正）：</b>双氰胺多数项目为<b>单侧规格</b>（≤ 或 ≥）。
        单侧规格<b>不存在 Cp</b>（Cp 需要 USL 与 LSL 两个界限），系统仅计算 CPU（上限型）或 CPL（下限型），Cpk 取其值；
        仅熔点为双侧区间规格，才同时计算 Cp。<br />
        Cpk 的有效性依赖过程处于统计受控状态且近似正态分布，请务必结合
        <Link href="/analysis/spc" className="text-pri underline mx-1">SPC 控制图</Link>判读；过程不稳时 Cpk 是假数字。
      </Hint>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-3.5">
        <Card title="产品等级分布">
          <BarChart height={240} digits={0}
            data={[...GRADES.map((g) => ({ x: g, y: gradeCount[g], label: String(gradeCount[g]) })),
                   ...(ungraded ? [{ x: '未定级', y: ungraded, label: String(ungraded), color: '#b3261e' }] : [])]} />
        </Card>
        <Card title="目标等级达成情况">
          <BarChart height={240} digits={0}
            data={[
              { x: '达到目标等级', y: passed, label: String(passed), color: '#2f7d4f' },
              { x: '降级建议', y: down, label: String(down), color: '#a76a00' },
              { x: 'OOS', y: oos, label: String(oos), color: '#b3261e' },
            ]} />
          <Hint>
            一次达标率 = 达到目标等级批次 / 已完成检验批次 =
            <b> {tested.length ? ((passed / tested.length) * 100).toFixed(2) : '—'}%</b>
          </Hint>
        </Card>
      </div>
    </>
  );
}
