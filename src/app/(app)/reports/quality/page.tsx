import Link from 'next/link';
import { requirePagePermission } from '@/lib/auth';
import { COMPANY, COMPANY_EN, FORM_NO } from '@/lib/constants';
import { buildQualityReport } from '@/lib/quality-report';
import { formatDelta, toUtcYmd } from '@/lib/report-period';
import { Card, Kpi, Tag, StatusTag, GradeTag, VerdictTag, Empty } from '@/components/ui';
import { LineChart, BarChart } from '@/components/charts';
import { PeriodControls, ReportExportBar } from './ReportControls';

export const dynamic = 'force-dynamic';

function DeltaBadge({
  cur,
  prev,
  unit,
  digits = 1,
  higherIsBetter = true,
  label,
}: {
  cur: number | null;
  prev: number | null;
  unit: string;
  digits?: number;
  higherIsBetter?: boolean;
  label: string;
}) {
  const { text, diff } = formatDelta(cur, prev, unit, digits);
  if (diff === null) {
    return <span className="text-ink-3">{label}：无上期数据</span>;
  }
  const color =
    diff === 0
      ? 'text-ink-3'
      : (diff > 0) === higherIsBetter
        ? 'text-ok font-medium'
        : 'text-bad font-medium';
  return (
    <span className={color}>
      {label} {text}
    </span>
  );
}

