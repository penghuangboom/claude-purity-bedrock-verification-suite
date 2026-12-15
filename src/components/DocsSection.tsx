import {
  ShieldAlert,
  ShieldCheck,
  Zap,
  Brain,
  Layers,
  Sparkles,
  Server,
  FileCode2,
  HelpCircle,
  Fingerprint,
  KeyRound
} from 'lucide-react';
import { useEffect, useState } from 'react';
import GeminiDocs from './GeminiDocs';
import GptDocs from './GptDocs';

export default function DocsSection({ defaultFamily = 'claude' }: { defaultFamily?: 'claude' | 'gemini' | 'gpt' }) {
  const [family, setFamily] = useState<'claude' | 'gemini' | 'gpt'>(defaultFamily);
  useEffect(() => setFamily(defaultFamily), [defaultFamily]);

  const switcher = (
    <div className="flex items-center gap-2 text-xs">
      <span className="text-slate-400">查看哪类模型的检测说明：</span>
      <div className="flex items-center bg-slate-900 border border-slate-800 rounded-xl p-1">
        {(['claude', 'gemini', 'gpt'] as const).map((f) => (
          <button
            key={f}
            type="button"
            onClick={() => setFamily(f)}
            className={`px-3 py-1.5 rounded-lg transition-colors cursor-pointer font-medium ${
              family === f ? 'bg-amber-500 text-black font-semibold' : 'text-slate-400 hover:text-white'
            }`}
          >
            {f === 'claude' ? 'Claude（ccmax / 官方 API / Bedrock）' : f === 'gemini' ? 'Gemini（个人订阅 / Vertex / AI Studio）' : 'GPT（个人订阅 / 官方 Key / Azure）'}
          </button>
        ))}
      </div>
    </div>
  );

  if (family === 'gemini') {
    return (
      <div className="space-y-6">
        {switcher}
        <GeminiDocs />
      </div>
    );
  }

  if (family === 'gpt') {
    return (
      <div className="space-y-6">
        {switcher}
        <GptDocs />
      </div>
    );
  }

  return (
    <div className="space-y-6">
    {switcher}
    <div className="space-y-8 animate-fadeIn text-slate-200">
      {/* 顶部标语 */}
      <div className="p-6 sm:p-8 rounded-2xl bg-gradient-to-r from-th-grad-from via-th-card to-th-grad-from border border-amber-500/30 shadow-2xl relative overflow-hidden">
        <div className="absolute -right-12 -top-12 w-64 h-64 bg-amber-500/10 rounded-full blur-3xl pointer-events-none" />
        <div className="max-w-3xl space-y-3">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-amber-950/70 border border-amber-800/60 text-amber-400 text-xs font-semibold">
            <HelpCircle className="w-3.5 h-3.5" />
            中转真伪与掺水检测核心技术规范
          </div>
          <h2 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight">
            如何识破中转 API Key 掺水、降级与逆向伪造？
          </h2>
          <p className="text-sm text-slate-300 leading-relaxed">
            市面上的 Claude 中转服务质量良莠不齐，部分黑心商家常利用信息差通过“降级替换、网页逆向套壳、剥离思考链与缓存”等手段牟取暴利。本套件对标业内权威的 <strong>cctest.ai</strong> 与 <strong>hvoyai.com</strong> 鉴伪体系，通过多层级自动化探针进行全维度真伪审计。
          </p>
        </div>
      </div>

      {/* 模块一：中转商常见 5 大造假作恶手段 */}
      <div className="space-y-4">
        <h3 className="text-lg font-bold text-white flex items-center gap-2">
          <ShieldAlert className="w-5 h-5 text-rose-400" />
          常见中转商 5 大造假与掺水套路
        </h3>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          <div className="p-5 rounded-2xl bg-th-card border border-rose-900/40 space-y-2.5">
            <div className="w-8 h-8 rounded-lg bg-rose-950/60 border border-rose-800/50 flex items-center justify-center text-rose-400 font-bold text-sm">
              1
            </div>
            <h4 className="font-semibold text-slate-100 text-sm">模型静默降级 (Model Downgrading)</h4>
            <p className="text-xs text-slate-400 leading-relaxed">
              请求名为高价的旗舰模型（如 Opus 或 Sonnet），中转网关在后台被脚本悄悄重定向到极低成本的 Haiku、甚至开源弱模型。由于用户无法直接看到真实上游，普通问答难以察觉，但一遇到空间几何或逻辑陷阱即露馅。
            </p>
          </div>

          <div className="p-5 rounded-2xl bg-th-card border border-amber-900/40 space-y-2.5">
            <div className="w-8 h-8 rounded-lg bg-amber-950/60 border border-amber-800/50 flex items-center justify-center text-amber-400 font-bold text-sm">
              2
            </div>
            <h4 className="font-semibold text-slate-100 text-sm">网页版逆向套壳 (Web-to-API 伪装)</h4>
            <p className="text-xs text-slate-400 leading-relaxed">
              使用无头浏览器爬虫或抓包逆向官方 Claude.ai 网页版 Session。此类通道毫无官方 SLA 保证，首字延迟（TTFT）通常高达 3~8 秒，并发极低，且完全无法支持任何官方原生 API 特性。
            </p>
          </div>

          <div className="p-5 rounded-2xl bg-th-card border border-indigo-900/40 space-y-2.5">
            <div className="w-8 h-8 rounded-lg bg-indigo-950/60 border border-indigo-800/50 flex items-center justify-center text-indigo-400 font-bold text-sm">
              3
            </div>
            <h4 className="font-semibold text-slate-100 text-sm">Thinking 思考链被剥离或假造</h4>
            <p className="text-xs text-slate-400 leading-relaxed">
              官方前沿架构支持原生 <code className="text-amber-300 font-mono">thinking</code> 参数，输出结构化的思考块。掺水或降级模型在收到此参数时会抛出未知参数错误，或者被中间件强制抹除，严重削弱复杂推理能力。
            </p>
          </div>

          <div className="p-5 rounded-2xl bg-th-card border border-cyan-900/40 space-y-2.5">
            <div className="w-8 h-8 rounded-lg bg-cyan-950/60 border border-cyan-800/50 flex items-center justify-center text-cyan-400 font-bold text-sm">
              4
            </div>
            <h4 className="font-semibold text-slate-100 text-sm">提示词缓存欺诈 (Prompt Cache Hijack)</h4>
            <p className="text-xs text-slate-400 leading-relaxed">
              真实的 AWS Bedrock 与 Anthropic 官方均支持 <code className="text-cyan-300 font-mono">cache_control</code>，并回传缓存写入与读取 token 数量。劣质中转由于无法直连真实缓存池，会直接忽略该参数并全量收费。
            </p>
          </div>

          <div className="p-5 rounded-2xl bg-th-card border border-purple-900/40 space-y-2.5">
            <div className="w-8 h-8 rounded-lg bg-purple-950/60 border border-purple-800/50 flex items-center justify-center text-purple-400 font-bold text-sm">
              5
            </div>
            <h4 className="font-semibold text-slate-100 text-sm">跨厂商李代桃僵 (Fake Claude)</h4>
            <p className="text-xs text-slate-400 leading-relaxed">
              有些中转直接接入低成本的 GPT-4o 或国产大模型，通过系统提示词伪装成“我是 Claude 由 Anthropic 开发”。这种伪造模型在 Strawberry 字符统计或知识库截止探针下会直接破防。
            </p>
          </div>

          <div className="p-5 rounded-2xl bg-th-card border border-emerald-900/40 space-y-2.5">
            <div className="w-8 h-8 rounded-lg bg-emerald-950/60 border border-emerald-800/50 flex items-center justify-center text-emerald-400 font-bold text-sm">
              6
            </div>
            <h4 className="font-semibold text-slate-100 text-sm">正品 AWS Bedrock 真实通道特征</h4>
            <p className="text-xs text-slate-400 leading-relaxed">
              真正的企业级 AWS Bedrock 拥有充沛的算力并发，响应极快（首字延迟常在 1 秒左右），能同时兼容原生的 Messages API 规范与完整的 thinking 思考链及缓存系统。
            </p>
          </div>
        </div>
      </div>

      {/* 模块二：本工具采用的检测维度与技术探针 */}
      <div className="space-y-4 pt-4 border-t border-slate-800">
        <h3 className="text-lg font-bold text-white flex items-center gap-2">
          <ShieldCheck className="w-5 h-5 text-emerald-400" />
          本套件的核心检测方式与技术原理
        </h3>

        <div className="space-y-3">
          {/* 维度 1 */}
          <div className="p-4 sm:p-5 rounded-xl bg-th-card border border-slate-800 space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-sm text-amber-400 flex items-center gap-2">
                <Brain className="w-4 h-4" />
                1. 针对当前测试模型的原生 Thinking 深度思考链探针
              </span>
              <span className="text-[11px] px-2 py-0.5 rounded bg-amber-950/70 border border-amber-800/50 text-amber-300 font-mono">
                核心验真项
              </span>
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">
              <strong>检测机制：</strong>系统会直接向当前测试的模型下发官方标准参数 <code className="text-amber-300 font-mono">&#123; type: "enabled", budget_tokens: 1024 &#125;</code>。真实新一代模型会在返回的 JSON 结构中包含专属的 <code className="text-amber-300 font-mono">content[].type === "thinking"</code> 思考内容块与 <code className="text-amber-300 font-mono">usage.thinking_tokens</code> 计费。若报错或直接退化为普通纯文本，则 100% 为假冒或被降级的通道。
            </p>
          </div>

          {/* 维度 2 */}
          <div className="p-4 sm:p-5 rounded-xl bg-th-card border border-slate-800 space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-sm text-cyan-400 flex items-center gap-2">
                <Layers className="w-4 h-4" />
                2. Prompt Caching 提示词缓存与计费回传嗅探
              </span>
              <span className="text-[11px] px-2 py-0.5 rounded bg-cyan-950/70 border border-cyan-800/50 text-cyan-300 font-mono">
                Bedrock / 官方独有
              </span>
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">
              <strong>检测机制：</strong>在请求的 System Prompt 中注入带有 <code className="text-cyan-300 font-mono">cache_control: &#123; type: "ephemeral" &#125;</code> 的长文本块。正品 Bedrock / 官方直转网关会准确返回 <code className="text-cyan-300 font-mono">cache_creation_input_tokens</code> 或 <code className="text-cyan-300 font-mono">cache_read_input_tokens</code>。逆向站与低劣中转 99% 会丢弃该字段或抛出 400 异常。
            </p>
          </div>

          {/* 维度 3 */}
          <div className="p-4 sm:p-5 rounded-xl bg-th-card border border-slate-800 space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-sm text-emerald-400 flex items-center gap-2">
                <Sparkles className="w-4 h-4" />
                3. Simon Willison 经典「鹈鹕骑自行车」SVG 矢量空间代码盲测
              </span>
              <span className="text-[11px] px-2 py-0.5 rounded bg-emerald-950/70 border border-emerald-800/50 text-emerald-300 font-mono">
                社区硬核盲测
              </span>
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">
              <strong>检测机制：</strong>下发提示词 <em>"Generate a valid raw SVG of a pelican riding a bicycle"</em>。由于该题同时要求对“鹈鹕生物学特征（大喉囊、长喙）”与“自行车几何结构（车架、双轮同心、脚踏板）”进行三维空间逻辑对齐并转化为代码，弱模型或降级模型通常交卷失败、代码残缺、车轮悬空；而正品旗舰模型生成的 SVG 极度丰满精致，并可在本系统的预览窗口中直接肉眼鉴别。
            </p>
          </div>

          {/* 维度 4 */}
          <div className="p-4 sm:p-5 rounded-xl bg-th-card border border-slate-800 space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-sm text-indigo-400 flex items-center gap-2">
                <FileCode2 className="w-4 h-4" />
                4. Tokenizer 分词与底层逻辑三道陷阱题
              </span>
              <span className="text-[11px] px-2 py-0.5 rounded bg-indigo-950/70 border border-indigo-800/50 text-indigo-300 font-mono">
                分词与推理
              </span>
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">
              <strong>检测机制：</strong>
              <br />• <strong>Strawberry 字符计数</strong>：单词 strawberry 中有几个 r？（真机分词直觉为 3，弱模型常误答 2）。
              <br />• <strong>9.11 vs 9.9 浮点语义混淆</strong>：正确答案是 9.9 大于 9.11（考验是否受软件版本号思维误导）。
              <br />• <strong>Alice 兄妹家庭关系排他逻辑</strong>：Alice 有 4 个兄弟，每个兄弟有 2 个姐妹。Alice 有几个姐妹？（正确排除自身后的常识正解为 1）。
            </p>
          </div>

          {/* 维度 5 */}
          <div className="p-4 sm:p-5 rounded-xl bg-th-card border border-slate-800 space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-sm text-purple-400 flex items-center gap-2">
                <Server className="w-4 h-4" />
                5. 知识库截止时间戳与自我架构认知探测
              </span>
              <span className="text-[11px] px-2 py-0.5 rounded bg-purple-950/70 border border-purple-800/50 text-purple-300 font-mono">
                防范套壳冒充
              </span>
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">
              <strong>检测机制：</strong>嗅探模型底层自我认知。Claude 官方新版知识库截止于 2024 年末至 2025 年；若在回复中暴露出 OpenAI、GPT 或 2023 年历史截止时间，可立即实锤为跨厂商套壳作假。
            </p>
          </div>

          {/* 维度 6 */}
          <div className="p-4 sm:p-5 rounded-xl bg-th-card border border-slate-800 space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-sm text-cyan-400 flex items-center gap-2">
                <Zap className="w-4 h-4" />
                6. AWS Bedrock 基础设施网络与延迟特征指纹
              </span>
              <span className="text-[11px] px-2 py-0.5 rounded bg-cyan-950/70 border border-cyan-800/50 text-cyan-300 font-mono">
                专线性能鉴别
              </span>
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">
              <strong>检测机制：</strong>AWS Bedrock 企业通道具备专线网络支撑，平均首字耗时稳定在 1~2 秒区间，抖动极小。而逆向网页号池在并发调度时经常产生 5 秒以上高延迟甚至触发 Cloudflare 504 错误。
            </p>
          </div>

          {/* 维度 7 */}
          <div className="p-4 sm:p-5 rounded-xl bg-th-card border border-slate-800 space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-sm text-rose-400 flex items-center gap-2">
                <ShieldCheck className="w-4 h-4" />
                7. Thinking Signature 密码学签名篡改防伪校验 (GitHub 开源打假核心项)
              </span>
              <span className="text-[11px] px-2 py-0.5 rounded bg-rose-950/70 border border-rose-800/50 text-rose-300 font-mono">
                密码学防伪
              </span>
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">
              <strong>检测机制：</strong>Anthropic 官方在返回思维链块时会附带服务端加密字段 <code className="text-rose-300 font-mono">signature</code>。本探针故意在多轮历史消息中构造一个篡改后的伪造签名 <code className="text-rose-300 font-mono">tampered_invalid_cryptographic_signature_999999</code> 发回上游。正品 Anthropic / AWS Bedrock 服务端必定严厉校验并报错 <code className="text-rose-300 font-mono">HTTP 400 Invalid signature</code>；而套壳站、开源模型伪装或剥离思考链的中转站因无密码学校验，会直接放行返回 <code className="text-rose-300 font-mono">200 OK</code>，一招毙命！
            </p>
          </div>

          {/* 维度 8 */}
          <div className="p-4 sm:p-5 rounded-xl bg-th-card border border-slate-800 space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-sm text-amber-400 flex items-center gap-2">
                <FileCode2 className="w-4 h-4" />
                8. Assistant Prefill 预填充续写行为指纹
              </span>
              <span className="text-[11px] px-2 py-0.5 rounded bg-amber-950/70 border border-amber-800/50 text-amber-300 font-mono">
                原生协议指纹
              </span>
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">
              <strong>检测机制：</strong>Anthropic 官方协议支持在 <code className="text-amber-300 font-mono">messages</code> 数组最后一条放入 <code className="text-amber-300 font-mono">role: "assistant"</code> 预填开头（如 <code className="text-amber-300 font-mono">&#123;"auth_code":"CLAUDE_</code>），正品模型会紧接该字符向后续写而不重复前缀。经过粗糙 OpenAI 格式转换层或其它大模型伪装的通道会重复输出前缀或直接报错。
            </p>
          </div>

          {/* 维度 9 */}
          <div className="p-4 sm:p-5 rounded-xl bg-th-card border border-slate-800 space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-sm text-emerald-400 flex items-center gap-2">
                <Server className="w-4 h-4" />
                9. Tool Use 原生函数调用与 Schema 强约束探针
              </span>
              <span className="text-[11px] px-2 py-0.5 rounded bg-emerald-950/70 border border-emerald-800/50 text-emerald-300 font-mono">
                Claude Code 必备
              </span>
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">
              <strong>检测机制：</strong>下发 Anthropic 原生 <code className="text-emerald-300 font-mono">tools</code> (<code className="text-emerald-300 font-mono">input_schema</code>) 与强制 <code className="text-emerald-300 font-mono">tool_choice: &#123; type: "tool", name: "verify_node_purity" &#125;</code>。验证返回报文是否包含原生 <code className="text-emerald-300 font-mono">type: "tool_use"</code> 结构块与精准参数，排除无法支持 Claude Code 的网页逆向池。
            </p>
          </div>

          {/* 维度 10 */}
          <div className="p-4 sm:p-5 rounded-xl bg-th-card border border-slate-800 space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-sm text-purple-400 flex items-center gap-2">
                <Layers className="w-4 h-4" />
                10. System Prompt 暗中注入与 Token 差分记账审计 (Canary 金丝雀探针)
              </span>
              <span className="text-[11px] px-2 py-0.5 rounded bg-purple-950/70 border border-purple-800/50 text-purple-300 font-mono">
                防偷吃 Token / 防加料
              </span>
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">
              <strong>检测机制：</strong>发送极简金丝雀指令（官方基准仅约 16 input_tokens），审计返回的 <code className="text-purple-300 font-mono">usage.input_tokens</code>。若中转站在网关后台私自塞入了几百字的伪装人设提示词（如“你是 Claude，绝不能承认自己是 GPT”），或恶意虚标扣费倍率，<code className="text-purple-300 font-mono">input_tokens</code> 将出现剧烈膨胀并被当场抓包。
            </p>
          </div>

          {/* 维度 11 */}
          <div className="p-4 sm:p-5 rounded-xl bg-th-card border border-slate-800 space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-sm text-indigo-400 flex items-center gap-2">
                <Sparkles className="w-4 h-4" />
                11. Vision 多模态原生 Base64 图像协议与色块探针 & 参数边界互斥铁律
              </span>
              <span className="text-[11px] px-2 py-0.5 rounded bg-indigo-950/70 border border-indigo-800/50 text-indigo-300 font-mono">
                多模态 + 边界规则
              </span>
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">
              <strong>检测机制：</strong>一方面发送原生 Base64 纯红 PNG 图像块检验多模态视觉链路；另一方面同时传入 <code className="text-indigo-300 font-mono">thinking</code> 与 <code className="text-indigo-300 font-mono">temperature: 0.5</code>，测试是否触发 Anthropic 官方的 <code className="text-indigo-300 font-mono">400 temperature may only be set to 1</code> 互斥校验铁律（假冒网关往往忽略此规则返回 200）。
            </p>
          </div>
        </div>
      </div>

      {/* 模块三：三大来源分渠道鉴别机制 */}
      <div className="space-y-4 pt-4 border-t border-slate-800">
        <h3 className="text-lg font-bold text-white flex items-center gap-2">
          <Fingerprint className="w-5 h-5 text-sky-400" />
          三大声称来源 × 分渠道指纹鉴别机制
        </h3>
        <p className="text-xs text-slate-400 leading-relaxed max-w-3xl">
          当用户选择了「ccmax 个人订阅 / Claude 官方 API / AWS Bedrock」中的某项声称来源后，系统会将实测到的<strong className="text-slate-200">消息 ID 前缀、响应头、服务端工具行为、系统提示词注入</strong>等出厂指纹与声称来源逐项比对，给出 match / mismatch / unconfirmed 三级判定。
        </p>

        {/* ── ccmax 个人订阅 ── */}
        <div className="p-5 rounded-2xl bg-th-card border border-violet-900/40 space-y-3">
          <div className="flex items-center gap-2">
            <KeyRound className="w-5 h-5 text-violet-400" />
            <h4 className="font-bold text-violet-300 text-sm">来源 ①：ccmax 个人订阅（Claude 个人订阅号池）</h4>
          </div>
          <p className="text-xs text-slate-400 leading-relaxed">
            中转把 Claude 个人订阅账号（Pro / Max，含 5x、10x、20x 等档位）通过 OAuth 号池转发成 API。<strong className="text-slate-200">验真只判断"是不是订阅号池"，不区分档位</strong>——响应里没有档位信息。
          </p>
          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="border-b border-violet-900/40">
                  <th className="text-left py-2 pr-4 text-violet-300 font-semibold w-1/3">信号来源</th>
                  <th className="text-left py-2 pr-4 text-violet-300 font-semibold w-1/5">判定结果</th>
                  <th className="text-left py-2 text-violet-300 font-semibold">说明</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                <tr>
                  <td className="py-2 pr-4 font-mono text-violet-200">anthropic-ratelimit-unified-*</td>
                  <td className="py-2 pr-4"><span className="px-1.5 py-0.5 rounded bg-emerald-950/60 border border-emerald-800/50 text-emerald-300 font-semibold">match / high</span></td>
                  <td className="py-2 text-slate-400">订阅专属的 5 小时 / 7 天额度窗口限流头，官方 API Key 没有此头</td>
                </tr>
                <tr>
                  <td className="py-2 pr-4 font-mono text-violet-200">msg_01… ID + 注入 Claude Code 身份</td>
                  <td className="py-2 pr-4"><span className="px-1.5 py-0.5 rounded bg-emerald-950/60 border border-emerald-800/50 text-emerald-300 font-semibold">match / medium</span></td>
                  <td className="py-2 text-slate-400">订阅号池转发普通请求时必须注入该声明，官方 API Key 不需要注入任何内容</td>
                </tr>
                <tr>
                  <td className="py-2 pr-4 font-mono text-rose-300">anthropic-ratelimit-requests/tokens-*</td>
                  <td className="py-2 pr-4"><span className="px-1.5 py-0.5 rounded bg-rose-950/60 border border-rose-800/50 text-rose-300 font-semibold">mismatch</span></td>
                  <td className="py-2 text-slate-400">这是官方 API Key 的按量限流头，说明后端是 API Key 而非订阅号池</td>
                </tr>
                <tr>
                  <td className="py-2 pr-4 font-mono text-rose-300">msg_bdrk_ / x-amzn-bedrock-*</td>
                  <td className="py-2 pr-4"><span className="px-1.5 py-0.5 rounded bg-rose-950/60 border border-rose-800/50 text-rose-300 font-semibold">mismatch</span></td>
                  <td className="py-2 text-slate-400">后端实为 AWS Bedrock，与声称的个人订阅来源矛盾</td>
                </tr>
                <tr>
                  <td className="py-2 pr-4 font-mono text-rose-300">msg_01… + 无任何注入 + 金丝雀 ≤ 35 input_tokens</td>
                  <td className="py-2 pr-4"><span className="px-1.5 py-0.5 rounded bg-rose-950/60 border border-rose-800/50 text-rose-300 font-semibold">mismatch / medium</span></td>
                  <td className="py-2 text-slate-400">极简请求没有任何隐藏提示词，缺少订阅号池必有的身份注入（Haiku 模型除外，历史上不受该限制）</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        {/* ── Claude 官方 API ── */}
        <div className="p-5 rounded-2xl bg-th-card border border-teal-900/40 space-y-3">
          <div className="flex items-center gap-2">
            <KeyRound className="w-5 h-5 text-teal-400" />
            <h4 className="font-bold text-teal-300 text-sm">来源 ②：Claude 官方 API（按量付费 API Key）</h4>
          </div>
          <p className="text-xs text-slate-400 leading-relaxed">
            直连 Anthropic 官方 Messages API 的量贩 Key。限流体系为"按请求数 / token 数"配额，与订阅的"时间窗口"配额是两套不同体系；且对 system prompt <strong className="text-slate-200">零注入</strong>。
          </p>
          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="border-b border-teal-900/40">
                  <th className="text-left py-2 pr-4 text-teal-300 font-semibold w-1/3">信号来源</th>
                  <th className="text-left py-2 pr-4 text-teal-300 font-semibold w-1/5">判定结果</th>
                  <th className="text-left py-2 text-teal-300 font-semibold">说明</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                <tr>
                  <td className="py-2 pr-4 font-mono text-teal-200">msg_01… + anthropic-ratelimit-requests/tokens-*</td>
                  <td className="py-2 pr-4"><span className="px-1.5 py-0.5 rounded bg-emerald-950/60 border border-emerald-800/50 text-emerald-300 font-semibold">match / high</span></td>
                  <td className="py-2 text-slate-400">消息 ID 与按量限流头双重吻合，直接证实是官方 API Key</td>
                </tr>
                <tr>
                  <td className="py-2 pr-4 font-mono text-teal-200">msg_01… + 无任何注入（identity = none）</td>
                  <td className="py-2 pr-4"><span className="px-1.5 py-0.5 rounded bg-emerald-950/60 border border-emerald-800/50 text-emerald-300 font-semibold">match / medium</span></td>
                  <td className="py-2 text-slate-400">订阅号池必须注入 Claude Code 声明才能转发；无注入则反推后端是 API Key（限流头被剥离时的行为推断）</td>
                </tr>
                <tr>
                  <td className="py-2 pr-4 font-mono text-rose-300">anthropic-ratelimit-unified-*</td>
                  <td className="py-2 pr-4"><span className="px-1.5 py-0.5 rounded bg-rose-950/60 border border-rose-800/50 text-rose-300 font-semibold">mismatch / high</span></td>
                  <td className="py-2 text-slate-400">出现订阅专属的统一额度头，实际后端是个人订阅号池</td>
                </tr>
                <tr>
                  <td className="py-2 pr-4 font-mono text-rose-300">注入了 Claude Code 或其他身份声明</td>
                  <td className="py-2 pr-4"><span className="px-1.5 py-0.5 rounded bg-rose-950/60 border border-rose-800/50 text-rose-300 font-semibold">mismatch / medium</span></td>
                  <td className="py-2 text-slate-400">官方 API Key 对 system prompt 零注入；有注入说明是订阅号池或中转加了自己的提示词</td>
                </tr>
                <tr>
                  <td className="py-2 pr-4 font-mono text-rose-300">msg_bdrk_ / x-amzn-bedrock-*</td>
                  <td className="py-2 pr-4"><span className="px-1.5 py-0.5 rounded bg-rose-950/60 border border-rose-800/50 text-rose-300 font-semibold">mismatch / high</span></td>
                  <td className="py-2 text-slate-400">后端实为 AWS Bedrock 或 Google Vertex，与声称的官方 API 矛盾</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        {/* ── AWS Bedrock ── */}
        <div className="p-5 rounded-2xl bg-th-card border border-orange-900/40 space-y-3">
          <div className="flex items-center gap-2">
            <Server className="w-5 h-5 text-orange-400" />
            <h4 className="font-bold text-orange-300 text-sm">来源 ③：AWS Bedrock（企业托管通道）</h4>
          </div>
          <p className="text-xs text-slate-400 leading-relaxed">
            企业通过 AWS Bedrock 托管的 Claude。消息 ID 带 <code className="text-orange-300 font-mono">bdrk_</code> 工厂前缀，响应头带 <code className="text-orange-300 font-mono">x-amzn-bedrock-*</code>；且 Bedrock 的 Messages 实现<strong className="text-slate-200">不提供服务端工具</strong>（web_search 等）。
          </p>
          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="border-b border-orange-900/40">
                  <th className="text-left py-2 pr-4 text-orange-300 font-semibold w-1/3">信号来源</th>
                  <th className="text-left py-2 pr-4 text-orange-300 font-semibold w-1/5">判定结果</th>
                  <th className="text-left py-2 text-orange-300 font-semibold">说明</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                <tr>
                  <td className="py-2 pr-4 font-mono text-orange-200">msg_bdrk_… / toolu_bdrk_… / x-amzn-bedrock-*</td>
                  <td className="py-2 pr-4"><span className="px-1.5 py-0.5 rounded bg-emerald-950/60 border border-emerald-800/50 text-emerald-300 font-semibold">match / high</span></td>
                  <td className="py-2 text-slate-400">Bedrock 网关出厂前缀 + AWS 专属响应头，直接实锤</td>
                </tr>
                <tr>
                  <td className="py-2 pr-4 font-mono text-rose-300">后端处理了 web_search 服务端工具</td>
                  <td className="py-2 pr-4"><span className="px-1.5 py-0.5 rounded bg-rose-950/60 border border-rose-800/50 text-rose-300 font-semibold">mismatch / medium</span></td>
                  <td className="py-2 text-slate-400">服务端工具是 Anthropic 自营接口专属功能，Bedrock 实现不支持</td>
                </tr>
                <tr>
                  <td className="py-2 pr-4 font-mono text-rose-300">注入了 Claude Code 身份声明</td>
                  <td className="py-2 pr-4"><span className="px-1.5 py-0.5 rounded bg-rose-950/60 border border-rose-800/50 text-rose-300 font-semibold">mismatch / medium</span></td>
                  <td className="py-2 text-slate-400">这是订阅号池的转发特征，Bedrock 企业通道不需要任何注入</td>
                </tr>
                <tr>
                  <td className="py-2 pr-4 font-mono text-rose-300">msg_01… / anthropic-ratelimit-*</td>
                  <td className="py-2 pr-4"><span className="px-1.5 py-0.5 rounded bg-rose-950/60 border border-rose-800/50 text-rose-300 font-semibold">mismatch / high</span></td>
                  <td className="py-2 text-slate-400">后端实为 Anthropic 自营接口（官方 API 或订阅），非 Bedrock</td>
                </tr>
                <tr>
                  <td className="py-2 pr-4 font-mono text-amber-300">ID/头被中转剥离 + 拒绝 web_search</td>
                  <td className="py-2 pr-4"><span className="px-1.5 py-0.5 rounded bg-amber-950/60 border border-amber-800/50 text-amber-300 font-semibold">unconfirmed / low</span></td>
                  <td className="py-2 text-slate-400">行为与 Bedrock 不矛盾，但缺少 bdrk_ ID 或 AWS 头作证，无法实锤</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        {/* ── 鉴别总决策树 ── */}
        <div className="p-5 rounded-2xl bg-th-card border border-slate-700/50 space-y-3">
          <h4 className="font-bold text-slate-200 text-sm flex items-center gap-2">
            <Fingerprint className="w-4 h-4 text-sky-400" />
            三来源快速决策树（指纹优先，行为兜底）
          </h4>
          <pre className="text-xs text-slate-300 font-mono leading-relaxed whitespace-pre-wrap break-words">
{`检查消息 ID 前缀 + 响应头
  ├─ msg_bdrk_ / toolu_bdrk_ / x-amzn-bedrock-*  →  ✅ AWS Bedrock（高置信）
  ├─ msg_01… + anthropic-ratelimit-unified-*       →  ✅ ccmax 个人订阅（高置信）
  └─ msg_01… + anthropic-ratelimit-requests/tokens-* →  ✅ Claude 官方 API（高置信）

ID 和头均被中转剥离时，退化到行为指纹
  ├─ 注入了 Claude Code 身份声明
  │    └─ 后端是 Anthropic（msg_01… 或接受 web_search）→  🟡 订阅号池（中置信）
  ├─ msg_01… + 无任何注入                        →  🟡 官方 API（中置信）
  ├─ 无任何注入 + 拒绝 web_search 服务端工具      →  🟡 倾向 Bedrock（低置信，需 bdrk_ ID 实锤）
  └─ 无任何可识别信号                            →  ⚪ unconfirmed，建议补充声称来源后重测`}
          </pre>
          <p className="text-[11px] text-slate-500 leading-relaxed">
            注：<code className="text-slate-400 font-mono">x-amzn-requestid</code> 是 AWS 通用头（API Gateway / Lambda 均会附加），单独出现时不作为 Bedrock 证据，仅做中性备注，避免误报。
          </p>
        </div>
      </div>
    </div>
    </div>
  );
}
