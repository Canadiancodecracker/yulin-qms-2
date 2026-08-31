'use client';
/* ============================================================
   纯 SVG 图表组件（零外部依赖，服务端渲染友好）
   - LineChart：趋势图 / SPC 控制图（支持规格线、控制限、σ 带、判异点标记）
   - BarChart / ScatterChart
   ============================================================ */
import type { ReactNode } from 'react';

export interface RefLine { y: number; color: string; label: string; dash?: string }
export interface Point { x: string; x2?: string; y: number; color?: string; flagged?: boolean; tip?: string }

export function LineChart({
  data, refLines = [], movingAvg, height = 300, digits = 2, color = '#1f5fa8', rightPad = 120,
}: {
  data: Point[]; refLines?: RefLine[]; movingAvg?: number[];
  height?: number; digits?: number; color?: string; rightPad?: number;
}) {
  const W = 960, H = height, L = 58, R = rightPad, T = 14, B = 42;
  const pw = W - L - R, ph = H - T - B;
  const d = data.filter((p) => typeof p.y === 'number' && isFinite(p.y));
  if (!d.length) return <div className="py-10 text-center text-ink-3 text-[12.5px]">无数据</div>;

  const ys = [...d.map((p) => p.y), ...refLines.map((l) => l.y)].filter((v) => isFinite(v));
  let mn = Math.min(...ys), mx = Math.max(...ys);
  const padv = (mx - mn) * 0.14 || Math.abs(mx * 0.02) || 1;
  mn -= padv; mx += padv;
  const X = (i: number) => L + (d.length === 1 ? pw / 2 : (i * pw) / (d.length - 1));
  const Y = (v: number) => T + ph - ((v - mn) / (mx - mn)) * ph;
  const step = Math.max(1, Math.ceil(d.length / 14));

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full block" preserveAspectRatio="xMidYMid meet">
      {[0, 1, 2, 3, 4, 5].map((k) => {
        const v = mn + ((mx - mn) * k) / 5, y = Y(v);
        return (
          <g key={k}>
            <line x1={L} y1={y} x2={L + pw} y2={y} stroke="#eceff3" />
            <text x={L - 7} y={y + 3.5} textAnchor="end" className="fill-ink-3 text-[10.5px]">{v.toFixed(digits)}</text>
          </g>
        );
      })}
      <line x1={L} y1={T} x2={L} y2={T + ph} stroke="#ccd3dc" />
      <line x1={L} y1={T + ph} x2={L + pw} y2={T + ph} stroke="#ccd3dc" />

      {d.map((p, i) => i % step === 0 && (
        <g key={`x${i}`}>
          <text x={X(i)} y={T + ph + 15} textAnchor="middle" className="fill-ink-3 text-[10.5px]">{p.x}</text>
          {p.x2 && <text x={X(i)} y={T + ph + 27} textAnchor="middle" className="fill-ink-3 text-[9px]">{p.x2}</text>}
        </g>
      ))}

      {refLines.map((l, i) => {
        const y = Y(l.y);
        if (y < T - 2 || y > T + ph + 2) return null;
        return (
          <g key={`r${i}`}>
            <line x1={L} y1={y} x2={L + pw} y2={y} stroke={l.color} strokeWidth={1.2}
                  strokeDasharray={l.dash ?? '5,4'} />
            <text x={L + pw + 6} y={y + 3.5} fill={l.color} className="text-[10px]">{l.label}</text>
          </g>
        );
      })}

      {movingAvg && (
        <path d={movingAvg.map((v, i) => `${i ? 'L' : 'M'}${X(i)} ${Y(v)}`).join(' ')}
              fill="none" stroke="#9aa7b8" strokeWidth={1.6} strokeDasharray="4,3" />
      )}
      <path d={d.map((p, i) => `${i ? 'L' : 'M'}${X(i)} ${Y(p.y)}`).join(' ')}
            fill="none" stroke={color} strokeWidth={1.8} />
      {d.map((p, i) => (
        <g key={`p${i}`}>
          <circle cx={X(i)} cy={Y(p.y)} r={3.2} fill={p.color ?? color} stroke="#fff" strokeWidth={1}>
            <title>{p.tip ?? ''}</title>
          </circle>
          {p.flagged && <circle cx={X(i)} cy={Y(p.y)} r={6.7} fill="none" stroke="#b3261e" strokeWidth={1.4} />}
        </g>
      ))}
    </svg>
  );
}

