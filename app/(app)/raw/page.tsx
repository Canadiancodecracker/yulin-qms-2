import Link from 'next/link';
import { requirePermission } from '@/lib/auth';
import { prisma } from '@/lib/db';
import { getMaterials, listLots, type RawParamRow } from '@/lib/raw';
import { rawSpecText } from '@/lib/raw';
import { can } from '@/lib/constants';
import { Card, PageTitle, Empty, fmtDate } from '@/components/ui';
import { Icon, ParamIcon, VerdictBadge, TrafficCard, TitleIcon, DotProgress } from '@/components/icons';

export const dynamic = 'force-dynamic';

export default async function RawPage() {
  const u = await requirePermission('rawView');
  const materials = await getMaterials();
  const rows = await listLots({}, 60);

  const pending = rows.filter((r) => ['待检验', '检验中', '已退回'].includes(r.lot.status));
  const toReview = rows.filter((r) => r.lot.status === '待审核');
  const bad = rows.filter((r) => r.lot.status === '不合格');
  const okCount = rows.filter((r) => r.lot.status === '合格').length;

  const counts = await Promise.all(
    materials.map((m) =>
      prisma.rawLot.count({ where: { materialId: m.id, status: { in: ['待检验', '检验中', '已退回'] } } }),
    ),
  );

  return (
    <>
      <PageTitle title="原料检测" sub="本厂自制原料 —— 石灰氮按批号，二氧化碳气体按班次" />

      {/* ---- 一屏红绿灯：现在什么状况 ---- */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-4">
        <TrafficCard label="等着检的" count={pending.length} verdict="待检验" sub="还没出结果" />
        <TrafficCard label="等着审的" count={toReview.length} verdict="待审核" sub="数据已提交" />
        <TrafficCard label="合格可用" count={okCount} verdict="合格" sub="近 60 条记录内" />
        <TrafficCard label="不合格" count={bad.length} verdict="不合格" sub="不能直接投产" />
      </div>

      {/* ---- 两种原料的大按钮 ---- */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 mb-4">
        {materials.map((m, i) => (
          <Card key={m.id} noPad>
            <div className="flex items-center gap-3.5 px-4 py-3.5 border-b border-line-2">
              <span className="w-[52px] h-[52px] rounded-[10px] flex items-center justify-center shrink-0"
                    style={{ background: m.code === 'CO2' ? '#d5eeea' : '#f0e2d1' }}>
                <ParamIcon shape={m.code === 'CO2' ? 'gas' : 'carbide'} size={34} />
              </span>
              <div className="flex-1 min-w-0">
                <div className="text-[17px] font-semibold leading-tight">{m.name}</div>
                <div className="text-[12px] text-ink-3 mt-0.5">
                  {m.kind} · 按{m.lotBy}建记录 · 共 {m.params.length} 个检验项目
                </div>
              </div>
              {counts[i] > 0 && (
                <span className="bg-[#fbf0cf] text-[#b8890b] border border-[#e8d5a0] rounded px-2 py-1
                                 text-[12px] font-semibold whitespace-nowrap">
                  {counts[i]} 条待检
                </span>
              )}
            </div>

            <div className="px-4 py-3">
              {m.params.map((p) => (
                <div key={p.id} className="flex items-center gap-2.5 py-1.5">
                  <ParamIcon code={p.code} size={24} />
                  <span className="flex-1 min-w-0">
                    <span className="block text-[13.5px] font-semibold leading-tight">{p.name}</span>
                    {p.note && <span className="block text-[11px] text-ink-3">{p.note}</span>}
                  </span>
                  <span className="font-mono text-[13px] font-semibold whitespace-nowrap">
                    {rawSpecText(p as RawParamRow)}
                  </span>
                </div>
              ))}
            </div>

            <div className="px-4 pb-3.5 flex gap-2">
              <Link href={`/raw/list?m=${m.code}`} className="btn flex-1 justify-center py-2">
                查看记录
              </Link>
              {can(u.role, 'rawNew') && (
                <Link href={`/raw/new?m=${m.code}`} className="btn btn-pri flex-1 justify-center py-2">
                  ＋ 新建检测
                </Link>
              )}
            </div>
          </Card>
        ))}
      </div>

      {/* ---- 去分析 ---- */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-4">
        {([
          ['/raw/analysis', '原料质量总览', 'pie', '合格率 · 均值 · 波动'],
          ['/raw/analysis/trend', '原料趋势分析', 'trend', '看有没有系统性漂移'],
          ['/raw/analysis/spc', '原料 SPC 控制图', 'spc', 'I-MR · 判异 · 过程能力'],
          ['/raw/analysis/shift', '班次 / 车间对比', 'factory', '谁做的料更稳'],
        ] as const).map(([href, label, icon, sub]) => (
          <Link key={href} href={href}
                className="flex items-center gap-3 px-3.5 py-3 bg-white border border-line rounded-[5px]
                           hover:border-pri hover:shadow-sm transition">
            <Icon name={icon} size={28} />
            <span className="min-w-0">
              <span className="block text-[13.5px] font-semibold leading-tight">{label}</span>
              <span className="block text-[11px] text-ink-3 mt-0.5">{sub}</span>
            </span>
          </Link>
        ))}
      </div>

      {/* ---- 待办清单 ---- */}
      {!!toReview.length && can(u.role, 'rawReview') && (
        <LotTable title="等我审核" tone="warn" rows={toReview} />
      )}
      {!!pending.length && <LotTable title="等着检测" tone="info" rows={pending} />}
      <LotTable title="最近的检测记录" rows={rows.slice(0, 20)} />
    </>
  );
}

function LotTable({
  title, rows, tone,
}: {
  title: string;
  tone?: 'warn' | 'info';
  rows: Awaited<ReturnType<typeof listLots>>;
}) {
  if (!rows.length) return null;
  return (
    <Card
      title={
        <span className="inline-flex items-center gap-2">
          <Icon name={tone === 'warn' ? 'review' : tone === 'info' ? 'flask' : 'list'} size={19} />
          {title}
          <span className="text-ink-3 font-normal text-[12px]">（{rows.length}）</span>
        </span>
      }
      noPad
    >
      <div className="tbwrap">
        <table className="tb">
          <thead><tr>
            <th>记录编号</th><th>原料</th><th>批号 / 班次</th><th>生产日期</th>
            <th>已测项目</th><th>状态</th><th>处置</th><th>录入 / 审核</th>
          </tr></thead>
          <tbody>
            {rows.map(({ lot, ev }) => (
              <tr key={lot.id}>
                <td>
                  <Link href={`/raw/${lot.code}`} className="text-pri font-mono font-semibold hover:underline">
                    {lot.code}
                  </Link>
                </td>
                <td>
                  <span className="inline-flex items-center gap-1.5">
                    <ParamIcon shape={lot.material.code === 'CO2' ? 'gas' : 'carbide'} size={20} />
                    {lot.material.name}
                  </span>
                </td>
                <td className="font-mono text-[12px]">
                  {lot.lotNo}{lot.shift ? ` · ${lot.shift}班` : ''}
                </td>
                <td className="font-mono text-[12px]">{fmtDate(lot.prodDate)}</td>
                <td><DotProgress done={ev.done} total={ev.total} /></td>
                <td><VerdictBadge verdict={lot.status} size="sm" /></td>
                <td>{lot.disposition ? <VerdictBadge verdict={lot.disposition} size="sm" /> : '—'}</td>
                <td className="text-[11.5px] text-ink-3">
                  {lot.enteredBy?.name ?? '—'}
                  {lot.reviewedBy ? ` → ${lot.reviewedBy.name}` : ''}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}
