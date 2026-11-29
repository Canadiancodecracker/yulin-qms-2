'use client';
/* ============================================================
   应用外壳：左侧导航（按角色渲染）+ 顶栏（搜索 / 通知 / 用户）

   导航图标一律用 icons.tsx 里的彩色 SVG，不用单色字符。
   理由：车间终端上，操作人员靠形状和颜色找菜单比靠读字快得多，
   而 ▤ ◈ ▦ 这类字符在小屏上根本分不出谁是谁。
   ============================================================ */
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useState, type ReactNode } from 'react';
import { APP_NAME, APP_SUB, can, type Role, type Permission } from '@/lib/constants';
import { APP_VERSION, BUILD_DATE } from '@/lib/version';
import { Icon, type IconName } from '@/components/icons';

export interface NavBadge {
  review: number; release: number; oos: number; myTasks: number; raw: number; ship: number;
}
export interface NotifItem { id: string; at: string; type: string; level: string; message: string; link: string }

type Item = [href: string, label: string, icon: IconName, perm?: Permission, badge?: number];
interface Group { title: string; items: Item[] }

function navFor(role: Role, b: NavBadge): Group[] {
  /* 系统管理员：只有账号与审计。职责分离，不出现任何质量菜单。 */
  if (role === '系统管理员')
    return [
      { title: '账号管理', items: [['/users', '用户与权限', 'people', 'users']] },
      { title: '合规', items: [['/audit', '审计追踪', 'shield', 'audit']] },
      { title: '系统', items: [
        ['/settings', '系统设置', 'gear'],
        ['/change-password', '修改我的密码', 'lock'],
      ] },
    ];

  /* 仓库管理员：管货不管质量。看得到批号和 COA（发货要随车附证书），
     但检验过程、趋势分析、原料数据一概不出现。 */
  if (role === '仓库管理员')
    return [
      { title: '仓库', items: [
        ['/stock', '仓库总览', 'warehouse', 'stockView'],
        ['/stock/orders', '出库单', 'shipout', 'stockView', b.ship],
        ['/stock/list', '库存明细', 'box', 'stockView'],
        ['/stock/moves', '库存流水台账', 'list', 'stockView'],
      ] },
      { title: '查询', items: [
        ['/sales', '批号查询', 'search', 'query'],
        ['/coa', 'COA 列表', 'doc', 'coaDownload'],
      ] },
      { title: '系统', items: [
        ['/settings', '系统设置', 'gear'],
        ['/change-password', '修改我的密码', 'lock'],
      ] },
    ];

  if (role === '销售人员')
    return [
      { title: '仓库与出库', items: [
        ['/stock/pick', '挑货下单', 'box', 'shipRequest'],
        ['/stock', '库存总览', 'warehouse', 'stockView'],
        ['/stock/orders', '我的出库单', 'shipout', 'stockView', b.ship],
      ] },
      { title: '销售服务', items: [
        ['/sales', '批号查询', 'search'],
        ['/sales/coa', 'COA 下载', 'doc'],
        ['/sales/match', '客户适配查询', 'people'],
      ] },
      { title: '帮助', items: [
        ['/sales/help', '使用说明', 'help'],
        ['/change-password', '修改我的密码', 'lock'],
      ] },
    ];

  const g: Group[] = [
    { title: '', items: [['/dashboard', '首页 · 质量驾驶舱', 'home']] },
    /* 原料检测排在成品前面 —— 生产顺序就是先有料再有货 */
    { title: '原料检测', items: [
      ['/raw', '原料总览', 'raw', 'rawView', b.raw],
      ['/raw/new', '新建原料检测', 'plus', 'rawNew'],
      ['/raw/list', '原料检测记录', 'list', 'rawView'],
    ] },
    { title: '原料质量分析', items: [
      ['/raw/analysis', '原料质量总览', 'pie', 'trend'],
      ['/raw/analysis/trend', '原料趋势分析', 'trend', 'trend'],
      ['/raw/analysis/spc', '原料 SPC 控制图', 'spc', 'spc'],
      ['/raw/analysis/shift', '班次 / 车间对比', 'factory', 'trend'],
    ] },
    { title: '样品管理', items: [
      ['/samples/new', '样品登记', 'plus', 'sample'],
      ['/samples', '待检样品', 'sample'],
      ['/samples/retain', '留样管理', 'flask'],
      ['/samples/history', '样品历史', 'list'],
    ] },
    { title: '成品检验', items: [
      ['/tests/my', '我的检验任务', 'flask', undefined, b.myTasks],
      ['/tests', '全部检验任务', 'list', 'allTasks'],
      ['/tests/records', '检验记录', 'doc'],
      ['/tests/retest', '复检任务', 'retest'],
    ] },
    { title: '审核中心', items: [
      ['/review', '待审核', 'review', undefined, b.review],
      ['/review/done', '已审核', 'check'],
      ['/review/rejected', '退回记录', 'back'],
    ] },
    { title: '批次放行', items: [
      ['/release', '待放行', 'release', undefined, b.release],
      ['/release/done', '已放行', 'check'],
      ['/release/failed', '不合格批次', 'alert'],
    ] },
    { title: 'OOS 管理', items: [['/oos', 'OOS 列表', 'alert', undefined, b.oos]] },
    { title: '成品质量分析', items: [
      ['/analysis', '成品质量总览', 'pie', 'trend'],
      ['/analysis/trend', '成品趋势分析', 'trend', 'trend'],
      ['/analysis/spc', '成品 SPC 控制图', 'spc', 'spc'],
      ['/analysis/correlation', '参数相关性', 'scatter', 'trend'],
      ['/analysis/shift', '班次 / 车间对比', 'factory', 'trend'],
      ['/analysis/monthly', '月度统计', 'calendar', 'trend'],
    ] },
    ...(can(role, 'qualityReport')
      ? [{
          title: '质量报告',
          items: [
            ['/reports/quality', '综合质量回顾与管理报告', 'doc', 'qualityReport'] as Item,
          ],
        }]
      : []),
    { title: '仓库', items: [
      ['/stock', '仓库总览', 'warehouse', 'stockView'],
      ['/stock/orders', '出库单', 'shipout', 'stockView', b.ship],
      ['/stock/list', '库存明细', 'box', 'stockView'],
      ['/stock/moves', '库存流水台账', 'list', 'stockView'],
    ] },
    { title: 'COA 管理', items: [
      ['/coa', 'COA 列表', 'doc'],
      ['/verify', 'COA 验真', 'shield'],
      ['/coa/templates', 'COA 模板', 'print'],
    ] },
    { title: '规格管理', items: [
      ['/specs', '产品规格矩阵', 'spec', 'specView'],
      ['/specs/params', '检验项目与方法', 'list', 'specView'],
      ['/specs/customers', '客户专用规格', 'people', 'specView'],
      ['/specs/versions', '规格版本', 'calendar', 'specView'],
    ] },
    { title: '查询与追溯', items: [
      ['/sales', '批号查询', 'search'],
      ['/audit', '审计追踪', 'shield', 'audit'],
    ] },
  ];

  g.push({
    title: '系统',
    items: can(role, 'users')
      ? [['/users', '用户与权限', 'people', 'users'],
         ['/settings', '系统设置', 'gear'],
         ['/change-password', '修改我的密码', 'lock']]
      : [['/settings', '系统设置', 'gear'],
         ['/change-password', '修改我的密码', 'lock']],
  });
  return g;
}

