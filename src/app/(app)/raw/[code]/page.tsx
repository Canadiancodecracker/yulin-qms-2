import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requirePermission } from '@/lib/auth';
import { getRawLot, evaluateLot, rawSpecText, type RawParamRow } from '@/lib/raw';
import { can, RAW_DISPOSITION, RAW_STATUS_STEP, type RawStatus } from '@/lib/constants';
import { Card, PageTitle, InfoBar, Hint, Stepper, fmtDate, fmtDateTime } from '@/components/ui';
import { SignButton, ReasonButton } from '@/components/actions-ui';
import { ParamIcon, VerdictBadge, VerdictIcon, Icon, C } from '@/components/icons';
import { submitRawAction, reviewRawAction, rejectRawAction } from '@/app/actions';
import { RawEntry, type EntryParam } from './entry';

export const dynamic = 'force-dynamic';

const STEPS = ['登记', '检测录入', '待审核', '审核完成'];

export default async function RawLotPage({ params }: { params: { code: string } }) {
  const u = await requirePermission('rawView');
  const lot = await getRawLot(decodeURIComponent(params.code));
  if (!lot) notFound();

  const ev = evaluateLot(lot);
  const editable =
    can(u.role, 'rawEntry') && ['待检验', '检验中', '已退回'].includes(lot.status);
  const reviewable =
    can(u.role, 'rawReview') && lot.status === '待审核' && lot.enteredById !== u.id;
  const submittable =
    can(u.role, 'rawEntry') && ['检验中', '已退回'].includes(lot.status) && !ev.missing.length;

  const entryParams: EntryParam[] = lot.material.params.map((p) => {
    const item = ev.items.find((i) => i.param.code === p.code);
    return {
      code: p.code, name: p.name, unit: p.unit, note: p.note,
      method: p.method, direction: p.direction,
      limitLow: p.limitLow, limitHigh: p.limitHigh,
      warnLow: p.warnLow, warnHigh: p.warnHigh,
      roundDigits: p.roundDigits, showDigits: p.showDigits,
      spec: rawSpecText(p as RawParamRow),
      value: item?.value ?? null,
    };
  });

  return (
    <>
      <div className="flex items-center gap-2.5 mb-1">
        <Link href="/raw" className="text-pri text-[12.5px] hover:underline">← 原料检测</Link>
      </div>

      <div className="flex flex-wrap items-center gap-3 mb-3">
        <span className="w-[46px] h-[46px] rounded-[10px] flex items-center justify-center shrink-0"
              style={{ background: lot.material.code === 'CO2' ? C.tealL : C.brownL }}>
          <ParamIcon shape={lot.material.code === 'CO2' ? 'gas' : 'carbide'} size={30} />
        </span>
        <div>
          <h1 className="text-[19px] font-semibold leading-tight">
            {lot.material.name} <span className="font-mono">{lot.code}</span>
          </h1>
          <div className="text-[12.5px] text-ink-3 mt-0.5">
            批号 {lot.lotNo}{lot.shift ? ` · ${lot.shift}班` : ''} · 生产日期 {fmtDate(lot.prodDate)}
          </div>
        </div>
        <div className="ml-auto flex items-center gap-2">
          <VerdictBadge verdict={lot.status} size="lg" />
          {lot.disposition && <VerdictBadge verdict={lot.disposition} size="lg" />}
        </div>
      </div>

      <Card noPad>
        <InfoBar items={[
          ['原料品种', lot.material.name],
          ['生产批号', <span key="a" className="font-mono">{lot.lotNo}</span>],
          ['班次', lot.shift ?? '—'],
          ['车间 / 工段', lot.workshop ?? '—'],
          ['数量', lot.qty ? `${lot.qty} ${lot.material.unit}` : '—'],
          ['录入人', lot.enteredBy ? `${lot.enteredBy.name}` : '—'],
          ['录入时间', fmtDateTime(lot.enteredAt) || '—'],
          ['审核人', lot.reviewedBy ? `${lot.reviewedBy.name}` : '—'],
        ]} />
        <div className="bd">
          <Stepper steps={STEPS} current={RAW_STATUS_STEP[lot.status as RawStatus] ?? 0} />
        </div>
      </Card>

      {lot.status === '已退回' && lot.reviewNote && (
        <Hint tone="bad">
          <b>这份记录被退回了：</b>{lot.reviewNote}
          <div className="mt-1">请重新检测并修改数据，改完再提交一次。</div>
        </Hint>
      )}

      {lot.disposition === '让步使用' && (
        <Hint tone="warn">
          <b>让步使用 —— 这批料检测不合格，但经审核批准仍可投用。</b>
          <div className="mt-1">{lot.reviewNote}</div>
          <div className="mt-1 text-[11.5px]">
            投用时请严格按上述限制条件执行，并在成品批次记录里注明用了这批料。
          </div>
        </Hint>
      )}

      {/* ---- 录入 / 查看 ---- */}
      <Card title={
        <span className="inline-flex items-center gap-2">
          <Icon name="flask" size={19} />
          {editable ? '检测数据录入' : '检测数据'}
        </span>
      }>
        {editable ? (
          <RawEntry code={lot.code} params={entryParams} editable />
        ) : (
          <ResultTable ev={ev} />
        )}
      </Card>

      {/* ---- 操作区 ---- */}
      {(submittable || reviewable || (can(u.role, 'rawReview') && lot.status === '待审核')) && (
        <Card title="下一步">
          <div className="flex flex-wrap gap-2.5 items-center">
            {submittable && (
              <SignButton
                label="提交审核"
                variant="pri"
                title="提交原料检测结果"
                meaning="我确认以上数据由本人实测录入，真实、完整、可追溯"
                target={`${lot.material.name} ${lot.code}`}
                warning={
                  <>
                    提交后数据<b>立即锁定</b>，不能再自行修改。
                    发现填错要由化验室主任退回，或走复检流程 —— 全程留痕。
                    <div className="mt-1">
                      系统判定：<b>{ev.verdict}</b>
                      {ev.failed.length ? `（${ev.failed.map((f) => f.param.name).join('、')} 超标）` : ''}
                    </div>
                  </>
                }
                fields={<input type="hidden" name="code" value={lot.code} />}
                action={submitRawAction}
              />
            )}

            {reviewable && (
              <>
                <SignButton
                  label="审核并处置"
                  variant="ok"
                  title="原料检测审核"
                  meaning="我已核对检测数据与判定结论，并对这批料的处置决定负责"
                  target={`${lot.material.name} ${lot.code} —— 系统判定 ${ev.verdict}`}
                  warning={
                    <>
                      {ev.verdict === '不合格' ? (
                        <>
                          这批料<b>检测不合格</b>（{ev.failed.map((f) => f.param.name).join('、')} 超标）。
                          不能判「准用」；确需投用只能选「让步使用」，并写明限制条件。
                        </>
                      ) : (
                        <>这批料检测合格。选「准用」即可正常投产。</>
                      )}
                    </>
                  }
                  fields={
                    <div className="mt-3">
                      <input type="hidden" name="code" value={lot.code} />
                      <label className="lbl">处置方式</label>
                      <select name="disposition" required defaultValue="" className="fi">
                        <option value="" disabled>请选择…</option>
                        {RAW_DISPOSITION.filter(
                          (d) => !(ev.verdict === '不合格' && d === '准用'),
                        ).map((d) => <option key={d} value={d}>{d}</option>)}
                      </select>
                      <label className="lbl mt-2.5">
                        审核意见 / 让步条件
                        <span className="text-ink-3 font-normal">（让步使用时必填）</span>
                      </label>
                      <textarea name="note" rows={3} className="fi"
                                placeholder="如：游离电石 0.34%，略超 0.3%。批准掺用比例不超过 30%，限用于一级品生产。" />
                    </div>
                  }
                  action={reviewRawAction}
                />

                <ReasonButton
                  label="退回重测"
                  variant="bad"
                  title="退回原料检测记录"
                  hint={<>退回后化验员可以重新录入。请写清楚是数据可疑、还是要求重新取样复测。</>}
                  fields={<input type="hidden" name="code" value={lot.code} />}
                  action={rejectRawAction}
                  placeholder="如：游离电石数值与近期批次差异过大，怀疑滴定终点判断有误，请重新取样复测。"
                />
              </>
            )}

            {can(u.role, 'rawReview') && lot.status === '待审核' && lot.enteredById === u.id && (
              <Hint tone="warn">
                这份数据是<b>您本人录入</b>的，按「审核人 ≠ 录入人」的规定，
                不能由您自己审核。请交由 QC&amp;QA 经理或另一位主任处理。
              </Hint>
            )}
          </div>
        </Card>
      )}

      {lot.reviewNote && lot.status !== '已退回' && lot.disposition !== '让步使用' && (
        <Card title="审核意见"><div className="text-[13px]">{lot.reviewNote}</div></Card>
      )}
    </>
  );
}

