import { redirect } from 'next/navigation';
import { getSession } from '@/lib/auth';
import { APP_NAME, APP_SUB, APP_EN, HOME_PATH, type Role } from '@/lib/constants';
import { LoginForm } from './LoginForm';

export const dynamic = 'force-dynamic';

const DEMO = [
  { login: 'analyst', name: '张 敏', role: '化验员' },
  { login: 'analyst2', name: '王 磊', role: '化验员' },
  { login: 'supervisor', name: '李建国', role: '化验室主任' },
  { login: 'qamanager', name: '王秀英', role: 'QC&QA经理' },
  { login: 'sales', name: '陈 涛', role: '销售人员' },
  { login: 'admin', name: '系统管理员', role: '系统管理员' },
];

export default async function LoginPage({ searchParams }: { searchParams: { stale?: string } }) {
  const u = await getSession();
  if (u) redirect(u.mustChangePassword ? '/change-password?first=1' : (HOME_PATH[u.role as Role] ?? '/dashboard'));
  const stale = searchParams.stale === '1';

  return (
    <div className="fixed inset-0 flex items-center justify-center overflow-auto p-5"
         style={{ background: 'linear-gradient(120deg,#16202c 0%,#1e2a3a 45%,#25405f 100%)' }}>
      <div className="absolute inset-0 opacity-[.13] pointer-events-none"
           style={{
             backgroundImage:
               'linear-gradient(rgba(255,255,255,.35) 1px,transparent 1px),linear-gradient(90deg,rgba(255,255,255,.35) 1px,transparent 1px)',
             backgroundSize: '44px 44px',
           }} />
      <div className="relative flex flex-col md:flex-row w-[940px] max-w-[94vw] rounded-[5px] overflow-hidden shadow-2xl">
        <div className="flex-[1.15] bg-white/5 backdrop-blur-sm px-11 py-12 text-white border-r border-white/10">
          <div className="w-[46px] h-[46px] border-2 border-[#6fa8e0] rounded flex items-center justify-center
                          text-[19px] font-bold text-[#6fa8e0] mb-6">YL</div>
          <h1 className="text-[27px] font-semibold tracking-[3px]">{APP_NAME}</h1>
          <h2 className="text-[14px] font-normal text-[#9fb6d0] mt-2 tracking-wide">{APP_SUB}</h2>
          <div className="text-[11px] text-[#6d8299] mt-1.5 tracking-[1.5px]">{APP_EN}</div>
          <div className="mt-8 border-t border-white/10 pt-5">
            {[
              '批次全生命周期质量数据集中管理',
              '录入 → 审核 → 放行 三级电子签名流转',
              '自动规格判定与产品等级自动判级',
              'SPC 控制图 · 趋势分析 · 过程能力',
              'COA 自动生成与销售批号自助查询',
              '原始数据不可删除 · 全链路审计追踪',
            ].map((t) => (
              <div key={t} className="text-[12px] text-[#9fb6d0] py-[5px] pl-4 relative">
                <span className="absolute left-0 top-[12px] w-[5px] h-[5px] bg-[#4a80b8] rounded-[1px]" />
                {t}
              </div>
            ))}
          </div>
        </div>

        <div className="flex-1 bg-white px-10 py-12">
          <h3 className="text-[17px] font-semibold mb-1">用户登录</h3>
          <div className="text-ink-3 text-[12px] mb-4">请使用工号账号登录质量管理平台</div>

          {stale && (
            <div className="mb-5 bg-warn-bg border border-[#f0dcb4] text-warn text-[12.5px] px-3.5 py-2.5
                            rounded flex items-start gap-2">
              <span className="text-[15px] leading-none mt-px">!</span>
              <div>
                <b>上次的登录已经失效，请重新登录。</b>
                <div className="text-[11.5px] mt-0.5 text-ink-2">
                  常见原因：数据库重新初始化过（执行了 npm run setup 或 db:reset），
                  或者这个账号已被停用。
                </div>
              </div>
            </div>
          )}

          <LoginForm demo={DEMO} />
        </div>
      </div>
    </div>
  );
}
