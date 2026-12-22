'use client';
/* ============================================================
   AI 质量助手 —— 悬浮入口 + 侧滑对话抽屉
   - 零外部依赖，纯 React 安全渲染 Markdown（无 dangerouslySetInnerHTML）
   - 支持流式输出、停止生成、清空对话、角色快捷提问
   - 带 noprint 类名，打印 COA 或管理报告时自动隐藏
   ============================================================ */
import { useState, useRef, useEffect, type ReactNode } from 'react';
import Link from 'next/link';
import type { Role } from '@/lib/constants';
import { ROLE_QUICK_PROMPTS } from '@/lib/ai-prompts';

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  steps?: Step[];
  check?: { queries: number; total: number; missing: string[] };
}

/** 智能体的一次只读查询 */
interface Step {
  id: string;
  title: string;
  state: 'running' | 'done' | 'failed';
  summary?: string;
  sources?: { label: string; href: string }[];
}

/* ---------- 查询过程：查了什么、结果多少、去哪核对 ---------- */
function StepList({ steps }: { steps: Step[] }) {
  return (
    <ol className="mb-2 pb-2 border-b border-line-2 space-y-1" aria-label="查询过程">
      {steps.map((s) => (
        <li key={s.id} className="text-[11.5px] leading-[1.5] flex gap-1.5">
          <span className={`shrink-0 font-semibold ${s.state === 'done' ? 'text-ok' : s.state === 'failed' ? 'text-bad' : 'text-ink-3 animate-pulse'}`}>
            {s.state === 'done' ? '✓' : s.state === 'failed' ? '×' : '…'}
          </span>
          <span className="text-ink-3">
            <b className="text-ink-2 font-semibold">{s.title}</b>
            {s.summary && <>：{s.summary}</>}
            {s.sources?.map((x) => (
              <Link key={x.href} href={x.href} className="ml-1.5 text-pri hover:underline whitespace-nowrap">
                {x.label} ↗
              </Link>
            ))}
          </span>
        </li>
      ))}
    </ol>
  );
}

function CheckLine({ check }: { check: NonNullable<ChatMessage['check']> }) {
  if (!check.total) return null;
  return check.missing.length ? (
    <div className="mt-2 pt-1.5 border-t border-line-2 text-[11px] text-bad">
      以下编号未在本轮查询结果中出现，请勿直接引用：{check.missing.join('、')}
    </div>
  ) : (
    <div className="mt-2 pt-1.5 border-t border-line-2 text-[11px] text-ok">
      编号核对：回答中的 {check.total} 个业务编号均与系统记录或您的提问一致
    </div>
  );
}

/* ---------- 轻量级安全 Markdown 渲染（支持表格、加粗、行内代码、列表、标题） ---------- */
function renderInline(text: string): ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.map((part, i) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return <strong key={i} className="font-semibold text-ink">{part.slice(2, -2)}</strong>;
    }
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <code key={i} className="px-1 py-px bg-[#eef2f6] text-pri-dark rounded-[2px] font-mono text-[11.5px]">
          {part.slice(1, -1)}
        </code>
      );
    }
    return <span key={i}>{part}</span>;
  });
}

function isTableDivider(line: string): boolean {
  return /^\|?(\s*:?-{2,}:?\s*\|)+\s*:?-{2,}:?\s*\|?$/.test(line.trim());
}

function parseTableCells(line: string): string[] {
  const trimmed = line.trim().replace(/^\|/, '').replace(/\|$/, '');
  return trimmed.split('|').map((c) => c.trim());
}

