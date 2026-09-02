'use client';
import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { changeOwnPasswordAction } from '@/app/actions';

/** 口令强度提示 —— 与服务端 checkPassword 规则一致，前端只是提前告知 */
function strength(pw: string) {
  if (!pw) return null;
  const kinds = [/[a-z]/, /[A-Z]/, /[0-9]/, /[^a-zA-Z0-9]/].filter((r) => r.test(pw)).length;
  if (pw.length < 8) return { tone: 'bad', text: '太短了，至少要 8 位' };
  if (kinds < 2) return { tone: 'bad', text: '还需要再加一类字符（字母 / 数字 / 符号）' };
  if (pw.length >= 12 && kinds >= 3) return { tone: 'ok', text: '强度很好' };
  return { tone: 'warn', text: '可以用，再长一点更稳妥' };
}

export function PasswordForm({ home }: { home: string }) {
  const [pw, setPw] = useState('');
  const [err, setErr] = useState('');
  const [ok, setOk] = useState(false);
  const [pending, start] = useTransition();
  const router = useRouter();
  const s = strength(pw);

  if (ok) {
    return (
      <div className="border border-[#bcdcc7] bg-ok-bg rounded px-4 py-4 text-[13px]">
        <div className="font-semibold text-ok text-[14px] mb-1">✓ 密码已更新</div>
        <div className="text-ink-2">请记住新密码，它同时也是您做电子签名时要输入的凭据。</div>
        <button className="btn btn-pri mt-3" onClick={() => { router.push(home); router.refresh(); }}>
          进入系统
        </button>
      </div>
    );
  }

  return (
    <form
      action={(fd) => start(async () => {
        const res = await changeOwnPasswordAction(fd);
        if (res.ok) { setErr(''); setOk(true); } else setErr(res.message);
      })}
    >
      <div className="mt-1">
        <label className="lbl">当前密码</label>
        <input name="oldPassword" type="password" required autoFocus autoComplete="current-password" className="fi" />
      </div>

      <div className="mt-3">
        <label className="lbl">新密码<span className="text-ink-3 font-normal">（至少 8 位，含两类以上字符）</span></label>
        <input name="newPassword" type="password" required autoComplete="new-password" className="fi"
               value={pw} onChange={(e) => setPw(e.target.value)} />
        {s && (
          <div className={`text-[11.5px] mt-1 ${s.tone === 'ok' ? 'text-ok' : s.tone === 'warn' ? 'text-warn' : 'text-bad'}`}>
            {s.text}
          </div>
        )}
      </div>

      <div className="mt-3">
        <label className="lbl">再输一遍新密码</label>
        <input name="confirm" type="password" required autoComplete="new-password" className="fi" />
      </div>

      <label className="flex items-start gap-2 mt-3.5 text-[12px] text-ink-2 cursor-pointer">
        <input type="checkbox" name="samePin" value="1" defaultChecked className="mt-0.5" />
        <span>
          电子签名 PIN 也改成同一个
          <div className="text-ink-3 text-[11px]">
            签名 PIN 是您审核、放行时要输入的凭据。设成同一个更好记；
            如果贵司要求签名凭据与登录密码分开，请去掉这个勾。
          </div>
        </span>
      </label>

      {err && <div className="text-bad text-[12.5px] mt-3">{err}</div>}

      <button type="submit" className="btn btn-pri w-full mt-4 py-2" disabled={pending}>
        {pending ? '提交中…' : '确认修改'}
      </button>
    </form>
  );
}
