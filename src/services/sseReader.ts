/**
 * 读取 Anthropic SSE 流，记录两个时间点并把事件重组为非流式的 Message 结构，
 * 使下游探针（消息 ID、usage、content 块）不需要区分流式与非流式。
 * - ttftMs：从发出请求到收到第一个内容增量（content_block_delta，含 thinking）
 * - effectiveTtftMs：从发出请求到收到第一个非空白的可见输出（text_delta 或 tool_use 参数），
 *   不计 message_start、ping、thinking 与签名。思考常开的模型两者差距就是思考耗时
 */
export async function readAnthropicStream(stream: ReadableStream<Uint8Array>, startTime: number) {
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let ttftMs: number | null = null;
  let effectiveTtftMs: number | null = null;
  let message: any = null;
  let error: any = null;
  const blocks: any[] = [];
  const toolJson: Record<number, string> = {};

  const handle = (evt: any) => {
    switch (evt?.type) {
      case 'message_start':
        message = { ...evt.message, content: [] };
        break;
      case 'content_block_start':
        blocks[evt.index] = { ...evt.content_block };
        if (blocks[evt.index].type === 'tool_use') toolJson[evt.index] = '';
        break;
      case 'content_block_delta': {
        const now = Date.now() - startTime;
        if (ttftMs === null) ttftMs = now;
        const d = evt.delta || {};
        const b = blocks[evt.index] || (blocks[evt.index] = { type: 'text', text: '' });
        if (d.type === 'text_delta') {
          b.text = (b.text || '') + (d.text || '');
          if (effectiveTtftMs === null && /\S/.test(d.text || '')) effectiveTtftMs = now;
        } else if (d.type === 'thinking_delta') {
          b.thinking = (b.thinking || '') + (d.thinking || '');
        } else if (d.type === 'signature_delta') {
          b.signature = (b.signature || '') + (d.signature || '');
        } else if (d.type === 'input_json_delta') {
          toolJson[evt.index] = (toolJson[evt.index] || '') + (d.partial_json || '');
          if (effectiveTtftMs === null && /\S/.test(d.partial_json || '')) effectiveTtftMs = now;
        }
        break;
      }
      case 'message_delta':
        if (message) {
          Object.assign(message, evt.delta || {});
          message.usage = { ...(message.usage || {}), ...(evt.usage || {}) };
        }
        break;
      case 'error':
        error = evt;
        break;
    }
  };

  const flushEvent = (raw: string) => {
    const dataLines = raw
      .split(/\r?\n/)
      .filter((l) => l.startsWith('data:'))
      .map((l) => l.slice(5).trimStart());
    if (dataLines.length === 0) return;
    try {
      handle(JSON.parse(dataLines.join('\n')));
    } catch {
      // 非 JSON 的 data 行（如 [DONE]）忽略
    }
  };

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let idx: number;
    while ((idx = buffer.search(/\r?\n\r?\n/)) !== -1) {
      const sep = buffer.slice(idx).match(/^\r?\n\r?\n/)![0].length;
      flushEvent(buffer.slice(0, idx));
      buffer = buffer.slice(idx + sep);
    }
  }
  if (buffer.trim()) flushEvent(buffer);

  for (const [i, json] of Object.entries(toolJson)) {
    const b = blocks[Number(i)];
    if (!b) continue;
    try {
      b.input = json ? JSON.parse(json) : b.input || {};
    } catch {
      b.input = b.input || {};
    }
  }

  const data = error && !message ? error : message ? { ...message, content: blocks.filter(Boolean) } : null;
  return { ttftMs, effectiveTtftMs, data };
}

/**
 * 读取 Gemini 的 streamGenerateContent?alt=sse 流，把各个分片合并成一个非流式的 GenerateContentResponse。
 * Code Assist 接口的分片外面多包一层 { response: {...} }，这里保留外层字段（traceId 等）作为来源证据。
 * - ttftMs：收到第一个带 parts 的分片（含思考）
 * - effectiveTtftMs：收到第一个非思考、非空白的文本或函数调用
 */