function MarkdownView({ text }: { text: string }) {
  const lines = text.split('\n');
  const blocks: ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i++;
      continue;
    }

    // Markdown 表格
    if (trimmed.includes('|') && i + 1 < lines.length && isTableDivider(lines[i + 1])) {
      const headers = parseTableCells(trimmed);
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && lines[i].trim().includes('|') && !isTableDivider(lines[i])) {
        rows.push(parseTableCells(lines[i]));
        i++;
      }
      blocks.push(
        <div key={`tb-${i}`} className="overflow-x-auto my-2 border border-line rounded-[2px]">
          <table className="w-full border-collapse text-[11.5px]">
            <thead>
              <tr className="bg-[#f4f7fa]">
                {headers.map((h, hi) => (
                  <th key={hi} className="text-left px-2 py-1 border-b border-line font-semibold text-ink-2 whitespace-nowrap">
                    {renderInline(h)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r, ri) => (
                <tr key={ri} className="border-b border-line-2 last:border-b-0 odd:bg-white even:bg-[#fafbfd]">
                  {headers.map((_, ci) => (
                    <td key={ci} className="px-2 py-1 align-top text-ink-2">
                      {renderInline(r[ci] ?? '')}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>,
      );
      continue;
    }

    // 标题
    const hm = /^(#{1,3})\s+(.+)$/.exec(trimmed);
    if (hm) {
      const level = hm[1].length;
      const cls = level === 1 ? 'text-[14px] font-bold mt-2.5 mb-1 text-ink'
        : level === 2 ? 'text-[13px] font-semibold mt-2 mb-1 text-ink'
        : 'text-[12.5px] font-semibold mt-1.5 mb-0.5 text-pri-dark';
      blocks.push(<div key={`h-${i}`} className={cls}>{renderInline(hm[2])}</div>);
      i++;
      continue;
    }

    // 无序列表
    if (/^[-*•]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^[-*•]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^[-*•]\s+/, ''));
        i++;
      }
      blocks.push(
        <ul key={`ul-${i}`} className="list-disc pl-4 my-1 space-y-0.5">
          {items.map((it, idx) => <li key={idx}>{renderInline(it)}</li>)}
        </ul>,
      );
      continue;
    }

    // 有序列表
    if (/^\d+\.\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^\d+\.\s+/, ''));
        i++;
      }
      blocks.push(
        <ol key={`ol-${i}`} className="list-decimal pl-4 my-1 space-y-0.5">
          {items.map((it, idx) => <li key={idx}>{renderInline(it)}</li>)}
        </ol>,
      );
      continue;
    }

    // 普通段落
    const para: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() !== '' &&
      !/^(#{1,3})\s+/.test(lines[i].trim()) &&
      !/^[-*•]\s+/.test(lines[i].trim()) &&
      !/^\d+\.\s+/.test(lines[i].trim()) &&
      !(lines[i].trim().includes('|') && i + 1 < lines.length && isTableDivider(lines[i + 1]))
    ) {
      para.push(lines[i].trim());
      i++;
    }
    blocks.push(
      <p key={`p-${i}`} className="my-1 leading-[1.6] whitespace-pre-wrap">
        {renderInline(para.join('\n'))}
      </p>,
    );
  }

  return <div className="text-[12.5px] text-ink-2 break-words">{blocks}</div>;
}

