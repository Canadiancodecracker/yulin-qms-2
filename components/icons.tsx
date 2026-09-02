/* ============================================================
   彩色图标库

   为什么不用 emoji、也不用单色字符（▤ ◈ ⚠）：
     · 车间操作人员文化程度参差不齐，纯文字菜单要「读」，图形只要「认」；
     · 单色字符在小屏上糊成一团，彼此难以区分；
     · emoji 在不同系统上长得不一样，Windows 终端和 Mac 差别很大。
   所以这里用内联 SVG 自己画：颜色固定、形状有辨识度、任何机器上一模一样。

   配色规矩（全系统统一，不许各页自己发挥）：
     绿 = 合格 / 能用      黄 = 预警 / 要注意
     红 = 超标 / 不能用    蓝 = 待办 / 进行中     灰 = 未开始 / 不涉及
   每个判定结果一律「颜色 + 图形 + 文字」三重表达 ——
   色盲看得出形状，不识字的看得出颜色和图形。
   ============================================================ */
import type { ReactNode } from 'react';

export const C = {
  blue: '#1f5fa8', blueL: '#dbe9f8',
  green: '#2f7d4f', greenL: '#dcefe3',
  red: '#b3261e', redL: '#fadcda',
  orange: '#c2650a', orangeL: '#fbe6cf',
  yellow: '#b8890b', yellowL: '#fbf0cf',
  purple: '#6b4ea8', purpleL: '#e6dff6',
  teal: '#12776f', tealL: '#d5eeea',
  brown: '#8a5a2b', brownL: '#f0e2d1',
  gray: '#6b7684', grayL: '#e7eaee',
  pink: '#a8306d', pinkL: '#f8dbe8',
} as const;

type SvgProps = { size?: number; className?: string };
const box = (size: number) => ({
  width: size, height: size, viewBox: '0 0 24 24',
  xmlns: 'http://www.w3.org/2000/svg',
  style: { display: 'inline-block', verticalAlign: 'middle', flexShrink: 0 },
});

/* ============================================================
   1. 判定结果图标 —— 全系统最重要的三个
   ============================================================ */
