/* ============================================================
   AI 质量助手 —— 服务端流式接口（Alibaba Cloud Model Studio / Qwen4-Max）
   - 强制服务端会话认证（未登录返回 401）
   - 按登录用户角色严格隔离实时数据库上下文
   - 原生 fetch 调用 OpenAI 兼容 /chat/completions 并流式透传（零外部 SDK）
   ============================================================ */

import { NextRequest } from 'next/server';
import { getSession } from '@/lib/auth';
import { buildRoleScopedContext, buildSystemPrompt } from '@/lib/ai-context';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

interface ClientMessage {
  role: 'user' | 'assistant';
  content: string;
}

function jsonError(message: string, status: number) {
  return new Response(JSON.stringify({ error: message }), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
}

async function callQwen(
  endpoint: string,
  apiKey: string,
  payload: Record<string, unknown>,
  signal: AbortSignal,
) {
  return fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify(payload),
    signal,
    cache: 'no-store',
  });
}

export async function POST(req: NextRequest) {
  /* 1. 服务端会话校验 */
  const user = await getSession();
  if (!user) {
    return jsonError('未登录或会话已失效，请重新登录后使用 AI 质量助手。', 401);
  }

  /* 2. 读取服务端环境变量（绝不暴露给客户端） */
  const apiKey = process.env.QWEN_API_KEY?.trim();
  const baseUrl = (process.env.QWEN_BASE_URL || '').trim().replace(/\/+$/, '');
  const model = (process.env.QWEN_MODEL || 'qwen4-max').trim();

  if (!apiKey || !baseUrl) {
    return jsonError('服务端尚未配置 QWEN_API_KEY 或 QWEN_BASE_URL，请联系管理员检查环境变量。', 503);
  }

  /* 3. 解析并校验用户输入 */
  let body: { messages?: unknown };
  try {
    body = await req.json();
  } catch {
    return jsonError('请求格式错误，无法解析 JSON。', 400);
  }

  if (!Array.isArray(body.messages) || body.messages.length === 0) {
    return jsonError('请输入要咨询的问题。', 400);
  }

  const history: ClientMessage[] = body.messages
    .filter(
      (m): m is ClientMessage =>
        !!m &&
        typeof m === 'object' &&
        ((m as ClientMessage).role === 'user' || (m as ClientMessage).role === 'assistant') &&
        typeof (m as ClientMessage).content === 'string' &&
        (m as ClientMessage).content.trim().length > 0,
    )
    .slice(-12)
    .map((m) => ({
      role: m.role,
      content: m.content.trim().slice(0, 4000),
    }));

  if (!history.length || history[history.length - 1].role !== 'user') {
    return jsonError('请提供有效的用户提问内容。', 400);
  }

  /* 4. 构建严格按角色隔离的实时数据库上下文 */
  let systemPrompt: string;
  try {
    const liveContext = await buildRoleScopedContext(user);
    systemPrompt = buildSystemPrompt(user, liveContext);
  } catch (err) {
    console.error('[AI 助手] 构建业务上下文失败：', err);
    return jsonError('读取实时质量数据失败，请稍后重试。', 500);
  }

  /* 5. 调用 Model Studio OpenAI 兼容接口（流式） */
  const endpoint = `${baseUrl}/chat/completions`;
  const messages = [{ role: 'system', content: systemPrompt }, ...history];

  const basePayload: Record<string, unknown> = {
    model,
    messages,
    stream: true,
    temperature: 0.2,
    enable_thinking: false,
  };

  let upstream: Response;
  try {
    upstream = await callQwen(endpoint, apiKey, basePayload, req.signal);
    /* 若兼容网关不支持 enable_thinking 参数，自动降级重试 */
    if (upstream.status === 400) {
      const errText = await upstream.text().catch(() => '');
      if (/enable_thinking|extra|unknown|unrecognized/i.test(errText)) {
        const { enable_thinking: _, ...fallbackPayload } = basePayload;
        upstream = await callQwen(endpoint, apiKey, fallbackPayload, req.signal);
      } else {
        return jsonError(`模型请求参数错误（400）：${errText.slice(0, 200) || '请稍后重试'}`, 400);
      }
    }
  } catch (err) {
    if ((err as Error)?.name === 'AbortError') {
      return new Response(null, { status: 499 });
    }
    console.error('[AI 助手] 连接模型服务失败：', err);
    return jsonError('无法连接到 Qwen4-Max 模型服务，请检查网络连通性或稍后重试。', 502);
  }

  if (!upstream.ok || !upstream.body) {
    const detail = await upstream.text().catch(() => '');
    console.error('[AI 助手] 上游返回异常：', upstream.status, detail.slice(0, 300));
    if (upstream.status === 401 || upstream.status === 403) {
      return jsonError('AI 服务鉴权失败：QWEN_API_KEY 无效或无模型调用权限。', 502);
    }
    if (upstream.status === 429) {
      return jsonError('AI 服务请求过于频繁或已触发限流，请稍后再试。', 429);
    }
    return jsonError(`AI 服务暂时不可用（HTTP ${upstream.status}），请稍后重试。`, 502);
  }

  /* 6. 解析上游 SSE 并向前端流式推送纯文本增量 */
  const encoder = new TextEncoder();
  const decoder = new TextDecoder();
  const reader = upstream.body.getReader();

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let buffer = '';
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });

          const lines = buffer.split('\n');
          buffer = lines.pop() ?? '';

          for (const rawLine of lines) {
            const line = rawLine.trim();
            if (!line || !line.startsWith('data:')) continue;
            const data = line.slice(5).trim();
            if (data === '[DONE]') {
              controller.enqueue(encoder.encode('data: [DONE]\n\n'));
              controller.close();
              return;
            }
            try {
              const parsed = JSON.parse(data) as {
                choices?: { delta?: { content?: string | null } }[];
              };
              const delta = parsed.choices?.[0]?.delta?.content;
              if (typeof delta === 'string' && delta.length > 0) {
                controller.enqueue(
                  encoder.encode(`data: ${JSON.stringify({ delta })}\n\n`),
                );
              }
            } catch {
              // 忽略非标准心跳行
            }
          }
        }
        controller.enqueue(encoder.encode('data: [DONE]\n\n'));
        controller.close();
      } catch (err) {
        if ((err as Error)?.name !== 'AbortError') {
          console.error('[AI 助手] 流式读取中断：', err);
          controller.enqueue(
            encoder.encode(
              `data: ${JSON.stringify({ error: '响应流中断，请重试。' })}\n\n`,
            ),
          );
        }
        controller.close();
      } finally {
        reader.releaseLock();
      }
    },
    cancel() {
      reader.cancel().catch(() => {});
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
