'use client';
/* ============================================================
   交互组件：电子签名弹窗 / 原因弹窗 / 筛选器 / 表格工具条
   ============================================================ */
import { useState, useTransition, type ReactNode } from 'react';
import { useRouter, useSearchParams, usePathname } from 'next/navigation';

export type ActionResult = { ok: boolean; message: string };

/* ------------------------------------------------------------
   电子签名按钮
   关键操作（提交结果 / 审核 / 放行 / 数据更正 / OOS 决定）统一入口。
   凭据由服务端 verifySignature() 重新校验，前端不做任何信任判断。
   ------------------------------------------------------------ */
export function SignButton({
  label, variant = 'pri', title, meaning, warning, target, extra, fields, action, disabled, disabledReason,
}: {
  label: string;
  variant?: 'pri' | 'ok' | 'bad' | 'default';
  title: string;
  meaning: string;
  warning: ReactNode;
  target: string;
  extra?: ReactNode;
  fields?: ReactNode;
  action: (fd: FormData) => Promise<ActionResult>;
  disabled?: boolean;
  disabledReason?: string;
}) {
  const [open, setOpen] = useState(false);
  const [err, setErr] = useState('');
  const [pending, start] = useTransition();
  const router = useRouter();

  const cls = variant === 'pri' ? 'btn btn-pri' : variant === 'ok' ? 'btn btn-ok'
    : variant === 'bad' ? 'btn btn-bad' : 'btn';

  return (
    <>
      <button className={cls} disabled={disabled} title={disabledReason}
              onClick={() => { setErr(''); setOpen(true); }}>{label}</button>
      {open && (
        <div className="fixed inset-0 bg-[rgba(20,28,38,.5)] flex items-center justify-center z-[800] p-5"
             onClick={(e) => { if (e.target === e.currentTarget) setOpen(false); }}>
          <form
            className="bg-white rounded w-[560px] max-w-full max-h-[92vh] flex flex-col shadow-2xl"
            action={(fd) => start(async () => {
              const res = await action(fd);
              if (res.ok) { setOpen(false); router.refresh(); }
              else setErr(res.message);
            })}
          >
            <h5 className="px-4 py-3 border-b border-line text-[14px] font-semibold flex items-center">
              <span className="text-pri mr-1.5">⛨</span>{title}
              <span className="ml-auto cursor-pointer text-ink-3 text-[17px] leading-none"
                    onClick={() => setOpen(false)}>×</span>
            </h5>
            <div className="p-4 overflow-auto flex-1">
              <div className="hint">{warning}</div>
              <div className="border border-line border-l-[3px] border-l-pri bg-[#f7f9fc] px-3 py-2.5 text-[12px] rounded-r-[2px]">
                <div className="font-semibold mb-1">签名含义：{meaning}</div>
                <div>操作对象：<b>{target}</b></div>
              </div>
              {extra}
              {fields}
              <div className="mt-3.5">
                <label className="lbl">
                  请输入您的登录密码 / PIN 完成电子签名
                  <span className="text-ink-3">（演示凭据：123456）</span>
                </label>
                <input name="credential" type="password" required autoFocus autoComplete="off"
                       className="fi w-[190px] tracking-[5px] text-center" placeholder="••••••" />
              </div>
              {err && <div className="text-bad text-[12px] mt-2">{err}</div>}
            </div>
            <div className="px-4 py-2.5 border-t border-line flex gap-2 justify-end bg-[#fafbfd]">
              <button type="button" className="btn" onClick={() => setOpen(false)}>取消</button>
              <button type="submit" className={cls} disabled={pending}>
                {pending ? '处理中…' : '确认签名'}
              </button>
            </div>
          </form>
        </div>
      )}
    </>
  );
}

/* ------------------------------------------------------------
   仅需填写原因的操作（退回修改 / 批准复检等，不涉及正式数据变更）
   ------------------------------------------------------------ */
