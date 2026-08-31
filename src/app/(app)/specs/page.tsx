import { prisma } from '@/lib/db';
import { requirePermission } from '@/lib/auth';
import { getParams, getCurrentSpecVersion } from '@/lib/queries';
import { GRADES, FORM_NO } from '@/lib/constants';
import { Card, Kpi, PageTitle, Hint, fmtDate } from '@/components/ui';
import { TableTools } from '@/components/actions-ui';

export const dynamic = 'force-dynamic';

export default async function SpecMatrix() {
  await requirePermission('specView');
  const params = await getParams();
  const version = await getCurrentSpecVersion();
  const specs = await prisma.specification.findMany({ where: { versionId: version.id } });
  const at = (g: string, c: string) => specs.find((s) => s.gradeName === g && s.paramCode === c);

  const cell = (g: string, p: (typeof params)[number]) => {
    const s = at(g, p.code);
    if (!s || s.notTested) return <span className="text-[#b9c0c9]">/</span>;
    if (p.direction === 'text') return s.textValue;
    if (p.direction === 'range') return `${s.limitLow}–${s.limitHigh}`;
    const v = p.direction === 'ge' ? s.limitLow : s.limitHigh;
    return v?.toFixed(p.roundDigits);
  };

  return (
    <>
      <PageTitle title="产品规格矩阵" sub={`${version.code} ${version.version} · 来源：${version.sourceForm ?? FORM_NO}`} />
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 mb-3.5">
        <Kpi label="规格编号" value={<span className="text-[16px]">{version.code}</span>} sub="双氰胺产品规格" tone="mute" />
        <Kpi label="当前版本" value={version.version} sub={version.status} tone="ok" />
        <Kpi label="生效日期" value={<span className="text-[16px]">{fmtDate(version.effectiveFrom)}</span>}
             sub={`至 ${fmtDate(version.effectiveTo)}`} tone="mute" />
        <Kpi label="产品等级" value={GRADES.length} sub="个等级" tone="mute" />
        <Kpi label="检验项目" value={params.length} sub="基本项 9 + 选择项 4" tone="mute" />
      </div>

      <Card title={`双氰胺规格矩阵（${GRADES.length} 等级 × ${params.length} 项目）`}
            right={<span className="text-ink-3 text-[11.5px] font-normal">&quot;/&quot; = 该等级不检测</span>} noPad>
        <TableTools tableId="tb-spec" filename="双氰胺规格矩阵" />
        <div className="overflow-auto">
          <table className="tb" id="tb-spec">
            <thead><tr>
              <th>序</th><th>检验项目</th><th>单位</th><th>判定</th>
              {GRADES.map((g) => <th key={g} className="num">{g}</th>)}
              <th>检测方法</th><th className="num">标准时长</th>
            </tr></thead>
            <tbody>
              {params.map((p) => (
                <tr key={p.code}>
                  <td className="font-mono">{p.no}</td>
                  <td><b>{p.name}</b><div className="text-[10.5px] text-ink-3">{p.nameEn}</div></td>
                  <td>{p.unit || '—'}</td>
                  <td className="text-[11.5px]">
                    {({ ge: '≥ 下限', le: '≤ 上限', range: '区间', text: '定性' } as const)[p.direction]}
                  </td>
                  {GRADES.map((g) => <td key={g} className="num">{cell(g, p)}</td>)}
                  <td className="text-[11.5px]">{p.method}</td>
                  <td className="num">{p.durationH} h</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Card title="内部预警值（系统默认推算，可逐项修改）" noPad>
        <div className="overflow-auto">
          <table className="tb">
            <thead><tr><th>检验项目</th>{GRADES.map((g) => <th key={g} className="num">{g}</th>)}<th>默认规则</th></tr></thead>
            <tbody>
              {params.filter((p) => p.direction === 'le' || p.direction === 'ge').map((p) => (
                <tr key={p.code}>
                  <td><b>{p.name}</b></td>
                  {GRADES.map((g) => {
                    const s = at(g, p.code);
                    const w = p.direction === 'le' ? s?.warnHigh : s?.warnLow;
                    return <td key={g} className={`num ${w == null ? 'text-[#b9c0c9]' : 'text-warn'}`}>{w ?? '/'}</td>;
                  })}
                  <td className="text-[11.5px]">
                    {p.direction === 'le' ? '上限型：限值 × 0.80' : '下限型：限值 + 余量'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="bd">
          <Hint tone="warn">
            预警值当前为系统默认推算值（贵司暂未指定）。建议在积累 3 个月过程数据后，改为按
            <b> 均值 ± 2σ </b>设定，使预警贴合实际过程能力 —— 相关统计量可在「趋势分析」页直接读取。
          </Hint>
        </div>
      </Card>
    </>
  );
}
