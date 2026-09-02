import Link from 'next/link';
import { prisma } from '@/lib/db';
import { redirect } from 'next/navigation';
import { requireUser } from '@/lib/auth';
import { getParams, getReportValuesBulk, evaluateBatches, getCurrentSpecVersion, getSpecIndex } from '@/lib/queries';
import { stats, imr, nelson, movingAverage, getSpec } from '@/lib/engine';
import { Card, Kpi, Hint, PageTitle, Empty } from '@/components/ui';
import { ParamIcon, VerdictBadge, Icon, TrafficCard } from '@/components/icons';
import { listLots } from '@/lib/raw';
import { BatchTable } from '@/components/BatchTable';
import { LineChart, BarChart, Legend } from '@/components/charts';
import { COMPANY, GRADES, can, HOME_PATH } from '@/lib/constants';

export const dynamic = 'force-dynamic';

export default async function Dashboard() {
  const user = await requireUser();
  /* 质量驾驶舱是内部质量数据。
     判据用 specView 而不是 query —— 销售和仓库都有 query（要查批号），
     但他们不该看见检验过程、判级细节和 OOS。各自回自己的落地页。 */
  if (!can(user.role, 'specView')) redirect(HOME_PATH[user.role] ?? '/login');
  const params = await getParams();
  const specVersion = await getCurrentSpecVersion();
  const specIndex = await getSpecIndex(specVersion.id);

  /* 原料在生产链条的最上游：料不合格，后面全白干 —— 所以放在驾驶舱靠前的位置 */
  const rawRows = await listLots({}, 40);
  const rawPending = rawRows.filter((r) => ['待检验', '检验中', '已退回'].includes(r.lot.status));
  const rawToReview = rawRows.filter((r) => r.lot.status === '待审核');
  const rawBad = rawRows.filter((r) => r.lot.status === '不合格');

  const batches = await prisma.batch.findMany({
    orderBy: { prodDate: 'asc' },
    include: { submittedBy: true, reviewedBy: true, releasedBy: true, samples: true },
  });
  const evals = await evaluateBatches(batches, params);
  const values = await getReportValuesBulk(batches.map((b) => b.id));

  const released = batches.filter((b) => b.status === '已放行');
  const pendingReview = batches.filter((b) => b.status === '待审核');
  const pendingRelease = batches.filter((b) => b.status === '待放行');
  const oosOpen = await prisma.oOS.count({ where: { status: { not: '已关闭' } } });

  const tested = batches.filter((b) => evals[b.id]?.verdict !== '待检');
  const passed = tested.filter((b) => evals[b.id]?.verdict === '合格');
  const downgraded = tested.filter((b) => evals[b.id]?.verdict === '降级建议');
  const oosBatches = tested.filter((b) => evals[b.id]?.verdict === 'OOS');
  const fpy = tested.length ? ((passed.length / tested.length) * 100).toFixed(2) : '—';

  /* 等级分布 */
  const gradeCount: Record<string, number> = Object.fromEntries(GRADES.map((g) => [g, 0]));
  let ungraded = 0;
  for (const b of tested) {
    const g = evals[b.id].achieved;
    if (g) gradeCount[g]++; else ungraded++;
  }

  /* 关键指标均值 */
  const meanOf = (code: string) => {
    const p = params.find((x) => x.code === code)!;
    const arr = batches.map((b) => values[b.id]?.[code]).filter((v): v is number => typeof v === 'number');
    const st = stats(arr);
    return st ? { st, p } : null;
  };

  /* 钙含量趋势 + SPC 判异（首页只显示主要规则 1/2/3，完整规则见 SPC 页） */
  const caSeries = batches
    .map((b) => ({ b, v: values[b.id]?.CA }))
    .filter((x): x is { b: (typeof batches)[number]; v: number } => typeof x.v === 'number');
  const caArr = caSeries.map((x) => x.v);
  const caImr = imr(caArr);
  const caFlags = nelson(caArr, caImr, [1, 2, 3]);
  const caSpec = getSpec(specIndex, '优级品', 'CA');

  const todo = batches.filter((b) => ['待审核', '待放行', 'OOS', '检验中', '复检中', '已退回'].includes(b.status));

  const auditRecent = await prisma.auditLog.findMany({ orderBy: { at: 'desc' }, take: 8 });

  return (
    <>
      <PageTitle title="首页 · 质量驾驶舱"
        sub={`${COMPANY} · 双氰胺产线 · 规格版本 ${specVersion.code} ${specVersion.version}`} />

      <Hint>
        <b>演示指引</b>：
        <b>① 正常流程</b> — 以 <code>analyst</code> 登录 → 我的检验任务 → 批次 <b>NX-2026-S1-P030</b> 录入结果 → 提交审核（PIN 123456）→
        换 <code>supervisor</code> 审核 → 换 <code>qamanager</code> 放行 → 换 <code>sales</code> 查询批号与 COA。
        <b> ② 降级演示（非 OOS）</b> — 批次 <b>NX-2026-S1-P027</b> 三聚氰胺 520 ppm，目标医药级 → 系统判为<b>优级品·降级建议</b>。
        <b> ③ 真 OOS 演示</b> — 批次 <b>NX-2026-S1-P029</b> 双氰胺 99.42% 低于最低标准 → OOS 调查 → 复检 → 首检值永久保留 → 经理最终决定。
      </Hint>

      {/* ---- 原料：生产链条最上游 ---- */}
      <Card
        title={<span className="inline-flex items-center gap-2"><Icon name="raw" size={19} />原料检测（石灰氮 / 二氧化碳气体）</span>}
        right={<Link href="/raw" className="text-pri text-[12px]">进入原料检测 ›</Link>}
      >
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <TrafficCard label="等着检的" count={rawPending.length} verdict="待检验" sub="还没出结果" />
          <TrafficCard label="等着审的" count={rawToReview.length} verdict="待审核" sub="数据已提交" />
          <TrafficCard label="近期不合格" count={rawBad.length} verdict="不合格" sub="不能直接投产" />
          <TrafficCard label="近期记录" count={rawRows.length} verdict="合格" sub="最近 40 条" />
        </div>
        {!!(rawToReview.length || rawBad.length) && (
          <div className="mt-3 border-t border-line-2 pt-2.5">
            {[...rawToReview, ...rawBad].slice(0, 5).map(({ lot, ev }) => (
              <Link key={lot.id} href={`/raw/${lot.code}`}
                    className="flex items-center gap-2.5 py-1.5 hover:bg-[#f6f9fc] rounded px-1.5">
                <ParamIcon shape={lot.material.code === 'CO2' ? 'gas' : 'carbide'} size={22} />
                <span className="font-mono text-[12.5px] text-pri font-semibold">{lot.code}</span>
                <span className="text-[12.5px]">{lot.material.name}</span>
                <span className="text-[11.5px] text-ink-3">
                  {ev.failed.length ? `${ev.failed.map((f) => f.param.name).join('、')} 超标` : '数据已提交，等待审核'}
                </span>
                <span className="ml-auto"><VerdictBadge verdict={lot.status} size="sm" /></span>
              </Link>
            ))}
          </div>
        )}
      </Card>

      <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3 mb-3.5 mt-3.5">
        <Kpi label="本期生产批次" value={batches.length} sub="批 · 全部记录" />
        <Kpi label="已放行" value={released.length} tone="ok"
             sub={`占比 ${batches.length ? ((released.length / batches.length) * 100).toFixed(1) : 0}%`} />
        <Kpi label="待放行" value={pendingRelease.length} tone="warn" sub="需 QC&QA 经理处理" />
        <Kpi label="待审核" value={pendingReview.length} sub="需化验室主任处理" />
        <Kpi label="OOS 未关闭" value={oosOpen} tone="bad" sub="需调查处理" />
        <Kpi label="一次达标率" value={<>{fpy}<small className="text-[12px] text-ink-3 ml-0.5">%</small></>}
             tone="ok" sub="达到目标等级批次占比" />
      </div>

      <div className="grid grid-cols-2 xl:grid-cols-4 gap-3 mb-3.5">
        {(['DCDA', 'CA', 'MEL', 'LOD'] as const).map((code) => {
          const m = meanOf(code);
          if (!m) return null;
          const { st, p } = m;
          return (
            <div key={code} className="bg-white border border-line rounded-[3px] px-3.5 py-3">
              <div className="text-[11.5px] text-ink-3">{p.name} 平均值</div>
              <div className="text-[22px] font-semibold tabular-nums">
                {st.mean.toFixed(p.showDigits)}
                <small className="text-[11px] text-ink-3 ml-1">{p.unit}</small>
              </div>
              <div className="text-[11px] text-ink-3 mt-0.5">
                范围 {st.min.toFixed(p.showDigits)} ~ {st.max.toFixed(p.showDigits)} ｜ SD {st.sd.toFixed(p.showDigits + 1)} ｜ n={st.n}
              </div>
            </div>
          );
        })}
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-3.5">
        <Card title="产品等级分布（系统自动判级结果）"
              right={<Link href="/analysis" className="text-pri text-[12px]">质量总览 ›</Link>}>
          <BarChart height={250} digits={0}
            data={[
              ...GRADES.map((g) => ({
                x: g, y: gradeCount[g], label: `${gradeCount[g]} 批`,
                color: g === '电子级' ? '#5b3ca8' : g === '医药级' ? '#1f5fa8' : g === '优+级' ? '#2f7d4f'
                  : g === '优级品' ? '#4d8c5f' : g === '一级品' ? '#a76a00' : '#6b7684',
              })),
              ...(ungraded ? [{ x: '未定级', y: ungraded, label: `${ungraded} 批`, color: '#b3261e' }] : []),
            ]} />
          <div className="grid grid-cols-3 gap-2 mt-2 text-[12px]">
            <div className="border border-line-2 rounded px-2 py-1.5">
              <div className="text-ink-3 text-[11px]">达到目标等级</div>
              <div className="font-semibold text-ok text-[15px]">{passed.length}</div>
            </div>
            <div className="border border-line-2 rounded px-2 py-1.5">
              <div className="text-ink-3 text-[11px]">降级建议（非 OOS）</div>
              <div className="font-semibold text-warn text-[15px]">{downgraded.length}</div>
            </div>
            <div className="border border-line-2 rounded px-2 py-1.5">
              <div className="text-ink-3 text-[11px]">OOS</div>
              <div className="font-semibold text-bad text-[15px]">{oosBatches.length}</div>
            </div>
          </div>
        </Card>

        <Card title="钙含量趋势（全部批次）"
              right={<Link href="/analysis/trend" className="text-pri text-[12px]">趋势分析 ›</Link>}>
          {caArr.length ? (
            <>
              <Legend items={[
                { color: '#1f5fa8', text: '检测值' },
                { color: '#b3261e', text: `规格上限（优级品 ${caSpec?.limitHigh ?? '—'}）` },
                { color: '#a76a00', text: `内部预警 ${caSpec?.warnHigh ?? '—'}` },
                { color: '#9aa7b8', text: '5 点移动平均' },
                { text: <span className="text-bad">○ 红圈 = SPC 判异点</span> },
              ]} />
              <LineChart height={230} digits={0} rightPad={110}
                movingAvg={movingAverage(caArr, 5)}
                refLines={[
                  ...(caSpec?.limitHigh ? [{ y: caSpec.limitHigh, color: '#b3261e', label: `USL ${caSpec.limitHigh}` }] : []),
                  ...(caSpec?.warnHigh ? [{ y: caSpec.warnHigh, color: '#a76a00', label: `预警 ${caSpec.warnHigh}` }] : []),
                  ...(caImr ? [{ y: caImr.CL, color: '#2f7d4f', label: '均值', dash: '2,3' }] : []),
                ]}
                data={caSeries.map((s, i) => {
                  const flag = caFlags.find((f) => f.index === i);
                  return {
                    x: s.b.code.slice(-4), x2: s.b.prodDate.toISOString().slice(5, 10), y: s.v,
                    flagged: !!flag,
                    color: caSpec?.limitHigh && s.v > caSpec.limitHigh ? '#b3261e'
                      : caSpec?.warnHigh && s.v > caSpec.warnHigh ? '#a76a00' : '#1f5fa8',
                    tip: `${s.b.code}\n${s.b.prodDate.toISOString().slice(0, 10)} ${s.b.shift}班\n钙含量 ${s.v} ppm${flag ? `\n⚠ ${flag.text}` : ''}`,
                  };
                })} />
              {caFlags.length > 0 && (
                <Hint tone="warn">
                  ⚠ SPC 判异：{caFlags[caFlags.length - 1].text}。近期钙含量呈上升趋势，建议核查原料石灰氮进厂批号与洗涤工序。
                </Hint>
              )}
            </>
          ) : <Empty />}
        </Card>
      </div>

      <Card title={`待办事项（${todo.length}）`}
            right={<span className="text-ink-3 text-[12px]">按您的角色「{user.role}」显示</span>} noPad>
        <BatchTable rows={todo} evals={evals}
          columns={['sample', 'target', 'system', 'verdict', 'status', 'analyst', 'prodDate', 'shift']}
          actions={(b) => (
            <Link href={b.status === '检验中' || b.status === '已退回' ? `/tests/entry/${b.code}` : `/batches/${b.code}`}
                  className="btn btn-sm btn-pri">
              {b.status === '检验中' || b.status === '已退回' ? '录入' : '查看'}
            </Link>
          )} />
      </Card>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-3.5">
        <Card title="最近审计记录" right={<Link href="/audit" className="text-pri text-[12px]">全部 ›</Link>} noPad>
          <table className="tb">
            <thead><tr><th>时间</th><th>用户</th><th>操作</th><th>对象</th><th>原值 → 新值</th></tr></thead>
            <tbody>
              {auditRecent.map((a) => (
                <tr key={a.id}>
                  <td className="font-mono text-[11.5px]">{a.at.toISOString().replace('T', ' ').slice(0, 16)}</td>
                  <td>{a.actorName}</td>
                  <td>{a.action}</td>
                  <td className="font-mono text-[11.5px]">{a.targetRef}</td>
                  <td className="font-mono text-[11.5px]">{a.oldValue ?? '—'} → {a.newValue ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>

        <Card title="实验室 TAT（标准检测时间）"
              right={<Link href="/specs/params" className="text-pri text-[12px]">项目管理 ›</Link>}>
          <BarChart height={230} digits={2}
            data={[...params].filter((p) => p.durationH >= 0.2).sort((a, b) => b.durationH - a.durationH)
              .map((p) => ({
                x: p.name.slice(0, 4), y: p.durationH, label: `${p.durationH}h`,
                color: p.durationH >= 3 ? '#b3261e' : p.durationH >= 1 ? '#a76a00' : '#1f5fa8',
                tip: `${p.name}\n标准 ${p.durationH} 小时\n${p.method}`,
              }))} />
          <Hint>
            全项并行检测关键路径 = <b>{[...params].sort((a, b) => b.durationH - a.durationH)[0]?.name} {[...params].sort((a, b) => b.durationH - a.durationH)[0]?.durationH} h</b>，
            为放行周期瓶颈项。系统据此计算每批预计完成时间。
          </Hint>
        </Card>
      </div>
    </>
  );
}
