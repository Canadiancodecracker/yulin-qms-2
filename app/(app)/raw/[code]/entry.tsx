'use client';
/* ============================================================
   原料数据录入 —— 车间终端上给化验员用的那一屏

   设计取向（操作人员文化程度参差不齐）：
     · 输入框大、字大、按钮大（≥44px 触控区）；
     · 边填边判：填完一项立刻出绿灯 / 黄灯 / 红灯，不用等提交；
     · 每项旁边直接写着标准是多少、现在差多少，不用去翻标准文件；
     · 结论一律「颜色 + 图形 + 文字」三重表达。
   ============================================================ */
import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { saveRawResultsAction } from '@/app/actions';
import { ParamIcon, VerdictBadge, VerdictIcon, C } from '@/components/icons';

export interface EntryParam {
  code: string; name: string; unit: string; note: string | null;
  method: string; direction: string;
  limitLow: number | null; limitHigh: number | null;
  warnLow: number | null; warnHigh: number | null;
  roundDigits: number; showDigits: number;
  spec: string;
  value: number | null;
}

/** 前端即时判定 —— 与服务端同一套修约规则，只是为了少等一次往返 */
function roundGB(v: number, d: number) {
  const f = Math.pow(10, d);
  const xr = Math.round(v * f * 1e8) / 1e8;
  const i = Math.floor(xr);
  const r = xr - i;
  const out = r > 0.5 ? i + 1 : r < 0.5 ? i : i % 2 === 0 ? i : i + 1;
  return Number((out / f).toFixed(d));
}

function localJudge(p: EntryParam, raw: string) {
  if (raw.trim() === '') return { verdict: '待检' as const, rv: null, margin: null };
  const n = Number(raw);
  if (!isFinite(n)) return { verdict: '待检' as const, rv: null, margin: null };
  const rv = roundGB(n, p.roundDigits);
  if (p.direction === 'ge') {
    const lo = p.limitLow ?? 0;
    const margin = Number((rv - lo).toFixed(p.roundDigits));
    if (rv < lo) return { verdict: '超标' as const, rv, margin };
    if (p.warnLow !== null && rv < p.warnLow) return { verdict: '预警' as const, rv, margin };
    return { verdict: '合格' as const, rv, margin };
  }
  const hi = p.limitHigh ?? 0;
  const margin = Number((hi - rv).toFixed(p.roundDigits));
  if (rv > hi) return { verdict: '超标' as const, rv, margin };
  if (p.warnHigh !== null && rv > p.warnHigh) return { verdict: '预警' as const, rv, margin };
  return { verdict: '合格' as const, rv, margin };
}

const BORDER: Record<string, string> = {
  合格: C.green, 预警: C.yellow, 超标: C.red, 待检: '#dfe3e9',
};
const TINT: Record<string, string> = {
  合格: C.greenL, 预警: C.yellowL, 超标: C.redL, 待检: '#fff',
};

