/* ============================================================
   AI 质量智能体 —— 服务端流式接口
   流程：模型选择工具 → 服务端按岗位权限执行只读查询 → 结果交回模型
        → 需要时继续查 → 流式输出答案 → 核对答案里的业务编号
   推送给前端的事件（SSE）：
     {step}   一次查询的开始或结束（名称、结果概要、来源页面）
     {delta}  答案文字增量
     {reset}  清掉查询之前的过渡语
     {check}  编号核对结果
     {error}  出错说明
   ============================================================ */

import { NextRequest } from 'next/server';
import { getSession } from '@/lib/auth';
import { prisma } from '@/lib/db';
import { writeAuditSafe } from '@/lib/audit';
import { buildSystemPrompt } from '@/lib/ai-context';
import { toolSchemasFor, runTool, toolTitle, checkReferences } from '@/lib/ai-tools';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/** 最多查询几轮；到上限后要求模型用已有证据作答 */
const MAX_TOOL_ROUNDS = 5;
const MAX_CALLS_PER_ROUND = 6;
const AUDIT_ACTION = 'AI 助手查询';

interface ClientMessage { role: 'user' | 'assistant'; content: string }
interface ToolCall { id: string; type: 'function'; function: { name: string; arguments: string } }
type ModelMessage =
  | { role: 'system' | 'user'; content: string }
  | { role: 'assistant'; content: string; tool_calls?: ToolCall[] }
  | { role: 'tool'; tool_call_id: string; content: string };

class UpstreamError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}

