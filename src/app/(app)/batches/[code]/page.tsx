import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { prisma } from '@/lib/db';
import { requireUser } from '@/lib/auth';
import {
  getParams, getPlan, getSpecIndex, getReportValues, evaluateBatch,
} from '@/lib/queries';
import { judge, specText, getSpec, formatValue, matchCustomer } from '@/lib/engine';
import { can, FORM_NO, HOME_PATH } from '@/lib/constants';
import {
  Card, PageTitle, InfoBar, Tag, GradeTag, StatusTag, VerdictTag, Hint,
  Stepper, GradeBar, KV, Empty, fmtDate, fmtDateTime,
} from '@/components/ui';
import { SignButton, ReasonButton } from '@/components/actions-ui';
import {
  reviewApproveAction, reviewRejectAction, requestRetestAction,
  releaseApproveAction, releaseRefuseAction, correctDataAction, startOOSAction,
} from '@/app/actions';
import { OOS_DECISIONS } from '@/lib/constants';

export const dynamic = 'force-dynamic';

const TABS = [
  ['info', '基本信息'], ['results', '检测结果'], ['grade', '定级分析'],
  ['workflow', '审核记录'], ['oos', 'OOS'], ['coa', 'COA'], ['audit', '审计追踪'], ['customer', '客户适配'],
] as const;

const FLOW = ['取样登记', '检验中', '待审核', '待放行', '已放行'];
const STEP_INDEX: Record<string, number> = {
  检验中: 1, 已退回: 1, 复检中: 1, 待审核: 2, OOS: 2, 待放行: 3, 已放行: 4, 不合格: 4,
};

