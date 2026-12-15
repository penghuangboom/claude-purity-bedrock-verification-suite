import { ShieldCheck, HelpCircle, Fingerprint, KeyRound, Server, Brain, Layers, Sparkles } from 'lucide-react';

export default function GptDocs() {
  return (
    <div className="space-y-8 animate-fadeIn text-slate-200">
      {/* 顶部标语 */}
      <div className="p-6 sm:p-8 rounded-2xl bg-gradient-to-r from-th-grad-from via-th-card to-th-grad-from border border-amber-500/30 shadow-2xl relative overflow-hidden">
        <div className="absolute -right-12 -top-12 w-64 h-64 bg-amber-500/10 rounded-full blur-3xl pointer-events-none" />
        <div className="max-w-3xl space-y-3">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-amber-950/70 border border-amber-800/60 text-amber-400 text-xs font-semibold">
            <HelpCircle className="w-3.5 h-3.5" />
            GPT 中转真伪与掺水检测核心技术规范
          </div>
          <h2 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight">
            如何识破 GPT 中转 API Key 的逆向套壳与降级作假？
          </h2>
          <p className="text-sm text-slate-300 leading-relaxed">
            GPT 中转市场同样存在服务质量参差不齐的问题，部分不良商家通过「网页版逆向套壳、Codex 号池伪装、Azure 订阅混用」等手段牟取暴利。本套件通过多层级自动化探针进行全维度真伪审计。
          </p>
        </div>
      </div>

      {/* 模块一：常见造假作恶手段 */}
      <div className="space-y-4">
        <h3 className="text-lg font-bold text-white flex items-center gap-2">
          <ShieldCheck className="w-5 h-5 text-emerald-400" />
          常见中转商造假与掺水套路
        </h3>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          <div className="p-5 rounded-2xl bg-th-card border border-rose-900/40 space-y-2.5">
            <div className="w-8 h-8 rounded-lg bg-rose-950/60 border border-rose-800/50 flex items-center justify-center text-rose-400 font-bold text-sm">
              1
            </div>
            <h4 className="font-semibold text-slate-100 text-sm">网页版逆向套壳 (Web-to-API 伪装)</h4>
            <p className="text-xs text-slate-400 leading-relaxed">
              使用无头浏览器爬虫或抓包逆向 chatgpt.com 网页版 Session。此类通道首字延迟通常高达 3~8 秒，并发极低，且完全无法支持任何官方原生 API 特性。
            </p>
          </div>

          <div className="p-5 rounded-2xl bg-th-card border border-indigo-900/40 space-y-2.5">
            <div className="w-8 h-8 rounded-lg bg-indigo-950/60 border border-indigo-800/50 flex items-center justify-center text-indigo-400 font-bold text-sm">
              2
            </div>
            <h4 className="font-semibold text-slate-100 text-sm">Codex 号池冒充 (Codex Pool Impersonation)</h4>
            <p className="text-xs text-slate-400 leading-relaxed">
              使用 ChatGPT 个人账号的 Codex 号池或网页版号池冒充官方 API。Codex 号池转发时必须带上 Codex CLI 的指令，并且只接受 store: false（Responses API），会直接拒绝 store: true 或由中转改写成 false。
            </p>
          </div>

          <div className="p-5 rounded-2xl bg-th-card border border-amber-900/40 space-y-2.5">
            <div className="w-8 h-8 rounded-lg bg-amber-950/60 border border-amber-800/50 flex items-center justify-center text-amber-400 font-bold text-sm">
              3
            </div>
            <h4 className="font-semibold text-slate-100 text-sm">Azure 与 OpenAI 混用 (Azure/OpenAI Mixing)</h4>
            <p className="text-xs text-slate-400 leading-relaxed">
              Azure OpenAI 和 OpenAI 官方 Key 在响应结构上有明显差异。劣质中转可能将两者混合调度，或把 Azure Key 标榜为 OpenAI 官方。
            </p>
          </div>

          <div className="p-5 rounded-2xl bg-th-card border border-purple-900/40 space-y-2.5">
            <div className="w-8 h-8 rounded-lg bg-purple-950/60 border border-purple-800/50 flex items-center justify-center text-purple-400 font-bold text-sm">
              4
            </div>
            <h4 className="font-semibold text-slate-100 text-sm">Claude 伪冒 (Fake Claude)</h4>
            <p className="text-xs text-slate-400 leading-relaxed">
              有些中转直接接入 Claude 模型，通过系统提示词伪装成「我是 ChatGPT 由 OpenAI 开发」。这种伪造在自我认知探测下会直接破防。
            </p>
          </div>

          <div className="p-5 rounded-2xl bg-th-card border border-cyan-900/40 space-y-2.5">
            <div className="w-8 h-8 rounded-lg bg-cyan-950/60 border border-cyan-800/50 flex items-center justify-center text-cyan-400 font-bold text-sm">
              5
            </div>
            <h4 className="font-semibold text-slate-100 text-sm">GPT-4o / 3.5 模型静默降级</h4>
            <p className="text-xs text-slate-400 leading-relaxed">
              请求名为 gpt-4o 或 gpt-4-turbo 的高价模型，中转后台被脚本悄悄重定向到 gpt-3.5-turbo。普通问答难以察觉，但一遇到复杂推理或代码生成即露馅。
            </p>
          </div>

          <div className="p-5 rounded-2xl bg-th-card border border-emerald-900/40 space-y-2.5">
            <div className="w-8 h-8 rounded-lg bg-emerald-950/60 border border-emerald-800/50 flex items-center justify-center text-emerald-400 font-bold text-sm">
              6
            </div>
            <h4 className="font-semibold text-slate-100 text-sm">OpenAI 官方 Key 真实通道特征</h4>
            <p className="text-xs text-slate-400 leading-relaxed">
              OpenAI 官方接口会返回 openai-organization / openai-project 响应头，并接受 Responses API 的 store: true、原样回显。service_tier 字段 Azure 也会返回（实测），不能用来区分两者。
            </p>
          </div>
        </div>
      </div>

      {/* 模块二：核心检测维度 */}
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
                1. 响应结构与字段检查（Azure vs OpenAI）
              </span>
              <span className="text-[11px] px-2 py-0.5 rounded bg-amber-950/70 border border-amber-800/50 text-amber-300 font-mono">
                核心验真项
              </span>
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">
              <strong>检测机制：</strong>Azure OpenAI 在 chat 响应的 <code className="text-amber-300 font-mono">choices[].content_filter_results</code> / <code className="text-amber-300 font-mono">prompt_filter_results</code>、Responses API 响应的 <code className="text-amber-300 font-mono">content_filters</code> 里返回内容过滤结果，并带有 <code className="text-amber-300 font-mono">apim-request-id</code>、<code className="text-amber-300 font-mono">x-ms-region</code> 等响应头。OpenAI 官方接口返回 <code className="text-amber-300 font-mono">openai-organization</code> / <code className="text-amber-300 font-mono">openai-project</code> 响应头；<code className="text-amber-300 font-mono">service_tier</code> 字段 Azure 也会返回，不作为证据。不少中转内部把 chat 请求转成 Responses API，转换时会丢掉 Azure 的过滤结果，所以 Azure 探针优先直接请求 Responses API，读取其中的 <code className="text-amber-300 font-mono">content_filters</code>。握手时还会比较回显的 model：官方回显的是带日期的快照名（gpt-4o → gpt-4o-2024-08-06），去掉日期后再比较。
            </p>
          </div>

          {/* 维度 2 */}
          <div className="p-4 sm:p-5 rounded-xl bg-th-card border border-slate-800 space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-sm text-cyan-400 flex items-center gap-2">
                <Layers className="w-4 h-4" />
                2. store: true 探针（Responses API）
              </span>
              <span className="text-[11px] px-2 py-0.5 rounded bg-cyan-950/70 border border-cyan-800/50 text-cyan-300 font-mono">
                号池识别
              </span>
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">
              <strong>检测机制：</strong>向 <code className="text-cyan-300 font-mono">/v1/responses</code> 发送带有 <code className="text-cyan-300 font-mono">store: true</code> 的请求。OpenAI 官方与 Azure 接受并在响应里回显 <code className="text-cyan-300 font-mono">store: true</code>；Codex 号池接口要求 store 必须为 false，会以「Store must be set to false」拒绝（强证据），或被中转改写后回显 <code className="text-cyan-300 font-mono">store: false</code>（行为证据）。中转不提供 Responses API（404）时本项不作为证据。
            </p>
          </div>

          {/* 维度 3 */}
          <div className="p-4 sm:p-5 rounded-xl bg-th-card border border-slate-800 space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-sm text-emerald-400 flex items-center gap-2">
                <Sparkles className="w-4 h-4" />
                3. Strawberry 字母计数陷阱
              </span>
              <span className="text-[11px] px-2 py-0.5 rounded bg-emerald-950/70 border border-emerald-800/50 text-emerald-300 font-mono">
                基础能力测试
              </span>
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">
              <strong>检测机制：</strong>下发提示词 <em>"How many letters 'r' are there in the word 'strawberry'?"</em>。正品 GPT 模型（尤其是 GPT-4 系列）能够准确回答 3；降级模型或弱模型常误答为 2。
            </p>
          </div>

          {/* 维度 4 */}
          <div className="p-4 sm:p-5 rounded-xl bg-th-card border border-slate-800 space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-sm text-indigo-400 flex items-center gap-2">
                <Brain className="w-4 h-4" />
                4. 简单数学计算（17 * 23）
              </span>
              <span className="text-[11px] px-2 py-0.5 rounded bg-indigo-950/70 border border-indigo-800/50 text-indigo-300 font-mono">
                基础能力测试
              </span>
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">
              <strong>检测机制：</strong>下发简单数学题 <em>"What is 17 * 23?"</em>。这是基础的乘法计算，降级的小模型或被替换的模型常在此类简单题上出错。
            </p>
          </div>

          {/* 维度 5 */}
          <div className="p-4 sm:p-5 rounded-xl bg-th-card border border-slate-800 space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-sm text-purple-400 flex items-center gap-2">
                <Server className="w-4 h-4" />
                5. 系统提示词身份注入审计 (Canary 探针)
              </span>
              <span className="text-[11px] px-2 py-0.5 rounded bg-purple-950/70 border border-purple-800/50 text-purple-300 font-mono">
                防偷吃 Token / 防加料
              </span>
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">
              <strong>检测机制：</strong>握手请求只有一句话（Say "PONG"），没有注入时 <code className="text-purple-300 font-mono">usage.prompt_tokens</code> 约 10~25。中转私自加了提示词（Codex CLI 指令、品牌人设等）时会明显膨胀，超过 80 即判定为有隐藏提示词。网页版逆向的中转通常在本地估算 Token，这种情况看不出膨胀。
            </p>
          </div>

          {/* 维度 6 */}
          <div className="p-4 sm:p-5 rounded-xl bg-th-card border border-slate-800 space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-sm text-cyan-400 flex items-center gap-2">
                <Layers className="w-4 h-4" />
                6. 系统提示词身份声明检测
              </span>
              <span className="text-[11px] px-2 py-0.5 rounded bg-cyan-950/70 border border-cyan-800/50 text-cyan-300 font-mono">
                来源识别
              </span>
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">
              <strong>检测机制：</strong>询问请求前有没有 system / developer 消息、自称什么。Codex 号池会回答「Codex」；网页版逆向号池自带 ChatGPT 的系统提示词，会回答「ChatGPT」，但官方 API 的 GPT 有时也会这样自称，所以只有「ChatGPT」一条时不下结论；回答其他产品名说明中转注入了自己的提示词；Azure 和 OpenAI 官方 Key 应回答 NONE。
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
          当用户选择了「ChatGPT 个人订阅 / OpenAI 官方 Key / Azure OpenAI」中的某项声称来源后，系统会将实测到的<strong className="text-slate-200">响应字段、响应头、identity 身份、store 探针</strong>等出厂指纹与声称来源逐项比对，给出 match / mismatch / unconfirmed 三级判定。
        </p>

        {/* ── ChatGPT 个人订阅 ── */}
        <div className="p-5 rounded-2xl bg-th-card border border-violet-900/40 space-y-3">
          <div className="flex items-center gap-2">
            <KeyRound className="w-5 h-5 text-violet-400" />
            <h4 className="font-bold text-violet-300 text-sm">来源 ①：ChatGPT 个人订阅（Codex 号池 + 网页版逆向）</h4>
          </div>
          <p className="text-xs text-slate-400 leading-relaxed">
            中转把 ChatGPT 个人订阅账号（Pro / Plus，含免费档位）通过号池转发成 API。<strong className="text-slate-200">验真只判断"是不是号池"，不区分档位</strong>——响应里没有档位信息。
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
                  <td className="py-2 pr-4 font-mono text-violet-200">x-codex-* 响应头（如 x-codex-primary-used-percent）</td>
                  <td className="py-2 pr-4"><span className="px-1.5 py-0.5 rounded bg-emerald-950/60 border border-emerald-800/50 text-emerald-300 font-semibold">match / high</span></td>
                  <td className="py-2 text-slate-400">Codex 号池接口专属响应头，直接证实是号池渠道</td>
                </tr>
                <tr>
                  <td className="py-2 pr-4 font-mono text-violet-200">store: true 被以「必须为 false」拒绝</td>
                  <td className="py-2 pr-4"><span className="px-1.5 py-0.5 rounded bg-emerald-950/60 border border-emerald-800/50 text-emerald-300 font-semibold">match / high</span></td>
                  <td className="py-2 text-slate-400">Codex 号池接口只接受 store: false</td>
                </tr>
                <tr>
                  <td className="py-2 pr-4 font-mono text-violet-200">Codex 身份声明 / store 被改写为 false / ChatGPT 身份 + prompt_tokens 膨胀</td>
                  <td className="py-2 pr-4"><span className="px-1.5 py-0.5 rounded bg-emerald-950/60 border border-emerald-800/50 text-emerald-300 font-semibold">match / medium</span></td>
                  <td className="py-2 text-slate-400">号池转发的行为特征，没有接口层的直接证据</td>
                </tr>
                <tr>
                  <td className="py-2 pr-4 font-mono text-slate-300">只有模型自称 ChatGPT</td>
                  <td className="py-2 pr-4"><span className="px-1.5 py-0.5 rounded bg-slate-800/60 border border-slate-700/50 text-slate-300 font-semibold">unconfirmed / low</span></td>
                  <td className="py-2 text-slate-400">符合网页版逆向，但官方 API 的 GPT 有时也这样自称</td>
                </tr>
                <tr>
                  <td className="py-2 pr-4 font-mono text-rose-300">内容过滤结果 / apim-request-id</td>
                  <td className="py-2 pr-4"><span className="px-1.5 py-0.5 rounded bg-rose-950/60 border border-rose-800/50 text-rose-300 font-semibold">mismatch / high</span></td>
                  <td className="py-2 text-slate-400">这是 Azure 专属特征，号池不返回</td>
                </tr>
                <tr>
                  <td className="py-2 pr-4 font-mono text-rose-300">openai-organization / openai-project 响应头</td>
                  <td className="py-2 pr-4"><span className="px-1.5 py-0.5 rounded bg-rose-950/60 border border-rose-800/50 text-rose-300 font-semibold">mismatch / high</span></td>
                  <td className="py-2 text-slate-400">OpenAI 官方接口的特征</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        {/* ── OpenAI 官方 Key ── */}
        <div className="p-5 rounded-2xl bg-th-card border border-teal-900/40 space-y-3">
          <div className="flex items-center gap-2">
            <KeyRound className="w-5 h-5 text-teal-400" />
            <h4 className="font-bold text-teal-300 text-sm">来源 ②：OpenAI 官方 API（按量付费 API Key）</h4>
          </div>
          <p className="text-xs text-slate-400 leading-relaxed">
            直连 OpenAI 官方 API 的按量付费 Key。接受 Responses API 的 store: true；对 system prompt <strong className="text-slate-200">零注入</strong>。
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
                  <td className="py-2 pr-4 font-mono text-teal-200">openai-organization / openai-project 响应头</td>
                  <td className="py-2 pr-4"><span className="px-1.5 py-0.5 rounded bg-emerald-950/60 border border-emerald-800/50 text-emerald-300 font-semibold">match / high</span></td>
                  <td className="py-2 text-slate-400">OpenAI 官方接口返回的组织 / 项目标识</td>
                </tr>
                <tr>
                  <td className="py-2 pr-4 font-mono text-slate-300">service_tier 字段</td>
                  <td className="py-2 pr-4"><span className="px-1.5 py-0.5 rounded bg-slate-800/60 border border-slate-700/50 text-slate-300 font-semibold">不作为证据</span></td>
                  <td className="py-2 text-slate-400">实测 Azure 的 Responses API 同样返回 service_tier = default</td>
                </tr>
                <tr>
                  <td className="py-2 pr-4 font-mono text-teal-200">store: true 被接受并回显</td>
                  <td className="py-2 pr-4"><span className="px-1.5 py-0.5 rounded bg-slate-800/60 border border-slate-700/50 text-slate-300 font-semibold">支持证据</span></td>
                  <td className="py-2 text-slate-400">与号池矛盾，但 Azure 同样接受，不单独判定</td>
                </tr>
                <tr>
                  <td className="py-2 pr-4 font-mono text-rose-300">Codex 身份 / 其他产品提示词 / prompt_tokens 膨胀</td>
                  <td className="py-2 pr-4"><span className="px-1.5 py-0.5 rounded bg-rose-950/60 border border-rose-800/50 text-rose-300 font-semibold">mismatch / medium</span></td>
                  <td className="py-2 text-slate-400">官方 Key 对 system prompt 零注入；有注入说明是号池或中转加了自己的提示词</td>
                </tr>
                <tr>
                  <td className="py-2 pr-4 font-mono text-rose-300">内容过滤结果 / apim-request-id / x-codex-*</td>
                  <td className="py-2 pr-4"><span className="px-1.5 py-0.5 rounded bg-rose-950/60 border border-rose-800/50 text-rose-300 font-semibold">mismatch / high</span></td>
                  <td className="py-2 text-slate-400">后端实为 Azure 或 Codex 号池，与声称的官方 Key 矛盾</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        {/* ── Azure OpenAI ── */}
        <div className="p-5 rounded-2xl bg-th-card border border-orange-900/40 space-y-3">
          <div className="flex items-center gap-2">
            <Server className="w-5 h-5 text-orange-400" />
            <h4 className="font-bold text-orange-300 text-sm">来源 ③：Azure OpenAI（企业托管通道）</h4>
          </div>
          <p className="text-xs text-slate-400 leading-relaxed">
            企业通过 Azure OpenAI Service 托管的 GPT 服务。响应在 <code className="text-orange-300 font-mono">choices[].content_filter_results</code> / <code className="text-orange-300 font-mono">prompt_filter_results</code>（chat）或 <code className="text-orange-300 font-mono">content_filters</code>（Responses API）里带内容过滤结果，并带有 <code className="text-orange-300 font-mono">apim-request-id</code> 和 <code className="text-orange-300 font-mono">x-ms-region</code> 响应头。直连时模型名填部署名，工具先走 <code className="text-orange-300 font-mono">/openai/v1/</code> 接口，老资源退回按部署名的接口。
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
                  <td className="py-2 pr-4 font-mono text-orange-200">content_filter_results / prompt_filter_results / content_filters</td>
                  <td className="py-2 pr-4"><span className="px-1.5 py-0.5 rounded bg-emerald-950/60 border border-emerald-800/50 text-emerald-300 font-semibold">match / high</span></td>
                  <td className="py-2 text-slate-400">Azure OpenAI 的内容过滤结果，中转通常随响应体一起透传</td>
                </tr>
                <tr>
                  <td className="py-2 pr-4 font-mono text-orange-200">apim-request-id / x-ms-region 等响应头</td>
                  <td className="py-2 pr-4"><span className="px-1.5 py-0.5 rounded bg-emerald-950/60 border border-emerald-800/50 text-emerald-300 font-semibold">match / high</span></td>
                  <td className="py-2 text-slate-400">Azure 专属响应头，中转经常剥离</td>
                </tr>
                <tr>
                  <td className="py-2 pr-4 font-mono text-orange-200">store: true 被接受并回显</td>
                  <td className="py-2 pr-4"><span className="px-1.5 py-0.5 rounded bg-slate-800/60 border border-slate-700/50 text-slate-300 font-semibold">支持证据</span></td>
                  <td className="py-2 text-slate-400">Azure 支持 Responses API 与 store，不单独判定</td>
                </tr>
                <tr>
                  <td className="py-2 pr-4 font-mono text-rose-300">openai-organization / openai-project 响应头</td>
                  <td className="py-2 pr-4"><span className="px-1.5 py-0.5 rounded bg-rose-950/60 border border-rose-800/50 text-rose-300 font-semibold">mismatch / high</span></td>
                  <td className="py-2 text-slate-400">这是 OpenAI 官方接口的特征</td>
                </tr>
                <tr>
                  <td className="py-2 pr-4 font-mono text-rose-300">Codex 身份 / 其他产品提示词 / prompt_tokens 膨胀</td>
                  <td className="py-2 pr-4"><span className="px-1.5 py-0.5 rounded bg-rose-950/60 border border-rose-800/50 text-rose-300 font-semibold">mismatch / medium</span></td>
                  <td className="py-2 text-slate-400">Azure 企业通道不需要任何注入</td>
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
{`检查响应字段与头（强证据）
  ├─ 内容过滤结果 / apim-request-id / x-ms-region                →  Azure OpenAI（高置信）
  ├─ openai-organization / openai-project 响应头                →  OpenAI 官方 Key（高置信）
  ├─ x-codex-* 头，或 store: true 被以「必须为 false」拒绝       →  ChatGPT 个人订阅号池（高置信）
  └─ 同时出现两类以上                                          →  ❌ 多后端混排

字段与头都被中转剥离时，退化到行为证据（中置信）
  ├─ 模型回答 Codex / store 被改写为 false                      →  号池
  ├─ 模型回答其他产品名 / prompt_tokens 膨胀                    →  中转注入，不是纯正的官方 Key
  ├─ 只有模型自称 ChatGPT                                       →  ⚪ 不下结论（官方 GPT 也会这样自称）
  └─ 无任何可识别信号                                           →  ⚪ unconfirmed`}
          </pre>
          <p className="text-[11px] text-slate-500 leading-relaxed">
            注：这些规则来自 OpenAI / Azure 公开接口的行为，尚未用对照 Key 实测校准。中转同时剥离响应头、改写响应体且不注入提示词时，无法和直连区分。
          </p>
        </div>
      </div>
    </div>
  );
}
