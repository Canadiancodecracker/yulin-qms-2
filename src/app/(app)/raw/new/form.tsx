'use client';
import { useState, useTransition } from 'react';
import type { ActionResult } from '@/components/actions-ui';

const today = () => new Date().toISOString().slice(0, 10);

export function NewLotForm({
  materialCode, materialName, lotBy, unit, shifts, action,
}: {
  materialCode: string; materialName: string; lotBy: string; unit: string;
  shifts: string[];
  action: (fd: FormData) => Promise<ActionResult>;
}) {
  const [err, setErr] = useState('');
  const [pending, start] = useTransition();
  const byLot = lotBy === '批号';

  return (
    <form
      action={(fd) => start(async () => {
        fd.set('materialCode', materialCode);
        const res = await action(fd);
        /* 成功时 action 内部会 redirect，走到这里说明失败了 */
        if (!res.ok) setErr(res.message);
      })}
    >
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-3">
        {byLot && (
          <div className="sm:col-span-2">
            <label className="lbl">生产批号 <span className="text-bad">*</span></label>
            <input name="lotNo" required autoFocus autoComplete="off"
                   placeholder="如 SHD-2026-0831-01"
                   className="fi text-[17px] font-mono py-2.5" style={{ minHeight: 46 }} />
          </div>
        )}

        <div>
          <label className="lbl">生产日期 <span className="text-bad">*</span></label>
          <input name="prodDate" type="date" required defaultValue={today()}
                 className="fi text-[15px] py-2.5" style={{ minHeight: 46 }} />
        </div>

        <div>
          <label className="lbl">
            班次 {!byLot && <span className="text-bad">*</span>}
          </label>
          <div className="flex gap-2">
            {shifts.map((s) => (
              <label key={s} className="flex-1">
                <input type="radio" name="shift" value={s} required={!byLot} className="peer sr-only" />
                <span className="block text-center py-2.5 border border-line rounded-[4px] cursor-pointer
                                 text-[15px] font-semibold text-ink-2
                                 peer-checked:border-pri peer-checked:bg-pri-soft peer-checked:text-pri
                                 hover:border-pri" style={{ minHeight: 46, lineHeight: '24px' }}>
                  {s}班
                </span>
              </label>
            ))}
          </div>
        </div>

        <div>
          <label className="lbl">车间 / 工段</label>
          <input name="workshop" autoComplete="off" placeholder="选填，如 一车间"
                 className="fi py-2.5" style={{ minHeight: 46 }} />
        </div>

        <div>
          <label className="lbl">数量（{unit}）</label>
          <input name="qty" type="number" step="any" inputMode="decimal" placeholder="选填"
                 className="fi font-mono py-2.5" style={{ minHeight: 46 }} />
        </div>
      </div>

      {err && <div className="text-bad text-[13px] mt-3">{err}</div>}

      <button type="submit" disabled={pending}
              className="btn btn-pri mt-4 px-8 py-2.5 text-[14.5px] w-full sm:w-auto">
        {pending ? '建立中…' : `建立 ${materialName} 检测记录`}
      </button>
      <span className="text-[12px] text-ink-3 ml-3">建好后直接进入录入页</span>
    </form>
  );
}