export async function readGeminiStream(stream: ReadableStream<Uint8Array>, startTime: number) {
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let ttftMs: number | null = null;
  let effectiveTtftMs: number | null = null;
  let merged: any = null;
  let wrapper: any = null;
  let error: any = null;
  const parts: any[] = [];

  const handle = (chunk: any) => {
    if (!chunk || typeof chunk !== 'object') return;
    if (chunk.error) {
      error = chunk;
      return;
    }
    let body = chunk;
    if (chunk.response && typeof chunk.response === 'object' && !chunk.candidates) {
      const { response, ...rest } = chunk;
      wrapper = { ...(wrapper || {}), ...rest };
      body = response;
    }
    const { candidates, ...top } = body;
    merged = { ...(merged || {}), ...top };
    const cand = Array.isArray(candidates) ? candidates[0] : null;
    if (!cand) return;
    const { content, ...candRest } = cand;
    merged.candidates = [{ ...(merged.candidates?.[0] || {}), ...candRest }];
    const now = Date.now() - startTime;
    for (const p of Array.isArray(content?.parts) ? content.parts : []) {
      if (ttftMs === null) ttftMs = now;
      const visible = !p.thought && ((typeof p.text === 'string' && /\S/.test(p.text)) || p.functionCall);
      if (visible && effectiveTtftMs === null) effectiveTtftMs = now;
      const last = parts[parts.length - 1];
      // 相邻的同类文本分片拼接成一个 part
      if (last && typeof p.text === 'string' && typeof last.text === 'string' && !!last.thought === !!p.thought && !p.thoughtSignature) {
        last.text += p.text;
      } else {
        parts.push({ ...p });
      }
    }
    if (content?.role) merged.candidates[0].content = { role: content.role, parts };
  };

  const flushEvent = (raw: string) => {
    const dataLines = raw
      .split(/\r?\n/)
      .filter((l) => l.startsWith('data:'))
      .map((l) => l.slice(5).trimStart());
    if (dataLines.length === 0) return;
    try {
      const parsed = JSON.parse(dataLines.join('\n'));
      for (const c of Array.isArray(parsed) ? parsed : [parsed]) handle(c);
    } catch {
      // 忽略非 JSON 行
    }
  };

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let idx: number;
    while ((idx = buffer.search(/\r?\n\r?\n/)) !== -1) {
      const sep = buffer.slice(idx).match(/^\r?\n\r?\n/)![0].length;
      flushEvent(buffer.slice(0, idx));
      buffer = buffer.slice(idx + sep);
    }
  }
  if (buffer.trim()) flushEvent(buffer);

  if (merged?.candidates?.[0] && !merged.candidates[0].content) merged.candidates[0].content = { role: 'model', parts };
  let data: any = error && !merged ? error : merged;
  const outer = wrapper as Record<string, any> | null;
  if (data && outer) data = { ...outer, response: data };
  return { ttftMs, effectiveTtftMs, data };
}

/**
 * 读取 OpenAI 兼容格式的 SSE 流（/v1/chat/completions），
 * 记录首 Token 时间并把增量重组为非流式的 chat.completion 结构。
 * - ttftMs：从发出请求到收到第一个内容增量（content / reasoning_content / tool_calls，空的 role 块不算）
 * - effectiveTtftMs：从发出请求到收到第一个非空白的可见输出（content）
 * usage 只在请求带 stream_options.include_usage 时出现在最后一个块里。
 */
