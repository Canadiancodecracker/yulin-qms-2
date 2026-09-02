'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';

export function SalesSearch({ initial, recent }: { initial: string; recent: string[] }) {
  const [q, setQ] = useState(initial);
  const router = useRouter();
  const go = (code: string) => router.push(`/sales?code=${encodeURIComponent(code.trim())}`);

  return (
    <div className="max-w-[680px] mx-auto text-center mt-6 mb-6">
      <h2 className="text-[22px] font-semibold tracking-wide">产品批号查询</h2>
      <p className="text-ink-3 mt-1.5 mb-6 text-[13px]">请输入生产批号，查询已放行批次的检测结果与质量证明书</p>
      <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (q.trim()) go(q); }}>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="例如 NX-2026-S1-P020"
               className="flex-1 px-4 py-3 border border-line rounded-[3px] text-[15px] outline-none
                          focus:border-pri focus:ring-2 focus:ring-pri-soft shadow-sm" />
        <button className="btn btn-pri px-8 py-3 text-[15px]">查 询</button>
      </form>
      {!!recent.length && (
        <div className="mt-6 text-left">
          <div className="text-[12px] text-ink-3 mb-2">最近已放行批次（点击快速查询）</div>
          <div className="flex gap-1.5 flex-wrap">
            {recent.map((c) => (
              <button key={c} onClick={() => go(c)}
                      className="px-2.5 py-1 border border-line rounded-full bg-white text-[12px] font-mono
                                 hover:border-pri hover:text-pri hover:bg-pri-soft transition">
                {c}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
