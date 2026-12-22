import Link from 'next/link';
import { notFound } from 'next/navigation';
import { prisma } from '@/lib/db';
import { requirePagePermission } from '@/lib/auth';
import { can, OOS_CAUSES, OOS_DECISIONS, OOS_PHASES } from '@/lib/constants';
import { Card, PageTitle, InfoBar, Tag, Hint, Stepper, fmtDateTime } from '@/components/ui';
import { SignButton, ReasonButton } from '@/components/actions-ui';
import { oosRecordAction, oosRetestAction, oosDecideAction } from '@/app/actions';

export const dynamic = 'force-dynamic';

export default async function OOSDetail({ params }: { params: { no: string } }) {
  const user = await requirePagePermission('specView');
  const no = decodeURIComponent(params.no);
  const oos = await prisma.oOS.findUnique({
    where: { no },
    include: { batch: true, owner: true, decidedBy: true, steps: { orderBy: { at: 'asc' } } },
  });
  if (!oos) notFound();

  const results = await prisma.testResult.findMany({
    where: { batchId: oos.batchId, paramCode: oos.paramCode },
    orderBy: { round: 'asc' }, include: { analyst: true },
  });
  const first = results.find((r) => r.round === 1);
  const retests = results.filter((r) => r.round > 1);
  const closed = oos.status === '已关闭';

  return (
    <>
      <PageTitle title={`OOS 调查 · ${oos.no}`}
        sub={<Link href={`/batches/${oos.batch.code}`} className="text-pri hover:underline">{oos.batch.code}</Link>} />

      <div className="card">
        <InfoBar items={[
          ['OOS 编号', oos.no], ['批号', oos.batch.code], ['检验项目', oos.paramName],
          ['规格要求', oos.specText], ['原检测结果', `${oos.originalValue} ${oos.unit}`],
          ['发现时间', fmtDateTime(oos.foundAt)],
          ['当前状态', <Tag key="s" tone={closed ? 'ok' : 'bad'}>{oos.status}</Tag>],
          ['调查负责人', oos.owner.name],
          ['最终决定', oos.decision ?? '—'],
        ]} />
        <div className="bd">
          <Stepper steps={[...OOS_PHASES]} current={OOS_PHASES.indexOf(oos.phase as never)} />
        </div>
      </div>

      {retests.length > 0 && (
        <Card title="原始结果 vs 复检结果 —— 数据完整性">
          <div className="grid grid-cols-1 md:grid-cols-[1fr_auto_1fr] gap-3 items-center bg-[#fafbfd] border border-line p-3 rounded-[2px]">
            <div className="bg-bad-bg border border-[#f0c9c6] rounded-[2px] p-3 text-center">
              <div className="text-[11px] text-ink-3">首检（第 1 轮）· {first?.analyst.name}</div>
              <div className="text-[17px] font-semibold font-mono">{first?.rawValue} {oos.unit}</div>
              <div className="text-[11px] text-ink-3 mt-1">永久保留 · 不可删除 · 不可覆盖</div>
              <div className="mt-1">{first?.isReportable ? <Tag tone="ok">当前报告值</Tag> : <Tag tone="mute">保留</Tag>}</div>
            </div>
            <div className="text-center text-[20px] text-ink-3">＋</div>
            <div className="bg-ok-bg border border-[#c3e2ce] rounded-[2px] p-3 text-center">
              {retests.map((r) => (
                <div key={r.id} className="mb-2 last:mb-0">
                  <div className="text-[11px] text-ink-3">第 {r.round} 轮 · {r.resultType} · {r.analyst.name}</div>
                  <div className="text-[17px] font-semibold font-mono">{r.rawValue} {oos.unit}</div>
                  <div className="text-[11px] text-ink-3">{fmtDateTime(r.testedAt)} · {r.note}</div>
                  <div className="mt-1">{r.isReportable ? <Tag tone="ok">当前报告值</Tag> : <Tag tone="mute">保留</Tag>}</div>
                </div>
              ))}
            </div>
          </div>
          <Hint>
            系统<b>同时保存</b>全部轮次的数值。复检值不替代首检值；「报告值」标记仅在 OOS 调查得出明确结论后，
            由 QC&amp;QA 经理的最终决定触发转移，且转移动作本身也进入审计追踪。
          </Hint>
        </Card>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-3.5">
        <Card title="调查过程记录" noPad>
          <table className="tb">
            <thead><tr><th>时间</th><th>人员</th><th>动作</th><th>说明</th></tr></thead>
            <tbody>
              {oos.steps.map((s) => (
                <tr key={s.id}>
                  <td className="font-mono text-[11.5px]">{fmtDateTime(s.at)}</td>
                  <td>{s.actorName}</td><td><b>{s.action}</b></td>
                  <td className="text-[11.5px]">{s.note ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>

        <Card title="根因分析与处理">
          <div className="text-[12px] mb-3">
            <div className="mb-1"><span className="text-ink-3">原因类别：</span><b>{oos.causeCategory ?? '未确定'}</b></div>
            <div><span className="text-ink-3">调查结论：</span>{oos.conclusion ?? '—'}</div>
          </div>
          {oos.decision ? (
            <Hint tone="ok">
              最终决定：<b>{oos.decision}</b> ｜ 批准人 {oos.decidedBy?.name} ｜ {fmtDateTime(oos.decidedAt)}
            </Hint>
          ) : (
            <div className="flex flex-wrap gap-2">
              {can(user.role, 'oos') && !closed && (
                <>
                  <ReasonButton label="记录调查" variant="pri" title="记录实验室调查"
                    hint="记录调查过程与初步结论；调查记录进入审计追踪。"
                    fields={<>
                      <input type="hidden" name="oosNo" value={oos.no} />
                      <label className="lbl mt-2">原因类别</label>
                      <select name="cause" className="fi">{OOS_CAUSES.map((c) => <option key={c}>{c}</option>)}</select>
                      <label className="lbl mt-2">调查结论</label>
                      <textarea name="conclusion" rows={3} className="fi"
                        defaultValue="实验室调查未发现差错；核查仪器校准记录、标准液有效期与计算过程均正常。" />
                    </>}
                    action={oosRecordAction} />

                  <SignButton label="录入复检结果" title={`录入复检结果 — ${oos.paramName}`}
                    meaning="本人确认复检结果由本人检测并录入，数据真实完整"
                    target={`${oos.batch.code} / ${oos.paramName}`}
                    warning={<>复检结果将作为<b>第 {results.length + 1} 轮</b>记录追加保存。首检值 <b>{oos.originalValue}{oos.unit}</b> 永久保留、不被覆盖。</>}
                    fields={<>
                      <input type="hidden" name="oosNo" value={oos.no} />
                      <label className="lbl mt-3">复检数值</label>
                      <input name="value" className="fi" required placeholder="输入复检结果" />
                      <label className="lbl mt-2">复检说明</label>
                      <input name="reason" className="fi" defaultValue="原留样双平行复检" />
                    </>}
                    action={oosRetestAction} />
                </>
              )}
              {can(user.role, 'oosFinal') && !closed && (
                <SignButton label="最终决定并关闭" variant="ok" title="OOS 最终处理决定"
                  meaning="本人作为 QC&QA 经理，对本次 OOS 调查结论与处理决定负责"
                  target={`${oos.no} / ${oos.batch.code}`}
                  warning={<>OOS 最终处理决定属关键质量决策，须电子签名；决定后 OOS 关闭且不可修改。</>}
                  extra={<div className="mt-3 border border-line border-l-[3px] border-l-pri bg-[#f7f9fc] px-3 py-2.5 text-[12px]">
                    首检值 <b>{oos.originalValue}{oos.unit}</b>（永久保留）
                    {retests.length > 0 && <> ｜ 最新复检值 <b>{retests[retests.length - 1].rawValue}{oos.unit}</b></>}
                    <div className="mt-1 text-ink-3">选择「放行」或「降级」将把报告值转移至最新复检轮次，转移动作记入审计追踪。</div>
                  </div>}
                  fields={<>
                    <input type="hidden" name="oosNo" value={oos.no} />
                    <label className="lbl mt-3">原因类别</label>
                    <select name="cause" className="fi" defaultValue={oos.causeCategory ?? OOS_CAUSES[7]}>
                      {OOS_CAUSES.map((c) => <option key={c}>{c}</option>)}
                    </select>
                    <label className="lbl mt-2">调查结论 / CAPA</label>
                    <textarea name="conclusion" rows={3} className="fi" defaultValue={oos.conclusion ?? ''} />
                    <label className="lbl mt-2">最终处理决定</label>
                    <select name="decision" className="fi">{OOS_DECISIONS.map((d) => <option key={d}>{d}</option>)}</select>
                  </>}
                  action={oosDecideAction} />
              )}
              {!can(user.role, 'oos') && <Hint tone="warn">您的角色「{user.role}」无 OOS 处理权限，本页为只读。</Hint>}
            </div>
          )}
        </Card>
      </div>
    </>
  );
}
