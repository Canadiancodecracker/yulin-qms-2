'use client';
import { useRef } from 'react';
import { useFormState, useFormStatus } from 'react-dom';
import { loginAction } from '../actions';

function SubmitBtn() {
  const { pending } = useFormStatus();
  return (
    <button className="btn btn-pri w-full py-2.5 text-[14px]" disabled={pending}>
      {pending ? '登录中…' : '登 录'}
    </button>
  );
}

interface DemoUser { loginName: string; name: string; role: string }
interface DemoGroup { group: string; items: DemoUser[] }

/** 按角色给徽章上色，和系统内部的配色对齐，一眼分得出岗位 */
const ROLE_TONE: Record<string, { bg: string; fg: string; bd: string }> = {
  化验员:      { bg: '#dbe9f8', fg: '#1f5fa8', bd: '#c6dcf1' },
  化验室主任:  { bg: '#e6dff6', fg: '#6b4ea8', bd: '#d3c8ec' },
  'QC&QA经理': { bg: '#dcefe3', fg: '#2f7d4f', bd: '#bcdcc7' },
  销售人员:    { bg: '#fbe6cf', fg: '#c2650a', bd: '#f0d3b2' },
  仓库管理员:  { bg: '#f0e2d1', fg: '#8a5a2b', bd: '#e0cbb2' },
  系统管理员:  { bg: '#e7eaee', fg: '#6b7684', bd: '#d5dae1' },
};

export function LoginForm({ demo }: { demo: DemoGroup[] }) {
  const [state, action] = useFormState(loginAction, {} as { error?: string });
  const formRef = useRef<HTMLFormElement>(null);

  const quick = (login: string) => {
    const f = formRef.current;
    if (!f) return;
    (f.elements.namedItem('loginName') as HTMLInputElement).value = login;
    (f.elements.namedItem('password') as HTMLInputElement).value = '123456';
    f.requestSubmit();
  };

  return (
    <>
      <form ref={formRef} action={action}>
        <div className="text-bad text-[12px] min-h-[18px] mb-1.5">{state?.error ?? ''}</div>
        <div className="mb-4">
          <label className="lbl">用户名</label>
          <input name="loginName" className="fi" placeholder="请输入登录名" autoComplete="username" required />
        </div>
        <div className="mb-4">
          <label className="lbl">密码</label>
          <input name="password" type="password" className="fi" placeholder="请输入密码"
                 autoComplete="current-password" required />
        </div>
        <SubmitBtn />
      </form>

      <div className="mt-6 border-t border-dashed border-line pt-4">
        <div className="text-[11px] text-ink-3 mb-2">演示账号（统一密码 / PIN：123456，点击直接登录）</div>
        {demo.map((g) => (
          <div key={g.group} className="mb-2.5">
            <div className="text-[10.5px] text-ink-3 tracking-[1.5px] mb-1">{g.group}</div>
            {g.items.map((d) => {
              const t = ROLE_TONE[d.role] ?? ROLE_TONE['系统管理员'];
              return (
                <button key={d.loginName} onClick={() => quick(d.loginName)}
                        className="w-full flex justify-between items-center gap-2 px-2.5 py-1.5 border border-line-2
                                   rounded-[3px] mb-1 text-[12px] hover:border-pri hover:bg-[#f6f9fc] transition">
                  <b className="shrink-0">{d.name}</b>
                  <span className="font-mono text-[11px] text-ink-3 flex-1 text-left ml-2">{d.loginName}</span>
                  <span className="px-[7px] leading-[17px] rounded-[2px] text-[11px] border shrink-0"
                        style={{ background: t.bg, color: t.fg, borderColor: t.bd }}>
                    {d.role}
                  </span>
                </button>
              );
            })}
          </div>
        ))}
      </div>
    </>
  );
}