export function BarChart({ data, height = 250, digits = 1 }: {
  data: { x: string; y: number; label?: string; color?: string; tip?: string }[];
  height?: number; digits?: number;
}) {
  const W = 780, H = height, L = 58, R = 18, T = 14, B = 44;
  const pw = W - L - R, ph = H - T - B;
  if (!data.length) return <div className="py-10 text-center text-ink-3 text-[12.5px]">无数据</div>;
  const mx = Math.max(...data.map((p) => p.y)) * 1.15 || 1;
  const bw = (pw / data.length) * 0.58;

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full block">
      {[0, 1, 2, 3, 4].map((k) => {
        const v = (mx * k) / 4, y = T + ph - (v / mx) * ph;
        return (
          <g key={k}>
            <line x1={L} y1={y} x2={L + pw} y2={y} stroke="#eceff3" />
            <text x={L - 7} y={y + 3.5} textAnchor="end" className="fill-ink-3 text-[10.5px]">{v.toFixed(digits)}</text>
          </g>
        );
      })}
      {data.map((p, i) => {
        const x = L + (pw * (i + 0.5)) / data.length - bw / 2;
        const h = (p.y / mx) * ph;
        return (
          <g key={i}>
            <rect x={x} y={T + ph - h} width={bw} height={Math.max(1, h)} fill={p.color ?? '#1f5fa8'} rx={1}>
              <title>{p.tip ?? `${p.x}: ${p.y}`}</title>
            </rect>
            <text x={x + bw / 2} y={T + ph - h - 5} textAnchor="middle" className="fill-ink-2 text-[10px]">
              {p.label ?? p.y.toFixed(digits)}
            </text>
            <text x={x + bw / 2} y={T + ph + 15} textAnchor="middle" className="fill-ink-3 text-[10.5px]">{p.x}</text>
          </g>
        );
      })}
      <line x1={L} y1={T + ph} x2={L + pw} y2={T + ph} stroke="#ccd3dc" />
    </svg>
  );
}

