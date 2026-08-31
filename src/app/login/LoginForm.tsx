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

export function LoginForm({ demo }: { demo: { login: string; name: string; role: string }[] }) {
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
        {demo.map((d) => (
          <button key={d.login} onClick={() => quick(d.login)}
                  className="w-full flex justify-between items-center px-2.5 py-1.5 border border-line-2
                             rounded-[3px] mb-1.5 text-[12px] hover:border-pri hover:bg-pri-soft transition">
            <b>{d.name}</b>
            <span className="font-mono text-[11px] text-ink-3">{d.login}</span>
            <span className="px-[7px] leading-[17px] rounded-[2px] text-[11px] border bg-pri-soft text-pri border-[#c6dcf1]">
              {d.role}
            </span>
          </button>
        ))}
      </div>
    </>
  );
}