/* ---------- 主组件 ---------- */
export function AiAssistant({ role, userName }: { role: Role; userName: string }) {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);

  const quickPrompts = ROLE_QUICK_PROMPTS[role] ?? [];

  useEffect(() => {
    if (open) {
      bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, open, streaming]);

  useEffect(() => {
    if (open) {
      setTimeout(() => inputRef.current?.focus(), 100);
    }
  }, [open]);

  const stopStreaming = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setStreaming(false);
  };

  const clearChat = () => {
    stopStreaming();
    setMessages([]);
    setError(null);
  };

  const sendMessage = async (rawText: string) => {
    const text = rawText.trim();
    if (!text || streaming) return;

    setError(null);
    const userMsg: ChatMessage = { id: `u-${Date.now()}`, role: 'user', content: text };
    const assistantId = `a-${Date.now() + 1}`;
    const nextHistory = [...messages, userMsg];

    setMessages([...nextHistory, { id: assistantId, role: 'assistant', content: '' }]);
    setInput('');
    setStreaming(true);

    const ctrl = new AbortController();
    abortRef.current = ctrl;

    try {
      const res = await fetch('/api/ai-assistant', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: nextHistory.map((m) => ({ role: m.role, content: m.content })),
        }),
        signal: ctrl.signal,
      });

      if (!res.ok) {
        const data = await res.json().catch(() => ({ error: `请求失败（HTTP ${res.status}）` }));
        throw new Error(data.error || `请求失败（HTTP ${res.status}）`);
      }
      if (!res.body) {
        throw new Error('服务端未返回流式响应。');
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let acc = '';
      let steps: Step[] = [];
      const patch = (p: Partial<ChatMessage>) =>
        setMessages((prev) => prev.map((m) => (m.id === assistantId ? { ...m, ...p } : m)));

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';

        for (const rawLine of lines) {
          const line = rawLine.trim();
          if (!line.startsWith('data:')) continue;
          const payload = line.slice(5).trim();
          if (payload === '[DONE]') break;
          try {
            const parsed = JSON.parse(payload) as {
              delta?: string; error?: string; reset?: boolean; step?: Step; check?: ChatMessage['check'];
            };
            if (parsed.error) {
              setError(parsed.error);
              break;
            }
            if (parsed.reset) { acc = ''; patch({ content: '' }); }
            if (parsed.step) {
              const { step } = parsed;
              steps = steps.some((x) => x.id === step.id)
                ? steps.map((x) => (x.id === step.id ? step : x))
                : [...steps, step];
              patch({ steps });
            }
            if (parsed.check) patch({ check: parsed.check });
            if (parsed.delta) {
              acc += parsed.delta;
              patch({ content: acc });
            }
          } catch {
            // 忽略解析异常行
          }
        }
      }

      if (!acc) {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantId ? { ...m, content: '（未收到模型回复内容，请重试）' } : m,
          ),
        );
      }
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantId && !m.content
              ? { ...m, content: '（已手动停止生成）' }
              : m,
          ),
        );
      } else {
        const msg = err instanceof Error ? err.message : '请求异常，请稍后重试。';
        setError(msg);
        setMessages((prev) => prev.filter((m) => m.id !== assistantId || m.content.length > 0));
      }
    } finally {
      abortRef.current = null;
      setStreaming(false);
    }
  };

  return (
    <div className="noprint">
      {/* 右下角悬浮入口按钮 */}
      {!open && (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="打开 AI 质量助手"
          className="fixed bottom-5 right-5 z-[600] flex items-center gap-2 px-3.5 py-2.5 rounded-full
                     bg-pri text-white shadow-lg hover:bg-pri-dark transition-all cursor-pointer
                     border border-white/20 text-[12.5px] font-semibold"
        >
          <svg width="17" height="17" viewBox="0 0 24 24" fill="none" aria-hidden>
            <path
              d="M12 2L14.4 9.2L21.5 11.5L14.4 13.8L12 21L9.6 13.8L2.5 11.5L9.6 9.2L12 2Z"
              fill="currentColor"
            />
          </svg>
          <span>AI 助手</span>
        </button>
      )}

      {/* 遮罩 */}
      {open && (
        <div
          className="fixed inset-0 bg-black/25 z-[650]"
          onClick={() => setOpen(false)}
        />
      )}

      {/* 右侧滑出对话抽屉 */}
      {open && (
        <aside
          className="fixed inset-y-0 right-0 z-[700] w-[520px] max-w-full bg-white border-l border-line
                     shadow-2xl flex flex-col"
          aria-label="AI 质量助手对话抽屉"
        >
          {/* 顶栏 */}
          <div className="px-4 py-3 border-b border-line bg-[#fafbfd] flex items-center gap-2">
            <div className="w-7 h-7 rounded-[3px] bg-pri text-white flex items-center justify-center shrink-0">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" aria-hidden>
                <path
                  d="M12 2L14.4 9.2L21.5 11.5L14.4 13.8L12 21L9.6 13.8L2.5 11.5L9.6 9.2L12 2Z"
                  fill="currentColor"
                />
              </svg>
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-[13.5px] font-semibold leading-tight text-ink">AI 质量智能体</div>
              <div className="text-[11px] text-pri font-medium mt-0.5 truncate">
                当前视角：{role} · Qwen4-Max
              </div>
            </div>
            <button
              type="button"
              className="btn btn-sm"
              onClick={clearChat}
              disabled={messages.length === 0 && !streaming}
            >
              清空对话
            </button>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="关闭 AI 助手"
              className="w-7 h-7 rounded-[3px] border border-line bg-white hover:bg-[#f2f4f7]
                         text-ink-2 text-[16px] leading-none flex items-center justify-center cursor-pointer"
            >
              ×
            </button>
          </div>

          {/* 对话内容区 */}
          <div className="flex-1 overflow-y-auto px-4 py-3.5 space-y-3 bg-[#f7f9fb]">
            {messages.length === 0 ? (
              <div className="bg-white border border-line rounded-[3px] p-3.5">
                <div className="text-[13px] font-semibold text-ink mb-1">
                  你好，{userName}
                </div>
                <p className="text-[12px] text-ink-3 leading-relaxed mb-3">
                  我会自己判断要查哪些记录，逐步列出查询过程和来源，再给出结论。
                  只能查询「<b className="text-ink-2">{role}</b>」岗位有权查看的数据。
                </p>
                <div className="flex flex-col gap-1.5">
                  {quickPrompts.map((q) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => sendMessage(q)}
                      className="text-left px-3 py-2 text-[12px] text-ink-2 bg-[#f7f9fb] hover:bg-pri-soft
                                 hover:text-pri hover:border-[#c6dcf1] border border-line rounded-[3px]
                                 transition-colors cursor-pointer"
                    >
                      → {q}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((m) => (
                <div
                  key={m.id}
                  className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
                >
                  <div
                    className={`max-w-[92%] rounded-[3px] px-3 py-2 border ${
                      m.role === 'user'
                        ? 'bg-pri text-white border-pri text-[12.5px] whitespace-pre-wrap'
                        : 'bg-white border-line shadow-sm'
                    }`}
                  >
                    {m.role === 'user' ? (
                      m.content
                    ) : (
                      <>
                        {!!m.steps?.length && <StepList steps={m.steps} />}
                        {m.content
                          ? <MarkdownView text={m.content} />
                          : <span className="text-[12px] text-ink-3 animate-pulse">{m.steps?.length ? '正在分析查询结果…' : '正在判断需要查询哪些记录…'}</span>}
                        {m.check && <CheckLine check={m.check} />}
                      </>
                    )}
                  </div>
                </div>
              ))
            )}

            {error && (
              <div className="bg-bad-bg border border-[#f0c9c6] text-bad text-[12px] px-3 py-2 rounded-[3px]">
                <b>提示：</b>{error}
              </div>
            )}
            <div ref={bottomRef} />
          </div>

          {/* 快捷提问条（有历史对话时提供折叠式快捷芯片） */}
          {messages.length > 0 && !streaming && (
            <div className="px-3.5 py-2 border-t border-line-2 bg-[#fafbfd] flex gap-1.5 overflow-x-auto">
              {quickPrompts.slice(0, 3).map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => sendMessage(q)}
                  className="shrink-0 px-2 py-1 text-[11px] bg-white border border-line rounded-[2px]
                             text-ink-2 hover:border-pri hover:text-pri cursor-pointer"
                >
                  {q}
                </button>
              ))}
            </div>
          )}

          {/* 输入区 */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              sendMessage(input);
            }}
            className="p-3 border-t border-line bg-white"
          >
            <div className="flex gap-2 items-end">
              <textarea
                ref={inputRef}
                rows={2}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    sendMessage(input);
                  }
                }}
                placeholder="输入质量、规格、OOS 或库存问题…（Enter 发送，Shift+Enter 换行）"
                disabled={streaming}
                className="fi flex-1 resize-none text-[12.5px] leading-snug"
              />
              {streaming ? (
                <button
                  type="button"
                  onClick={stopStreaming}
                  className="btn btn-bad h-[54px] px-3 text-[12px]"
                >
                  停止
                </button>
              ) : (
                <button
                  type="submit"
                  disabled={!input.trim()}
                  className="btn btn-pri h-[54px] px-3.5 text-[12.5px]"
                >
                  发送
                </button>
              )}
            </div>
            <div className="text-[10.5px] text-ink-3 mt-1.5 flex items-center justify-between">
              <span>只读查询 · 审核、放行和签名由人完成</span>
              <span className="font-mono">Qwen4-Max</span>
            </div>
          </form>
        </aside>
      )}
    </div>
  );
}