export function Shell({
  user, badges, notifications, children, logout,
}: {
  user: { name: string; role: Role; dept: string; post: string; empNo: string };
  badges: NavBadge;
  notifications: NotifItem[];
  children: ReactNode;
  logout: () => Promise<void>;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [showNotif, setShowNotif] = useState(false);
  const [q, setQ] = useState('');
  const groups = navFor(user.role, badges);

  const search = (e: React.FormEvent) => {
    e.preventDefault();
    if (q.trim()) router.push(`/search?q=${encodeURIComponent(q.trim())}`);
  };

  return (
    <div className="flex h-screen overflow-hidden">
      {/* ---------- 左侧导航 ---------- */}
      <nav className={`w-[232px] shrink-0 bg-nav flex flex-col overflow-hidden
                       max-md:fixed max-md:inset-y-0 max-md:z-[500] max-md:shadow-2xl max-md:transition-[left]
                       ${open ? 'max-md:left-0' : 'max-md:-left-[250px]'}`}>
        <div className="px-4 py-3.5 border-b border-white/10 flex gap-2.5 items-center">
          <div className="w-[31px] h-[31px] shrink-0 border-[1.5px] border-[#5f9ad6] rounded-[3px]
                          flex items-center justify-center text-[#5f9ad6] font-bold text-[13px]">YL</div>
          <div>
            <div className="text-white text-[14px] font-semibold tracking-wide leading-tight">{APP_NAME}</div>
            <div className="text-[#7d8fa3] text-[10px] mt-px">{APP_SUB}</div>
          </div>
        </div>
        <div className="flex-1 overflow-y-auto py-2 pb-6">
          {groups.map((g, gi) => (
            <div key={gi}>
              {g.title && <div className="text-[#63758b] text-[10.5px] px-4 pt-3 pb-1 tracking-[1.5px]">{g.title}</div>}
              {g.items.map(([href, label, icon, perm, badge]) => {
                if (perm && !can(user.role, perm)) return null;
                const active = pathname === href;
                return (
                  <Link key={href + label} href={href} onClick={() => setOpen(false)}
                        className={`flex items-center gap-2.5 px-3.5 py-2 text-[12.5px] border-l-[3px] transition-colors
                          ${active ? 'bg-nav-hl text-white border-l-[#5f9ad6] font-semibold'
                                   : 'text-nav-text border-l-transparent hover:bg-nav-hl hover:text-white'}`}>
                    {/* 图标底色浅、导航底色深，衬一层白底才看得清 */}
                    <span className="w-[22px] h-[22px] rounded-[5px] bg-white/90 shrink-0
                                     flex items-center justify-center">
                      <Icon name={icon} size={16} />
                    </span>
                    <span className="truncate">{label}</span>
                    {!!badge && (
                      <span className={`ml-auto text-[10px] px-1.5 rounded-lg min-w-[16px] text-center leading-[15px] text-white
                                        ${href.includes('oos') || href === '/review' ? 'bg-[#c0392b]' : 'bg-[#2b6cb0]'}`}>
                        {badge}
                      </span>
                    )}
                  </Link>
                );
              })}
            </div>
          ))}
        </div>
        <div className="noprint px-4 py-2 border-t border-white/10 text-[10px] text-[#63758b] font-mono truncate"
             title={`${APP_VERSION}${BUILD_DATE ? ` · ${BUILD_DATE}` : ''}`}>
          {APP_VERSION}{BUILD_DATE ? ` · ${BUILD_DATE}` : ''}
        </div>
      </nav>
      {open && <div className="fixed inset-0 bg-black/40 z-[400] md:hidden" onClick={() => setOpen(false)} />}

      {/* ---------- 主区 ---------- */}
      <div className="flex-1 flex flex-col overflow-hidden">
        <header className="h-[50px] shrink-0 bg-white border-b border-line flex items-center px-4 gap-3.5">
          <button className="btn w-8 h-8 p-0 md:hidden" onClick={() => setOpen(true)}>☰</button>
          <form onSubmit={search} className="ml-auto relative">
            <span className="absolute left-2 top-1.5"><Icon name="search" size={16} /></span>
            <input value={q} onChange={(e) => setQ(e.target.value)}
                   className="w-[190px] sm:w-[260px] pl-8 pr-2.5 py-1.5 border border-line rounded-[3px]
                              bg-[#f7f9fb] outline-none text-[12px] focus:border-pri focus:bg-white"
                   placeholder="全局搜索：批号 / 样品号 / COA / OOS" />
          </form>

          <div className="relative">
            <button className="btn w-8 h-8 p-0 relative" onClick={() => setShowNotif((v) => !v)}>
              🔔
              {!!notifications.length && (
                <span className="absolute -top-1 -right-1 bg-[#c0392b] text-white text-[9px] rounded-lg px-1 leading-[14px]">
                  {notifications.length}
                </span>
              )}
            </button>
            {showNotif && (
              <div className="absolute right-0 top-10 w-[340px] bg-white border border-line rounded-[3px]
                              shadow-xl z-[70] max-h-[420px] overflow-auto">
                <div className="px-3 py-2 border-b border-line-2 font-semibold text-[12.5px] flex">
                  通知中心<span className="ml-auto font-normal text-ink-3">{notifications.length} 条</span>
                </div>
                {notifications.length ? notifications.map((n) => (
                  <Link key={n.id} href={n.link} onClick={() => setShowNotif(false)}
                        className="flex gap-2.5 px-3 py-2 border-b border-line-2 hover:bg-[#f6f9fc]">
                    <span className="w-1.5 h-1.5 rounded-full mt-1.5 shrink-0"
                          style={{ background: { info: '#1f5fa8', warn: '#a76a00', bad: '#b3261e', ok: '#2f7d4f' }[n.level] ?? '#6b7684' }} />
                    <span className="flex-1 text-[12px]">
                      <b>[{n.type}]</b> {n.message}
                      <div className="text-[10.5px] text-ink-3 mt-px">{n.at}</div>
                    </span>
                  </Link>
                )) : <div className="py-8 text-center text-ink-3 text-[12px]">暂无通知</div>}
              </div>
            )}
          </div>

          <div className="relative group">
            <div className="flex items-center gap-2 px-2 py-1 border border-line rounded-[3px] cursor-pointer hover:bg-[#f4f7fa]">
              <div className="w-6 h-6 rounded-full bg-pri text-white flex items-center justify-center text-[11px] font-semibold">
                {user.name.replace(/\s/g, '').slice(-2)}
              </div>
              <div className="hidden sm:block">
                <div className="text-[12px] leading-tight">{user.name}</div>
                <div className="text-[10px] text-ink-3">{user.role}</div>
              </div>
            </div>
            <div className="absolute right-0 top-9 w-[240px] bg-white border border-line rounded-[3px] shadow-xl
                            z-[70] hidden group-hover:block">
              <div className="px-3 py-2.5 border-b border-line-2 text-[12px]">
                <div className="font-semibold text-[13px]">{user.name}</div>
                <div className="text-ink-3">{user.post} · {user.dept}</div>
                <div className="text-ink-3 font-mono">工号 {user.empNo}</div>
              </div>
              <Link href="/change-password"
                    className="block px-3 py-2 text-[12px] hover:bg-[#f4f7fa] border-b border-line-2">
                修改我的密码
              </Link>
              <form action={logout}>
                <button className="w-full text-left px-3 py-2 text-[12px] hover:bg-bad-bg text-bad">退出登录</button>
              </form>
            </div>
          </div>
        </header>

        <main className="flex-1 overflow-y-auto px-4 py-4 pb-16">{children}</main>
      </div>
    </div>
  );
}
