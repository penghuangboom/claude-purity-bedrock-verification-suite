import { ShieldAlert, ShieldCheck, Brain, Layers, Sparkles, Server, FileCode2, Fingerprint, KeyRound } from 'lucide-react';

type Row = [signal: string, verdict: string, tone: 'ok' | 'bad' | 'warn', note: string];

const TONE: Record<Row[2], string> = {
  ok: 'bg-emerald-950/60 border-emerald-800/50 text-emerald-300',
  bad: 'bg-rose-950/60 border-rose-800/50 text-rose-300',
  warn: 'bg-amber-950/60 border-amber-800/50 text-amber-300',
};

function SignalTable({ rows, accent }: { rows: Row[]; accent: string }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-xs border-collapse">
        <thead>
          <tr className="border-b border-slate-800">
            <th className={`text-left py-2 pr-4 font-semibold w-1/3 ${accent}`}>信号来源</th>
            <th className={`text-left py-2 pr-4 font-semibold w-1/5 ${accent}`}>判定结果</th>
            <th className={`text-left py-2 font-semibold ${accent}`}>说明</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-800/60">
          {rows.map(([signal, verdict, tone, note]) => (
            <tr key={signal + verdict}>
              <td className={`py-2 pr-4 font-mono ${tone === 'ok' ? accent : tone === 'bad' ? 'text-rose-300' : 'text-amber-300'}`}>{signal}</td>
              <td className="py-2 pr-4">
                <span className={`px-1.5 py-0.5 rounded border font-semibold ${TONE[tone]}`}>{verdict}</span>
              </td>
              <td className="py-2 text-slate-400">{note}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Probe({ icon, color, title, tag, children }: { icon: React.ReactNode; color: string; title: string; tag: string; children: React.ReactNode }) {
  return (
    <div className="p-4 sm:p-5 rounded-xl bg-th-card border border-slate-800 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <span className={`font-semibold text-sm flex items-center gap-2 ${color}`}>
          {icon}
          {title}
        </span>
        <span className="text-[11px] px-2 py-0.5 rounded bg-slate-900 border border-slate-700 text-slate-300 font-mono shrink-0">{tag}</span>
      </div>
      <p className="text-xs text-slate-300 leading-relaxed">{children}</p>
    </div>
  );
}

const code = (t: string) => <code className="text-sky-300 font-mono">{t}</code>;

const VERTEX_ROWS: Row[] = [
  ['createTime / usageMetadata.trafficType / safetyRatings 带 probabilityScore', 'match / high', 'ok', 'Vertex AI 响应专属字段，AI Studio 与号池接口没有'],
  ['错误体指向 aiplatform.googleapis.com', 'match / high', 'ok', 'Vertex AI 的服务名'],
  ['能读出 gs:// 公开样例图片', 'match / medium', 'ok', '只有 Vertex 能直接读 GCS；专属字段被中转剥离时用这条行为推断'],
  ['labels 被 400 Unknown name 拒绝 / generativelanguage 错误体 / Files API 可用', 'mismatch / high', 'bad', '这些是 AI Studio 的特征'],
  ['{ response } 包装 / cloudcode-pa 错误体', 'mismatch / high', 'bad', '后端是 Code Assist 个人账号接口'],
  ['注入了 Antigravity / Gemini CLI 或其他身份', 'mismatch / medium', 'bad', '直连 Vertex 不会注入任何系统提示词'],
  ['labels 被接受，但无专属字段', 'unconfirmed / low', 'warn', '与 Vertex 不矛盾；中转删掉 labels 时也会这样，不能单独作证'],
];

const AISTUDIO_ROWS: Row[] = [
  ['带 labels 字段时返回 400 Unknown name "labels"', 'match / high', 'ok', 'AI Studio 严格校验字段，Vertex 接受 labels'],
  ['错误体指向 generativelanguage.googleapis.com', 'match / high', 'ok', 'AI Studio 的服务名'],
  ['GET /v1beta/files 返回 Files API 结构 / 429 含 free_tier', 'match / medium', 'ok', 'Files API 与免费层配额只存在于 AI Studio'],
  ['Vertex 专属字段 / 能读 gs://', 'mismatch', 'bad', '后端更像 Vertex AI'],
  ['{ response } 包装 / cloudcode-pa 错误体', 'mismatch / high', 'bad', '后端是 Code Assist 个人账号接口'],
  ['注入了 Antigravity / Gemini CLI 或其他身份', 'mismatch / medium', 'bad', 'AI Studio API Key 不会注入任何系统提示词'],
  ['labels 被接受，且无其他证据', 'unconfirmed / low', 'warn', 'AI Studio 本应拒绝 labels，可能是中转删掉了该字段'],
];

const PERSONAL_ROWS: Row[] = [
  ['响应外层是 { response: … } 包装', 'match / high', 'ok', 'Code Assist 内部接口的格式，号池中转没有解包'],
  ['错误体指向 cloudcode-pa.googleapis.com', 'match / high', 'ok', 'Gemini CLI / Antigravity 走的个人账号接口'],
  ['系统提示词身份是 Antigravity / Gemini CLI / Code Assist', 'match / medium', 'ok', '号池客户端的身份声明，属于行为推断'],
  ['Vertex 或 AI Studio 专属字段 / 能读 gs://', 'mismatch', 'bad', '后端是 Google Cloud 或 AI Studio 的 API Key'],
  ['注入了其他品牌的提示词', 'unconfirmed / low', 'warn', '可能是号池中转加的品牌提示词，但没有接口层面的证据'],
  ['无注入，也无 Code Assist 痕迹', 'unconfirmed / low', 'warn', 'Gemini CLI 号池通常不注入提示词，完全解包后无法与 API Key 区分'],
];

export default function GeminiDocs() {
  return (
    <div className="space-y-8 animate-fadeIn text-slate-200">
      <div className="p-6 sm:p-8 rounded-2xl bg-gradient-to-r from-th-grad-from via-th-card to-th-grad-from border border-sky-500/30 shadow-2xl relative overflow-hidden">
        <div className="absolute -right-12 -top-12 w-64 h-64 bg-sky-500/10 rounded-full blur-3xl pointer-events-none" />
        <div className="max-w-3xl space-y-3">
          <h2 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight">Gemini 中转 Key 的模型验真与来源判断</h2>
          <p className="text-sm text-slate-300 leading-relaxed">
            选择「Gemini 个人订阅 / Vertex AI Gemini / Google AI Studio Gemini」任一来源后，系统改用 Gemini 原生 {code('generateContent')} 协议发起探针，不再运行 Claude 专属的 Thinking 签名、Prompt Caching、Prefill 等测试。
            判断分两部分：模型是不是所请求的 Gemini 模型，以及后端渠道是不是所声称的来源。
          </p>
        </div>
      </div>

      <div className="space-y-4">
        <h3 className="text-lg font-bold text-white flex items-center gap-2">
          <ShieldAlert className="w-5 h-5 text-rose-400" />
          Gemini 中转常见问题
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs text-slate-400 leading-relaxed">
          <div className="p-5 rounded-2xl bg-th-card border border-rose-900/40 space-y-2">
            <h4 className="font-semibold text-slate-100 text-sm">模型替换</h4>
            <p>请求 2.5 Pro 或 3.x，实际返回 Flash / Flash-Lite 等低价模型。原生响应的 {code('modelVersion')} 和思考配置规则会暴露差异。</p>
          </div>
          <div className="p-5 rounded-2xl bg-th-card border border-amber-900/40 space-y-2">
            <h4 className="font-semibold text-slate-100 text-sm">渠道冒充</h4>
            <p>把免费 AI Studio Key 或 Gemini CLI / Antigravity 个人账号号池，当作 Vertex AI 企业通道出售。</p>
          </div>
          <div className="p-5 rounded-2xl bg-th-card border border-indigo-900/40 space-y-2">
            <h4 className="font-semibold text-slate-100 text-sm">协议转换</h4>
            <p>只提供 OpenAI 兼容接口，原生的 thinkingConfig、responseSchema、functionCall 被转换或丢失，来源证据也随之减少。</p>
          </div>
          <div className="p-5 rounded-2xl bg-th-card border border-purple-900/40 space-y-2">
            <h4 className="font-semibold text-slate-100 text-sm">隐藏提示词注入</h4>
            <p>中转在请求前塞入身份声明或品牌提示词，多计 token，也会改变模型行为。</p>
          </div>
        </div>
      </div>
      <div className="space-y-4 pt-4 border-t border-slate-800">
        <h3 className="text-lg font-bold text-white flex items-center gap-2">
          <ShieldCheck className="w-5 h-5 text-emerald-400" />
          Gemini 检测项与判定条件
        </h3>
        <div className="space-y-3">
          <Probe icon={<Server className="w-4 h-4" />} color="text-sky-400" title="1. 原生协议握手与模型回显（快速判断）" tag="快速判断">
            <strong>检测机制：</strong>发送极简 {code('generateContent')} 请求，检查 {code('candidates')} / {code('usageMetadata')} 结构是否完整，回显的 {code('modelVersion')} 是否与请求的模型一致。
            不一致直接判定「模型与请求不符」并跳过深度检查；请求失败判定 Key 不可用；连续 5xx 判定上游暂时不可用，不计为假货。只提供 OpenAI 兼容格式时会退回兼容接口继续测，但来源证据会很少。
          </Probe>
          <Probe icon={<Fingerprint className="w-4 h-4" />} color="text-sky-400" title="2. 来源探针：labels 字段" tag="快速判断">
            <strong>检测机制：</strong>请求带 {code('labels')} 计费标签字段。Vertex AI 接受该字段；AI Studio 严格校验，返回 {code('400 Unknown name "labels"')}。
            被拒绝是 AI Studio 的证据；被接受时不单独作证，因为中转可能直接删掉了这个字段。
          </Probe>
          <Probe icon={<KeyRound className="w-4 h-4" />} color="text-purple-400" title="3. 来源探针：系统提示词身份" tag="快速判断">
            <strong>检测机制：</strong>本工具的请求不带 systemInstruction，让模型报告自己收到的系统提示词身份。报告 Antigravity / Gemini CLI / Code Assist 说明是个人账号号池；报告其他产品名说明中转注入了自己的提示词；报告没有系统提示词则记为「无注入」，支持 Vertex 与 AI Studio。
          </Probe>
          <Probe icon={<Layers className="w-4 h-4" />} color="text-purple-400" title="4. 注入审计：countTokens 对照与内容复述" tag="防加料">
            <strong>检测机制：</strong>用 {code('countTokens')} 计算同一段内容的 token 数，与握手请求的 {code('promptTokenCount')} 对比，多出超过 5 个 token 判定有隐藏注入。countTokens 不可用时改用固定阈值（握手 promptTokenCount 超过 25）。
            发现注入迹象时，再让模型逐字复述收到的系统指令，记录注入内容。
          </Probe>
          <Probe icon={<FileCode2 className="w-4 h-4" />} color="text-cyan-400" title="5. 来源探针：gs:// 文件读取与 Files API" tag="来源证据">
            <strong>检测机制：</strong>让后端读取 Google 公开样例桶里的图片 {code('gs://cloud-samples-data/…/scones.jpg')}，能读出内容是 Vertex AI 的能力。
            同时请求 {code('GET /v1beta/files')}，返回正常结构是 AI Studio 的特征（Vertex 与号池接口没有这个路径；中转不转发该路径时不作证据）。
          </Probe>
          <Probe icon={<Brain className="w-4 h-4" />} color="text-amber-400" title="6. 模型规则：思考配置 thinkingConfig" tag="模型真伪">
            <strong>检测机制：</strong>按官方规则检查思考行为：2.5 Pro 设 {code('thinkingBudget: 0')} 必须返回 400（被接受说明实际不是 2.5 Pro）；2.5 Flash 必须允许关闭思考且思考 token 为 0；3.x 必须接受 {code('thinkingLevel')} 并返回思考 token（被拒绝说明可能是旧模型）。
            同时检查计算题 17 × 23 = 391 是否答对。
          </Probe>
          <Probe icon={<FileCode2 className="w-4 h-4" />} color="text-emerald-400" title="7. 协议：结构化输出 responseSchema" tag="原生能力">
            <strong>检测机制：</strong>设置 {code('responseMimeType: application/json')} 与 {code('responseSchema')}，要求返回日本首都与 ISO 代码。返回严格 JSON 且为 Tokyo / JP 得满分；格式转换层通常会丢失这个能力。
          </Probe>
          <Probe icon={<Server className="w-4 h-4" />} color="text-emerald-400" title="8. 协议：原生函数调用 functionCall" tag="原生能力">
            <strong>检测机制：</strong>{code('toolConfig.functionCallingConfig.mode = ANY')} 强制调用 {code('get_weather')}，正品 Gemini 必须返回 {code('functionCall')} part，参数 city 为 Paris。
          </Probe>
          <Probe icon={<Sparkles className="w-4 h-4" />} color="text-indigo-400" title="9. 能力基准：Strawberry 字母计数与鹈鹕 SVG" tag="降级检测">
            <strong>检测机制：</strong>strawberry 中 r 的个数必须答 3；生成骑自行车的鹈鹕 SVG，结构完整（超过 500 字符，含车轮与线条）得满分。这两项用于发现被替换成小模型的通道。
          </Probe>
        </div>
        <div className="p-4 rounded-xl bg-th-card border border-slate-800 text-xs text-slate-300 leading-relaxed space-y-1">
          <div className="font-semibold text-slate-200">计分与等级</div>
          <div>• 来源探针（labels、身份、countTokens、gs://、Files API）只用于判断渠道，不计入模型得分。</div>
          <div>• 任一探针与所请求模型的官方规则直接矛盾 → 「模型不符」。</div>
          <div>• 其余按计分探针平均分：≥ 80 正品 Gemini；50~79 疑似降级或协议改写；&lt; 50 低纯度。</div>
          <div>• 来源验真 match 且得分 ≥ 65 → 显示对应来源的正品标识；match 但得分 &lt; 65 → 渠道符合但能力不足；mismatch → 来源不符；unconfirmed 且得分 ≥ 65 → 正品 Gemini（渠道未验证）。</div>
          <div>• 上游 5xx 导致的失败不计入得分。</div>
        </div>
      </div>
      <div className="space-y-4 pt-4 border-t border-slate-800">
        <h3 className="text-lg font-bold text-white flex items-center gap-2">
          <Fingerprint className="w-5 h-5 text-sky-400" />
          三种 Gemini 声称来源 × 指纹鉴别条件
        </h3>
        <p className="text-xs text-slate-400 leading-relaxed max-w-3xl">
          系统把响应字段、错误体服务名、labels / gs:// / Files API 行为和系统提示词身份与声称来源逐项比对，给出 match / mismatch / unconfirmed 三级判定。同一个 Key 同时出现两种以上后端的特征时，直接判定 mismatch（混合调度）。
        </p>

        <div className="p-5 rounded-2xl bg-th-card border border-sky-900/40 space-y-3">
          <h4 className="font-bold text-sky-300 text-sm flex items-center gap-2">
            <Server className="w-5 h-5 text-sky-400" />
            来源 ①：Vertex AI Gemini（Google Cloud 企业通道）
          </h4>
          <SignalTable rows={VERTEX_ROWS} accent="text-sky-300" />
        </div>

        <div className="p-5 rounded-2xl bg-th-card border border-teal-900/40 space-y-3">
          <h4 className="font-bold text-teal-300 text-sm flex items-center gap-2">
            <KeyRound className="w-5 h-5 text-teal-400" />
            来源 ②：Google AI Studio Gemini（AI Studio API Key）
          </h4>
          <SignalTable rows={AISTUDIO_ROWS} accent="text-teal-300" />
        </div>

        <div className="p-5 rounded-2xl bg-th-card border border-violet-900/40 space-y-3">
          <h4 className="font-bold text-violet-300 text-sm flex items-center gap-2">
            <KeyRound className="w-5 h-5 text-violet-400" />
            来源 ③：Gemini 个人订阅（Gemini CLI / Antigravity 个人账号号池）
          </h4>
          <p className="text-xs text-slate-400 leading-relaxed">
            只判断是不是个人账号号池，不区分 Pro / Ultra / 免费档位，响应里没有档位信息。
          </p>
          <SignalTable rows={PERSONAL_ROWS} accent="text-violet-300" />
        </div>

        <div className="p-5 rounded-2xl bg-th-card border border-slate-700/50 space-y-3">
          <h4 className="font-bold text-slate-200 text-sm flex items-center gap-2">
            <Fingerprint className="w-4 h-4 text-sky-400" />
            Gemini 三来源快速决策树（字段优先，行为兜底）
          </h4>
          <pre className="text-xs text-slate-300 font-mono leading-relaxed whitespace-pre-wrap break-words">
{`检查响应字段与错误体
  ├─ createTime / trafficType / aiplatform 错误体      →  ✅ Vertex AI（高置信）
  ├─ labels 被 400 拒绝 / generativelanguage 错误体    →  ✅ AI Studio（高置信）
  ├─ { response } 包装 / cloudcode-pa 错误体           →  ✅ 个人订阅号池（高置信）
  └─ 同时出现两种以上                                  →  ❌ 混合调度

字段被中转剥离时，退化到行为指纹
  ├─ 能读 gs:// 文件                                   →  🟡 Vertex AI（中置信）
  ├─ 注入了 Antigravity / Gemini CLI 身份              →  🟡 个人订阅号池（中置信）
  ├─ 注入了其他品牌提示词                              →  ❌ 不是 Vertex / AI Studio 直连
  └─ 无任何可识别信号                                  →  ⚪ unconfirmed`}
          </pre>
          <p className="text-[11px] text-slate-500 leading-relaxed">
            注：这些规则来自 Google 公开接口的行为，尚未用对照 Key 实测校准；中转只提供 OpenAI 兼容格式时，大部分来源证据会丢失。
          </p>
        </div>
      </div>
    </div>
  );
}