export function ScatterChart({ data, fit, xLabel, yLabel, height = 340, dgx = 1, dgy = 2 }: {
  data: { x: number; y: number; tip?: string }[];
  fit?: { slope: number; intercept: number } | null;
  xLabel: string; yLabel: string; height?: number; dgx?: number; dgy?: number;
}) {
  const W = 780, H = height, L = 64, R = 22, T = 14, B = 46;
  const pw = W - L - R, ph = H - T - B;
  if (data.length < 2) return <div className="py-10 text-center text-ink-3 text-[12.5px]">数据不足</div>;
  let x0 = Math.min(...data.map((p) => p.x)), x1 = Math.max(...data.map((p) => p.x));
  let y0 = Math.min(...data.map((p) => p.y)), y1 = Math.max(...data.map((p) => p.y));
  const px = (x1 - x0) * 0.09 || 1, py = (y1 - y0) * 0.09 || 1;
  x0 -= px; x1 += px; y0 -= py; y1 += py;
  const X = (v: number) => L + ((v - x0) / (x1 - x0)) * pw;
  const Y = (v: number) => T + ph - ((v - y0) / (y1 - y0)) * ph;

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full block">
      {[0, 1, 2, 3, 4, 5].map((k) => {
        const v = y0 + ((y1 - y0) * k) / 5, y = Y(v);
        return (
          <g key={`y${k}`}>
            <line x1={L} y1={y} x2={L + pw} y2={y} stroke="#eceff3" />
            <text x={L - 7} y={y + 3.5} textAnchor="end" className="fill-ink-3 text-[10.5px]">{v.toFixed(dgy)}</text>
          </g>
        );
      })}
      {[0, 1, 2, 3, 4, 5].map((k) => {
        const v = x0 + ((x1 - x0) * k) / 5, x = X(v);
        return (
          <g key={`x${k}`}>
            <line x1={x} y1={T} x2={x} y2={T + ph} stroke="#eceff3" />
            <text x={x} y={T + ph + 15} textAnchor="middle" className="fill-ink-3 text-[10.5px]">{v.toFixed(dgx)}</text>
          </g>
        );
      })}
      {fit && (
        <line x1={X(x0)} y1={Y(fit.intercept + fit.slope * x0)}
              x2={X(x1)} y2={Y(fit.intercept + fit.slope * x1)}
              stroke="#b3261e" strokeWidth={1.6} strokeDasharray="6,4" />
      )}
      {data.map((p, i) => (
        <circle key={i} cx={X(p.x)} cy={Y(p.y)} r={4} fill="#1f5fa8" fillOpacity={0.72} stroke="#fff">
          <title>{p.tip ?? ''}</title>
        </circle>
      ))}
      <line x1={L} y1={T} x2={L} y2={T + ph} stroke="#ccd3dc" />
      <line x1={L} y1={T + ph} x2={L + pw} y2={T + ph} stroke="#ccd3dc" />
      <text x={L + pw / 2} y={H - 6} textAnchor="middle" className="fill-ink-3 text-[10.5px]">{xLabel}</text>
      <text x={14} y={T + ph / 2} textAnchor="middle" transform={`rotate(-90 14 ${T + ph / 2})`}
            className="fill-ink-3 text-[10.5px]">{yLabel}</text>
    </svg>
  );
}

export function Legend({ items }: { items: { color?: string; text: ReactNode }[] }) {
  return (
    <div className="flex gap-3.5 flex-wrap text-[11.5px] text-ink-2 pb-2">
      {items.map((it, i) => (
        <span key={i} className="inline-flex items-center gap-1.5">
          {it.color && <i className="inline-block w-3.5 h-0.5 align-middle" style={{ background: it.color }} />}
          {it.text}
        </span>
      ))}
    </div>
  );
}

/** COA 二维码（原型示意图案，由编号哈希生成；正式版应编码验真链接） */
export function QrCode({ text, size = 110 }: { text: string; size?: number }) {
  const n = 25;
  let h = 0;
  for (let i = 0; i < text.length; i++) h = (h * 31 + text.charCodeAt(i)) & 0x7fffffff;
  const bit = (x: number, y: number) => {
    let v = (x * 73856093) ^ (y * 19349663) ^ h;
    v = (v ^ (v >> 13)) * 1274126177;
    return ((v >> 7) & 1) === 1;
  };
  const cells: ReactNode[] = [];
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const finder = (x < 7 && y < 7) || (x > n - 8 && y < 7) || (x < 7 && y > n - 8);
      let on: boolean;
      if (finder) {
        const lx = x < 7 ? x : x > n - 8 ? x - (n - 7) : 0;
        const ly = y < 7 ? y : y > n - 8 ? y - (n - 7) : 0;
        on = lx === 0 || lx === 6 || ly === 0 || ly === 6 || (lx >= 2 && lx <= 4 && ly >= 2 && ly <= 4);
      } else if ((x < 8 && y < 8) || (x > n - 9 && y < 8) || (x < 8 && y > n - 9)) on = false;
      else on = bit(x, y);
      if (on) cells.push(<rect key={`${x}-${y}`} x={x} y={y} width={1} height={1} fill="#121a24" />);
    }
  }
  return (
    <svg width={size} height={size} viewBox={`0 0 ${n} ${n}`} className="border border-line" style={{ imageRendering: 'pixelated' }}>
      <rect width={n} height={n} fill="#fff" />
      {cells}
    </svg>
  );
}