export function OkIcon({ size = 20 }: SvgProps) {
  return (
    <svg {...box(size)} aria-hidden>
      <circle cx="12" cy="12" r="10" fill={C.greenL} />
      <circle cx="12" cy="12" r="10" fill="none" stroke={C.green} strokeWidth="1.6" />
      <path d="M7.5 12.4l3 3 6-6.4" fill="none" stroke={C.green}
            strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function WarnIcon({ size = 20 }: SvgProps) {
  return (
    <svg {...box(size)} aria-hidden>
      <path d="M12 2.8L22.2 20.5H1.8z" fill={C.yellowL} stroke={C.yellow}
            strokeWidth="1.6" strokeLinejoin="round" />
      <rect x="10.9" y="8.6" width="2.2" height="6.2" rx="1.1" fill={C.yellow} />
      <circle cx="12" cy="17.4" r="1.35" fill={C.yellow} />
    </svg>
  );
}

export function BadIcon({ size = 20 }: SvgProps) {
  return (
    <svg {...box(size)} aria-hidden>
      <circle cx="12" cy="12" r="10" fill={C.redL} />
      <circle cx="12" cy="12" r="10" fill="none" stroke={C.red} strokeWidth="1.6" />
      <path d="M8.2 8.2l7.6 7.6M15.8 8.2l-7.6 7.6" stroke={C.red}
            strokeWidth="2.6" strokeLinecap="round" />
    </svg>
  );
}

export function WaitIcon({ size = 20 }: SvgProps) {
  return (
    <svg {...box(size)} aria-hidden>
      <circle cx="12" cy="12" r="10" fill={C.grayL} />
      <circle cx="12" cy="12" r="10" fill="none" stroke={C.gray} strokeWidth="1.6" />
      <path d="M12 6.6V12l3.6 2.4" fill="none" stroke={C.gray}
            strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function DoingIcon({ size = 20 }: SvgProps) {
  return (
    <svg {...box(size)} aria-hidden>
      <circle cx="12" cy="12" r="10" fill={C.blueL} />
      <circle cx="12" cy="12" r="10" fill="none" stroke={C.blue} strokeWidth="1.6" />
      <path d="M12 6.4a5.6 5.6 0 105.6 5.6" fill="none" stroke={C.blue}
            strokeWidth="2.4" strokeLinecap="round" />
    </svg>
  );
}

export function MuteIcon({ size = 20 }: SvgProps) {
  return (
    <svg {...box(size)} aria-hidden>
      <circle cx="12" cy="12" r="10" fill={C.grayL} />
      <path d="M7.4 12h9.2" stroke={C.gray} strokeWidth="2.4" strokeLinecap="round" />
    </svg>
  );
}

/** 按判定文字自动选图标 —— 页面里只写文字，不用记图标名 */
export function VerdictIcon({ verdict, size = 20 }: { verdict: string; size?: number }) {
  switch (verdict) {
    case '合格': case '已放行': case '准用': case '正常': case '现行有效': case '在库':
      return <OkIcon size={size} />;
    case '预警': case '降级建议': case '待放行': case '让步使用': case '复检中': case '待调查':
      return <WarnIcon size={size} />;
    case '超标': case '不合格': case 'OOS': case '已退回': case '退库处理': case '报废': case '调查中':
      return <BadIcon size={size} />;
    case '检验中': case '待审核': case '已审核': case '检验完成': case '已复查':
      return <DoingIcon size={size} />;
    case '不检测': case '已关闭': case '已失效': case '禁用': case '离职':
      return <MuteIcon size={size} />;
    default:
      return <WaitIcon size={size} />;
  }
}

const TONE_OF: Record<string, 'ok' | 'warn' | 'bad' | 'info' | 'mute'> = {
  合格: 'ok', 已放行: 'ok', 准用: 'ok', 正常: 'ok', 现行有效: 'ok', 在库: 'ok',
  预警: 'warn', 降级建议: 'warn', 待放行: 'warn', 让步使用: 'warn', 复检中: 'warn', 待调查: 'warn',
  超标: 'bad', 不合格: 'bad', OOS: 'bad', 已退回: 'bad', 退库处理: 'bad', 报废: 'bad', 调查中: 'bad',
  检验中: 'info', 待审核: 'info', 已审核: 'info', 检验完成: 'info', 已复查: 'info',
};

const TONE_CSS = {
  ok: { bg: C.greenL, fg: C.green, bd: '#bcdcc7' },
  warn: { bg: C.yellowL, fg: C.yellow, bd: '#e8d5a0' },
  bad: { bg: C.redL, fg: C.red, bd: '#eebfbb' },
  info: { bg: C.blueL, fg: C.blue, bd: '#bcd4ee' },
  mute: { bg: C.grayL, fg: C.gray, bd: '#d5dae1' },
} as const;

/**
 * 判定徽章 —— 颜色 + 图形 + 文字，三样一起上。
 * 这是全系统显示「结论」的唯一组件，不要在页面里手搓彩色 span。
 */
export function VerdictBadge({
  verdict, size = 'md',
}: { verdict: string; size?: 'sm' | 'md' | 'lg' }) {
  const t = TONE_CSS[TONE_OF[verdict] ?? 'mute'];
  const dim = size === 'lg'
    ? { icon: 24, pad: '6px 12px', font: 16, radius: 6 }
    : size === 'sm'
      ? { icon: 14, pad: '1px 6px', font: 11.5, radius: 3 }
      : { icon: 18, pad: '3px 9px', font: 13.5, radius: 4 };
  return (
    <span style={{
      display: 'inline-flex', alignItems: 'center', gap: size === 'sm' ? 4 : 6,
      background: t.bg, color: t.fg, border: `1px solid ${t.bd}`,
      padding: dim.pad, borderRadius: dim.radius,
      fontSize: dim.font, fontWeight: 600, lineHeight: 1.35, whiteSpace: 'nowrap',
    }}>
      <VerdictIcon verdict={verdict} size={dim.icon} />
      {verdict}
    </span>
  );
}

/* ============================================================
   2. 检验项目图标 —— 让工人凭形状认项目，不必逐字读
   ============================================================ */
type ParamShape =
  | 'purity' | 'moisture' | 'ash' | 'sieve' | 'carbide' | 'nitrogen'
  | 'gas' | 'color' | 'turbidity' | 'melt' | 'ph' | 'metal' | 'flask';

/** 检验项目代号 → 图形。认不出的一律给通用烧瓶。 */
export const PARAM_SHAPE: Record<string, ParamShape> = {
  DCDA: 'purity', PUR: 'purity',
  LOD: 'moisture', H2O: 'moisture',
  ASH: 'ash',
  SR: 'sieve',
  FC: 'carbide',
  AN: 'nitrogen',
  CO2: 'gas',
  NTU: 'turbidity', BLK: 'color', COL: 'color',
  MP: 'melt', PH: 'ph',
  CA: 'metal', FE: 'metal', HM: 'metal',
  MEL: 'flask', UREA: 'flask', THIO: 'flask',
};

export function ParamIcon({ code, shape, size = 22 }: {
  code?: string; shape?: ParamShape; size?: number;
}) {
  const s = shape ?? PARAM_SHAPE[code ?? ''] ?? 'flask';
  const p = box(size);

  switch (s) {
    case 'purity': // 纯度：饱满的圆 + 高亮扇区
      return (
        <svg {...p} aria-hidden>
          <circle cx="12" cy="12" r="9" fill={C.blueL} stroke={C.blue} strokeWidth="1.5" />
          <path d="M12 3a9 9 0 018.72 6.75L12 12z" fill={C.blue} opacity=".85" />
          <circle cx="12" cy="12" r="2.6" fill="#fff" stroke={C.blue} strokeWidth="1.3" />
        </svg>
      );
    case 'nitrogen': // 有效氮：叶片 + N
      return (
        <svg {...p} aria-hidden>
          <path d="M19.5 4.5c0 8.2-4.6 13-11.4 13.6C7 12.6 11.4 5.5 19.5 4.5z"
                fill={C.greenL} stroke={C.green} strokeWidth="1.5" strokeLinejoin="round" />
          <path d="M4.8 20.4c1.6-4.4 5-8.4 9.6-11" fill="none" stroke={C.green}
                strokeWidth="1.8" strokeLinecap="round" />
          <text x="12.6" y="12.6" fontSize="7" fontWeight="700" fill={C.green}
                textAnchor="middle" fontFamily="system-ui">N</text>
        </svg>
      );
    case 'carbide': // 游离电石：不规则石块 + 火花
      return (
        <svg {...p} aria-hidden>
          <path d="M4.4 13.8l3-6.4 6.5-2.2 5.4 4-1.4 6.6-5.6 3.4-6.2-2.2z"
                fill={C.brownL} stroke={C.brown} strokeWidth="1.5" strokeLinejoin="round" />
          <path d="M9.2 9.4l2.6 3.2-1.6 3.4" fill="none" stroke={C.brown}
                strokeWidth="1.4" strokeLinecap="round" />
          <path d="M17.6 5.4l2.6-2.6M19.4 8.6l3-.7" stroke={C.orange}
                strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      );
    case 'sieve': // 筛余物：筛网格
      return (
        <svg {...p} aria-hidden>
          <rect x="3.2" y="5.4" width="17.6" height="13.2" rx="2"
                fill={C.purpleL} stroke={C.purple} strokeWidth="1.5" />
          <path d="M8.4 5.4v13.2M13.6 5.4v13.2M18.8 5.4v0M3.2 9.8h17.6M3.2 14.2h17.6"
                stroke={C.purple} strokeWidth="1.2" opacity=".8" />
          <circle cx="6" cy="7.6" r="1" fill={C.purple} />
          <circle cx="16.2" cy="16.4" r="1.2" fill={C.purple} />
        </svg>
      );
    case 'gas': // 气体：钢瓶 + 气流
      return (
        <svg {...p} aria-hidden>
          <rect x="7.6" y="6.6" width="8.8" height="14.2" rx="4.2"
                fill={C.tealL} stroke={C.teal} strokeWidth="1.5" />
          <rect x="10.4" y="2.6" width="3.2" height="4.2" rx="1" fill={C.teal} />
          <path d="M18.8 8.4c1.6 1 1.6 2.6 0 3.6M20.8 6.4c2.8 1.8 2.8 5.4 0 7.2"
                fill="none" stroke={C.teal} strokeWidth="1.5" strokeLinecap="round" opacity=".75" />
        </svg>
      );
    case 'moisture': // 水分：水滴
      return (
        <svg {...p} aria-hidden>
          <path d="M12 3.2c3.4 4.2 5.6 7 5.6 9.6a5.6 5.6 0 11-11.2 0c0-2.6 2.2-5.4 5.6-9.6z"
                fill={C.blueL} stroke={C.blue} strokeWidth="1.5" strokeLinejoin="round" />
          <path d="M9.4 13.6c0 2 1.2 3.2 2.6 3.5" fill="none" stroke={C.blue}
                strokeWidth="1.5" strokeLinecap="round" />
        </svg>
      );
    case 'ash': // 灼烧残渣：坩埚 + 热浪
      return (
        <svg {...p} aria-hidden>
          <path d="M5.4 10.6h13.2l-1.8 8.2H7.2z" fill={C.orangeL}
                stroke={C.orange} strokeWidth="1.5" strokeLinejoin="round" />
          <path d="M4.2 10.6h15.6" stroke={C.orange} strokeWidth="2" strokeLinecap="round" />
          <path d="M9.4 7.6c-1-1.6.4-2.4 0-4M14.4 7.6c-1-1.6.4-2.4 0-4"
                fill="none" stroke={C.red} strokeWidth="1.5" strokeLinecap="round" />
        </svg>
      );
    case 'turbidity': // 浊度：杯中悬浮
      return (
        <svg {...p} aria-hidden>
          <path d="M6.4 4.4h11.2l-1.4 15.4H7.8z" fill={C.tealL}
                stroke={C.teal} strokeWidth="1.5" strokeLinejoin="round" />
          <circle cx="10.4" cy="11.4" r="1.2" fill={C.teal} />
          <circle cx="14" cy="14.4" r="1" fill={C.teal} />
          <circle cx="13.4" cy="9.4" r=".9" fill={C.teal} />
        </svg>
      );
    case 'color': // 色度 / 黑点：调色圆
      return (
        <svg {...p} aria-hidden>
          <circle cx="12" cy="12" r="9" fill={C.pinkL} stroke={C.pink} strokeWidth="1.5" />
          <circle cx="9" cy="9.6" r="1.5" fill={C.pink} />
          <circle cx="14.8" cy="10.6" r="1.5" fill={C.purple} />
          <circle cx="11.4" cy="15.2" r="1.5" fill={C.blue} />
        </svg>
      );
    case 'melt': // 熔点：温度计
      return (
        <svg {...p} aria-hidden>
          <rect x="9.8" y="2.8" width="4.4" height="12" rx="2.2"
                fill={C.redL} stroke={C.red} strokeWidth="1.5" />
          <circle cx="12" cy="17.6" r="3.6" fill={C.redL} stroke={C.red} strokeWidth="1.5" />
          <path d="M12 8.6v8.4" stroke={C.red} strokeWidth="2.4" strokeLinecap="round" />
        </svg>
      );
    case 'ph': // pH：试纸条
      return (
        <svg {...p} aria-hidden>
          <rect x="6.4" y="3.4" width="11.2" height="17.2" rx="2"
                fill="#fff" stroke={C.gray} strokeWidth="1.5" />
          <rect x="8.2" y="5.6" width="7.6" height="3" fill={C.red} opacity=".8" />
          <rect x="8.2" y="10.2" width="7.6" height="3" fill={C.yellow} opacity=".8" />
          <rect x="8.2" y="14.8" width="7.6" height="3" fill={C.green} opacity=".8" />
        </svg>
      );
    case 'metal': // 金属离子：原子
      return (
        <svg {...p} aria-hidden>
          <circle cx="12" cy="12" r="2.4" fill={C.gray} />
          <ellipse cx="12" cy="12" rx="9" ry="4" fill="none" stroke={C.gray} strokeWidth="1.4" />
          <ellipse cx="12" cy="12" rx="9" ry="4" fill="none" stroke={C.gray} strokeWidth="1.4"
                   transform="rotate(60 12 12)" />
          <ellipse cx="12" cy="12" rx="9" ry="4" fill="none" stroke={C.gray} strokeWidth="1.4"
                   transform="rotate(120 12 12)" />
        </svg>
      );
    default: // 通用：锥形瓶
      return (
        <svg {...p} aria-hidden>
          <path d="M10 3.2h4v5.4l4.8 9.2a2 2 0 01-1.8 2.9H7a2 2 0 01-1.8-2.9L10 8.6z"
                fill={C.blueL} stroke={C.blue} strokeWidth="1.5" strokeLinejoin="round" />
          <path d="M7.6 14.6h8.8" stroke={C.blue} strokeWidth="1.5" strokeLinecap="round" />
          <path d="M9.2 3.2h5.6" stroke={C.blue} strokeWidth="2" strokeLinecap="round" />
        </svg>
      );
  }
}

/* ============================================================
   3. 功能图标 —— 导航与页面标题用
   ============================================================ */
export type IconName =
  | 'home' | 'sample' | 'flask' | 'review' | 'release' | 'alert' | 'chart'
  | 'doc' | 'spec' | 'search' | 'shield' | 'people' | 'gear' | 'lock'
  | 'raw' | 'rock' | 'gas' | 'factory' | 'truck' | 'calendar' | 'plus'
  | 'list' | 'retest' | 'back' | 'check' | 'print' | 'help'
  | 'trend' | 'spc' | 'scatter' | 'pie'
  | 'warehouse' | 'box' | 'shipout' | 'scale' | 'freeze';

export function Icon({ name, size = 20 }: { name: IconName; size?: number }) {
  const p = box(size);
  switch (name) {
    case 'home':
      return (
        <svg {...p} aria-hidden>
          <path d="M3.4 11L12 3.6 20.6 11" fill="none" stroke={C.blue}
                strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M5.6 10v9.4h12.8V10" fill={C.blueL} stroke={C.blue}
                strokeWidth="1.6" strokeLinejoin="round" />
          <rect x="10.2" y="14" width="3.6" height="5.4" fill={C.blue} />
        </svg>
      );
    case 'sample':
      return (
        <svg {...p} aria-hidden>
          <rect x="8.4" y="2.6" width="7.2" height="18.8" rx="3.6"
                fill={C.tealL} stroke={C.teal} strokeWidth="1.6" />
          <path d="M8.4 13.4h7.2v4.4a3.6 3.6 0 01-7.2 0z" fill={C.teal} opacity=".8" />
          <path d="M7 2.6h10" stroke={C.teal} strokeWidth="2" strokeLinecap="round" />
        </svg>
      );
    case 'flask': return <ParamIcon shape="flask" size={size} />;
    case 'rock': return <ParamIcon shape="carbide" size={size} />;
    case 'gas': return <ParamIcon shape="gas" size={size} />;
    case 'review':
      return (
        <svg {...p} aria-hidden>
          <rect x="4.2" y="3" width="13" height="17" rx="2"
                fill={C.purpleL} stroke={C.purple} strokeWidth="1.6" />
          <path d="M7.2 8h7M7.2 11.4h7M7.2 14.8h4" stroke={C.purple}
                strokeWidth="1.4" strokeLinecap="round" />
          <circle cx="17.4" cy="16.6" r="4.4" fill="#fff" stroke={C.green} strokeWidth="1.7" />
          <path d="M15.4 16.7l1.5 1.5 3-3.2" fill="none" stroke={C.green}
                strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case 'release':
      return (
        <svg {...p} aria-hidden>
          <path d="M12 2.6l8 3.2v6c0 5-3.4 8.6-8 9.6-4.6-1-8-4.6-8-9.6v-6z"
                fill={C.greenL} stroke={C.green} strokeWidth="1.6" strokeLinejoin="round" />
          <path d="M8.2 12.2l2.8 2.8 5-5.4" fill="none" stroke={C.green}
                strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case 'alert': return <WarnIcon size={size} />;
    case 'check': return <OkIcon size={size} />;
    case 'chart':
      return (
        <svg {...p} aria-hidden>
          <rect x="3.2" y="3.6" width="17.6" height="16.8" rx="2"
                fill={C.blueL} stroke={C.blue} strokeWidth="1.5" />
          <rect x="6.6" y="12" width="2.8" height="5.4" fill={C.blue} />
          <rect x="10.6" y="8.6" width="2.8" height="8.8" fill={C.teal} />
          <rect x="14.6" y="10.4" width="2.8" height="7" fill={C.orange} />
        </svg>
      );
    case 'warehouse': // 仓库：厂房 + 卷帘门
      return (
        <svg {...p} aria-hidden>
          <path d="M2.6 10.4L12 4.2l9.4 6.2V20.6H2.6z" fill={C.blueL}
                stroke={C.blue} strokeWidth="1.6" strokeLinejoin="round" />
          <rect x="8" y="13" width="8" height="7.6" fill="#fff" stroke={C.blue} strokeWidth="1.4" />
          <path d="M8 15.4h8M8 17.6h8" stroke={C.blue} strokeWidth="1.1" />
        </svg>
      );
    case 'box': // 库存件：纸箱
      return (
        <svg {...p} aria-hidden>
          <path d="M3.4 7.6L12 3.6l8.6 4v9L12 20.6l-8.6-4z" fill={C.brownL}
                stroke={C.brown} strokeWidth="1.5" strokeLinejoin="round" />
          <path d="M3.4 7.6L12 11.6l8.6-4M12 11.6v9" fill="none"
                stroke={C.brown} strokeWidth="1.4" strokeLinejoin="round" />
          <path d="M8.2 5.4l8.6 4" stroke={C.orange} strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      );
    case 'shipout': // 出库：箱子 + 向外的箭头
      return (
        <svg {...p} aria-hidden>
          <path d="M3 8.4L9.6 5l6.6 3.4v7.2L9.6 19 3 15.6z" fill={C.greenL}
                stroke={C.green} strokeWidth="1.5" strokeLinejoin="round" />
          <path d="M3 8.4l6.6 3.4 6.6-3.4M9.6 11.8V19" fill="none"
                stroke={C.green} strokeWidth="1.3" />
          <path d="M17.4 12h5M20.2 9.6l2.4 2.4-2.4 2.4" fill="none" stroke={C.orange}
                strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case 'scale': // 盘点：天平
      return (
        <svg {...p} aria-hidden>
          <path d="M12 3.6v16M5 19.6h14" stroke={C.gray} strokeWidth="1.8" strokeLinecap="round" />
          <path d="M4 7.4h16" stroke={C.gray} strokeWidth="1.6" strokeLinecap="round" />
          <path d="M1.8 13.4a3.4 3.4 0 006.8 0L5.2 7.4z" fill={C.blueL}
                stroke={C.blue} strokeWidth="1.4" strokeLinejoin="round" />
          <path d="M15.4 13.4a3.4 3.4 0 006.8 0L18.8 7.4z" fill={C.blueL}
                stroke={C.blue} strokeWidth="1.4" strokeLinejoin="round" />
        </svg>
      );
    case 'freeze': // 冻结：雪花
      return (
        <svg {...p} aria-hidden>
          <path d="M12 2.6v18.8M4 7.2l16 9.6M20 7.2L4 16.8" stroke={C.blue}
                strokeWidth="1.8" strokeLinecap="round" />
          <path d="M9.4 4.6L12 7.2l2.6-2.6M9.4 19.4L12 16.8l2.6 2.6"
                fill="none" stroke={C.blue} strokeWidth="1.6"
                strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case 'trend': // 趋势：起伏的折线 + 数据点
      return (
        <svg {...p} aria-hidden>
          <path d="M3 20V4" stroke={C.gray} strokeWidth="1.5" strokeLinecap="round" />
          <path d="M3 20h18" stroke={C.gray} strokeWidth="1.5" strokeLinecap="round" />
          <path d="M5.4 15.6l3.6-4.4 3.4 2.6 3.4-6 4 3.4" fill="none" stroke={C.teal}
                strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
          <circle cx="9" cy="11.2" r="1.8" fill={C.teal} />
          <circle cx="15.8" cy="7.8" r="1.8" fill={C.orange} />
        </svg>
      );
    case 'spc': // SPC：中心线 + 上下控制限 + 一个判异点
      return (
        <svg {...p} aria-hidden>
          <path d="M3 6.4h18M3 17.6h18" stroke={C.red} strokeWidth="1.4"
                strokeDasharray="3,2.5" strokeLinecap="round" />
          <path d="M3 12h18" stroke={C.green} strokeWidth="1.5" strokeLinecap="round" />
          <path d="M5 13.6l3-3.2 3 2.6 3-2 3 3.6" fill="none" stroke={C.blue}
                strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          <circle cx="20" cy="5.6" r="2.4" fill={C.redL} stroke={C.red} strokeWidth="1.6" />
        </svg>
      );
    case 'scatter': // 相关性：散点 + 回归线
      return (
        <svg {...p} aria-hidden>
          <path d="M3.6 20V4.4M3.6 20h17" stroke={C.gray} strokeWidth="1.5" strokeLinecap="round" />
          <path d="M5.6 18L19 7" stroke={C.orange} strokeWidth="1.8"
                strokeDasharray="4,3" strokeLinecap="round" />
          <circle cx="7.6" cy="16.4" r="1.6" fill={C.blue} />
          <circle cx="11" cy="13.6" r="1.6" fill={C.blue} />
          <circle cx="13.4" cy="12.4" r="1.6" fill={C.blue} />
          <circle cx="16.4" cy="9" r="1.6" fill={C.blue} />
        </svg>
      );
    case 'pie': // 分布：饼图
      return (
        <svg {...p} aria-hidden>
          <circle cx="12" cy="12" r="8.6" fill={C.greenL} stroke={C.green} strokeWidth="1.5" />
          <path d="M12 3.4A8.6 8.6 0 0120.6 12H12z" fill={C.blue} opacity=".85" />
          <path d="M12 12l6.1 6.1A8.6 8.6 0 0112 20.6z" fill={C.orange} opacity=".85" />
        </svg>
      );
    case 'doc':
      return (
        <svg {...p} aria-hidden>
          <path d="M6 2.8h8l4.2 4.2v14H6z" fill="#fff" stroke={C.blue}
                strokeWidth="1.6" strokeLinejoin="round" />
          <path d="M14 2.8V7h4.2" fill={C.blueL} stroke={C.blue} strokeWidth="1.5" />
          <path d="M8.6 11.6h7M8.6 14.8h7M8.6 18h4.4" stroke={C.blue}
                strokeWidth="1.4" strokeLinecap="round" />
        </svg>
      );
    case 'spec':
      return (
        <svg {...p} aria-hidden>
          <rect x="3.2" y="4" width="17.6" height="16" rx="2"
                fill={C.orangeL} stroke={C.orange} strokeWidth="1.5" />
          <path d="M3.2 9h17.6M9 4v16M15 4v16" stroke={C.orange} strokeWidth="1.3" />
        </svg>
      );
    case 'search':
      return (
        <svg {...p} aria-hidden>
          <circle cx="10.6" cy="10.6" r="6.6" fill={C.blueL} stroke={C.blue} strokeWidth="1.8" />
          <path d="M15.6 15.6l4.6 4.6" stroke={C.blue} strokeWidth="2.4" strokeLinecap="round" />
        </svg>
      );
    case 'shield':
      return (
        <svg {...p} aria-hidden>
          <path d="M12 2.6l8 3.2v6c0 5-3.4 8.6-8 9.6-4.6-1-8-4.6-8-9.6v-6z"
                fill={C.purpleL} stroke={C.purple} strokeWidth="1.6" strokeLinejoin="round" />
          <path d="M12 8v5.2M12 16.2v.1" stroke={C.purple} strokeWidth="2.2" strokeLinecap="round" />
        </svg>
      );
    case 'people':
      return (
        <svg {...p} aria-hidden>
          <circle cx="9" cy="8.4" r="3.6" fill={C.blueL} stroke={C.blue} strokeWidth="1.6" />
          <path d="M2.8 20c0-3.6 2.8-6 6.2-6s6.2 2.4 6.2 6" fill={C.blueL}
                stroke={C.blue} strokeWidth="1.6" strokeLinejoin="round" />
          <circle cx="17.4" cy="9.4" r="2.8" fill="#fff" stroke={C.teal} strokeWidth="1.5" />
          <path d="M16 14.2c3 .3 5.2 2.5 5.2 5.8" fill="none" stroke={C.teal}
                strokeWidth="1.5" strokeLinecap="round" />
        </svg>
      );
    case 'gear':
      return (
        <svg {...p} aria-hidden>
          <path d="M12 2.6l1.7 2.5 3-.5.5 3 2.5 1.7-1.6 2.6 1.6 2.6-2.5 1.7-.5 3-3-.5L12 21.4l-1.7-2.5-3 .5-.5-3-2.5-1.7L5.9 12 4.3 9.4l2.5-1.7.5-3 3 .5z"
                fill={C.grayL} stroke={C.gray} strokeWidth="1.5" strokeLinejoin="round" />
          <circle cx="12" cy="12" r="3.2" fill="#fff" stroke={C.gray} strokeWidth="1.6" />
        </svg>
      );
    case 'lock':
      return (
        <svg {...p} aria-hidden>
          <rect x="4.6" y="10.2" width="14.8" height="10.4" rx="2"
                fill={C.orangeL} stroke={C.orange} strokeWidth="1.6" />
          <path d="M8 10.2V7.4a4 4 0 018 0v2.8" fill="none" stroke={C.orange}
                strokeWidth="1.8" strokeLinecap="round" />
          <circle cx="12" cy="15" r="1.7" fill={C.orange} />
        </svg>
      );
    case 'raw':
      return (
        <svg {...p} aria-hidden>
          <path d="M3.6 16.4l4.2-8 4.2 8z" fill={C.brownL} stroke={C.brown}
                strokeWidth="1.5" strokeLinejoin="round" />
          <rect x="13.4" y="8.4" width="7" height="12" rx="3.4"
                fill={C.tealL} stroke={C.teal} strokeWidth="1.5" />
          <rect x="15.6" y="5.4" width="2.6" height="3" rx=".8" fill={C.teal} />
          <path d="M2.4 20.4h19.2" stroke={C.gray} strokeWidth="1.6" strokeLinecap="round" />
        </svg>
      );
    case 'factory':
      return (
        <svg {...p} aria-hidden>
          <path d="M3 20.4V10l5 3.2V10l5 3.2V10l5 3.2V20.4z" fill={C.grayL}
                stroke={C.gray} strokeWidth="1.5" strokeLinejoin="round" />
          <rect x="4.4" y="3.6" width="3" height="6.6" fill={C.gray} />
          <path d="M6.6 16h2.4M11.6 16H14M16.6 16H19" stroke={C.gray}
                strokeWidth="1.6" strokeLinecap="round" />
        </svg>
      );
    case 'truck':
      return (
        <svg {...p} aria-hidden>
          <rect x="1.8" y="7" width="11.4" height="9" rx="1.4"
                fill={C.blueL} stroke={C.blue} strokeWidth="1.5" />
          <path d="M13.2 10.2h4l3 3.4V16h-7z" fill={C.orangeL}
                stroke={C.orange} strokeWidth="1.5" strokeLinejoin="round" />
          <circle cx="6.6" cy="17.6" r="2.2" fill="#fff" stroke={C.gray} strokeWidth="1.6" />
          <circle cx="16.6" cy="17.6" r="2.2" fill="#fff" stroke={C.gray} strokeWidth="1.6" />
        </svg>
      );
    case 'calendar':
      return (
        <svg {...p} aria-hidden>
          <rect x="3.4" y="5" width="17.2" height="15.4" rx="2"
                fill="#fff" stroke={C.blue} strokeWidth="1.6" />
          <path d="M3.4 9.6h17.2" stroke={C.blue} strokeWidth="1.6" />
          <rect x="3.4" y="5" width="17.2" height="4.6" rx="2" fill={C.blueL} />
          <path d="M8 3v4M16 3v4" stroke={C.blue} strokeWidth="2" strokeLinecap="round" />
          <rect x="7" y="12.4" width="3" height="3" rx=".7" fill={C.green} />
          <rect x="14" y="12.4" width="3" height="3" rx=".7" fill={C.orange} />
        </svg>
      );
    case 'plus':
      return (
        <svg {...p} aria-hidden>
          <circle cx="12" cy="12" r="9.4" fill={C.greenL} stroke={C.green} strokeWidth="1.6" />
          <path d="M12 7.4v9.2M7.4 12h9.2" stroke={C.green}
                strokeWidth="2.6" strokeLinecap="round" />
        </svg>
      );
    case 'list':
      return (
        <svg {...p} aria-hidden>
          <rect x="3.4" y="4.4" width="17.2" height="15.2" rx="2"
                fill="#fff" stroke={C.blue} strokeWidth="1.5" />
          <path d="M7 9h10M7 12.4h10M7 15.8h6" stroke={C.blue}
                strokeWidth="1.6" strokeLinecap="round" />
        </svg>
      );
    case 'retest':
      return (
        <svg {...p} aria-hidden>
          <path d="M20 12a8 8 0 11-2.6-5.9" fill="none" stroke={C.orange}
                strokeWidth="2" strokeLinecap="round" />
          <path d="M20.4 3v4.4H16" fill="none" stroke={C.orange}
                strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case 'back':
      return (
        <svg {...p} aria-hidden>
          <path d="M4 12a8 8 0 102.6-5.9" fill="none" stroke={C.red}
                strokeWidth="2" strokeLinecap="round" />
          <path d="M3.6 3v4.4H8" fill="none" stroke={C.red}
                strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case 'print':
      return (
        <svg {...p} aria-hidden>
          <rect x="6.4" y="3" width="11.2" height="5" fill="#fff" stroke={C.gray} strokeWidth="1.5" />
          <rect x="3.4" y="8" width="17.2" height="8" rx="1.6"
                fill={C.grayL} stroke={C.gray} strokeWidth="1.5" />
          <rect x="6.4" y="14.4" width="11.2" height="6.6" fill="#fff" stroke={C.blue} strokeWidth="1.5" />
        </svg>
      );
    case 'help':
      return (
        <svg {...p} aria-hidden>
          <circle cx="12" cy="12" r="9.4" fill={C.blueL} stroke={C.blue} strokeWidth="1.6" />
          <path d="M9.4 9.4a2.7 2.7 0 115.2 1c-.5 1.2-2.6 1.4-2.6 3" fill="none"
                stroke={C.blue} strokeWidth="1.9" strokeLinecap="round" />
          <circle cx="12" cy="17" r="1.3" fill={C.blue} />
        </svg>
      );
  }
}

/* ============================================================
   4. 组合件
   ============================================================ */

/** 页面标题左边那个大图标 */
export function TitleIcon({ name, tone = 'blue' }: { name: IconName; tone?: keyof typeof C }) {
  const bg = C[`${tone}L` as keyof typeof C] ?? C.blueL;
  return (
    <span style={{
      width: 38, height: 38, borderRadius: 8, background: bg,
      display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0,
    }}>
      <Icon name={name} size={24} />
    </span>
  );
}

/**
 * 大按钮卡片 —— 车间终端上给不熟悉电脑的人点的。
 * 整块都能点，最小 44px 触控区，图标 + 大字 + 说明三层。
 */
export function BigTile({
  icon, title, sub, badge, tone = 'blue',
}: {
  icon: IconName; title: string; sub?: ReactNode; badge?: ReactNode; tone?: keyof typeof C;
}) {
  const bg = C[`${tone}L` as keyof typeof C] ?? C.blueL;
  return (
    <div className="flex items-center gap-3.5 px-4 py-3.5 bg-white border border-line rounded-[5px]
                    hover:border-pri hover:shadow-sm transition min-h-[72px]">
      <span style={{
        width: 46, height: 46, borderRadius: 10, background: bg,
        display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0,
      }}>
        <Icon name={icon} size={28} />
      </span>
      <span className="flex-1 min-w-0">
        <span className="block text-[15px] font-semibold leading-tight">{title}</span>
        {sub && <span className="block text-[12px] text-ink-3 mt-0.5">{sub}</span>}
      </span>
      {badge}
    </div>
  );
}

/** 红绿灯卡片 —— 一屏之内告诉工人「现在什么状况」 */
export function TrafficCard({
  label, count, verdict, sub,
}: { label: string; count: number; verdict: string; sub?: string }) {
  const t = TONE_CSS[TONE_OF[verdict] ?? 'mute'];
  return (
    <div style={{ background: t.bg, borderColor: t.bd }}
         className="border rounded-[5px] px-3.5 py-3 flex items-center gap-3">
      <VerdictIcon verdict={verdict} size={30} />
      <div className="min-w-0">
        <div className="text-[11.5px]" style={{ color: t.fg }}>{label}</div>
        <div className="text-[24px] font-semibold leading-tight tabular-nums" style={{ color: t.fg }}>
          {count}
        </div>
        {sub && <div className="text-[11px] text-ink-3">{sub}</div>}
      </div>
    </div>
  );
}

/** 检验项目一行：图标 + 名称 + 标准 —— 录入页和详情页共用 */
export function ParamLine({
  code, name, spec, note, size = 22,
}: { code: string; name: string; spec?: string; note?: string | null; size?: number }) {
  return (
    <span className="inline-flex items-center gap-2 min-w-0">
      <ParamIcon code={code} size={size} />
      <span className="min-w-0">
        <span className="block font-semibold leading-tight">{name}</span>
        {(spec || note) && (
          <span className="block text-[11px] text-ink-3 font-mono">
            {spec}{note ? `　${note}` : ''}
          </span>
        )}
      </span>
    </span>
  );
}

/** 进度点：已测 3 / 共 4 —— 不识字也数得清 */
export function DotProgress({ done, total }: { done: number; total: number }) {
  return (
    <span className="inline-flex items-center gap-1">
      {Array.from({ length: total }).map((_, i) => (
        <span key={i} className="w-2.5 h-2.5 rounded-full"
              style={{ background: i < done ? C.green : C.grayL }} />
      ))}
      <span className="ml-1 text-[11.5px] text-ink-3 tabular-nums">{done}/{total}</span>
    </span>
  );
}
