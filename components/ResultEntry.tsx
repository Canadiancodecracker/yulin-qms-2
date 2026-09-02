'use client';
/* ============================================================
   检测结果录入（核心交互页）
   - 检验方案勾选制：基本项 1–9 / 选择项 10–13
   - 输入即判定：GB/T 8170 修约 → 合格 / 预警 / 超标
   - 实时自动定级：显示可达最高等级、卡级项与差距
   - TAT：并行关键路径与完成进度
   ============================================================ */
import { useMemo, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import {
  buildSpecIndex, getSpec, judge, specText, evaluateGrade, computeTat,
  type ParamDef, type SpecDef, type PlanMap, type ValueMap,
} from '@/lib/engine';
import { SignButton, type ActionResult } from './actions-ui';
import { Tag, GradeBar } from './ui';
import { BarChart } from './charts';

export function ResultEntry({
  batchCode, sampleCode, targetGrade, specLabel, params, specs, plan: initPlan,
  values: initValues, locked, grades, onSubmit, onSaveDraft, onTogglePlan, onRequestCorrection,
}: {
  batchCode: string; sampleCode: string; targetGrade: string; specLabel: string;
  params: ParamDef[]; specs: SpecDef[]; plan: PlanMap; values: ValueMap;
  locked: boolean; grades: string[];
  onSubmit: (fd: FormData) => Promise<ActionResult>;
  onSaveDraft: (fd: FormData) => Promise<ActionResult>;
  onTogglePlan: (fd: FormData) => Promise<ActionResult>;
  onRequestCorrection: (fd: FormData) => Promise<ActionResult>;
}) {
  const [values, setValues] = useState<ValueMap>(initValues);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [plan, setPlan] = useState<PlanMap>(initPlan);
  const [msg, setMsg] = useState('');
  const [pending, start] = useTransition();
  const router = useRouter();

  const specIndex = useMemo(() => buildSpecIndex(specs), [specs]);
  const selected = params.filter((p) => plan[p.code]);
  const evalResult = useMemo(
    () => evaluateGrade({ params, specIndex, plan, values, targetGrade, grades }),
    [params, specIndex, plan, values, targetGrade, grades],
  );
  const tat = useMemo(() => computeTat(params, plan), [params, plan]);
  const done = selected.filter((p) => values[p.code] !== undefined && values[p.code] !== '');
  const payload = JSON.stringify({ values, notes, plan });

  const setVal = (code: string, raw: string, isText: boolean) => {
    setValues((v) => ({
      ...v,
      [code]: raw === '' ? undefined : isText ? raw : Number.isNaN(Number(raw)) ? undefined : Number(raw),
    }));
  };

  const togglePlan = (code: string, on: boolean) => {
    setPlan((p) => ({ ...p, [code]: on }));
    if (!on) setValues((v) => { const n = { ...v }; delete n[code]; return n; });
    const fd = new FormData();
    fd.set('batchCode', batchCode); fd.set('paramCode', code); fd.set('selected', String(on));
    start(async () => { await onTogglePlan(fd); router.refresh(); });
  };

  return (
    <>
      {locked && (
        <div className="hint hint-w">
          该批次检测结果已<b>锁定</b>，化验员不可直接修改。如需更正请点击下方「申请更正」，
          由化验室主任或 QC&amp;QA 经理审批处理，原始值将永久保留。
        </div>
      )}

      {/* ---------- 检验方案 ---------- */}
      <div className="card">
        <h4>
          检验方案（已勾选 {selected.length} / {params.length} 项）
          <span className="ml-auto font-normal text-[11.5px] text-ink-3">
            基本项 1–9 默认必检 ｜ 选择项 10–13 按客户要求勾选
          </span>
        </h4>
        <div className="bd">
          <div className="flex flex-wrap gap-x-4 gap-y-1.5">
            {params.map((p) => (
              <label key={p.code} className="flex items-center gap-1.5 min-w-[160px] cursor-pointer select-none text-[12.5px]">
                <input type="checkbox" className="w-3.5 h-3.5 accent-[#1f5fa8]" disabled={locked}
                       checked={!!plan[p.code]} onChange={(e) => togglePlan(p.code, e.target.checked)} />
                <span className={plan[p.code] ? '' : 'text-[#9aa4b0]'}>{p.no}. {p.name}</span>
                <Tag tone={p.isBase ? 'info' : 'mute'}>{p.isBase ? '基本' : '选择'}</Tag>
              </label>
            ))}
          </div>
          <div className="hint hint-g mt-3 mb-0">
            勾选项<b>直接决定可判定的最高等级</b>：某等级要求检测的项目若未勾选，系统将判定该等级「数据不足」。
            例如不检抽滤试验黑渣数量，则无法判为电子级或医药级。
          </div>
        </div>
      </div>

      {/* ---------- 结果录入 ---------- */}
      <div className="card">
        <h4>
          检测结果录入
          <span className="ml-auto font-normal text-[11.5px] text-ink-3">
            规格依据：{specLabel} · 目标等级 {targetGrade} · 判定采用 GB/T 8170 修约值比较法
          </span>
        </h4>
        <div className="overflow-auto">
          <table className="tb">
            <thead>
              <tr>
                <th className="w-9">序</th><th>检验项目</th><th>检测方法</th><th>规格要求</th>
                <th className="w-[130px]">检测结果</th><th>单位</th><th className="num">修约值</th>
                <th>判定</th><th>仪器编号</th><th className="num">标准时长</th><th>备注</th>
              </tr>
            </thead>
            <tbody>
              {selected.map((p) => {
                const s = getSpec(specIndex, targetGrade, p.code);
                const v = values[p.code];
                const j = judge(p, v, s);
                const border =
                  j.verdict === '合格' ? 'border-[#9fc9ae] bg-[#f4faf6]'
                  : j.verdict === '预警' ? 'border-[#e2b768] bg-[#fefaf1]'
                  : j.verdict === '超标' ? 'border-[#dd9a95] bg-[#fdf3f2]'
                  : 'border-[#c8d0da] bg-[#fffef8]';
                const tone = j.verdict === '合格' ? 'ok' : j.verdict === '预警' ? 'warn'
                  : j.verdict === '超标' ? 'bad' : 'mute';
                return (
                  <tr key={p.code}>
                    <td className="font-mono">{p.no}</td>
                    <td>
                      <b>{p.name}</b>
                      <div className="text-[10.5px] text-ink-3">{p.nameEn}</div>
                    </td>
                    <td className="text-[11.5px]">{p.method}</td>
                    <td className="font-mono">
                      {specText(p, s)}
                      {s && !s.notTested && (s.warnHigh !== null || s.warnLow !== null) && p.direction !== 'range' && (
                        <div className="text-[10.5px] text-warn">
                          预警 {p.direction === 'ge' ? `<${s.warnLow}` : `>${s.warnHigh}`}
                        </div>
                      )}
                    </td>
                    <td>
                      {p.direction === 'text' ? (
                        <select className={`px-1.5 py-1 border rounded-[2px] outline-none ${border}`}
                                disabled={locked} value={(v as string) ?? ''}
                                onChange={(e) => setVal(p.code, e.target.value, true)}>
                          <option value="">—</option>
                          <option>白色结晶</option><option>微黄色结晶</option><option>结块</option>
                        </select>
                      ) : (
                        <input className={`w-24 px-2 py-1 border rounded-[2px] text-right font-mono outline-none focus:ring-2 focus:ring-pri-soft ${border}`}
                               disabled={locked} value={v === undefined || v === null ? '' : String(v)}
                               inputMode="decimal" placeholder="输入"
                               onChange={(e) => setVal(p.code, e.target.value, false)} />
                      )}
                    </td>
                    <td>{p.unit || '—'}</td>
                    <td className="num">{j.rounded !== undefined ? j.rounded.toFixed(p.roundDigits) : '—'}</td>
                    <td>
                      <Tag tone={tone as 'ok' | 'warn' | 'bad' | 'mute'}>{j.verdict}</Tag>
                      {j.verdict === '超标' && j.gap !== undefined && (
                        <div className="text-[10.5px] text-bad">超 {j.gap}{p.unit}</div>
                      )}
                    </td>
                    <td className="font-mono text-[11.5px]">{p.instrument}</td>
                    <td className="num">{p.durationH} h</td>
                    <td>
                      <input className="w-24 px-2 py-1 border border-line rounded-[2px] outline-none text-[12px]"
                             disabled={locked} placeholder="备注" value={notes[p.code] ?? ''}
                             onChange={(e) => setNotes((n) => ({ ...n, [p.code]: e.target.value }))} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div className="bd flex items-center gap-3.5">
          <div className="flex-1 h-[5px] bg-line-2 rounded overflow-hidden">
            <i className="block h-full bg-pri" style={{ width: `${selected.length ? (done.length / selected.length) * 100 : 0}%` }} />
          </div>
          <div className="text-[12px] text-ink-2">已录入 <b>{done.length}</b> / {selected.length} 项</div>
        </div>
      </div>

      {/* ---------- 自动定级 + TAT ---------- */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
        <div className="card">
          <h4>自动定级结果<span className="ml-auto font-normal text-[11.5px] text-ink-3">实时计算</span></h4>
          <div className="bd">
            <GradeBar detail={evalResult.detail} achieved={evalResult.achieved} />
            <div className="mt-3">
              {evalResult.verdict === '待检' ? (
                <div className="py-4 text-center text-ink-3 text-[12.5px]">录入检测结果后自动判级</div>
              ) : evalResult.verdict === 'OOS' ? (
                <>
                  <div className="hint hint-d">
                    <b>⚠ 未达到任何等级标准 → 触发 OOS</b><br />
                    不满足最低等级「合格品」要求，提交后系统将自动创建 OOS 记录并进入调查流程。
                  </div>
                  <table className="w-full text-[12px]">
                    <tbody>
                      {evalResult.detail[evalResult.detail.length - 1].fails.map((f) => (
                        <tr key={f.code}>
                          <td className="text-ink-3 py-1 pr-2">{f.name}</td>
                          <td className="py-1">
                            <b className="text-bad">{String(f.value)}{f.unit}</b> ／ 要求 {f.spec}
                            {f.gap !== undefined && <> ／ 超出 {f.gap}{f.unit}</>}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </>
              ) : (
                <>
                  <div className={evalResult.verdict === '合格' ? 'hint hint-g' : 'hint hint-w'}>
                    系统判定等级：<b className="text-[15px]">{evalResult.achieved}</b>
                    ｜ 目标等级：{targetGrade} ｜ <Tag tone={evalResult.verdict === '合格' ? 'ok' : 'warn'}>{evalResult.verdict}</Tag>
                    {evalResult.verdict === '降级建议' && (
                      <div className="mt-1 text-[12px]">
                        未达目标等级但满足更低等级 → <b>按降级处理，不属于 OOS</b>，需 QC&amp;QA 经理审批降级。
                      </div>
                    )}
                  </div>
                  {evalResult.blocker ? (
                    <>
                      <div className="text-[12px] text-ink-2 mb-1">
                        距离升级为 <b>{evalResult.blocker.grade}</b> 的卡级项：
                      </div>
                      <table className="w-full text-[12px]">
                        <tbody>
                          {evalResult.blocker.fails.map((f) => (
                            <tr key={f.code}>
                              <td className="text-ink-3 py-1 pr-2 whitespace-nowrap">{f.name}</td>
                              <td className="py-1">
                                <b>{String(f.value)}{f.unit}</b> ／ {evalResult.blocker!.grade}要求 {f.spec} ／{' '}
                                <span className="text-bad">
                                  需{params.find((p) => p.code === f.code)?.direction === 'le' ? '降低' : '提高'} {f.gap}{f.unit}
                                </span>
                              </td>
                            </tr>
                          ))}
                          {evalResult.blocker.missing.map((m) => (
                            <tr key={m.code}>
                              <td className="text-ink-3 py-1 pr-2 whitespace-nowrap">{m.name}</td>
                              <td className="py-1 text-warn">{m.why}（勾选并检测后方可判为 {evalResult.blocker!.grade}）</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </>
                  ) : (
                    <div className="hint hint-g">已达到最高等级「{grades[0]}」。</div>
                  )}
                </>
              )}
            </div>
          </div>
        </div>

        <div className="card">
          <h4>检验进度与用时</h4>
          <div className="bd">
            <table className="w-full text-[12px] mb-2">
              <tbody>
                <tr><td className="text-ink-3 py-1 w-[120px]">已勾选项目</td><td className="font-semibold">{tat.items.length} 项</td></tr>
                <tr><td className="text-ink-3 py-1">并行关键路径</td><td className="font-semibold">{tat.parallelH} h（{tat.bottleneck?.name}）</td></tr>
                <tr><td className="text-ink-3 py-1">串行合计工时</td><td className="font-semibold">{tat.serialH} h</td></tr>
                <tr><td className="text-ink-3 py-1">已完成 / 剩余</td><td className="font-semibold">{done.length} 项 / {tat.items.length - done.length} 项</td></tr>
              </tbody>
            </table>
            <BarChart height={180} digits={2}
              data={tat.items.map((p) => ({
                x: p.name.slice(0, 3), y: p.durationH, label: `${p.durationH}h`,
                color: values[p.code] !== undefined && values[p.code] !== '' ? '#2f7d4f' : '#c3ccd8',
                tip: `${p.name}\n标准时长 ${p.durationH} h\n${values[p.code] !== undefined ? '已完成' : '待检测'}`,
              }))} />
            <div className="text-[11.5px] text-ink-3">绿色 = 已录入结果 ｜ 灰色 = 待检测</div>
          </div>
        </div>
      </div>

      {msg && <div className="hint hint-g">{msg}</div>}

      {/* ---------- 操作 ---------- */}
      <div className="flex gap-2 justify-end mb-8">
        {locked ? (
          <SignButton
            label="申请更正" variant="default" title="申请数据更正"
            meaning="本人申请对已锁定的检测结果进行更正，并对申请内容真实性负责"
            target={`${batchCode} / ${sampleCode}`}
            warning={<>已提交的检测结果不可由化验员直接修改。提交申请后由化验室主任或 QC&amp;QA 经理处理，<b>原始值永久保留</b>。</>}
            fields={
              <div className="mt-3">
                <input type="hidden" name="batchCode" value={batchCode} />
                <label className="lbl">更正原因（必填）</label>
                <textarea name="reason" required rows={3} className="fi"
                          placeholder="例：滴定读数抄录有误，经复核原始记录确认" />
              </div>
            }
            action={onRequestCorrection}
          />
        ) : (
          <>
            <form action={(fd) => start(async () => {
              const r = await onSaveDraft(fd);
              setMsg(r.message); router.refresh();
            })}>
              <input type="hidden" name="batchCode" value={batchCode} />
              <input type="hidden" name="payload" value={payload} />
              <button className="btn" disabled={pending}>{pending ? '保存中…' : '保存草稿'}</button>
            </form>

            <SignButton
              label="提交审核" variant="pri" title="提交检测结果"
              meaning="本人确认以上检测结果由本人检测并录入，数据真实完整"
              target={`${batchCode} / ${sampleCode}`}
              warning={<>提交后检测结果将被<b>锁定</b>，您将不能直接修改。如需更正须提交「申请更正」由主任或经理处理。</>}
              extra={
                <div className={`mt-3 ${evalResult.verdict === '合格' ? 'hint hint-g'
                  : evalResult.verdict === 'OOS' ? 'hint hint-d' : 'hint hint-w'}`}>
                  系统自动判级：<b>{evalResult.achieved ?? '未达任何等级'}</b> ｜ 目标 {targetGrade} ｜ 结论 <b>{evalResult.verdict}</b>
                  {evalResult.verdict === 'OOS' && <div>提交后将自动创建 OOS 记录并通知化验室主任启动调查。</div>}
                  {evalResult.verdict === '降级建议' && <div>不属于 OOS，将按降级流程由 QC&amp;QA 经理审批。</div>}
                </div>
              }
              fields={<>
                <input type="hidden" name="batchCode" value={batchCode} />
                <input type="hidden" name="payload" value={payload} />
              </>}
              action={onSubmit}
              disabled={done.length < selected.length}
              disabledReason={done.length < selected.length ? '尚有必检项目未录入结果' : undefined}
            />
          </>
        )}
      </div>
    </>
  );
}