export async function readOpenAIStream(stream: ReadableStream<Uint8Array>, startTime: number) {
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let ttftMs: number | null = null;
  let effectiveTtftMs: number | null = null;
  let error: any = null;
  let sawChunk = false;
  const head: Record<string, any> = {};
  let usage: any = null;
  let promptFilterResults: any = null;
  const choices = new Map<number, { role: string; content: string; reasoning: string; finish_reason: any; tool_calls: any[]; content_filter_results?: any }>();
  const choiceAt = (idx: number) => {
    let c = choices.get(idx);
    if (!c) {
      c = { role: 'assistant', content: '', reasoning: '', finish_reason: null, tool_calls: [] };
      choices.set(idx, c);
    }
    return c;
  };

  const handle = (evt: any) => {
    if (!evt || typeof evt !== 'object') return;
    if (evt.error && !evt.choices) {
      error = evt;
      return;
    }
    sawChunk = true;
    for (const k of ['id', 'model', 'created', 'system_fingerprint', 'service_tier']) {
      if (evt[k] !== undefined && head[k] === undefined) head[k] = evt[k];
    }
    if (evt.usage) usage = evt.usage;
    if (evt.prompt_filter_results) promptFilterResults = evt.prompt_filter_results;
    const now = Date.now() - startTime;
    for (const ch of Array.isArray(evt.choices) ? evt.choices : []) {
      const c = choiceAt(ch?.index ?? 0);
      const d = ch?.delta || {};
      if (d.role) c.role = d.role;
      const reasoning = typeof d.reasoning_content === 'string' ? d.reasoning_content : typeof d.reasoning === 'string' ? d.reasoning : '';
      if (reasoning) {
        c.reasoning += reasoning;
        if (ttftMs === null) ttftMs = now;
      }
      if (typeof d.content === 'string' && d.content) {
        c.content += d.content;
        if (ttftMs === null) ttftMs = now;
        if (effectiveTtftMs === null && /\S/.test(d.content)) effectiveTtftMs = now;
      }
      if (Array.isArray(d.tool_calls) && d.tool_calls.length) {
        if (ttftMs === null) ttftMs = now;
        if (effectiveTtftMs === null) effectiveTtftMs = now;
        for (const tc of d.tool_calls) {
          const i = tc.index ?? 0;
          const cur = c.tool_calls[i] || (c.tool_calls[i] = { id: tc.id, type: tc.type || 'function', function: { name: '', arguments: '' } });
          if (tc.id) cur.id = tc.id;
          if (tc.function?.name) cur.function.name += tc.function.name;
          if (tc.function?.arguments) cur.function.arguments += tc.function.arguments;
        }
      }
      if (ch?.finish_reason) c.finish_reason = ch.finish_reason;
      if (ch?.content_filter_results) c.content_filter_results = ch.content_filter_results;
    }
  };

  const flushEvent = (raw: string) => {
    const dataLines = raw
      .split(/\r?\n/)
      .filter((l) => l.startsWith('data:'))
      .map((l) => l.slice(5).trimStart());
    if (dataLines.length === 0) return;
    try {
      handle(JSON.parse(dataLines.join('\n')));
    } catch {
      // 非 JSON 的 data 行（如 [DONE]）忽略
    }
  };

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let idx: number;
    while ((idx = buffer.search(/\r?\n\r?\n/)) !== -1) {
      const sep = buffer.slice(idx).match(/^\r?\n\r?\n/)![0].length;
      flushEvent(buffer.slice(0, idx));
      buffer = buffer.slice(idx + sep);
    }
  }
  if (buffer.trim()) flushEvent(buffer);

  let data: any = null;
  if (sawChunk) {
    data = {
      ...head,
      object: 'chat.completion',
      choices: [...choices.entries()]
        .sort((a, b) => a[0] - b[0])
        .map(([index, c]) => ({
          index,
          message: {
            role: c.role,
            content: c.content,
            ...(c.reasoning ? { reasoning_content: c.reasoning } : {}),
            ...(c.tool_calls.length ? { tool_calls: c.tool_calls.filter(Boolean) } : {}),
          },
          finish_reason: c.finish_reason,
          ...(c.content_filter_results ? { content_filter_results: c.content_filter_results } : {}),
        })),
      ...(usage ? { usage } : {}),
      ...(promptFilterResults ? { prompt_filter_results: promptFilterResults } : {}),
    };
  } else if (error) {
    data = error;
  }
  return { ttftMs, effectiveTtftMs, data };
}