export function ReasonButton({
  label, variant = 'default', title, hint, fields, action, placeholder,
}: {
  label: string; variant?: 'pri' | 'bad' | 'default'; title: string; hint: ReactNode;
  fields?: ReactNode; action: (fd: FormData) => Promise<ActionResult>; placeholder?: string;
}) {
  const [open, setOpen] = useState(false);
  const [err, setErr] = useState('');
  const [pending, start] = useTransition();
  const router = useRouter();
  const cls = variant === 'pri' ? 'btn btn-pri' : variant === 'bad' ? 'btn btn-bad' : 'btn';

  return (
    <>
      <button className={cls} onClick={() => { setErr(''); setOpen(true); }}>{label}</button>
      {open && (
        <div className="fixed inset-0 bg-[rgba(20,28,38,.5)] flex items-center justify-center z-[800] p-5"
             onClick={(e) => { if (e.target === e.currentTarget) setOpen(false); }}>
          <form className="bg-white rounded w-[520px] max-w-full shadow-2xl"
                action={(fd) => start(async () => {
                  const res = await action(fd);
                  if (res.ok) { setOpen(false); router.refresh(); } else setErr(res.message);
                })}>
            <h5 className="px-4 py-3 border-b border-line text-[14px] font-semibold">{title}</h5>
            <div className="p-4">
              <div className="hint">{hint}</div>
              {fields}
              <div className="mt-2">
                <label className="lbl">原因说明（必填，将永久记入审计追踪）</label>
                <textarea name="reason" required rows={3} className="fi" placeholder={placeholder} />
              </div>
              {err && <div className="text-bad text-[12px] mt-2">{err}</div>}
            </div>
            <div className="px-4 py-2.5 border-t border-line flex gap-2 justify-end bg-[#fafbfd]">
              <button type="button" className="btn" onClick={() => setOpen(false)}>取消</button>
              <button type="submit" className={cls} disabled={pending}>{pending ? '处理中…' : '确认'}</button>
            </div>
          </form>
        </div>
      )}
    </>
  );
}

/* ------------------------------------------------------------
   分析页筛选器 —— 写入 URL query，服务端据此重新查询
   ------------------------------------------------------------ */
export function FilterBar({ fields }: {
  fields: { name: string; label: string; type: 'select' | 'date'; options?: string[]; value: string }[];
}) {
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();

  const update = (name: string, value: string) => {
    const q = new URLSearchParams(sp.toString());
    if (!value || value === '全部') q.delete(name); else q.set(name, value);
    router.push(`${pathname}?${q.toString()}`);
  };

  return (
    <div className="flex gap-2 items-center flex-wrap px-3.5 py-2.5 border-b border-line-2 bg-[#fcfdfe]">
      {fields.map((f) => (
        <span key={f.name} className="flex items-center gap-1.5">
          <label className="text-[12px] text-ink-3">{f.label}</label>
          {f.type === 'select' ? (
            <select className="fi fi-sm w-auto" value={f.value} onChange={(e) => update(f.name, e.target.value)}>
              {f.options!.map((o) => <option key={o}>{o}</option>)}
            </select>
          ) : (
            <input type="date" className="fi fi-sm w-auto" value={f.value}
                   onChange={(e) => update(f.name, e.target.value)} />
          )}
        </span>
      ))}
      <button className="btn btn-sm" onClick={() => router.push(pathname)}>重置</button>
    </div>
  );
}

/** 表格即时搜索 + CSV 导出 */
export function TableTools({ tableId, filename }: { tableId: string; filename: string }) {
  const [q, setQ] = useState('');

  const filter = (v: string) => {
    setQ(v);
    const t = document.getElementById(tableId) as HTMLTableElement | null;
    if (!t?.tBodies[0]) return;
    const needle = v.trim().toUpperCase();
    Array.from(t.tBodies[0].rows).forEach((r) => {
      r.style.display = !needle || r.innerText.toUpperCase().includes(needle) ? '' : 'none';
    });
  };

  const exportCsv = () => {
    const t = document.getElementById(tableId) as HTMLTableElement | null;
    if (!t) return;
    const rows = Array.from(t.rows).filter((r) => (r as HTMLTableRowElement).style.display !== 'none');
    const csv = rows
      .map((r) => Array.from(r.cells)
        .map((c) => `"${c.innerText.replace(/"/g, '""').replace(/\s+/g, ' ').trim()}"`).join(','))
      .join('\n');
    const blob = new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${filename}.csv`;
    a.click();
  };

  return (
    <div className="flex gap-2 items-center px-3.5 py-2.5 border-b border-line-2 bg-[#fcfdfe]">
      <input className="fi fi-sm w-[240px]" placeholder="在本页结果中搜索…"
             value={q} onChange={(e) => filter(e.target.value)} />
      <button className="btn btn-sm ml-auto" onClick={exportCsv}>导出 CSV</button>
    </div>
  );
}

export function PrintButton() {
  return <button className="btn btn-sm noprint" onClick={() => window.print()}>打印</button>;
}
