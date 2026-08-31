'use client';
/* ============================================================
   应用外壳：左侧导航（按角色渲染）+ 顶栏（搜索 / 通知 / 用户）
   ============================================================ */
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useState, type ReactNode } from 'react';
import { APP_NAME, APP_SUB, can, type Role, type Permission } from '@/lib/constants';

export interface NavBadge { review: number; release: number; oos: number; myTasks: number }
export interface NotifItem { id: string; at: string; type: string; level: string; message: string; link: string }

interface Group { title: string; items: [href: string, label: string, icon: string, perm?: Permission, badge?: number][] }

function navFor(role: Role, b: NavBadge): Group[] {
  /* 系统管理员：只有账号与审计。按职责分离原则，导航里不出现任何质量菜单 ——
     菜单上看得见却点不开，比一开始就不给更容易让人误以为是系统坏了。 */
  if (role === '系统管理员')
    return [
      { title: '账号管理', items: [['/users', '用户与权限', '☰', 'users']] },
      { title: '合规', items: [['/audit', '审计追踪', '⛨', 'audit']] },
      { title: '系统', items: [
        ['/settings', '系统设置', '⚙'],
        ['/change-password', '修改我的密码', '⚿'],
      ] },
    ];

  if (role === '销售人员')
    return [
      { title: '销售服务', items: [
        ['/sales', '批号查询', '▤'],
        ['/sales/coa', 'COA 下载', '▦'],
        ['/sales/match', '客户适配查询', '⊞'],
      ] },
      { title: '帮助', items: [
        ['/sales/help', '使用说明', '?'],
        ['/change-password', '修改我的密码', '⚿'],
      ] },
    ];

  const g: Group[] = [
    { title: '', items: [['/dashboard', '首页 · 质量驾驶舱', '⌂']] },
    { title: '样品管理', items: [
      ['/samples/new', '样品登记', '＋', 'sample'],
      ['/samples', '待检样品', '▤'],
      ['/samples/retain', '留样管理', '▣'],
      ['/samples/history', '样品历史', '≡'],
    ] },
    { title: '检验管理', items: [
      ['/tests/my', '我的检验任务', '✎', undefined, b.myTasks],
      ['/tests', '全部检验任务', '▤', 'allTasks'],
      ['/tests/records', '检验记录', '≡'],
      ['/tests/retest', '复检任务', '↻'],
    ] },
    { title: '审核中心', items: [
      ['/review', '待审核', '◈', undefined, b.review],
      ['/review/done', '已审核', '✓'],
      ['/review/rejected', '退回记录', '↩'],
    ] },
    { title: '批次放行', items: [
      ['/release', '待放行', '◆', undefined, b.release],
      ['/release/done', '已放行', '✓'],
      ['/release/failed', '不合格批次', '✕'],
    ] },
    { title: 'OOS 管理', items: [['/oos', 'OOS 列表', '⚠', undefined, b.oos]] },
    { title: '质量分析', items: [
      ['/analysis', '质量总览', '▦', 'trend'],
      ['/analysis/trend', '趋势分析', '∿', 'trend'],
      ['/analysis/spc', 'SPC 控制图', '⌇', 'spc'],
      ['/analysis/correlation', '参数相关性', '⁘', 'trend'],
      ['/analysis/shift', '班次/车间对比', '▥', 'trend'],
      ['/analysis/monthly', '月度统计', '▤', 'trend'],
    ] },
    { title: 'COA 管理', items: [
      ['/coa', 'COA 列表', '▤'],
      ['/verify', 'COA 验真', '⛨'],
      ['/coa/templates', 'COA 模板', '▩'],
    ] },
    { title: '规格管理', items: [
      ['/specs', '产品规格矩阵', '▦', 'specView'],
      ['/specs/params', '检验项目与方法', '≡', 'specView'],
      ['/specs/customers', '客户专用规格', '⊞', 'specView'],
      ['/specs/versions', '规格版本', '◷', 'specView'],
    ] },
    { title: '查询与追溯', items: [
      ['/sales', '批号查询', '▤'],
      ['/audit', '审计追踪', '⛨', 'audit'],
    ] },
  ];
  g.push({
    title: '系统',
    items: can(role, 'users')
      ? [['/users', '用户与权限', '☰', 'users'], ['/settings', '系统设置', '⚙'], ['/change-password', '修改我的密码', '⚿']]
      : [['/settings', '系统设置', '⚙'], ['/change-password', '修改我的密码', '⚿']],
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
      <nav className={`w-[218px] shrink-0 bg-nav flex flex-col overflow-hidden
                       max-md:fixed max-md:inset-y-0 max-md:z-[500] max-md:shadow-2xl max-md:transition-[left]
                       ${open ? 'max-md:left-0' : 'max-md:-left-[240px]'}`}>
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
                        className={`flex items-center gap-2.5 px-4 py-[7px] text-[12.5px] border-l-[3px] transition-colors
                          ${active ? 'bg-nav-hl text-white border-l-[#5f9ad6] font-semibold'
                                   : 'text-nav-text border-l-transparent hover:bg-nav-hl hover:text-white'}`}>
                    <span className="w-3.5 text-center opacity-85 text-[11px]">{icon}</span>
                    <span>{label}</span>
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
      </nav>
      {open && <div className="fixed inset-0 bg-black/40 z-[400] md:hidden" onClick={() => setOpen(false)} />}

      {/* ---------- 主区 ---------- */}
      <div className="flex-1 flex flex-col overflow-hidden">
        <header className="h-[50px] shrink-0 bg-white border-b border-line flex items-center px-4 gap-3.5">
          <button className="btn w-8 h-8 p-0 md:hidden" onClick={() => setOpen(true)}>☰</button>
          <form onSubmit={search} className="ml-auto relative">
            <span className="absolute left-2.5 top-1.5 text-ink-3 text-[12px]">⌕</span>
            <input value={q} onChange={(e) => setQ(e.target.value)}
                   className="w-[190px] sm:w-[260px] pl-7 pr-2.5 py-1.5 border border-line rounded-[3px]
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
