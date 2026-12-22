'use client';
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

export function LoginForm() {
  const [state, action] = useFormState(loginAction, {} as { error?: string });

  return (
    <form action={action}>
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
      <div className="mt-5 border-t border-dashed border-line pt-4 text-[11.5px] text-ink-3 leading-relaxed">
        本系统为煜林内部专用，不开放注册。评审专家请使用参赛材料中提供的账号登录。
      </div>
    </form>
  );
}
