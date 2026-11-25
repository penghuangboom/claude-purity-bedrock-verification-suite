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