function jsonError(message: string, status: number) {
  return new Response(JSON.stringify({ error: message }), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
}

/** 发起一次模型请求，返回可读流；HTTP 层面的错误统一转成 UpstreamError */
async function callModel(payload: Record<string, unknown>, signal: AbortSignal) {
  const endpoint = `${process.env.QWEN_BASE_URL!.trim().replace(/\/+$/, '')}/chat/completions`;
  const post = (body: Record<string, unknown>) => fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${process.env.QWEN_API_KEY!.trim()}` },
    body: JSON.stringify(body), signal, cache: 'no-store',
  });

  let res: Response;
  try {
    res = await post(payload);
    if (res.status === 400) {
      const detail = await res.text().catch(() => '');
      /* 部分兼容网关不认识 enable_thinking，去掉后重试一次 */
      if (!/enable_thinking/i.test(detail)) {
        console.error('[AI 助手] 模型请求参数错误：', detail.slice(0, 300));
        throw new UpstreamError('模型请求参数错误，请稍后重试。', 502);
      }
      const { enable_thinking: _drop, ...rest } = payload;
      res = await post(rest);
    }
  } catch (err) {
    if (err instanceof UpstreamError || (err as Error)?.name === 'AbortError') throw err;
    console.error('[AI 助手] 连接模型服务失败：', err);
    throw new UpstreamError('无法连接到模型服务，请检查网络连通性或稍后重试。', 502);
  }

  if (!res.ok || !res.body) {
    const detail = await res.text().catch(() => '');
    console.error('[AI 助手] 上游返回异常：', res.status, detail.slice(0, 300));
    if (res.status === 401 || res.status === 403)
      throw new UpstreamError('AI 服务鉴权失败：QWEN_API_KEY 无效或无模型调用权限。', 502);
    if (res.status === 429) throw new UpstreamError('AI 服务请求过于频繁或已触发限流，请稍后再试。', 429);
    throw new UpstreamError(`AI 服务暂时不可用（HTTP ${res.status}），请稍后重试。`, 502);
  }
  return res.body;
}

/** 读完一次模型输出：文字边到边推送，工具调用按 index 拼接 */
async function readModel(body: ReadableStream<Uint8Array>, onText: (t: string) => void) {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  const calls: ToolCall[] = [];
  let buffer = '';
  let text = '';
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';
      for (const raw of lines) {
        const line = raw.trim();
        if (!line.startsWith('data:')) continue;
        const data = line.slice(5).trim();
        if (data === '[DONE]') return { text, calls: calls.filter(Boolean) };
        let delta: { content?: string | null; tool_calls?: { index?: number; id?: string; function?: { name?: string; arguments?: string } }[] } | undefined;
        try { delta = JSON.parse(data).choices?.[0]?.delta; } catch { continue; }
        if (delta?.content) { text += delta.content; onText(delta.content); }
        for (const c of delta?.tool_calls ?? []) {
          const i = c.index ?? 0;
          const t = (calls[i] ??= { id: '', type: 'function', function: { name: '', arguments: '' } });
          if (c.id) t.id = c.id;
          if (c.function?.name) t.function.name = c.function.name;
          if (c.function?.arguments) t.function.arguments += c.function.arguments;
        }
      }
    }
    return { text, calls: calls.filter(Boolean) };
  } finally {
    reader.releaseLock();
  }
}

export async function POST(req: NextRequest) {
  const user = await getSession();
  if (!user) return jsonError('未登录或会话已失效，请重新登录后使用 AI 质量助手。', 401);
  if (user.mustChangePassword) return jsonError('请先修改初始密码，再使用 AI 质量助手。', 403);

  if (!process.env.QWEN_API_KEY?.trim() || !process.env.QWEN_BASE_URL?.trim())
    return jsonError('服务端尚未配置 QWEN_API_KEY 或 QWEN_BASE_URL，请联系管理员检查环境变量。', 503);

  let body: { messages?: unknown };
  try { body = await req.json(); } catch { return jsonError('请求格式错误，无法解析 JSON。', 400); }
  if (!Array.isArray(body?.messages) || !body.messages.length) return jsonError('请输入要咨询的问题。', 400);

  const history: ClientMessage[] = body.messages
    .filter((m): m is ClientMessage =>
      !!m && typeof m === 'object' && (m.role === 'user' || m.role === 'assistant')
      && typeof m.content === 'string' && m.content.trim().length > 0)
    .slice(-12)
    .map((m) => ({ role: m.role, content: m.content.trim().slice(0, 4000) }));
  if (!history.length || history[history.length - 1].role !== 'user')
    return jsonError('请提供有效的用户提问内容。', 400);

  /* 全系统每 24 小时提问上限，防止公开演示账号被刷量。按审计记录计数，多实例部署也有效 */
  const dailyLimit = Number(process.env.AI_DAILY_LIMIT || 500);
  try {
    const used = await prisma.auditLog.count({
      where: { action: AUDIT_ACTION, at: { gte: new Date(Date.now() - 86400000) } },
    });
    if (used >= dailyLimit) return jsonError('今日 AI 提问次数已达系统上限，请明天再试或联系管理员。', 429);
  } catch (err) {
    console.error('[AI 助手] 数据库不可用：', err);
    return jsonError('读取质量数据失败，请稍后重试。', 500);
  }

  const messages: ModelMessage[] = [{ role: 'system', content: buildSystemPrompt(user) }, ...history];
  const tools = toolSchemasFor(user.role);
  const request = (withTools: boolean) => callModel({
    model: (process.env.QWEN_MODEL || 'qwen4-max').trim(),
    messages, stream: true, temperature: 0.2, enable_thinking: false,
    tools, tool_choice: withTools ? 'auto' : 'none',
  }, req.signal);

  /* 第一次请求在返回响应之前发出，这样配置、鉴权、限流错误能以正常 HTTP 状态码返回 */
  let upstream: ReadableStream<Uint8Array>;
  try {
    upstream = await request(true);
  } catch (err) {
    if (err instanceof UpstreamError) return jsonError(err.message, err.status);
    return new Response(null, { status: 499 });
  }

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (event: unknown) => {
        try { controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`)); } catch { /* 客户端已断开 */ }
      };
      const used: string[] = [];
      let evidence = history.filter((m) => m.role === 'user').map((m) => m.content).join('\n');

      try {
        for (let round = 0; ; round++) {
          const { text, calls } = await readModel(upstream, (delta) => send({ delta }));
          if (!calls.length || round >= MAX_TOOL_ROUNDS) {
            send({ check: { queries: used.length, ...checkReferences(text, evidence) } });
            break;
          }
          if (text) send({ reset: true });

          const batch = calls.slice(0, MAX_CALLS_PER_ROUND)
            .map((c, i) => ({ ...c, id: c.id || `call_${round}_${i}` }));
          messages.push({ role: 'assistant', content: text, tool_calls: batch });

          const outputs = await Promise.all(batch.map(async (c) => {
            const { name } = c.function;
            const step = { id: c.id, title: toolTitle(name) };
            send({ step: { ...step, state: 'running' } });
            try {
              const args = c.function.arguments ? JSON.parse(c.function.arguments) : {};
              const r = await runTool(user, name, args && typeof args === 'object' ? args : {});
              const target = args?.batch_code ?? args?.oos_no ?? args?.param ?? args?.customer;
              used.push(target ? `${toolTitle(name)}(${String(target).slice(0, 40)})` : toolTitle(name));
              send({ step: { ...step, state: 'done', summary: r.summary, sources: r.sources } });
              return JSON.stringify(r.data);
            } catch (err) {
              console.error('[AI 助手] 工具执行失败：', name, err);
              send({ step: { ...step, state: 'failed', summary: '查询失败', sources: [] } });
              return JSON.stringify({ error: '查询失败，未取得数据。请如实告知用户，不要推测结果。' });
            }
          }));
          batch.forEach((c, i) => messages.push({ role: 'tool', tool_call_id: c.id, content: outputs[i] }));
          evidence += `\n${outputs.join('\n')}`;

          upstream = await request(round + 1 < MAX_TOOL_ROUNDS);
        }
      } catch (err) {
        if ((err as Error)?.name !== 'AbortError' && !req.signal.aborted) {
          if (!(err instanceof UpstreamError)) console.error('[AI 助手] 处理中断：', err);
          send({ error: err instanceof UpstreamError ? err.message : '响应中断，请重试。' });
        }
      } finally {
        /* 只记查询了什么，不记提问原文和数值：系统管理员能看审计，但不能看质量数据 */
        await writeAuditSafe(user, {
          action: AUDIT_ACTION, targetType: 'AI 助手',
          targetRef: `${used.length} 次只读查询`, newValue: used.join('、').slice(0, 500) || '未查询数据',
        });
        try { controller.enqueue(encoder.encode('data: [DONE]\n\n')); controller.close(); } catch { /* 已关闭 */ }
      }
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    },
  });
}