export function RawEntry({
  code, params, editable,
}: { code: string; params: EntryParam[]; editable: boolean }) {
  const [vals, setVals] = useState<Record<string, string>>(
    Object.fromEntries(params.map((p) => [p.code, p.value === null ? '' : String(p.value)])),
  );
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();

  const judged = params.map((p) => ({ p, j: localJudge(p, vals[p.code] ?? '') }));
  const done = judged.filter((x) => x.j.verdict !== '待检').length;
  const failed = judged.filter((x) => x.j.verdict === '超标');
  const warned = judged.filter((x) => x.j.verdict === '预警');
  const allDone = done === params.length;
  const overall = !allDone ? '待检' : failed.length ? '不合格' : '合格';

  return (
    <div>
      {/* ---- 顶部结论条：先给结果，再给细节 ---- */}
      <div className="flex items-center gap-3 px-4 py-3 rounded-[5px] border mb-3.5"
           style={{ background: TINT[allDone ? (failed.length ? '超标' : '合格') : '待检'],
                    borderColor: BORDER[allDone ? (failed.length ? '超标' : '合格') : '待检'] }}>
        <VerdictIcon verdict={overall} size={34} />
        <div className="flex-1 min-w-0">
          <div className="text-[16px] font-semibold leading-tight">
            {!allDone
              ? `还有 ${params.length - done} 项没填`
              : failed.length
                ? `不合格 —— ${failed.map((f) => f.p.name).join('、')} 超标`
                : warned.length
                  ? `合格，但 ${warned.map((f) => f.p.name).join('、')} 接近临界，注意盯着`
                  : '全部合格'}
          </div>
          <div className="text-[12px] text-ink-3 mt-0.5">
            已填 {done} / {params.length} 项 · 判定按 GB/T 8170 修约值比较法
          </div>
        </div>
      </div>

      {/* ---- 逐项录入 ---- */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-3">
        {judged.map(({ p, j }) => (
          <div key={p.code} className="border rounded-[5px] px-3.5 py-3"
               style={{ borderColor: BORDER[j.verdict], background: TINT[j.verdict] }}>
            <div className="flex items-start gap-3">
              <ParamIcon code={p.code} size={34} />
              <div className="flex-1 min-w-0">
                <div className="text-[15px] font-semibold leading-tight">{p.name}</div>
                <div className="text-[12px] text-ink-3 mt-0.5">
                  标准 <b className="font-mono text-ink-2">{p.spec}</b>
                  {p.note ? ` · ${p.note}` : ''}
                </div>
                <div className="text-[11px] text-ink-3">{p.method}</div>
              </div>
              <VerdictBadge verdict={j.verdict} size="sm" />
            </div>

            <div className="flex items-center gap-2.5 mt-2.5">
              <input
                type="number" step="any" inputMode="decimal"
                disabled={!editable}
                value={vals[p.code] ?? ''}
                onChange={(e) => setVals((v) => ({ ...v, [p.code]: e.target.value }))}
                placeholder="填数字"
                className="flex-1 px-3 py-2.5 border rounded-[4px] bg-white outline-none
                           text-[20px] font-mono font-semibold tabular-nums
                           focus:border-pri disabled:bg-[#f3f5f8] disabled:text-ink-3"
                style={{ borderColor: BORDER[j.verdict], minHeight: 46 }}
              />
              <span className="text-[15px] text-ink-2 font-semibold w-8">{p.unit}</span>
            </div>

            {j.verdict !== '待检' && (
              <div className="text-[12px] mt-2 flex flex-wrap gap-x-4 gap-y-0.5">
                <span className="text-ink-3">
                  修约后判定值 <b className="font-mono text-ink">{j.rv?.toFixed(p.showDigits)}</b>
                </span>
                {j.margin !== null && (
                  <span style={{ color: j.margin >= 0 ? C.green : C.red }}>
                    {j.margin >= 0
                      ? `离标准还有 ${Math.abs(j.margin).toFixed(p.showDigits)} ${p.unit} 余量`
                      : `超出标准 ${Math.abs(j.margin).toFixed(p.showDigits)} ${p.unit}`}
                  </span>
                )}
              </div>
            )}
          </div>
        ))}
      </div>

      {msg && (
        <div className={`mt-3.5 px-3.5 py-2.5 rounded text-[13px] border ${
          msg.ok ? 'bg-ok-bg border-[#bcdcc7] text-ok' : 'bg-bad-bg border-[#eebfbb] text-bad'}`}>
          {msg.text}
        </div>
      )}

      {editable && (
        <form
          className="mt-3.5"
          action={(fd) => start(async () => {
            fd.set('code', code);
            for (const p of params) fd.set(`v_${p.code}`, vals[p.code] ?? '');
            const res = await saveRawResultsAction(fd);
            setMsg({ ok: res.ok, text: res.message });
            if (res.ok) router.refresh();
          })}
        >
          <button type="submit" disabled={pending}
                  className="btn btn-pri w-full sm:w-auto px-8 py-2.5 text-[14px]">
            {pending ? '保存中…' : '保存数据'}
          </button>
          <span className="text-[12px] text-ink-3 ml-3">
            保存后仍可修改；确认无误再点下面的「提交审核」，提交后即锁定。
          </span>
        </form>
      )}
    </div>
  );
}