function ResultTable({ ev }: { ev: ReturnType<typeof evaluateLot> }) {
  return (
    <div className="tbwrap">
      <table className="tb">
        <thead><tr>
          <th>检验项目</th><th>标准要求</th><th className="num">实测值</th>
          <th className="num">修约判定值</th><th className="num">余量</th><th>结论</th><th>方法</th>
        </tr></thead>
        <tbody>
          {ev.items.map((i) => (
            <tr key={i.param.code}>
              <td>
                <span className="inline-flex items-center gap-2">
                  <ParamIcon code={i.param.code} size={22} />
                  <span>
                    <b>{i.param.name}</b>
                    {i.param.note && <div className="text-[11px] text-ink-3">{i.param.note}</div>}
                  </span>
                </span>
              </td>
              <td className="font-mono">{i.spec}</td>
              <td className="num font-mono">
                {i.value === null ? '—' : i.value.toFixed(i.param.showDigits)}
              </td>
              <td className="num font-mono font-semibold">
                {i.rounded === null ? '—' : i.rounded.toFixed(i.param.showDigits)}
              </td>
              <td className="num font-mono"
                  style={{ color: i.margin === null ? undefined : i.margin >= 0 ? C.green : C.red }}>
                {i.margin === null ? '—'
                  : `${i.margin >= 0 ? '+' : ''}${i.margin.toFixed(i.param.showDigits)}`}
              </td>
              <td><VerdictBadge verdict={i.verdict} size="sm" /></td>
              <td className="text-[11.5px] text-ink-3">{i.param.method}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="bd flex items-center gap-2.5 border-t border-line-2">
        <VerdictIcon verdict={ev.verdict} size={26} />
        <b className="text-[14px]">整批结论：{ev.verdict}</b>
        {!!ev.warned.length && (
          <span className="text-[12px] text-warn">
            （{ev.warned.map((w) => w.param.name).join('、')} 已进预警区，请留意工艺波动）
          </span>
        )}
      </div>
    </div>
  );
}
