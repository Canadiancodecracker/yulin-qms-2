import Link from 'next/link';
import { requireUser } from '@/lib/auth';
import { APP_NAME, HOME_PATH, PASSWORD_MAX_AGE_DAYS, type Role } from '@/lib/constants';
import { logoutAction } from '../actions';
import { PasswordForm } from './PasswordForm';

export const dynamic = 'force-dynamic';

/**
 * 修改密码。
 *
 * 这一页刻意放在 (app) 布局之外：新账号必须先改密码才能进系统，
 * 而 (app) 布局对未改密码的人会一律重定向到这里 —— 若这一页也在
 * 那个布局里，就会自己把自己转晕。
 */
export default async function ChangePasswordPage({
  searchParams,
}: {
  searchParams: { first?: string };
}) {
  const user = await requireUser();
  const first = searchParams.first === '1' || user.mustChangePassword;
  const home = HOME_PATH[user.role as Role] ?? '/dashboard';

  return (
    <div className="fixed inset-0 overflow-auto flex items-center justify-center p-5"
         style={{ background: 'linear-gradient(120deg,#16202c 0%,#1e2a3a 45%,#25405f 100%)' }}>
      <div className="w-[440px] max-w-full bg-white rounded-[5px] shadow-2xl overflow-hidden">
        <div className="px-7 pt-7 pb-4 border-b border-line-2">
          <div className="text-[11px] text-ink-3 tracking-[1.5px]">{APP_NAME}</div>
          <h1 className="text-[19px] font-semibold mt-1">修改密码</h1>
          <div className="text-[12.5px] text-ink-3 mt-1">
            {user.name} · {user.post} · 工号 {user.empNo}
          </div>
        </div>

        <div className="px-7 py-5">
          {first ? (
            <div className="hint hint-w mb-4">
              <b>这是您第一次登录，请先设置自己的密码。</b>
              <div className="mt-1 text-[11.5px]">
                初始密码是管理员建号时生成的，别人也知道。改成只有您自己知道的密码之后，
                您做的每一次审核、放行签名才真正代表您本人。
              </div>
            </div>
          ) : (
            <div className="hint mb-4">
              建议每 {PASSWORD_MAX_AGE_DAYS} 天更换一次密码。密码同时也是您的电子签名凭据。
            </div>
          )}

          <PasswordForm home={home} />
        </div>

        <div className="px-7 py-3 border-t border-line-2 bg-[#fafbfd] flex items-center text-[12px]">
          {first ? (
            <span className="text-ink-3">改完密码才能进入系统</span>
          ) : (
            <Link href={home} className="text-pri hover:underline">← 返回系统</Link>
          )}
          <form action={logoutAction} className="ml-auto">
            <button className="text-ink-3 hover:text-bad">退出登录</button>
          </form>
        </div>
      </div>
    </div>
  );
}
