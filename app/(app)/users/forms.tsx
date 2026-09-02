'use client';
/* ============================================================
   账号管理交互组件

   与别处的 SignButton / ReasonButton 不同，这里的操作会返回
   **必须让操作人看见** 的内容（新建账号和重置密码会给出初始口令）。
   所以成功之后不能直接关窗刷新，要把结果留在屏幕上，
   由操作人自己确认抄下来再关。
   ============================================================ */
import { useState, useTransition, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import type { ActionResult } from '@/components/actions-ui';

type Variant = 'pri' | 'ok' | 'bad' | 'default';
const cls = (v: Variant) =>
  v === 'pri' ? 'btn btn-pri' : v === 'ok' ? 'btn btn-ok' : v === 'bad' ? 'btn btn-bad' : 'btn';

/* ------------------------------------------------------------
   通用管理弹窗：填表 → 提交 → 成功后停留展示结果
   ------------------------------------------------------------ */
export function ManageButton({
  label, variant = 'default', title, hint, fields, action, submitLabel = '确认', small, disabled, disabledReason,
}: {
  label: ReactNode;
  variant?: Variant;
  title: string;
  hint?: ReactNode;
  fields?: ReactNode;
  action: (fd: FormData) => Promise<ActionResult>;
  submitLabel?: string;
  small?: boolean;
  disabled?: boolean;
  disabledReason?: string;
}) {
  const [open, setOpen] = useState(false);
  const [err, setErr] = useState('');
  const [okMsg, setOkMsg] = useState('');
  const [pending, start] = useTransition();
  const router = useRouter();

  const close = () => {
    setOpen(false); setErr(''); setOkMsg('');
    router.refresh();
  };

  return (
    <>
      <button
        className={`${cls(variant)} ${small ? 'text-[11.5px] px-2 py-[3px]' : ''}`}
        disabled={disabled}
        title={disabledReason}
        onClick={() => { setErr(''); setOkMsg(''); setOpen(true); }}
      >
        {label}
      </button>

      {open && (
        <div className="fixed inset-0 bg-[rgba(20,28,38,.5)] flex items-center justify-center z-[800] p-5"
             onClick={(e) => { if (e.target === e.currentTarget && !pending) close(); }}>
          <form
            className="bg-white rounded w-[560px] max-w-full max-h-[92vh] flex flex-col shadow-2xl"
            action={(fd) => start(async () => {
              const res = await action(fd);
              if (res.ok) { setErr(''); setOkMsg(res.message); }
              else { setErr(res.message); }
            })}
          >
            <h5 className="px-4 py-3 border-b border-line text-[14px] font-semibold flex items-center">
              {title}
              <span className="ml-auto cursor-pointer text-ink-3 text-[17px] leading-none" onClick={close}>×</span>
            </h5>

            <div className="p-4 overflow-auto flex-1">
              {okMsg ? (
                <div className="border border-[#bcdcc7] bg-ok-bg rounded px-3.5 py-3 text-[13px] leading-relaxed">
                  <div className="font-semibold text-ok mb-1">✓ 办好了</div>
                  <div className="whitespace-pre-wrap break-all">{okMsg}</div>
                </div>
              ) : (
                <>
                  {hint && <div className="hint">{hint}</div>}
                  {fields}
                  {err && <div className="text-bad text-[12px] mt-2.5">{err}</div>}
                </>
              )}
            </div>

            <div className="px-4 py-2.5 border-t border-line flex gap-2 justify-end bg-[#fafbfd]">
              {okMsg ? (
                <button type="button" className="btn btn-pri" onClick={close}>我已记下，关闭</button>
              ) : (
                <>
                  <button type="button" className="btn" onClick={close}>取消</button>
                  <button type="submit" className={cls(variant === 'default' ? 'pri' : variant)} disabled={pending}>
                    {pending ? '处理中…' : submitLabel}
                  </button>
                </>
              )}
            </div>
          </form>
        </div>
      )}
    </>
  );
}

/* ------------------------------------------------------------
   字段片段
   ------------------------------------------------------------ */
export function Field({
  label, name, required, type = 'text', defaultValue, placeholder, hint, width,
}: {
  label: string; name: string; required?: boolean; type?: string;
  defaultValue?: string | null; placeholder?: string; hint?: string; width?: string;
}) {
  return (
    <div className="mt-2.5">
      <label className="lbl">
        {label}{required && <span className="text-bad"> *</span>}
        {hint && <span className="text-ink-3 font-normal">（{hint}）</span>}
      </label>
      <input name={name} type={type} required={required} defaultValue={defaultValue ?? ''}
             placeholder={placeholder} autoComplete="off" className={`fi ${width ?? ''}`} />
    </div>
  );
}

export function Select({
  label, name, options, defaultValue, required, hint,
}: {
  label: string; name: string; options: string[]; defaultValue?: string; required?: boolean; hint?: string;
}) {
  return (
    <div className="mt-2.5">
      <label className="lbl">
        {label}{required && <span className="text-bad"> *</span>}
        {hint && <span className="text-ink-3 font-normal">（{hint}）</span>}
      </label>
      <select name={name} defaultValue={defaultValue ?? ''} required={required} className="fi">
        <option value="" disabled>请选择…</option>
        {options.map((o) => <option key={o} value={o}>{o}</option>)}
      </select>
    </div>
  );
}

export function Area({ label, name, required, defaultValue, placeholder }: {
  label: string; name: string; required?: boolean; defaultValue?: string | null; placeholder?: string;
}) {
  return (
    <div className="mt-2.5">
      <label className="lbl">{label}{required && <span className="text-bad"> *</span>}</label>
      <textarea name={name} rows={3} required={required} defaultValue={defaultValue ?? ''}
                placeholder={placeholder} className="fi" />
    </div>
  );
}