export default async function BatchDetail({
  params: rp, searchParams,
}: { params: { code: string }; searchParams: { tab?: string } }) {
  const user = await requireUser();
  const code = decodeURIComponent(rp.code);
  /* 本页含未放行批次、检测轮次与审计记录，只对质量岗位开放；
     销售和仓库转到「批号查询」，那里只给已放行批次的报告值 */
  if (!can(user.role, 'specView'))
    redirect(can(user.role, 'query') ? `/sales?code=${encodeURIComponent(code)}` : HOME_PATH[user.role]);
  const tab = searchParams.tab ?? 'info';

  const batch = await prisma.batch.findUnique({
    where: { code },
    include: {
      product: true, specVersion: true, submittedBy: true, reviewedBy: true, releasedBy: true,
      samples: { include: { sampler: true } },
      results: { include: { analyst: true }, orderBy: [{ paramCode: 'asc' }, { round: 'asc' }] },
      events: { include: { actor: true }, orderBy: { createdAt: 'asc' } },
      oos: { include: { steps: { orderBy: { at: 'asc' } }, owner: true, decidedBy: true } },
      coas: { include: { approvedBy: true } },
    },
  });
  if (!batch) notFound();

  const [paramDefs, plan, specIndex, values, ev, auditLogs, customers] = await Promise.all([
    getParams(batch.productId),
    getPlan(batch.id),
    getSpecIndex(batch.specVersionId),
    getReportValues(batch.id),
    evaluateBatch(batch),
    prisma.auditLog.findMany({ where: { targetRef: { contains: batch.code } }, orderBy: { at: 'desc' } }),
    prisma.customer.findMany({ include: { limits: true } }),
  ]);

  const sample = batch.samples.find((s) => s.type === '待检样');
  const retain = batch.samples.find((s) => s.type === '留样');
  const selected = paramDefs.filter((p) => plan[p.code]);
  const specLabel = `${batch.specVersion.code} ${batch.specVersion.version}`;

  return (
    <>
      <PageTitle title="批次详情" sub={`${batch.code} · ${batch.product.name} · ${batch.status}`} />

      <div className="card">
        <InfoBar items={[
          ['产品', batch.product.name], ['生产批号', batch.code], ['样品编号', sample?.code ?? '—'],
          ['目标等级', <GradeTag key="t" grade={batch.targetGrade} />],
          ['系统判级', ev.verdict === '待检' ? <Tag key="s" tone="mute">检验中</Tag> : <GradeTag key="s" grade={batch.finalGrade ?? ev.achieved} />],
          ['生产日期', fmtDate(batch.prodDate)], ['车间 / 线', `${batch.workshop} ${batch.line}`],
          ['班次 / 班组', `${batch.shift}班 ${batch.team}`], ['数量', `${batch.quantityTon} 吨`],
          ['化验员', batch.submittedBy?.name ?? '—'], ['规格版本', specLabel],
          ['当前状态', <StatusTag key="st" status={batch.status} />],
        ]} />
        <div className="bd">
          <Stepper steps={FLOW} current={STEP_INDEX[batch.status] ?? 0} />
          {ev.verdict === 'OOS' ? (
            <Hint tone="bad">该批次存在 OOS：未达最低等级「合格品」标准，已进入调查流程。</Hint>
          ) : ev.verdict === '降级建议' ? (
            <Hint tone="warn">
              系统判级 <b>{ev.achieved}</b> 低于目标等级 <b>{batch.targetGrade}</b> → <b>降级建议（非 OOS）</b>。
              需 QC&amp;QA 经理审批降级后方可放行。
            </Hint>
          ) : ev.verdict === '待检' ? (
            <Hint>该批次尚未录入检测结果。</Hint>
          ) : (
            <Hint tone="ok">系统判级 <b>{ev.achieved}</b>，符合目标等级 {batch.targetGrade}。</Hint>
          )}
        </div>
      </div>

      <div className="card">
        <div className="flex gap-0.5 border-b border-line px-3.5 overflow-x-auto">
          {TABS.map(([k, label]) => (
            <Link key={k} href={`/batches/${batch.code}?tab=${k}`}
                  className={`px-3.5 py-2.5 text-[12.5px] border-b-2 -mb-px whitespace-nowrap ${
                    tab === k ? 'text-pri border-pri font-semibold' : 'text-ink-2 border-transparent hover:text-pri'}`}>
              {label}
            </Link>
          ))}
        </div>
        <div className="bd">
          {/* ---------------- 基本信息 ---------------- */}
          {tab === 'info' && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              <div>
                <h5 className="text-[12px] text-ink-3 mb-1.5">批次信息</h5>
                <KV rows={[
                  ['生产批号', <span key="a" className="font-mono">{batch.code}</span>],
                  ['产品', `${batch.product.name} (${batch.product.nameEn})`],
                  ['目标等级', <GradeTag key="b" grade={batch.targetGrade} />],
                  ['生产日期', fmtDate(batch.prodDate)],
                  ['车间 / 线别', `${batch.workshop} / ${batch.line}`],
                  ['班次 / 班组', `${batch.shift}班 / ${batch.team}`],
                  ['数量', `${batch.quantityTon} 吨`],
                  ['分号数量', `${batch.subLotCount} 个`],
                ]} />
              </div>
              <div>
                <h5 className="text-[12px] text-ink-3 mb-1.5">取样与留样</h5>
                <KV rows={[
                  ['样品编号', <span key="a" className="font-mono">{sample?.code ?? '—'}</span>],
                  ['取样时间', fmtDateTime(sample?.sampledAt)],
                  ['取样点', sample?.samplePoint ?? '—'],
                  ['取样人', sample?.sampler.name ?? '—'],
                  ['样品数量', sample?.quantity ?? '—'],
                  ['留样货位', retain?.retainPosition ?? '—'],
                  ['留样量', retain?.retainQty ?? '—'],
                  ['留样到期', fmtDate(retain?.retainExpireAt)],
                ]} />
              </div>
              <div>
                <h5 className="text-[12px] text-ink-3 mb-1.5">追溯与流转</h5>
                <KV rows={[
                  ['原料批号', <span key="a" className="font-mono">{batch.materialLot ?? '—'}</span>],
                  ['中间品批号', <span key="b" className="font-mono">{batch.interLot ?? '—'}</span>],
                  ['规格版本', <span key="c" className="font-mono">{specLabel}</span>],
                  ['提交', `${batch.submittedBy?.name ?? '—'} ${fmtDateTime(batch.submittedAt)}`],
                  ['审核', `${batch.reviewedBy?.name ?? '—'} ${fmtDateTime(batch.reviewedAt)}`],
                  ['放行', `${batch.releasedBy?.name ?? '—'} ${fmtDateTime(batch.releasedAt)}`],
                  ['最终等级', batch.finalGrade ?? '—'],
                  ['记录表单', <span key="d" className="font-mono">{FORM_NO}</span>],
                ]} />
              </div>
            </div>
          )}

          {/* ---------------- 检测结果 ---------------- */}
          {tab === 'results' && (
            <>
              <div className="text-[11.5px] text-ink-2 mb-2">
                规格依据：<b>{specLabel}</b>（目标等级 {batch.targetGrade}）｜ 判定方法：GB/T 8170 修约值比较法
              </div>
              <div className="overflow-auto">
                <table className="tb">
                  <thead><tr>
                    <th>序</th><th>检验项目</th><th>检测方法</th><th>仪器</th><th>规格要求</th>
                    <th className="num">检测结果</th><th>单位</th><th className="num">修约值</th>
                    <th>判定</th><th>轮次</th><th>检验人</th><th>日期</th><th>报告值</th>
                  </tr></thead>
                  <tbody>
                    {selected.flatMap((p) => {
                      const rows = batch.results.filter((r) => r.paramCode === p.code);
                      const spec = getSpec(specIndex, batch.targetGrade, p.code);
                      if (!rows.length) return [(
                        <tr key={p.code}>
                          <td className="font-mono">{p.no}</td><td><b>{p.name}</b></td>
                          <td className="text-[11.5px]">{p.method}</td><td className="font-mono">{p.instrument}</td>
                          <td className="font-mono">{specText(p, spec)}</td>
                          <td className="num">—</td><td>{p.unit || '—'}</td><td className="num">—</td>
                          <td><Tag tone="mute">待检</Tag></td><td>—</td><td>—</td><td>—</td><td>—</td>
                        </tr>
                      )];
                      return rows.map((r, k) => {
                        const raw = r.textValue ?? r.rawValue;
                        const j = judge(p, raw, spec);
                        return (
                          <tr key={r.id} className={r.round > 1 ? 'bg-[#fffdf5]' : ''}>
                            <td className="font-mono">{k ? '' : p.no}</td>
                            <td>{k ? <span className="text-ink-3">↳ 同项目</span> : <b>{p.name}</b>}</td>
                            <td className="text-[11.5px]">{r.method}</td>
                            <td className="font-mono text-[11.5px]">{r.instrument}</td>
                            <td className="font-mono">{specText(p, spec)}</td>
                            <td className="num"><b>{formatValue(p, raw)}</b></td>
                            <td>{p.unit || '—'}</td>
                            <td className="num">{j.rounded !== undefined ? j.rounded.toFixed(p.roundDigits) : '—'}</td>
                            <td><VerdictTag verdict={j.verdict} /></td>
                            <td><Tag tone={r.round > 1 ? 'warn' : 'mute'}>第{r.round}轮·{r.resultType}</Tag></td>
                            <td>{r.analyst.name}</td>
                            <td className="font-mono">{fmtDate(r.testedAt)}</td>
                            <td><Tag tone={r.isReportable ? 'ok' : 'mute'}>{r.isReportable ? '报告值' : '保留'}</Tag></td>
                          </tr>
                        );
                      });
                    })}
                  </tbody>
                </table>
              </div>
              {batch.results.some((r) => r.round > 1) && (
                <Hint tone="warn">
                  <b>数据完整性说明：</b>该批次存在多轮检测。首检原始值<b>永久保留且不可删除</b>，
                  复检值不覆盖首检值；「报告值」标记仅在 OOS 调查得出结论后由 QC&amp;QA 经理决定是否转移。
                </Hint>
              )}
            </>
          )}

          {/* ---------------- 定级分析 ---------------- */}
          {tab === 'grade' && (
            <>
              <GradeBar detail={ev.detail} achieved={ev.achieved} />
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mt-3.5">
                <div>
                  <div className={ev.verdict === '合格' ? 'hint hint-g' : ev.verdict === 'OOS' ? 'hint hint-d' : 'hint hint-w'}>
                    <b>判定结论：{ev.verdict}</b><br />
                    系统判定等级 <b>{ev.achieved ?? '未达任何等级'}</b>，目标等级 {ev.targetGrade}。
                    {ev.verdict === '降级建议' && <div>说明：本批未达目标等级，但满足更低等级要求，按<b>降级</b>处理，<b>不属于 OOS</b>。</div>}
                    {ev.verdict === 'OOS' && <div>说明：未满足最低等级「合格品」，判定为<b>真 OOS</b>，须进入调查流程。</div>}
                  </div>
                  {ev.blocker && (
                    <>
                      <h5 className="text-[12px] text-ink-3 my-2">卡级项分析 —— 距离 {ev.blocker.grade} 还差：</h5>
                      <table className="tb">
                        <thead><tr><th>检验项目</th><th className="num">实测</th><th>{ev.blocker.grade} 要求</th><th className="num">差距</th><th>说明</th></tr></thead>
                        <tbody>
                          {ev.blocker.fails.map((f) => {
                            const p = paramDefs.find((x) => x.code === f.code)!;
                            return (
                              <tr key={f.code}>
                                <td><b>{f.name}</b></td>
                                <td className="num">{String(f.value)} {f.unit}</td>
                                <td className="font-mono">{f.spec}</td>
                                <td className="num text-bad"><b>{f.gap} {f.unit}</b></td>
                                <td className="text-[11.5px]">
                                  需<b>{p.direction === 'le' ? '降低' : p.direction === 'ge' ? '提高' : '调整'}</b> {f.gap}{f.unit} 即可升级为 {ev.blocker!.grade}
                                </td>
                              </tr>
                            );
                          })}
                          {ev.blocker.missing.map((m) => (
                            <tr key={m.code}>
                              <td><b>{m.name}</b></td><td className="num">—</td><td>—</td><td className="num">—</td>
                              <td className="text-[11.5px] text-warn">{m.why}，需勾选并检测后方可判定该等级</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </>
                  )}
                </div>
                <div>
                  <h5 className="text-[12px] text-ink-3 mb-1.5">逐等级比对明细</h5>
                  <table className="tb">
                    <thead><tr><th>等级</th><th>结论</th><th>不符合项</th><th>缺项</th></tr></thead>
                    <tbody>
                      {ev.detail.map((d) => (
                        <tr key={d.grade}>
                          <td><GradeTag grade={d.grade} /></td>
                          <td><Tag tone={d.ok ? 'ok' : 'bad'}>{d.ok ? '满足' : '不满足'}</Tag></td>
                          <td className="text-[11.5px]">
                            {d.fails.length ? d.fails.map((f) => `${f.name} ${f.value}${f.unit}(要求${f.spec})`).join('；') : '—'}
                          </td>
                          <td className="text-[11.5px]">{d.missing.length ? d.missing.map((m) => m.name).join('、') : '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}

          {/* ---------------- 审核记录 ---------------- */}
          {tab === 'workflow' && (
            batch.events.length ? (
              <table className="tb">
                <thead><tr><th>时间</th><th>用户</th><th>角色</th><th>动作</th><th>状态变化</th><th>说明</th><th>电子签名</th></tr></thead>
                <tbody>
                  {batch.events.map((e) => (
                    <tr key={e.id}>
                      <td className="font-mono">{fmtDateTime(e.createdAt)}</td>
                      <td>{e.actor.name}</td><td>{e.actor.role}</td>
                      <td><b>{e.action}</b></td>
                      <td className="font-mono">{e.fromStatus} → {e.toStatus}</td>
                      <td>{e.reason ?? '—'}</td>
                      <td>{e.signed ? <Tag tone="ok">已签名</Tag> : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : <Empty>暂无审核记录</Empty>
          )}

          {/* ---------------- OOS ---------------- */}
          {tab === 'oos' && (
            batch.oos.length ? (
              <table className="tb">
                <thead><tr><th>OOS 编号</th><th>检验项目</th><th>规格</th><th className="num">原检测结果</th>
                  <th>发现时间</th><th>阶段</th><th>状态</th><th>负责人</th><th>决定</th><th>操作</th></tr></thead>
                <tbody>
                  {batch.oos.map((o) => (
                    <tr key={o.id}>
                      <td className="font-mono">{o.no}</td><td>{o.paramName}</td><td className="font-mono">{o.specText}</td>
                      <td className="num text-bad"><b>{o.originalValue} {o.unit}</b></td>
                      <td className="font-mono text-[11.5px]">{fmtDateTime(o.foundAt)}</td>
                      <td><Tag tone="info">{o.phase}</Tag></td>
                      <td><Tag tone={o.status === '已关闭' ? 'ok' : 'bad'}>{o.status}</Tag></td>
                      <td>{o.owner.name}</td><td>{o.decision ?? '—'}</td>
                      <td><Link href={`/oos/${o.no}`} className="btn btn-sm">调查</Link></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : <Empty>该批次无 OOS 记录</Empty>
          )}

          {/* ---------------- COA ---------------- */}
          {tab === 'coa' && (
            batch.coas.length ? (
              <table className="tb">
                <thead><tr><th>COA 编号</th><th>产品等级</th><th>模板</th><th>签发时间</th><th>批准人</th><th>复验日期</th><th>版本</th><th>操作</th></tr></thead>
                <tbody>
                  {batch.coas.map((c) => (
                    <tr key={c.id}>
                      <td className="font-mono">{c.no}</td><td><GradeTag grade={c.grade} /></td>
                      <td>{c.templateName}</td><td className="font-mono">{fmtDateTime(c.issuedAt)}</td>
                      <td>{c.approvedBy.name}</td><td className="font-mono">{fmtDate(c.retestDate)}</td><td>{c.version}</td>
                      <td><Link href={`/coa/${c.no}`} className="btn btn-sm btn-pri">查看</Link></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : <Empty>该批次尚未生成 COA（放行后自动生成）</Empty>
          )}

          {/* ---------------- 审计追踪 ---------------- */}
          {tab === 'audit' && (
            <>
              <div className="tbwrap">
                <table className="tb">
                  <thead><tr><th>时间</th><th>用户</th><th>角色</th><th>操作</th><th>对象</th>
                    <th>原值</th><th>新值</th><th>原因</th><th>IP</th><th>设备</th><th>签名</th></tr></thead>
                  <tbody>
                    {auditLogs.map((a) => (
                      <tr key={a.id}>
                        <td className="font-mono text-[11.5px]">{fmtDateTime(a.at)}</td>
                        <td>{a.actorName}</td><td>{a.actorRole}</td><td>{a.action}</td>
                        <td className="font-mono text-[11.5px]">{a.targetRef}</td>
                        <td className={`font-mono ${a.action === '数据更正' ? 'text-bad' : ''}`}>{a.oldValue ?? '—'}</td>
                        <td className={`font-mono ${a.action === '数据更正' ? 'text-ok' : ''}`}>{a.newValue ?? '—'}</td>
                        <td className="text-[11.5px]">{a.reason ?? '—'}</td>
                        <td className="font-mono text-[11px]">{a.ip ?? '—'}</td>
                        <td className="text-[11px]">{a.device ?? '—'}</td>
                        <td>{a.signed ? <Tag tone="ok">已签名</Tag> : '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <Hint>审计追踪为只读记录，任何角色（含 QC&amp;QA 经理）均不可修改或删除。</Hint>
            </>
          )}

          {/* ---------------- 客户适配 ---------------- */}
          {tab === 'customer' && (
            <>
              <Hint>同一批次可同时比对多个客户的专用规格，判断可供货范围。</Hint>
              <table className="tb">
                <thead><tr><th>客户</th><th>要求等级</th><th>客户规格版本</th><th>比对结果</th><th>不符合 / 缺项</th></tr></thead>
                <tbody>
                  {customers.map((c) => {
                    const m = matchCustomer(paramDefs, c.limits, values);
                    const bad = m.rows.filter((r) => r.status !== '符合');
                    return (
                      <tr key={c.id}>
                        <td><b>{c.name}</b></td>
                        <td><GradeTag grade={c.requiredGrade} /></td>
                        <td className="font-mono">{c.specVersion}</td>
                        <td><Tag tone={m.ok ? 'ok' : 'bad'}>{m.ok ? '符合' : '不符合'}</Tag></td>
                        <td className="text-[11.5px]">
                          {bad.length ? bad.map((r) => `${r.name} ${r.value === null ? '（缺项）' : `${r.value}${r.unit}`} / 要求 ${r.limitText}`).join('；') : '—'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </>
          )}
        </div>
      </div>

      {/* ---------------- 操作栏 ---------------- */}
      <div className="flex flex-wrap gap-2 justify-end mb-8">
        {(batch.status === '检验中' || batch.status === '已退回' || batch.status === '复检中') && (
          <Link href={`/tests/entry/${batch.code}`} className="btn btn-pri">录入检测结果</Link>
        )}

        {batch.status === '待审核' && can(user.role, 'review') && (
          <>
            <ReasonButton label="退回修改" variant="bad" title="退回修改"
              hint="退回后批次返回化验员处，可重新录入并再次提交。退回原因将永久记入审计追踪。"
              placeholder="例：钙含量与平行样偏差过大，要求复测"
              fields={<input type="hidden" name="batchCode" value={batch.code} />}
              action={reviewRejectAction} />
            <ReasonButton label="要求复检" title="要求复检"
              hint="复检结果将作为新一轮记录保存，不会覆盖首检原始值。"
              fields={<>
                <input type="hidden" name="batchCode" value={batch.code} />
                <label className="lbl mt-2">复检项目</label>
                <select name="paramCode" className="fi">
                  {selected.map((p) => <option key={p.code} value={p.code}>{p.name}</option>)}
                </select>
              </>}
              action={requestRetestAction} />
            <ReasonButton label="启动 OOS" variant="bad" title="启动 OOS 调查"
              hint="手动发起 OOS 调查（通常由系统在超出最低标准时自动触发）。"
              fields={<input type="hidden" name="batchCode" value={batch.code} />}
              action={startOOSAction} />
            <SignButton label="审核通过" variant="ok" title="审核检测结果"
              meaning="本人已复核全部检测结果、规格判定与原始记录，确认数据准确完整"
              target={`${batch.code} / ${sample?.code ?? ''}`}
              warning={<>审核通过后批次将进入<b>待放行</b>状态，由 QC&amp;QA 经理做最终放行决定。</>}
              extra={<div className={`mt-3 ${ev.verdict === '合格' ? 'hint hint-g' : 'hint hint-w'}`}>
                系统判级 <b>{ev.achieved ?? '—'}</b> ｜ 目标 {batch.targetGrade} ｜ 结论 <b>{ev.verdict}</b>
              </div>}
              fields={<input type="hidden" name="batchCode" value={batch.code} />}
              action={reviewApproveAction}
              disabled={batch.submittedById === user.id}
              disabledReason={batch.submittedById === user.id ? '不可审核本人录入的数据（审核人 ≠ 录入人）' : undefined} />
          </>
        )}

        {batch.status === '待放行' && can(user.role, 'release') && (
          <>
            <SignButton label="拒绝放行" variant="bad" title="拒绝放行"
              meaning="本人决定拒绝本批次放行，并对该决定负责"
              target={batch.code}
              warning={<>拒绝放行后批次进入<b>不合格</b>状态，销售不可查询。</>}
              fields={<>
                <input type="hidden" name="batchCode" value={batch.code} />
                <label className="lbl mt-3">处理决定</label>
                <select name="decision" className="fi">
                  {['不放行 — 待进一步处理', '重新取样', '复检', '返工', '降级', '报废'].map((d) => <option key={d}>{d}</option>)}
                </select>
                <label className="lbl mt-2">拒绝原因（必填）</label>
                <textarea name="reason" required rows={3} className="fi" />
              </>}
              action={releaseRefuseAction} />
            <SignButton label="批准放行" variant="ok" title="批准质量放行"
              meaning="本人作为 QC&QA 经理，批准本批次质量放行并对放行决定负责"
              target={`${batch.code} / ${sample?.code ?? ''}`}
              warning={<>批准放行后：正式质量数据<b>锁定</b> → 自动生成 COA → 销售可查询 → 数据进入统计分析 → 生成审计记录。</>}
              extra={<div className={`mt-3 ${ev.verdict === '降级建议' ? 'hint hint-w' : 'hint hint-g'}`}>
                系统判级 <b>{ev.achieved ?? '—'}</b> ｜ 目标 {batch.targetGrade}
                {ev.verdict === '降级建议' && (
                  <div><b>本次放行同时批准降级：{batch.targetGrade} → {ev.achieved}</b>
                    （卡级项：{ev.blocker?.fails.map((f) => `${f.name} ${f.value}${f.unit}`).join('、') ?? '—'}）</div>
                )}
              </div>}
              fields={<input type="hidden" name="batchCode" value={batch.code} />}
              action={releaseApproveAction}
              disabled={batch.reviewedById === user.id}
              disabledReason={batch.reviewedById === user.id ? '不可放行本人审核的批次（放行人 ≠ 审核人）' : undefined} />
          </>
        )}

        {can(user.role, 'correct') && ['待审核', '待放行', '已放行'].includes(batch.status) && (
          <SignButton label="更正数据" title="更正已提交数据"
            meaning="本人确认此次数据更正真实、必要，并对更正内容负责"
            target={batch.code}
            warning={<>更正操作将<b>永久保留原始值</b>，系统同时记录原值、新值、修改人、时间与原因。已提交数据不可删除。</>}
            fields={<>
              <input type="hidden" name="batchCode" value={batch.code} />
              <label className="lbl mt-3">检验项目</label>
              <select name="paramCode" className="fi">
                {selected.map((p) => (
                  <option key={p.code} value={p.code}>
                    {p.name}（当前报告值 {formatValue(p, values[p.code] ?? null)}{p.unit}）
                  </option>
                ))}
              </select>
              <label className="lbl mt-2">更正后数值</label>
              <input name="newValue" className="fi" required placeholder="输入更正后的数值" />
              <label className="lbl mt-2">更正原因（必填，将永久记录）</label>
              <textarea name="reason" required rows={3} className="fi"
                        placeholder="例：录入错误 — 滴定读数抄录有误，经复核原始记录更正" />
            </>}
            action={correctDataAction} />
        )}

        {batch.status === '已放行' && batch.coas[0] && (
          <Link href={`/coa/${batch.coas[0].no}`} className="btn btn-pri">查看 COA</Link>
        )}
      </div>
    </>
  );
}
