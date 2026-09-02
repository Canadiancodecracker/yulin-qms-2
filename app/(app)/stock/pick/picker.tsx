'use client';
/* ============================================================
   销售挑货 —— 勾选 + 填数量 + 下单

   两处刻意的设计：
     · 勾上就默认把整批全要（大多数情况就是整批发走），
       要少要时再改数字，少按一次键盘；
     · 页面顶部实时算总量，勾到一半就知道够不够这一车。

   数量校验前端只做提示，真正拦截在服务端的事务里 ——
   页面上这个「可挑」数字可能是几分钟前的，别的业务员随时可能
   把货占走，所以最终以提交那一刻的库存为准。
   ============================================================ */
import { useState, useTransition } from 'react';
import { createShipmentAction } from '@/app/actions';
import { GradeTag } from '@/components/ui';
import { Icon, C } from '@/components/icons';

export interface PickLot {
  code: string; batchCode: string; grade: string;
  avail: number; onHand: number; location: string | null;
  inAt: string; prodDate: string; coa: string | null;
}

export interface PickCustomer { id: string; name: string; requiredGrade: string }

export function Picker({ lots, customers }: { lots: PickLot[]; customers: PickCustomer[] }) {
  const [sel, setSel] = useState<Record<string, string>>({});
  const [customerId, setCustomerId] = useState('');
  const [err, setErr] = useState('');
  const [pending, start] = useTransition();

  const cust = customers.find((c) => c.id === customerId);
  const picked = lots.filter((l) => sel[l.code] !== undefined);
  const total = picked.reduce((a, l) => a + (Number(sel[l.code]) || 0), 0);
  const over = picked.filter((l) => (Number(sel[l.code]) || 0) > l.avail + 0.0005);

  const toggle = (l: PickLot) =>
    setSel((s) => {
      const n = { ...s };
      if (n[l.code] === undefined) n[l.code] = String(l.avail);
      else delete n[l.code];
      return n;
    });

  return (
    <form
      action={(fd) => start(async () => {
        for (const [code, qty] of Object.entries(sel)) fd.set(`pick_${code}`, qty);
        if (cust) fd.set('customerId', cust.id);
        const res = await createShipmentAction(fd);
        /* 成功时 action 会 redirect 到单据详情页，走到这里说明失败了 */
        if (!res.ok) setErr(res.message);
      })}
    >
      {/* ---- 悬在顶部的汇总条：勾到哪一步心里都有数 ---- */}
      <div className="sticky top-0 z-20 bg-white border border-line rounded-[5px] px-4 py-3 mb-3.5 shadow-sm">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
          <span className="inline-flex items-center gap-2">
            <Icon name="box" size={28} />
            <span>
              <span className="block text-[11.5px] text-ink-3">已勾选</span>
              <span className="block text-[19px] font-semibold tabular-nums leading-tight">
                {picked.length} <span className="text-[13px] font-normal text-ink-3">批</span>
                <span className="mx-1.5 text-ink-3">·</span>
                {total.toFixed(3)} <span className="text-[13px] font-normal text-ink-3">吨</span>
              </span>
            </span>
          </span>

          <div className="min-w-[220px]">
            <label className="lbl">客户 <span className="text-bad">*</span></label>
            <select
              className="fi py-2" style={{ minHeight: 42 }}
              value={customerId}
              onChange={(e) => setCustomerId(e.target.value)}
            >
              <option value="">— 从客户档案选，或在右边手填 —</option>
              {customers.map((c) => (
                <option key={c.id} value={c.id}>{c.name}（要求 {c.requiredGrade}）</option>
              ))}
            </select>
          </div>

          <div className="min-w-[200px] flex-1">
            <label className="lbl">客户名称 <span className="text-bad">*</span></label>
            {/* 选了档案客户就带出名称，也允许手改（临时客户、集团分公司等） */}
            <input
              key={cust?.id ?? 'none'}
              name="customerName" required className="fi py-2" style={{ minHeight: 42 }}
              defaultValue={cust?.name ?? ''}
              placeholder="如 华东制药股份有限公司"
            />
          </div>

          <button type="submit" disabled={pending || !picked.length || !!over.length}
                  className="btn btn-pri px-7 py-2.5 text-[14px] self-end"
                  style={{ minHeight: 42 }}>
            {pending ? '提交中…' : '提交出库申请'}
          </button>
        </div>

        {cust && picked.some((l) => l.grade !== cust.requiredGrade) && (
          <div className="hint hint-w mt-2.5 mb-0 text-[12px]">
            <b>注意：</b>{cust.name} 要求 <b>{cust.requiredGrade}</b>，
            但您勾了 {[...new Set(picked.filter((l) => l.grade !== cust.requiredGrade).map((l) => l.grade))].join('、')}。
            等级不匹配时请先跟客户确认。
          </div>
        )}
        {!!over.length && (
          <div className="text-bad text-[12.5px] mt-2">
            {over.map((l) => l.code).join('、')} 填的数量超过可挑量，请调小。
          </div>
        )}
        {err && <div className="text-bad text-[12.5px] mt-2">{err}</div>}
      </div>

      {/* ---- 货单 ---- */}
      {!lots.length ? (
        <div className="py-12 text-center text-ink-3 text-[13px]">
          目前没有可挑的货。<br />
          <span className="text-[12px]">
            检验放行后会自动入库；已被别的业务员下单占用、或已发出的货不会出现在这里。
          </span>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-2.5">
          {lots.map((l) => {
            const on = sel[l.code] !== undefined;
            const qty = Number(sel[l.code]) || 0;
            const bad = qty > l.avail + 0.0005;
            return (
              <label key={l.code}
                     className={`flex items-start gap-3 px-3.5 py-3 rounded-[5px] border-2 cursor-pointer transition
                                 ${on ? 'border-pri bg-pri-soft' : 'border-line bg-white hover:border-pri'}`}>
                <input type="checkbox" checked={on} onChange={() => toggle(l)}
                       className="mt-1 w-[18px] h-[18px] shrink-0 cursor-pointer" />

                <span className="flex-1 min-w-0">
                  <span className="flex items-center gap-2 flex-wrap">
                    <span className="font-mono font-semibold text-[13.5px]">{l.code}</span>
                    <GradeTag grade={l.grade} />
                    {l.location && (
                      <span className="text-[11px] text-ink-3 border border-line rounded px-1.5 py-px">
                        {l.location}
                      </span>
                    )}
                  </span>
                  <span className="block text-[11.5px] text-ink-3 mt-1">
                    批号 <span className="font-mono">{l.batchCode}</span> ·
                    生产 {l.prodDate} · 入库 {l.inAt}
                    {l.coa && <> · <span className="font-mono">{l.coa}</span></>}
                  </span>
                  <span className="block text-[12.5px] mt-1">
                    可挑 <b className="font-mono" style={{ color: C.green }}>{l.avail.toFixed(3)}</b> 吨
                    <span className="text-ink-3"> / 在库 {l.onHand.toFixed(3)} 吨</span>
                  </span>
                </span>

                {on && (
                  <span className="shrink-0 w-[112px]" onClick={(e) => e.preventDefault()}>
                    <span className="block text-[11px] text-ink-3 mb-1">出库数量（吨）</span>
                    <input
                      type="number" step="0.001" min="0" max={l.avail}
                      value={sel[l.code]}
                      onChange={(e) => setSel((s) => ({ ...s, [l.code]: e.target.value }))}
                      className="w-full px-2 py-2 border rounded-[4px] bg-white outline-none
                                 text-[16px] font-mono font-semibold text-right tabular-nums focus:border-pri"
                      style={{ borderColor: bad ? C.red : C.blue, minHeight: 42 }}
                    />
                  </span>
                )}
              </label>
            );
          })}
        </div>
      )}

      <div className="mt-3.5">
        <label className="lbl">备注（选填，会写进出库单）</label>
        <textarea name="note" rows={2} className="fi"
                  placeholder="如：客户要求本周五前到货，随车带 COA 原件" />
      </div>
    </form>
  );
}
