/** 验证 readAnthropicStream：按官方 SSE 事件格式分块、带延迟推送，检查首 Token / 有效 TTFT 与重组结果 */
import { readAnthropicStream } from '../src/services/sseReader';

const sse = (type: string, data: any) => `event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function makeStream(chunks: Array<{ text: string; delay: number }>) {
  const enc = new TextEncoder();
  return new ReadableStream<Uint8Array>({
    async start(c) {
      for (const ch of chunks) {
        await sleep(ch.delay);
        // 故意把一个事件拆成两半推送，验证跨块缓冲
        const mid = Math.floor(ch.text.length / 2);
        c.enqueue(enc.encode(ch.text.slice(0, mid)));
        c.enqueue(enc.encode(ch.text.slice(mid)));
      }
      c.close();
    },
  });
}

let failed = 0;
const check = (label: string, ok: boolean, info = '') => {
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${label}${info ? ` (${info})` : ''}`);
};

// 1. 思考常开：thinking 增量先到，之后才有可见文本
{
  const start = Date.now();
  const r = await readAnthropicStream(
    makeStream([
      { text: sse('message_start', { message: { id: 'msg_01AbCdEfGhIjKlMnOpQrStUvWx', model: 'claude-opus-5-5', role: 'assistant', content: [], usage: { input_tokens: 18, output_tokens: 1 } } }), delay: 30 },
      { text: sse('ping', {}), delay: 10 },
      { text: sse('content_block_start', { index: 0, content_block: { type: 'thinking', thinking: '' } }), delay: 10 },
      { text: sse('content_block_delta', { index: 0, delta: { type: 'thinking_delta', thinking: 'Let me think.' } }), delay: 40 },
      { text: sse('content_block_delta', { index: 0, delta: { type: 'signature_delta', signature: 'EqQB' } }), delay: 10 },
      { text: sse('content_block_stop', { index: 0 }), delay: 0 },
      { text: sse('content_block_start', { index: 1, content_block: { type: 'text', text: '' } }), delay: 0 },
      { text: sse('content_block_delta', { index: 1, delta: { type: 'text_delta', text: '  ' } }), delay: 20 },
      { text: sse('content_block_delta', { index: 1, delta: { type: 'text_delta', text: 'PONG' } }), delay: 120 },
      { text: sse('content_block_stop', { index: 1 }), delay: 0 },
      { text: sse('message_delta', { delta: { stop_reason: 'end_turn' }, usage: { output_tokens: 9 } }), delay: 10 },
      { text: sse('message_stop', {}), delay: 0 },
    ]),
    start
  );
  check('thinking 模型: 首 Token 在 thinking 增量时记录', r.ttftMs !== null && r.ttftMs >= 90 && r.ttftMs < 200, `ttft=${r.ttftMs}`);
  check('thinking 模型: 有效 TTFT 跳过 thinking 与空白文本', r.effectiveTtftMs !== null && r.effectiveTtftMs >= r.ttftMs! + 150, `eff=${r.effectiveTtftMs}`);
  check('重组: 消息 ID 与模型保留', r.data?.id === 'msg_01AbCdEfGhIjKlMnOpQrStUvWx' && r.data?.model === 'claude-opus-5-5');
  check('重组: thinking + 签名 + 文本块', r.data?.content?.[0]?.type === 'thinking' && r.data.content[0].signature === 'EqQB' && r.data.content[1].text === '  PONG');
  check('重组: usage 合并 input 与最终 output', r.data?.usage?.input_tokens === 18 && r.data?.usage?.output_tokens === 9 && r.data?.stop_reason === 'end_turn');
}

// 2. tool_use：参数 JSON 增量拼接，有效 TTFT 以首个参数片段为准
{
  const start = Date.now();
  const r = await readAnthropicStream(
    makeStream([
      { text: sse('message_start', { message: { id: 'msg_bdrk_01X', model: 'm', content: [], usage: { input_tokens: 40 } } }), delay: 10 },
      { text: sse('content_block_start', { index: 0, content_block: { type: 'tool_use', id: 'toolu_bdrk_01A', name: 'add', input: {} } }), delay: 0 },
      { text: sse('content_block_delta', { index: 0, delta: { type: 'input_json_delta', partial_json: '' } }), delay: 20 },
      { text: sse('content_block_delta', { index: 0, delta: { type: 'input_json_delta', partial_json: '{"a": 12, ' } }), delay: 30 },
      { text: sse('content_block_delta', { index: 0, delta: { type: 'input_json_delta', partial_json: '"b": 15}' } }), delay: 10 },
      { text: sse('message_delta', { delta: { stop_reason: 'tool_use' }, usage: { output_tokens: 20 } }), delay: 0 },
    ]),
    start
  );
  const tool = r.data?.content?.[0];
  check('tool_use: 参数 JSON 正确拼接', tool?.input?.a === 12 && tool?.input?.b === 15 && tool?.id === 'toolu_bdrk_01A');
  check('tool_use: 有效 TTFT 晚于空的首个增量', r.ttftMs !== null && r.effectiveTtftMs !== null && r.effectiveTtftMs >= r.ttftMs + 25, `ttft=${r.ttftMs} eff=${r.effectiveTtftMs}`);
}

// 3. 流内 error 事件（如 overloaded_error）且没有 message_start
{
  const r = await readAnthropicStream(
    makeStream([{ text: sse('error', { error: { type: 'overloaded_error', message: 'Overloaded' } }), delay: 5 }]),
    Date.now()
  );
  check('error 事件: 原样返回错误对象', r.data?.type === 'error' && r.data?.error?.type === 'overloaded_error' && r.ttftMs === null);
}

// 4. CRLF 分隔与 [DONE] 行（部分中转会这样转发）
{
  const crlf = (type: string, data: any) => sse(type, data).replace(/\n/g, '\r\n');
  const r = await readAnthropicStream(
    makeStream([
      { text: crlf('message_start', { message: { id: 'gen-1', model: 'm', content: [], usage: { input_tokens: 5 } } }), delay: 0 },
      { text: crlf('content_block_delta', { index: 0, delta: { type: 'text_delta', text: 'Hi' } }), delay: 5 },
      { text: 'data: [DONE]\r\n\r\n', delay: 0 },
    ]),
    Date.now()
  );
  check('CRLF + [DONE]: 正常解析', r.data?.content?.[0]?.text === 'Hi' && r.effectiveTtftMs !== null);
}

console.log(failed === 0 ? 'ALL PASSED' : `${failed} FAILED`);
process.exit(failed === 0 ? 0 : 1);
