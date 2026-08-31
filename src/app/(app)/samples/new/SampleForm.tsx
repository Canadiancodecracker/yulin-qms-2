'use client';
import { useMemo, useState, useTransition } from 'react';
import { computeTat, type ParamDef } from '@/lib/engine';
import { Hint } from '@/components/ui';
import type { ActionResult } from '@/components/actions-ui';

/** 检验方案默认勾选规则：基本项 1–9 必检；黑渣仅电子级/医药级需检；电子级不检三聚氰胺（规格为 "/"） */
function defaultPlan(params: ParamDef[], grade: string): Record<string, boolean> {
  const plan: Record<string, boolean> = {};
  for (const p of params) plan[p.code] = p.isBase;
  if (grade === '电子级' || grade === '医药级') plan.BLK = true;
  if (grade === '电子级') plan.MEL = false;
  return plan;
}

export function SampleForm({
  params, grades, nextCode, today, action,
}: {
  params: ParamDef[]; grades: string[]; nextCode: string; today: string;
  action: (fd: FormData) => Promise<ActionResult>;
}) {
  const [grade, setGrade] = useState('医药级');
  const [plan, setPlan] = useState<Record<string, boolean>>(() => defaultPlan(params, '医药级'));
  const [err, setErr] = useState('');
  const [pending, start] = useTransition();

  const onGrade = (g: string) => { setGrade(g); setPlan(defaultPlan(params, g)); };
  const tat = useMemo(() => computeTat(params, plan), [params, plan]);
  const selected = params.filter((p) => plan[p.code]);
  const eta = new Date(Date.now() + tat.parallelH * 3600000);

  return (
    <form action={(fd) => start(async () => { const r = await action(fd); if (!r.ok) setErr(r.message); })}>
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-3.5">
        <div className="card">
          <h4>① 批次与取样信息</h4>
          <div className="bd grid grid-cols-2 gap-2.5">
            <F label="产品"><input className="fi" value="双氰胺 (DCDA)" disabled /></F>
            <F label="目标等级">
              <select name="targetGrade" className="fi" value={grade} onChange={(e) => onGrade(e.target.value)}>
                {grades.map((g) => <option key={g}>{g}</option>)}
              </select>
            </F>
            <F label="生产批号"><input name="batchCode" className="fi font-mono" defaultValue={nextCode} required /></F>
            <F label="生产日期"><input name="prodDate" type="date" className="fi" defaultValue={today} required /></F>
            <F label="车间">
              <select name="workshop" className="fi"><option>一车间</option><option>二车间</option></select>
            </F>
            <F label="生产线">
              <select name="line" className="fi"><option>1#线</option><option>2#线</option></select>
            </F>
            <F label="班次">
              <select name="shift" className="fi"><option>早</option><option>中</option><option>夜</option></select>
            </F>
            <F label="操作班组">
              <select name="team" className="fi"><option>甲班</option><option>乙班</option><option>丙班</option></select>
            </F>
            <F label="数量 / 吨位"><input name="quantityTon" type="number" step="0.1" className="fi" defaultValue={22} /></F>
            <F label="分号数量"><input name="subLotCount" type="number" className="fi" defaultValue={3} /></F>
            <F label="取样点"><input name="samplePoint" className="fi" defaultValue="包装线出料口" /></F>
            <F label="留样货位"><input name="retainPosition" className="fi" defaultValue="留样室 A-13" /></F>
            <F label="原料批号"><input name="materialLot" className="fi font-mono" defaultValue="MTR-2026-131" /></F>
            <F label="中间品批号"><input name="interLot" className="fi font-mono" defaultValue="INT-2026-231" /></F>
          </div>
        </div>

        <div className="card">
          <h4>② 检验方案（勾选后进行检测）</h4>
          <div className="bd pb-0">
            <Hint>
              基本项 <b>1–9</b> 默认必检；选择项 <b>10–13</b> 按客户要求勾选。
              <b>勾选项决定可判定的最高等级</b>（例：不检抽滤试验黑渣数量，则无法判为电子级或医药级）。
            </Hint>
          </div>
          <div className="overflow-auto">
            <table className="tb">
              <thead><tr>
                <th className="w-9" /><th>序</th><th>检验项目</th><th>检测方法</th><th>仪器</th>
                <th className="num">标准时长</th><th>类别</th>
              </tr></thead>
              <tbody>
                {params.map((p) => (
                  <tr key={p.code}>
                    <td>
                      <input type="checkbox" name="param" value={p.code} className="w-3.5 h-3.5 accent-[#1f5fa8]"
                             checked={!!plan[p.code]}
                             onChange={(e) => setPlan((v) => ({ ...v, [p.code]: e.target.checked }))} />
                    </td>
                    <td className="font-mono">{p.no}</td>
                    <td><b>{p.name}</b><div className="text-[10.5px] text-ink-3">{p.nameEn}</div></td>
                    <td className="text-[11.5px]">{p.method}</td>
                    <td className="font-mono text-[11.5px]">{p.instrument}</td>
                    <td className="num">{p.durationH} h</td>
                    <td>
                      <span className={`px-[7px] leading-[17px] rounded-[2px] text-[11px] border ${
                        p.isBase ? 'bg-pri-soft text-pri border-[#c6dcf1]' : 'bg-mute-bg text-mute border-line'}`}>
                        {p.isBase ? '基本项' : '选择项'}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="bd">
            <Hint tone="ok">
              已勾选 <b>{selected.length}</b> 项 ｜ 并行检测预计 <b>{tat.parallelH} h</b>
              （关键路径：{tat.bottleneck?.name}）｜ 串行合计 {tat.serialH} h ｜
              预计完成：<b>{eta.toISOString().slice(5, 16).replace('T', ' ')}</b>
            </Hint>
          </div>
        </div>
      </div>

      {err && <div className="hint hint-d">{err}</div>}
      <div className="flex gap-2 justify-end mb-8">
        <button className="btn btn-pri" disabled={pending}>
          {pending ? '登记中…' : '登记样品并生成检验任务'}
        </button>
      </div>
    </form>
  );
}

function F({ label, children }: { label: string; children: React.ReactNode }) {
  return <div><label className="lbl">{label}</label>{children}</div>;
}
