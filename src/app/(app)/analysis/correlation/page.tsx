import { requirePermission } from '@/lib/auth';
import { prisma } from '@/lib/db';
import { getParams, getReportValuesBulk } from '@/lib/queries';
import { pearson } from '@/lib/engine';
import { Card, PageTitle, Tag, Hint, Empty } from '@/components/ui';
import { ScatterChart } from '@/components/charts';
import { FilterBar } from '@/components/actions-ui';

export const dynamic = 'force-dynamic';

export default async function CorrelationPage({ searchParams }: { searchParams: { a?: string; b?: string } }) {
  await requirePermission('trend');
  const params = await getParams();
  const numeric = params.filter((p) => p.direction !== 'text' && p.inTrend);
  const A = numeric.find((x) => x.code === (searchParams.a ?? 'CA')) ?? numeric[0];
  const B = numeric.find((x) => x.code === (searchParams.b ?? 'DCDA')) ?? numeric[1];

  const batches = await prisma.batch.findMany({ orderBy: { prodDate: 'asc' } });
  const values = await getReportValuesBulk(batches.map((b) => b.id));
  const rows = batches
    .map((b) => ({ b, x: values[b.id]?.[A.code], y: values[b.id]?.[B.code] }))
    .filter((r): r is { b: (typeof batches)[number]; x: number; y: number } =>
      typeof r.x === 'number' && typeof r.y === 'number');
  const fit = pearson(rows.map((r) => r.x), rows.map((r) => r.y));

  return (
    <>
      <PageTitle title="参数相关性分析" sub="用于从质量数据反查工艺关联" />
      <Card noPad>
        <FilterBar fields={[
          { name: 'a', label: '参数 A（X 轴）', type: 'select', options: numeric.map((x) => x.code), value: A.code },
          { name: 'b', label: '参数 B（Y 轴）', type: 'select', options: numeric.map((x) => x.code), value: B.code },
        ]} />
        <div className="bd">
          <div className="text-[11.5px] text-ink-3 mb-2">
            项目代码对照：{numeric.map((x) => `${x.code}=${x.name}`).join(' ｜ ')}　常用组合：CA vs DCDA ｜ MEL vs DCDA ｜ ASH vs WHT
          </div>
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
            <ScatterChart height={340} dgx={A.showDigits} dgy={B.showDigits}
              xLabel={`${A.name}${A.unit ? ` (${A.unit})` : ''}`}
              yLabel={`${B.name}${B.unit ? ` (${B.unit})` : ''}`}
              fit={fit}
              data={rows.map((r) => ({
                x: r.x, y: r.y,
                tip: `${r.b.code}\n${A.name} ${r.x}${A.unit}\n${B.name} ${r.y}${B.unit}\n`
                   + `${r.b.prodDate.toISOString().slice(0, 10)} ${r.b.shift}班`,
              }))} />
            <div>
              {!fit ? <Empty>数据不足</Empty> : (
                <>
                  <table className="w-full text-[12px]">
                    <tbody>
                      <tr><td className="text-ink-3 py-1.5 w-[130px]">样本数 n</td><td className="font-mono">{fit.n}</td></tr>
                      <tr><td className="text-ink-3 py-1.5">Pearson r</td>
                          <td className="font-mono text-[17px] font-semibold">{fit.r.toFixed(4)}</td></tr>
                      <tr><td className="text-ink-3 py-1.5">决定系数 R²</td>
                          <td className="font-mono text-[15px] font-semibold">{fit.r2.toFixed(4)}</td></tr>
                      <tr><td className="text-ink-3 py-1.5">回归方程</td>
                          <td className="font-mono">y = {fit.slope.toFixed(5)}x {fit.intercept >= 0 ? '+' : '−'} {Math.abs(fit.intercept).toFixed(4)}</td></tr>
                      <tr><td className="text-ink-3 py-1.5">相关强度</td>
                          <td>{(() => {
                            const a = Math.abs(fit.r);
                            const t = a >= 0.8 ? ['强相关', 'bad'] : a >= 0.5 ? ['中等相关', 'warn']
                              : a >= 0.3 ? ['弱相关', 'info'] : ['基本无相关', 'mute'];
                            return <Tag tone={t[1] as 'bad' | 'warn' | 'info' | 'mute'}>{fit.r < 0 ? '负向 · ' : '正向 · '}{t[0]}</Tag>;
                          })()}</td></tr>
                    </tbody>
                  </table>
                  <Hint>
                    {Math.abs(fit.r) >= 0.5
                      ? <><b>{A.name}</b> 与 <b>{B.name}</b> 存在{fit.r < 0 ? '负' : '正'}相关（|r| = {Math.abs(fit.r).toFixed(2)}）。
                          可结合工艺原理判断是否存在因果关系，并纳入工艺优化考量。</>
                      : '两参数间未见明显线性相关，建议更换参数组合或延长统计区间。'}
                  </Hint>
                  <Hint tone="warn">
                    注意：<b>相关不等于因果</b>。r 值仅反映线性关联强度；异常值与分层数据（如不同班次 / 车间混合）都会影响结果，
                    建议配合「班次 / 车间对比」页分层查看。
                  </Hint>
                </>
              )}
            </div>
          </div>
        </div>
      </Card>
    </>
  );
}