export default async function QualityReportPage({
  searchParams,
}: {
  searchParams: { mode?: string; value?: string };
}) {
  /* 服务端 RBAC 强制校验：仅 QC&QA 经理可访问，其余角色重定向回各自落地页 */
  const user = await requirePagePermission('qualityReport');

  const report = await buildQualityReport(searchParams.mode, searchParams.value);
  const { period, kpi, prevKpi, rawSummary, keyParams, gradeDistribution, deviations, batchRows } = report;

  const pct = (v: number | null, d = 1) => (v === null ? '—' : `${v.toFixed(d)}%`);
  const fmt = (v: number | null, d: number) => (v === null ? '—' : v.toFixed(d));

  return (
    <div className="report-sheet max-w-[1380px] mx-auto">
      {/* ---------- 顶部操作条（仅屏幕显示） ---------- */}
      <div className="noprint flex flex-wrap items-center justify-between gap-2 mb-3">
        <div>
          <h1 className="text-[17px] font-semibold">综合质量回顾与管理报告</h1>
          <p className="text-[12px] text-ink-3">
            仅 QC&QA 经理可见 · 支持日/周/月/年（APQR）多维度动态汇总与 A4 打印导出
          </p>
        </div>
        <ReportExportBar
          periodValue={period.value}
          periodLabel={period.label}
          batchRows={batchRows}
        />
      </div>

      {/* ---------- 周期切换器（仅屏幕显示） ---------- */}
      <PeriodControls
        mode={period.mode}
        value={period.value}
        rangeText={period.rangeText}
        weekMondayYmd={toUtcYmd(period.start)}
      />

      {/* ---------- 报告元数据页眉（屏幕 + A4 打印均显示） ---------- */}
      <div className="bg-white border border-line rounded-[3px] mb-3.5 overflow-hidden print-avoid-break">
        <div className="px-4 py-3 border-b-2 border-pri flex flex-wrap items-center justify-between gap-2 bg-[#fafbfd]">
          <div>
            <div className="text-[11px] text-ink-3 tracking-wide">{COMPANY} · {COMPANY_EN}</div>
            <div className="text-[18px] font-bold text-ink mt-0.5">
              综合质量回顾与管理报告 — {period.label}
            </div>
          </div>
          <div className="text-right text-[11.5px] text-ink-3 font-mono">
            <div>报告依据：{FORM_NO}</div>
            <div>对照周期：{period.prevLabel}（{period.compareKind}）</div>
          </div>
        </div>
        <div
          className="grid gap-x-4 gap-y-2 px-4 py-2.5 text-[12px]"
          style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))' }}
        >
          <div>
            <span className="text-ink-3">报告周期：</span>
            <b className="font-mono">{period.rangeText}</b>
          </div>
          <div>
            <span className="text-ink-3">生成时间：</span>
            <b className="font-mono">{report.generatedAt}</b>
          </div>
          <div>
            <span className="text-ink-3">规格版本：</span>
            <b className="font-mono">{report.specVersionLabel}</b>
          </div>
          <div>
            <span className="text-ink-3">审阅人：</span>
            <b>QC&QA经理（{user.name}）</b>
          </div>
        </div>
      </div>

      {/* ============================================================
          1. 核心质量概览（Executive Summary KPIs）
          ============================================================ */}
      <section className="mb-3.5 print-avoid-break">
        <div className="text-[12.5px] font-semibold text-ink-2 mb-2 flex items-center gap-2">
          <span className="inline-block w-1 h-3.5 bg-pri rounded-sm" />
          一、核心质量概览（Executive Summary）
        </div>
        <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
          <Kpi
            label="本期生产批次"
            value={`${kpi.totalBatches} 批`}
            tone="pri"
            sub={
              <div className="flex flex-col gap-0.5">
                <span>产量 {kpi.totalTons.toFixed(1)} 吨 · 已检 {kpi.testedBatches} 批</span>
                <DeltaBadge
                  cur={kpi.totalBatches}
                  prev={prevKpi.totalBatches}
                  unit=" 批"
                  digits={0}
                  higherIsBetter={true}
                  label={period.compareLabel}
                />
              </div>
            }
          />
          <Kpi
            label="已放行 / 放行率"
            value={
              <span>
                {kpi.releasedBatches}{' '}
                <span className="text-[14px] font-normal text-ink-3">/ {pct(kpi.releaseRate)}</span>
              </span>
            }
            tone="ok"
            sub={
              <div className="flex flex-col gap-0.5">
                <span>未放行 {kpi.totalBatches - kpi.releasedBatches} 批</span>
                <DeltaBadge
                  cur={kpi.releaseRate}
                  prev={prevKpi.releaseRate}
                  unit="pp"
                  digits={1}
                  higherIsBetter={true}
                  label={period.compareLabel}
                />
              </div>
            }
          />
          <Kpi
            label="一次达标率"
            value={pct(kpi.firstPassYield)}
            tone={
              kpi.firstPassYield === null
                ? 'mute'
                : kpi.firstPassYield >= 90
                  ? 'ok'
                  : kpi.firstPassYield >= 80
                    ? 'warn'
                    : 'bad'
            }
            sub={
              <div className="flex flex-col gap-0.5">
                <span>达标 {kpi.passedBatches} / 已检 {kpi.testedBatches} 批</span>
                <DeltaBadge
                  cur={kpi.firstPassYield}
                  prev={prevKpi.firstPassYield}
                  unit="pp"
                  digits={1}
                  higherIsBetter={true}
                  label={period.compareLabel}
                />
              </div>
            }
          />
          <Kpi
            label="降级建议（非OOS）"
            value={`${kpi.downgradedBatches} 批`}
            tone={kpi.downgradedBatches > 0 ? 'warn' : 'ok'}
            sub={
              <div className="flex flex-col gap-0.5">
                <span>
                  占比 {kpi.testedBatches ? `${((kpi.downgradedBatches / kpi.testedBatches) * 100).toFixed(1)}%` : '—'}
                </span>
                <DeltaBadge
                  cur={kpi.downgradedBatches}
                  prev={prevKpi.downgradedBatches}
                  unit=" 批"
                  digits={0}
                  higherIsBetter={false}
                  label={period.compareLabel}
                />
              </div>
            }
          />
          <Kpi
            label="OOS 数量 / 关闭率"
            value={
              <span>
                {kpi.oosCount}{' '}
                <span className="text-[14px] font-normal text-ink-3">
                  / {kpi.oosCount ? pct(kpi.oosClosureRate, 0) : '无异常'}
                </span>
              </span>
            }
            tone={kpi.oosOpen > 0 ? 'bad' : kpi.oosCount > 0 ? 'warn' : 'ok'}
            sub={
              <div className="flex flex-col gap-0.5">
                <span>已关闭 {kpi.oosClosed} · 进行中 {kpi.oosOpen}</span>
                <DeltaBadge
                  cur={kpi.oosCount}
                  prev={prevKpi.oosCount}
                  unit=" 起"
                  digits={0}
                  higherIsBetter={false}
                  label={period.compareLabel}
                />
              </div>
            }
          />
          <Kpi
            label="平均放行周期 (TAT)"
            value={kpi.avgReleaseTatH !== null ? `${kpi.avgReleaseTatH.toFixed(1)} h` : '—'}
            tone={kpi.avgReleaseTatH === null ? 'mute' : kpi.avgReleaseTatH <= 24 ? 'ok' : 'warn'}
            sub={
              <div className="flex flex-col gap-0.5">
                <span>已放行 {kpi.releasedBatches} 批均值</span>
                <DeltaBadge
                  cur={kpi.avgReleaseTatH}
                  prev={prevKpi.avgReleaseTatH}
                  unit=" h"
                  digits={1}
                  higherIsBetter={false}
                  label={period.compareLabel}
                />
              </div>
            }
          />
        </div>
      </section>

      {/* ============================================================
          2. 原料检测汇总（石灰氮 / 二氧化碳气体）
          ============================================================ */}
      <section className="mb-3.5 print-avoid-break">
        <Card
          title="二、原料检测汇总（石灰氮 / 二氧化碳气体）"
          right={
            <span className="text-[11.5px] text-ink-3">
              总检验 <b className="text-ink">{rawSummary.totalInspections}</b> 批/班次 ·
              合格率 <b className={rawSummary.passRate !== null && rawSummary.passRate < 90 ? 'text-warn' : 'text-ok'}>
                {pct(rawSummary.passRate)}
              </b> ·
              内控预警 <b className={rawSummary.warnCount > 0 ? 'text-warn' : 'text-ink'}>{rawSummary.warnCount}</b> 次
              {' '}（<DeltaBadge
                cur={rawSummary.passRate}
                prev={rawSummary.prevPassRate}
                unit="pp"
                digits={1}
                higherIsBetter={true}
                label={period.compareLabel}
              />）
            </span>
          }
        >
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
            {/* 左：按原料种类汇总（含内控预警与准用/让步/退库处置分布） */}
            <div className="xl:col-span-7 overflow-x-auto">
              <div className="text-[12px] font-semibold text-ink-2 mb-1.5">
                原料检验合格率、内控预警与处置分布
              </div>
              <table className="tb border border-line-2">
                <thead>
                  <tr>
                    <th>原料名称</th>
                    <th className="num">总检验</th>
                    <th className="num">合格率</th>
                    <th>{period.compareKind}</th>
                    <th className="num">内控预警</th>
                    <th className="num">准用</th>
                    <th className="num">让步使用</th>
                    <th className="num">退库/报废</th>
                  </tr>
                </thead>
                <tbody>
                  {rawSummary.byMaterial.map((m) => (
                    <tr key={m.code}>
                      <td>
                        <b>{m.name}</b>
                        <span className="text-[11px] text-ink-3 ml-1 font-mono">({m.code})</span>
                      </td>
                      <td className="num">
                        {m.totalLots}
                        <span className="text-[10.5px] text-ink-3 ml-1">({m.completedLots}审)</span>
                      </td>
                      <td className="num font-semibold">{pct(m.passRate)}</td>
                      <td className="text-[11.5px]">
                        <DeltaBadge
                          cur={m.passRate}
                          prev={m.prevPassRate}
                          unit="pp"
                          digits={1}
                          higherIsBetter={true}
                          label={period.compareLabel}
                        />
                      </td>
                      <td className="num">
                        {m.warnCount > 0 ? <Tag tone="warn">{m.warnCount}</Tag> : '0'}
                      </td>
                      <td className="num text-ok font-medium">{m.approvedLots}</td>
                      <td className="num">
                        {m.concessionLots > 0 ? <Tag tone="warn">{m.concessionLots}</Tag> : '0'}
                      </td>
                      <td className="num">
                        {m.rejectedLots > 0 ? <Tag tone="bad">{m.rejectedLots}</Tag> : '0'}
                      </td>
                    </tr>
                  ))}
                  <tr className="bg-[#f6f8fa] font-semibold">
                    <td>合计</td>
                    <td className="num">{rawSummary.totalInspections}</td>
                    <td className="num">{pct(rawSummary.passRate)}</td>
                    <td className="text-[11.5px] font-normal">
                      <DeltaBadge
                        cur={rawSummary.passRate}
                        prev={rawSummary.prevPassRate}
                        unit="pp"
                        digits={1}
                        higherIsBetter={true}
                        label={period.compareLabel}
                      />
                    </td>
                    <td className="num text-warn">{rawSummary.warnCount}</td>
                    <td className="num text-ok">{rawSummary.approved}</td>
                    <td className="num text-warn">{rawSummary.concessions}</td>
                    <td className="num text-bad">{rawSummary.rejected}</td>
                  </tr>
                </tbody>
              </table>
            </div>

            {/* 右：原料超标与预警项目明细 */}
            <div className="xl:col-span-5">
              <div className="text-[12px] font-semibold text-ink-2 mb-1.5">
                超标 / 预警项目明细（游离电石 / 有效氮 / 筛余物 / 二氧化碳纯度）
              </div>
              <table className="tb border border-line-2">
                <thead>
                  <tr>
                    <th>检测项目</th>
                    <th>标准限值</th>
                    <th className="num">超标 / 预警</th>
                    <th>涉及批次与处置</th>
                  </tr>
                </thead>
                <tbody>
                  {rawSummary.outOfSpecBreakdown.map((item) => (
                    <tr key={`${item.materialCode}-${item.paramCode}`}>
                      <td>
                        <span className="font-medium">{item.paramName}</span>
                        <span className="text-[11px] text-ink-3 ml-1">({item.materialName})</span>
                      </td>
                      <td className="font-mono text-[11.5px]">{item.specText}</td>
                      <td className="num whitespace-nowrap">
                        {item.count > 0 && <Tag tone="bad">{item.count} 超标</Tag>}{' '}
                        {item.warnCount > 0 && <Tag tone="warn">{item.warnCount} 预警</Tag>}
                        {item.count === 0 && item.warnCount === 0 && <Tag tone="ok">正常</Tag>}
                      </td>
                      <td className="text-[11.5px]">
                        {item.lots.length ? (
                          <div className="flex flex-col gap-0.5">
                            {item.lots.slice(0, 3).map((l) => (
                              <span key={l.code}>
                                <Link href={`/raw/${l.code}`} className="text-pri hover:underline font-mono">
                                  {l.code}
                                </Link>
                                <span className="text-bad font-mono ml-1">
                                  {l.value}{item.unit}
                                </span>
                                {l.disposition && (
                                  <span className="ml-1">
                                    <StatusTag status={l.disposition} />
                                  </span>
                                )}
                              </span>
                            ))}
                            {item.lots.length > 3 && (
                              <span className="text-ink-3">等共 {item.lots.length} 批</span>
                            )}
                          </div>
                        ) : (
                          <span className="text-ink-3">无超标</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </Card>
      </section>

      {/* ============================================================
          3. 双氰胺关键指标统计分析（Finished Product Statistical Analysis）
          ============================================================ */}
      <section className="mb-3.5">
        <Card
          title="三、双氰胺关键指标统计分析（DCDA / 钙 / 三聚氰胺 / 加热减量）"
          right={
            <span className="text-[11.5px] text-ink-3">
              仅汇总 isReportable = true 报告值 · GB/T 8170 修约与优级品过程能力
            </span>
          }
        >
          {/* 统计汇总表（含 CPU / CPL / Cpk 与过程能力评价） */}
          <div className="overflow-x-auto mb-4">
            <table className="tb border border-line-2">
              <thead>
                <tr>
                  <th>关键质量指标</th>
                  <th>参考标准</th>
                  <th className="num">N</th>
                  <th className="num">平均值</th>
                  <th className="num">范围 (Min–Max)</th>
                  <th className="num">标准差 (SD)</th>
                  <th className="num">CPU / CPL</th>
                  <th className="num">Cpk</th>
                  <th>过程能力</th>
                  <th>均值{period.compareKind}</th>
                  <th>超标 / 预警</th>
                </tr>
              </thead>
              <tbody>
                {keyParams.map((kp) => {
                  const higherIsBetter = kp.direction === 'ge';
                  const hasSpread = kp.n >= 2;
                  return (
                    <tr key={kp.code}>
                      <td>
                        <b>{kp.name}</b>
                        <span className="text-ink-3 text-[11px] ml-1">({kp.unit})</span>
                      </td>
                      <td className="font-mono text-[11.5px] text-ink-2">{kp.specRefText}</td>
                      <td className="num">{kp.n}</td>
                      <td className="num font-semibold">{fmt(kp.mean, kp.showDigits)}</td>
                      <td className="num">
                        {kp.min !== null && kp.max !== null
                          ? `${kp.min.toFixed(kp.showDigits)} – ${kp.max.toFixed(kp.showDigits)}`
                          : '—'}
                      </td>
                      <td className="num">
                        {hasSpread && kp.sd !== null ? kp.sd.toFixed(kp.showDigits + 1) : '—'}
                      </td>
                      <td className="num font-mono text-[11.5px]">{kp.capText}</td>
                      <td className="num font-semibold">
                        {kp.cpk !== null ? kp.cpk.toFixed(2) : '—'}
                      </td>
                      <td>
                        {kp.capLevel ? (
                          <Tag tone={kp.capLevel.tone}>{kp.capLevel.label}</Tag>
                        ) : kp.n < 2 ? (
                          <Tag tone="mute">样本不足</Tag>
                        ) : (
                          <Tag tone="mute">不适用</Tag>
                        )}
                      </td>
                      <td className="text-[11.5px]">
                        <DeltaBadge
                          cur={kp.mean}
                          prev={kp.prevMean}
                          unit={kp.unit ? ` ${kp.unit}` : ''}
                          digits={kp.showDigits}
                          higherIsBetter={higherIsBetter}
                          label={period.compareLabel}
                        />
                      </td>
                      <td className="whitespace-nowrap">
                        {kp.failCount > 0 && <Tag tone="bad">{kp.failCount} 超标</Tag>}{' '}
                        {kp.warnCount > 0 && <Tag tone="warn">{kp.warnCount} 预警</Tag>}
                        {kp.failCount === 0 && kp.warnCount === 0 && (
                          kp.n > 0 ? <Tag tone="ok">全部合格</Tag> : <span className="text-ink-3">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* 4项关键指标趋势图（2×2 网格，纯自研 SVG） */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5 mb-4">
            {keyParams.map((kp) => (
              <div
                key={kp.code}
                className="border border-line-2 rounded-[3px] p-3 bg-[#fcfdfe] print-avoid-break"
              >
                <div className="flex items-center justify-between mb-1.5">
                  <div className="text-[12.5px] font-semibold">
                    {kp.name} 趋势图 <span className="text-ink-3 font-normal">({kp.unit})</span>
                  </div>
                  <div className="text-[11px] text-ink-3 font-mono">
                    n={kp.n} · 均值 {fmt(kp.mean, kp.showDigits)} · SD {kp.sd !== null ? kp.sd.toFixed(kp.showDigits + 1) : '—'}
                    {kp.cpk !== null ? ` · Cpk ${kp.cpk.toFixed(2)}` : ''}
                  </div>
                </div>
                <LineChart
                  data={kp.points}
                  refLines={kp.refLines}
                  height={210}
                  digits={kp.showDigits}
                  rightPad={110}
                />
              </div>
            ))}
          </div>

          {/* 6 级产品等级分布（柱状图 + 汇总表） */}
          <div className="border-t border-line-2 pt-3.5 print-avoid-break">
            <div className="flex items-center justify-between mb-2">
              <div className="text-[12.5px] font-semibold">产品 6 级等级分布（Grade Distribution）</div>
              <div className="text-[11.5px] text-ink-3">
                已检批次 {kpi.testedBatches} 批 · 其中非 OOS 降级 <b className="text-warn">{report.downgradeCountInDist}</b> 批
              </div>
            </div>
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-center">
              <div className="xl:col-span-7">
                <BarChart
                  height={210}
                  digits={0}
                  data={[
                    ...gradeDistribution.map((g) => ({
                      x: g.grade,
                      y: g.count,
                      label: `${g.count}批`,
                      color: g.color,
                      tip: `${g.grade}: ${g.count} 批 (${g.pct.toFixed(1)}%), ${g.tons.toFixed(1)} 吨`,
                    })),
                    {
                      x: '降级(标注)',
                      y: report.downgradeCountInDist,
                      label: `${report.downgradeCountInDist}批`,
                      color: '#a76a00',
                      tip: `非OOS降级批次: ${report.downgradeCountInDist} 批`,
                    },
                  ]}
                />
              </div>
              <div className="xl:col-span-5 overflow-x-auto">
                <table className="tb border border-line-2">
                  <thead>
                    <tr>
                      <th>产品等级</th>
                      <th className="num">批次数</th>
                      <th className="num">产量(吨)</th>
                      <th className="num">占比</th>
                    </tr>
                  </thead>
                  <tbody>
                    {gradeDistribution.map((g) => (
                      <tr key={g.grade}>
                        <td>
                          {g.grade === '未定级' ? <Tag tone="bad">未定级/OOS</Tag> : <GradeTag grade={g.grade} />}
                        </td>
                        <td className="num font-medium">{g.count}</td>
                        <td className="num">{g.tons.toFixed(1)}</td>
                        <td className="num">{g.pct.toFixed(1)}%</td>
                      </tr>
                    ))}
                    <tr className="bg-warn-bg/50">
                      <td><Tag tone="warn">其中：降级批次</Tag></td>
                      <td className="num font-semibold text-warn">{report.downgradeCountInDist}</td>
                      <td className="num">—</td>
                      <td className="num">
                        {kpi.testedBatches ? `${((report.downgradeCountInDist / kpi.testedBatches) * 100).toFixed(1)}%` : '—'}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </Card>
      </section>

      {/* ============================================================
          4. OOS 与异常回顾（OOS & Deviation Review）
          ============================================================ */}
      <section className="mb-3.5 print-avoid-break">
        <Card
          title="四、OOS 与异常回顾（首检/复检轮次追溯与经理处置）"
          right={
            <div className="flex items-center gap-2 text-[11.5px]">
              <Tag tone="bad">OOS：{deviations.oosTotal} 起（已闭环 {deviations.oosClosed} / 未关闭 {deviations.oosOpen}）</Tag>
              <Tag tone="warn">非OOS降级：{deviations.downgradeTotal} 批（已闭环 {deviations.downgradeClosed} / 待处理 {deviations.downgradeOpen}）</Tag>
            </div>
          }
          noPad
        >
          {deviations.rows.length ? (
            <div className="overflow-x-auto">
              <table className="tb">
                <thead>
                  <tr>
                    <th>异常类型</th>
                    <th>编号 / 批号</th>
                    <th>发生日期</th>
                    <th>异常摘要 / 等级变化</th>
                    <th>首检 / 复检轮次（原始值保留）</th>
                    <th>根因分类 / 说明</th>
                    <th>QC&QA 经理最终处置</th>
                    <th>决定人</th>
                    <th>状态</th>
                  </tr>
                </thead>
                <tbody>
                  {deviations.rows.map((r) => (
                    <tr key={`${r.kind}-${r.refNo}`}>
                      <td>
                        <Tag tone={r.kind === 'OOS' ? 'bad' : 'warn'}>{r.kind}</Tag>
                      </td>
                      <td className="font-mono">
                        <Link href={r.link} className="text-pri hover:underline font-medium">
                          {r.refNo}
                        </Link>
                        {r.refNo !== r.batchCode && (
                          <div className="text-[11px] text-ink-3">{r.batchCode}</div>
                        )}
                      </td>
                      <td className="font-mono text-[12px]">{r.date}</td>
                      <td className="text-[12px]">{r.summary}</td>
                      <td className="font-mono text-[11.5px] text-ink-2">{r.roundsText}</td>
                      <td className="text-[12px] text-ink-2">{r.rootCause}</td>
                      <td className="text-[12px] font-medium">{r.disposition}</td>
                      <td className="text-[12px]">{r.decidedBy}</td>
                      <td>
                        <StatusTag status={r.status} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <Empty>本周期内无 OOS 调查或降级异常记录</Empty>
          )}
        </Card>
      </section>

      {/* ============================================================
          5. 附表：本期批次质量汇总明细（供核对与 CSV 导出）
          ============================================================ */}
      <section className="mb-3.5">
        <Card
          title={`五、本期批次质量汇总表（共 ${batchRows.length} 批）`}
          right={
            <ReportExportBar
              periodValue={period.value}
              periodLabel={period.label}
              batchRows={batchRows}
            />
          }
          noPad
        >
          {batchRows.length ? (
            <div className="overflow-x-auto max-h-[420px] print:max-h-none">
              <table className="tb">
                <thead>
                  <tr>
                    <th>批次号</th>
                    <th>生产日期</th>
                    <th>车间 / 班次</th>
                    <th className="num">产量(吨)</th>
                    <th>目标等级</th>
                    <th>系统定级</th>
                    <th>判定</th>
                    <th>状态</th>
                    <th className="num">双氰胺(%)</th>
                    <th className="num">钙(ppm)</th>
                    <th className="num">三聚氰胺(ppm)</th>
                    <th className="num">加热减量(%)</th>
                  </tr>
                </thead>
                <tbody>
                  {batchRows.map((b) => (
                    <tr key={b.code}>
                      <td className="font-mono">
                        <Link href={`/batches/${b.code}`} className="text-pri hover:underline font-medium">
                          {b.code}
                        </Link>
                      </td>
                      <td className="font-mono text-[12px]">{b.prodDate}</td>
                      <td className="text-[12px]">{b.workshop} · {b.shift}班</td>
                      <td className="num">{b.quantityTon.toFixed(1)}</td>
                      <td><GradeTag grade={b.targetGrade} /></td>
                      <td>{b.achievedGrade !== '—' ? <GradeTag grade={b.achievedGrade} /> : <span className="text-ink-3">—</span>}</td>
                      <td><VerdictTag verdict={b.verdict} /></td>
                      <td><StatusTag status={b.status} /></td>
                      <td className="num">{b.dcda !== null ? b.dcda.toFixed(2) : '—'}</td>
                      <td className="num">{b.ca !== null ? Math.round(b.ca) : '—'}</td>
                      <td className="num">{b.mel !== null ? Math.round(b.mel) : '—'}</td>
                      <td className="num">{b.lod !== null ? b.lod.toFixed(3) : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <Empty>所选周期内暂无生产批次数据，请切换日期或周期查看</Empty>
          )}
        </Card>
      </section>

      {/* ============================================================
          六、经理审阅与签字区（A4 管理报告尾部）
          ============================================================ */}
      <section className="bg-white border border-line rounded-[3px] p-4 print-avoid-break">
        <div className="text-[12.5px] font-semibold text-ink-2 mb-3">
          六、质量管理审阅签字（QC&QA Manager Sign-off）
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-[12px]">
          <div className="border border-line-2 rounded-[2px] p-3 bg-[#fafbfd]">
            <div className="text-ink-3 mb-1">报告审阅人</div>
            <div className="font-semibold text-[13px]">QC&QA经理 · {user.name}</div>
            <div className="text-[11px] text-ink-3 mt-1 font-mono">工号 {user.empNo} · {user.dept}</div>
          </div>
          <div className="border border-line-2 rounded-[2px] p-3 bg-[#fafbfd]">
            <div className="text-ink-3 mb-1">审阅结论与批示</div>
            <div className="text-ink-2">
              {kpi.oosOpen > 0
                ? `本期存在 ${kpi.oosOpen} 起未关闭 OOS，需持续跟踪根因与 CAPA 闭环。`
                : kpi.downgradedBatches > 0
                  ? `本期质量总体受控，存在 ${kpi.downgradedBatches} 批非 OOS 降级，已按规格降级程序管控。`
                  : '本期生产与原料质量均符合现行规格标准，过程受控。'}
            </div>
          </div>
          <div className="border border-line-2 rounded-[2px] p-3 bg-[#fafbfd] flex flex-col justify-between">
            <div className="text-ink-3">经理签字 / 日期</div>
            <div className="border-b border-dashed border-[#adb8c6] h-7 mt-2" />
            <div className="text-[11px] text-ink-3 mt-1 font-mono text-right">
              {report.generatedAt.slice(0, 10)}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
