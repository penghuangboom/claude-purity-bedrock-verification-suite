import { useState, useRef, useEffect } from 'react';
import ThemeSwitcher from './components/ThemeSwitcher';
import {
  ShieldCheck,
  ShieldAlert,
  Zap,
  Brain,
  Server,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  RefreshCw,
  Copy,
  Eye,
  EyeOff,
  ChevronDown,
  ChevronUp,
  Terminal,
  Activity,
  Layers,
  FileCheck2,
  Cpu,
  Clock,
  Sparkles,
  Info,
  Play,
  Square,
  CheckSquare,
  Plus,
  Trash2,
  ListOrdered,
  Download
} from 'lucide-react';
import { TestCaseResult, PurityReport, TARGET_PRESET_MODELS, BatchModelResult, fetchRemoteModels, RELAY_PRESETS, fetchRelayInfo, CLAIMED_SOURCE_LABELS, InjectionCheck, TtftSummary, isGeminiClaim, isGptClaim, asClaudeClaim, presetModelsFor, GEMINI_PRESET_MODELS, GPT_PRESET_MODELS, TestTarget, ModelFamily, isPerfTarget, claimOf, targetFamily, targetLabel } from './services/claudeTester';
import { runAllTests, computePurityReport, ApiCallEvent } from './services/testRunner';
import { runGeminiTests, computeGeminiReport } from './services/geminiRunner';
import { runGptTests, computeGptReport } from './services/gptRunner';
import { computePerfReport, PERF_GRADE_LABELS } from './services/perfScoring';
import { isAzureOpenAIHost } from './services/openaiUrl';
import DocsSection from './components/DocsSection';
import RateLimitMonitor, { RateMonitorData } from './components/RateLimitMonitor';
import ScoreDistributionChart from './components/ScoreDistributionChart';
import { loadSessionCache, saveSessionCache, clearSessionCache } from './services/sessionCache';
import { maskApiKey, buildExportData, buildCsv, buildHtmlReport, buildBriefHtmlReport, signExport, downloadFile, explainIndicators, NOTE_STATUS_TEXT, IndicatorNote, ClientGeo, GENUINE_LEVELS, thinkingView, signatureView, firstTokenOf, effectiveTtftOf, CapabilityView } from './services/reportExport';

// 第一轮超时的模型，等这么多秒后自动复测一次
const RETRY_DELAY_SEC = 60;

const NOTE_VIEW: Record<IndicatorNote['status'], string> = {
  ok: 'text-emerald-400',
  warn: 'text-amber-400',
  bad: 'text-rose-400',
  info: 'text-slate-400',
};

const CAPABILITY_TONE: Record<CapabilityView['tone'], string> = {
  ok: 'text-emerald-400',
  bad: 'text-rose-400',
  warn: 'text-amber-400',
  na: 'text-slate-500',
  none: 'text-slate-600',
};
const CAPABILITY_ICON: Record<CapabilityView['tone'], string> = { ok: '✅ ', bad: '❌ ', warn: '⚠️ ', na: '', none: '' };

/** 性能评分的颜色：≥85 极快、≥70 快、≥50 一般、其余慢 */
function perfScoreClass(score: number): string {
  return score >= 85
    ? 'bg-emerald-950 text-emerald-400 border border-emerald-800'
    : score >= 70
    ? 'bg-cyan-950 text-cyan-300 border border-cyan-800'
    : score >= 50
    ? 'bg-amber-950 text-amber-400 border border-amber-800'
    : 'bg-rose-950 text-rose-400 border border-rose-800';
}

const INJECTION_VIEW: Record<InjectionCheck['status'], { label: string; className: string }> = {
  clean: { label: '✅ 无注入', className: 'text-emerald-400' },
  'claude-code': { label: '⚠️ Claude Code 身份', className: 'text-amber-400' },
  injected: { label: '❌ 有注入', className: 'text-rose-400' },
  unknown: { label: '❓ 无法判断', className: 'text-slate-400' },
};

function ttftTooltip(t: TtftSummary): string {
  if (t.samples === 0) return '没有成功的流式请求';
  return `首 Token：均值 ${t.firstTokenAvgMs}ms，最快 ${t.firstTokenMinMs}ms，最慢 ${t.firstTokenMaxMs}ms（${t.samples} 次流式请求，含 thinking）\n有效 TTFT：均值 ${t.effectiveAvgMs ?? '-'}ms（${t.effectiveSamples} 次，从发出请求到第一个可见输出，不含 thinking）`;
}

/** 性能测试的首 Token / 有效 TTFT 提示：列出每次测速的样本 */
function perfTooltip(samples: number[], label: string): string {
  if (!samples.length) return `没有测到${label}`;
  return `${label}：${samples.length} 次测速请求的中位数（样本 ${samples.map((x) => `${x}ms`).join(' / ')}），越低分越高`;
}

/** 报告底部 6 张探针卡片在各模型家族下对应的标题与探针 ID */
const PROBE_CARDS: Record<'claude' | 'gemini' | 'gpt', [string, string][]> = {
  claude: [
    ['Extended Thinking 思考链', 'test-thinking-probe'],
    ['Prompt Caching 提示词缓存', 'test-prompt-cache'],
    ['鹈鹕测试 (Pelican on a Bicycle)', 'test-benchmark-pelican'],
    ['Signature 加密签名防伪校验', 'test-thinking-signature'],
    ['Tool Use 原生工具调用 (Claude Code)', 'test-tool-use'],
    ['System Prompt 暗桩与 Token 膨胀审计', 'test-canary-injection'],
  ],
  gemini: [
    ['思考配置规则 (thinkingConfig)', 'test-gemini-thinking'],
    ['countTokens 计数一致性', 'test-gemini-count-tokens'],
    ['鹈鹕测试 (Pelican on a Bicycle)', 'test-benchmark-pelican'],
    ['结构化输出 (responseSchema)', 'test-gemini-schema'],
    ['函数调用 (functionCall)', 'test-gemini-function-call'],
    ['身份注入 / 系统提示词审计', 'test-gemini-identity'],
  ],
  gpt: [
    ['Responses API store: true 探针', 'test-gpt-store-probe'],
    ['Azure 内容过滤结果', 'test-gpt-azure-probe'],
    ['Strawberry 字母计数', 'test-gpt-benchmark-strawberry'],
    ['Thinking 推理链 (reasoning_tokens)', 'test-gpt-thinking'],
    ['鹈鹕测试 (Pelican on a Bicycle)', 'test-benchmark-pelican'],
    ['身份注入 / 系统提示词审计', 'test-gpt-identity'],
  ],
};

/** 性能测试模式下的 6 张探针卡片 */
const PERF_PROBE_CARDS: Record<'claude' | 'gemini' | 'gpt', [string, string][]> = {
  claude: [
    ['测速探针（第 1 次）', 'test-perf-ttft-1'],
    ['测速探针（第 2 次）', 'test-perf-ttft-2'],
    ['测速探针（第 3 次）', 'test-perf-ttft-3'],
    ['Prompt Caching 提示词缓存', 'test-prompt-cache'],
    ['协议握手与模型回显', 'test-protocol-anthropic'],
    ['性能评级', 'perf-grade'],
  ],
  gemini: [
    ['测速探针（第 1 次）', 'test-perf-ttft-1'],
    ['测速探针（第 2 次）', 'test-perf-ttft-2'],
    ['测速探针（第 3 次）', 'test-perf-ttft-3'],
    ['隐式缓存命中率', 'test-perf-cache'],
    ['协议握手与模型回显', 'test-gemini-protocol'],
    ['性能评级', 'perf-grade'],
  ],
  gpt: [
    ['测速探针（第 1 次）', 'test-perf-ttft-1'],
    ['测速探针（第 2 次）', 'test-perf-ttft-2'],
    ['测速探针（第 3 次）', 'test-perf-ttft-3'],
    ['自动缓存命中率', 'test-perf-cache'],
    ['协议握手与模型回显', 'test-gpt-protocol'],
    ['性能评级', 'perf-grade'],
  ],
};

function probeCard(r: PurityReport, i: number): { title: string; verdict: string } {
  const [title, id] = (r.mode === 'perf' ? PERF_PROBE_CARDS : PROBE_CARDS)[r.family ?? 'claude'][i];
  if (id === 'perf-grade') return { title, verdict: r.recommendation || '-' };
  return { title, verdict: r.results.find((t) => t.id === id)?.verdict || '待检测' };
}

export default function App() {
  // 上次缓存的测试结果（只在首次渲染时读取一次）
  const [cached] = useState(() => loadSessionCache());
  const [mainView, setMainView] = useState<'tester' | 'docs'>('tester');
  const [baseUrl, setBaseUrl] = useState(cached?.baseUrl ?? '');
  const [apiKey, setApiKey] = useState('');
  const [showKey, setShowKey] = useState(false);

  // 动态拉取模型状态
  const [isFetchingModels, setIsFetchingModels] = useState(false);
  const [fetchMessage, setFetchMessage] = useState<string | null>(null);
  const [filterClaudeOnly, setFilterClaudeOnly] = useState(true);

  // 预设或动态拉取的模型清单
  const [modelList, setModelList] = useState<string[]>(cached?.modelList ?? [...TARGET_PRESET_MODELS]);
  const [selectedModels, setSelectedModels] = useState<string[]>(cached?.selectedModels ?? [...TARGET_PRESET_MODELS]);
  const [newModelInput, setNewModelInput] = useState('');

  // 实时速率与 429 自动退避监控状态
  const [rateMonitor, setRateMonitor] = useState<RateMonitorData>({
    status: 'idle',
    currentDelayMs: 600,
    successCalls: 0,
    rateLimitCalls: 0,
    errorCalls: 0,
    countdownMs: 0,
  });

  // 模式与执行状态
  const [testMode, setTestMode] = useState<'batch' | 'single'>('batch');
  const [singleTargetModel, setSingleTargetModel] = useState<string>(TARGET_PRESET_MODELS[0]);

  // 批量运行状态
  const [isBatchRunning, setIsBatchRunning] = useState(false);
  const [batchProgress, setBatchProgress] = useState<{ current: number; total: number; currentModel: string }>({
    current: 0,
    total: 0,
    currentModel: '',
  });
  const [batchResults, setBatchResults] = useState<Record<string, BatchModelResult>>(cached?.batchResults ?? {});
  const stopBatchRef = useRef(false);
  // 批量测试中单个模型的时间上限（秒），超时的模型先跳过，整轮结束后等待一段时间自动复测一次
  const [modelTimeoutSec, setModelTimeoutSec] = useState(180);
  const [retryCountdownSec, setRetryCountdownSec] = useState(0);
  const abortRef = useRef<AbortController | null>(null);

  // 单模型执行或当前聚焦的报告
  const [focusedModel, setFocusedModel] = useState<string | null>(cached?.focusedModel ?? TARGET_PRESET_MODELS[0]);
  const [singleRunning, setSingleRunning] = useState(false);
  const [singleRunningTestId, setSingleRunningTestId] = useState<string | null>(null);
  const [currentTestResults, setCurrentTestResults] = useState<TestCaseResult[]>(cached?.activeReport?.results ?? []);
  const [activeReport, setActiveReport] = useState<PurityReport | null>(cached?.activeReport ?? null);

  const [expandedTestId, setExpandedTestId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'all' | 'benchmark' | 'protocol' | 'thinking'>('all');
  const [copyStatus, setCopyStatus] = useState<string | null>(null);

  // 中转站信息状态
  const [relayInfo, setRelayInfo] = useState<{ relayType: string; isHealthy: boolean; description?: string } | null>(null);
  const [relayMessage, setRelayMessage] = useState<string | null>(null);
  // 测试目标：要验证的「声称来源」（ccmax 个人订阅 / Claude 官方 API / AWS Bedrock 等），或某个家族的性能测试
  const [target, setTarget] = useState<TestTarget | null>(cached?.claimedSource ?? null);
  // 验真代码只看声称来源；性能测试时为 null
  const claimedSource = claimOf(target);
  const family = targetFamily(target);
  const perfMode = isPerfTarget(target);

  // 测试地 IP 与地理位置（挂载时异步拉取，只拉一次）
  // 由本服务根据请求来源识别使用者的 IP，再查城市（浏览器直连 ip-api 在 HTTPS 页面会被拦截）
  const [clientGeo, setClientGeo] = useState<ClientGeo | null>(null);
  useEffect(() => {
    fetch('/api/test-origin')
      .then((r) => (r.ok ? r.json() : null))
      .then((d: any) => {
        if (d?.ip) {
          setClientGeo({
            ip: d.ip,
            city: d.city ?? undefined,
            region: d.region ?? undefined,
            country: d.country ?? undefined,
            org: d.org ?? undefined,
          });
        }
      })
      .catch(() => {
        // 离线或代理服务未启动时静默失败，不影响测试
      });
  }, []);

  // 测试结果有变化就写入缓存（运行中的中间状态也存，刷新后会把 running 还原成未执行）
  const [cacheInfo, setCacheInfo] = useState<string | null>(
    cached ? `已恢复 ${new Date(cached.savedAt).toLocaleString()} 缓存的测试结果${cached.apiKeyMasked ? `（Key ${cached.apiKeyMasked}，需重新填写）` : ''}` : null
  );
  useEffect(() => {
    if (Object.keys(batchResults).length === 0 && !activeReport) return;
    const ok = saveSessionCache({ baseUrl, apiKey, claimedSource: target, modelList, selectedModels, batchResults, activeReport, focusedModel, resultsSource: resultsSourceRef.current ?? undefined });
    if (!ok) setCacheInfo('缓存写入失败：浏览器存储空间不足，请及时导出结果');
  }, [batchResults, activeReport, baseUrl, apiKey, target, modelList, selectedModels, focusedModel]);

  // 当前表格结果来自哪个中转地址 + Key（只存脱敏后的 Key，足够区分不同 Key）
  // 缓存里的 baseUrl 会跟着输入框变，不能用来判断结果来源，所以单独存 resultsSource
  const sourceOf = (url: string, key: string) => `${url.trim().replace(/\/+$/, '')}|${maskApiKey(key)}`;
  // 旧版缓存没有记录来源：有结果时视为未知来源，下次测试先清掉
  const resultsSourceRef = useRef<string | null>(
    cached?.resultsSource ?? (cached && (Object.keys(cached.batchResults || {}).length || cached.activeReport) ? 'legacy' : null)
  );
  /** 开始测试前调用：换了中转地址或 Key 时清掉旧结果，避免和新渠道的结果混在一张表里 */
  const resetIfSourceChanged = () => {
    const now = sourceOf(baseUrl, apiKey);
    const prev = resultsSourceRef.current;
    resultsSourceRef.current = now;
    if (prev === null || prev === now) return;
    clearSessionCache();
    setBatchResults({});
    setActiveReport(null);
    setCurrentTestResults([]);
    setCacheInfo('已更换中转地址或 Key，清除了上一个渠道的测试结果');
  };
  // 改了中转地址或 Key 就清掉旧结果；停止输入 0.8 秒后再比较，逐字输入时不会误清。
  // 刷新后 Key 输入框是空的，空着时不比较，重新粘贴同一个 Key 不会清掉缓存的结果
  useEffect(() => {
    if (isBatchRunning || singleRunning || !baseUrl.trim() || !apiKey.trim()) return;
    const t = setTimeout(resetIfSourceChanged, 800);
    return () => clearTimeout(t);
  }, [baseUrl, apiKey]);

  const handleClearCache = () => {
    if (!confirm('清除缓存并清空当前页面上的测试结果？')) return;
    clearSessionCache();
    resultsSourceRef.current = null;
    setBatchResults({});
    setActiveReport(null);
    setCurrentTestResults([]);
    setCacheInfo(null);
  };

  // 切换选中状态
  const toggleModelSelect = (model: string) => {
    if (selectedModels.includes(model)) {
      setSelectedModels(selectedModels.filter((m) => m !== model));
    } else {
      setSelectedModels([...selectedModels, model]);
    }
  };

  // 移除模型
  const removeModel = (modelToRemove: string) => {
    setModelList(modelList.filter((m) => m !== modelToRemove));
    setSelectedModels(selectedModels.filter((m) => m !== modelToRemove));
  };

  // 添加自定义模型
  const handleAddModel = () => {
    const trimmed = newModelInput.trim();
    if (trimmed && !modelList.includes(trimmed)) {
      setModelList([...modelList, trimmed]);
      setSelectedModels([...selectedModels, trimmed]);
      setNewModelInput('');
    }
  };

  // 恢复默认 15 个模型
  const resetToPreset = () => {
    const presetModels = presetModelsFor(family);
    setModelList([...presetModels]);
    setSelectedModels([...presetModels]);
  };

  // 全选 / 反选
  const selectAll = () => setSelectedModels([...modelList]);
  const deselectAll = () => setSelectedModels([]);

  // 动态从 API Base URL 获取模型列表
  const lastAutoFetchRef = useRef<string>('');
  const handleFetchRemoteModels = async () => {
    if (!baseUrl.trim()) {
      alert('请先输入中转地址 (Base URL)');
      return;
    }
    lastAutoFetchRef.current = `${baseUrl.trim()}|${apiKey.trim()}`;
    setIsFetchingModels(true);
    setFetchMessage(null);

    try {
      const fetched = await fetchRemoteModels(baseUrl.trim(), apiKey.trim(), family);
      if (fetched.length === 0) {
        setFetchMessage('上游中转返回的模型列表为空，已保留现有列表');
        return;
      }

      let finalModels = fetched;
      if (filterClaudeOnly) {
        const keyword = family === 'gemini' ? 'gemini' : family === 'gpt' ? 'gpt' : 'claude';
        const filtered = fetched.filter((m) => m.toLowerCase().includes(keyword));
        if (filtered.length > 0) {
          finalModels = filtered;
        }
      }

      setModelList(finalModels);
      setSelectedModels([...finalModels]);
      setFetchMessage(`成功从中转获取 ${fetched.length} 个模型 (已筛选展示 ${finalModels.length} 个)`);
      setTimeout(() => setFetchMessage(null), 5000);
    } catch (err: any) {
      setFetchMessage(`拉取失败: ${err.message}`);
    } finally {
      setIsFetchingModels(false);
    }
  };

  // 单模型下拉的选项来自 modelList（拉取 /v1/models 后会替换）；当前选中项不在新列表里时切到第一个
  useEffect(() => {
    if (modelList.length > 0 && !modelList.includes(singleTargetModel)) {
      setSingleTargetModel(modelList[0]);
    }
  }, [modelList, singleTargetModel]);

  // Base URL + API Key 填好后自动拉取中转支持的模型（停止输入 800ms 后触发，同一组参数只拉一次）
  useEffect(() => {
    const url = baseUrl.trim();
    const key = apiKey.trim();
    if (!/^https?:\/\/[^/\s]+/i.test(url) || !key) return;
    if (lastAutoFetchRef.current === `${url}|${key}`) return;
    const timer = setTimeout(() => {
      if (!isFetchingModels) handleFetchRemoteModels();
    }, 800);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [baseUrl, apiKey]);

  // 处理中转站预设选择
  const handleSelectPreset = async (preset: typeof RELAY_PRESETS[0]) => {
    const isClaimOption = preset.source !== 'third-party';

    if (isClaimOption) {
      // 验真 / 性能测试选项：只设定测试目标，Base URL 由用户自己填写的中转地址决定
      const claim = preset.source as TestTarget;
      const deselect = target === claim;
      // 每种检测类型的判定标准不同（来源、家族、验真/性能），换类型就清空表格，避免不同类型的结果混在一起
      const hasResults = Object.keys(batchResults).length > 0 || !!activeReport;
      if (hasResults) {
        if (isBatchRunning || singleRunning) {
          alert('测试进行中，请先停止测试再切换检测类型');
          return;
        }
        const next = deselect ? '取消当前检测类型' : `切换到「${targetLabel(claim)}」`;
        if (!confirm(`${next}会清空当前表格里的测试结果（已导出的文件不受影响），继续吗？`)) return;
        clearSessionCache();
        setBatchResults({});
        setActiveReport(null);
        setCurrentTestResults([]);
        setCacheInfo(null);
      }
      setTarget(deselect ? null : claim);
      // 换到另一个模型家族时，把模型列表切成该家族的默认清单（拉取模型后会被中转的实际清单替换）
      const nextFamily = targetFamily(claim);
      if (!deselect && family !== nextFamily) {
        const presetModels = presetModelsFor(nextFamily);
        setModelList([...presetModels]);
        setSelectedModels([...presetModels]);
        setSingleTargetModel(presetModels[0]);
        lastAutoFetchRef.current = '';
      }
      if (!baseUrl.trim() && preset.baseUrl) {
        setBaseUrl(preset.baseUrl);
      }
      setRelayMessage(
        deselect
          ? `已取消测试目标「${targetLabel(claim)}」`
          : isPerfTarget(claim)
          ? `⚡ ${targetLabel(claim)}：只测首 Token、有效 TTFT、缓存率、注入等指标，按首 Token 与有效 TTFT 打分，不验证来源与真伪`
          : `🎯 验真目标：${targetLabel(claim)}，测试后将比对后端指纹判断 Key 是否为真`
      );
      setTimeout(() => setRelayMessage(null), 4000);
      return;
    }

    setBaseUrl(preset.baseUrl);
    if (preset.apiKey) {
      setApiKey(preset.apiKey);
    }
    setRelayMessage(null);

    // 异步获取中转站信息
    try {
      const info = await fetchRelayInfo(preset.baseUrl, preset.apiKey || '');
      setRelayInfo({
        relayType: info.relayType,
        isHealthy: info.isHealthy,
        description: info.description,
      });

      const statusEmoji = info.isHealthy ? '✅' : '⚠️';
      const statusText = info.isHealthy ? '在线' : '可能离线';
      setRelayMessage(`${statusEmoji} ${preset.name} 已选中 (${statusText})`);
      setTimeout(() => setRelayMessage(null), 3000);
    } catch (err: any) {
      setRelayMessage(`无法检查中转站状态: ${err.message}`);
    }
  };

  // 执行单模型测试流水线
  // timeoutMs 只在批量测试中传入；到时中止进行中的请求，返回 timedOut 让调用方跳过该模型
  const executeModelTest = async (
    modelName: string,
    timeoutMs?: number
  ): Promise<{ report: PurityReport | null; timedOut: boolean }> => {
    const controller = new AbortController();
    abortRef.current = controller;
    let timedOut = false;
    const timer = timeoutMs
      ? setTimeout(() => {
          timedOut = true;
          controller.abort();
        }, timeoutMs)
      : null;
    setSingleRunning(true);
    setFocusedModel(modelName);
    setCurrentTestResults([]);
    setActiveReport(null);
    setExpandedTestId(null);

    try {
      const onResult = (testId: string, res: TestCaseResult) => {
          setSingleRunningTestId(testId);
          setCurrentTestResults((prev) => {
            const idx = prev.findIndex((item) => item.id === testId);
            if (idx >= 0) {
              const updated = [...prev];
              updated[idx] = res;
              return updated;
            }
            return [...prev, res];
          });
      };
      const onCall = (event: ApiCallEvent) => {
          if (event.type === 'calling') {
            setRateMonitor((prev) => ({
              ...prev,
              status: 'calling',
              activeModelName: event.modelName,
              activeTestName: event.testId,
            }));
          } else if (event.type === 'success') {
            setRateMonitor((prev) => ({
              ...prev,
              status: 'idle',
              successCalls: prev.successCalls + 1,
            }));
          } else if (event.type === 'rate_limited') {
            // 检测到 429 错误时自动将延迟时间倍增延长，防止批量测试被中转站封禁
            setRateMonitor((prev) => {
              const extendedDelay = Math.min(10000, Math.max(2000, prev.currentDelayMs * 2));
              return {
                ...prev,
                status: 'rate_limited',
                rateLimitCalls: prev.rateLimitCalls + 1,
                currentDelayMs: extendedDelay,
                countdownMs: 3500,
              };
            });
          } else if (event.type === 'error') {
            setRateMonitor((prev) => ({
              ...prev,
              status: 'idle',
              errorCalls: prev.errorCalls + 1,
            }));
          }
      };
      // 选了测试目标时按目标的家族走对应探针；没选时按模型名判断
      const runFamily: ModelFamily = target
        ? family
        : /gpt|^o\d|codex/i.test(modelName)
        ? 'gpt'
        : /gemini/i.test(modelName)
        ? 'gemini'
        : 'claude';
      if (perfMode) {
        const base = baseUrl.trim();
        const key = apiKey.trim();
        let generatedReport: PurityReport;
        if (runFamily === 'gpt') {
          const results = await runGptTests(base, key, modelName, onResult, onCall, undefined, controller.signal, 'perf');
          if (controller.signal.aborted) return { report: null, timedOut };
          generatedReport = computePerfReport(results, modelName, 'gpt');
        } else if (runFamily === 'gemini') {
          const results = await runGeminiTests(base, key, modelName, onResult, onCall, undefined, controller.signal, 'perf');
          if (controller.signal.aborted) return { report: null, timedOut };
          generatedReport = computePerfReport(results, modelName, 'gemini');
        } else {
          const results = await runAllTests(base, key, modelName, onResult, onCall, undefined, controller.signal, 'perf');
          if (controller.signal.aborted) return { report: null, timedOut };
          generatedReport = computePerfReport(results, modelName, 'claude', (results as any).detectedGeneration);
        }
        setActiveReport(generatedReport);
        return { report: generatedReport, timedOut: false };
      }
      const useGpt = runFamily === 'gpt';
      if (useGpt) {
        const gClaim = isGptClaim(claimedSource) ? claimedSource : undefined;
        const results = await runGptTests(baseUrl.trim(), apiKey.trim(), modelName, onResult, onCall, gClaim, controller.signal);
        if (controller.signal.aborted) return { report: null, timedOut };
        const generatedReport = computeGptReport(results, modelName, gClaim, baseUrl.trim());
        setActiveReport(generatedReport);
        return { report: generatedReport, timedOut: false };
      }
      const useGemini = runFamily === 'gemini';
      if (useGemini) {
        const gClaim = isGeminiClaim(claimedSource) ? claimedSource : undefined;
        const results = await runGeminiTests(baseUrl.trim(), apiKey.trim(), modelName, onResult, onCall, gClaim, controller.signal);
        if (controller.signal.aborted) return { report: null, timedOut };
        const generatedReport = computeGeminiReport(results, modelName, gClaim);
        setActiveReport(generatedReport);
        return { report: generatedReport, timedOut: false };
      }
      const claudeClaim = asClaudeClaim(claimedSource);
      const results = await runAllTests(baseUrl.trim(), apiKey.trim(), modelName, onResult, onCall, claudeClaim, controller.signal);
      if (controller.signal.aborted) return { report: null, timedOut };

      const generatedReport = computePurityReport(
        results,
        modelName,
        (results as any).detectedGeneration,
        claudeClaim
      );
      setActiveReport(generatedReport);
      return { report: generatedReport, timedOut: false };
    } catch (err: any) {
      if (!controller.signal.aborted) console.error(err);
      return { report: null, timedOut };
    } finally {
      if (timer) clearTimeout(timer);
      if (abortRef.current === controller) abortRef.current = null;
      setSingleRunning(false);
      setSingleRunningTestId(null);
    }
  };

  // 把一次测试的结果写回批量表格。只有测试本身没跑通（level 为 FAILED）才算失败；
  // 快速判断拦下的来源不符、模型不符属于有结论的完成状态
  const toBatchResult = (m: string, rep: PurityReport | null): BatchModelResult => ({
    modelName: m,
    status: rep && rep.level !== 'FAILED' ? 'completed' : 'failed',
    report: rep || undefined,
    testedAt: new Date().toLocaleTimeString(),
  });

  // 单独测试或重测某个模型：结果同步更新到表格、直方图和汇总结论
  const retestModel = async (m: string) => {
    if (singleRunning || isBatchRunning) return;
    resetIfSourceChanged();
    setBatchResults((prev) => ({
      ...prev,
      [m]: { ...(prev[m] || { modelName: m }), status: 'running' },
    }));
    const { report: rep } = await executeModelTest(m);
    setBatchResults((prev) => ({ ...prev, [m]: toBatchResult(m, rep) }));
  };

  const toTimeoutResult = (m: string, limitSec: number, final: boolean): BatchModelResult => ({
    modelName: m,
    status: 'timeout',
    error: final ? `复测仍超过 ${limitSec} 秒，已放弃` : `超过 ${limitSec} 秒未完成，已跳过，本轮结束后自动复测`,
    testedAt: new Date().toLocaleTimeString(),
  });

  // 开始批量测试
  const handleStartBatch = async () => {
    if (!baseUrl.trim() || !apiKey.trim()) {
      alert('请填写 Base URL 和 API Key');
      return;
    }

    if (selectedModels.length === 0) {
      alert('请至少勾选一个模型进行测试');
      return;
    }

    resetIfSourceChanged();
    setIsBatchRunning(true);
    stopBatchRef.current = false;

    // 初始化批量结果状态
    const initialMap: Record<string, BatchModelResult> = {};
    selectedModels.forEach((m) => {
      initialMap[m] = {
        modelName: m,
        status: 'pending',
      };
    });
    setBatchResults(initialMap);

    setBatchProgress({
      current: 0,
      total: selectedModels.length,
      currentModel: selectedModels[0],
    });

    const limitSec = Math.max(10, modelTimeoutSec);
    const runPass = async (models: string[], final: boolean): Promise<string[]> => {
      const timedOutModels: string[] = [];
      for (let i = 0; i < models.length; i++) {
        if (stopBatchRef.current) break;

        const m = models[i];
        setBatchProgress({
          current: i + 1,
          total: models.length,
          currentModel: final ? `${m}（超时复测）` : m,
        });

        setBatchResults((prev) => ({
          ...prev,
          [m]: { ...prev[m], status: 'running', error: undefined },
        }));

        // 执行该模型的全套探针，超过时间上限就中止并跳过
        const { report: rep, timedOut } = await executeModelTest(m, limitSec * 1000);
        if (stopBatchRef.current && !rep) {
          setBatchResults((prev) => ({ ...prev, [m]: { modelName: m, status: 'pending' } }));
          break;
        }
        if (timedOut) {
          timedOutModels.push(m);
          setBatchResults((prev) => ({ ...prev, [m]: toTimeoutResult(m, limitSec, final) }));
        } else {
          setBatchResults((prev) => ({ ...prev, [m]: toBatchResult(m, rep) }));
        }

        // 429 自动退避或正常模型间冷却间隔
        const waitTime = rateMonitor.status === 'rate_limited' ? 3500 : rateMonitor.currentDelayMs;
        let remaining = waitTime;
        setRateMonitor((prev) => ({
          ...prev,
          status: prev.status === 'rate_limited' ? 'rate_limited' : 'waiting',
          countdownMs: remaining,
        }));

        while (remaining > 0 && !stopBatchRef.current) {
          await new Promise((r) => setTimeout(r, 100));
          remaining -= 100;
          setRateMonitor((prev) => ({ ...prev, countdownMs: Math.max(0, remaining) }));
        }
        setRateMonitor((prev) => ({ ...prev, status: 'idle', countdownMs: 0 }));
      }
      return timedOutModels;
    };

    const timedOutModels = await runPass(selectedModels, false);

    // 超时的模型等一段时间再复测一次（中转高峰或上游排队时常常过一会儿就恢复）
    if (timedOutModels.length > 0 && !stopBatchRef.current) {
      for (let sec = RETRY_DELAY_SEC; sec > 0 && !stopBatchRef.current; sec--) {
        setRetryCountdownSec(sec);
        await new Promise((r) => setTimeout(r, 1000));
      }
      setRetryCountdownSec(0);
      if (!stopBatchRef.current) await runPass(timedOutModels, true);
    }

    setIsBatchRunning(false);
  };

  // 终止批量测试
  const handleStopBatch = () => {
    stopBatchRef.current = true;
    abortRef.current?.abort();
    setRetryCountdownSec(0);
    setIsBatchRunning(false);
  };

  // 复制批量检测 Markdown 表格
  const copyBatchMarkdown = () => {
    const rows = selectedModels.map((m) => {
      const item = batchResults[m];
      if (!item || !item.report) {
        return `| \`${m}\` | 未执行/失败 | - | - | - | - | - | - | - | - | - | - | - | - |`;
      }
      const r = item.report;
      const pelican = r.results.find((t) => t.id === 'test-benchmark-pelican');
      const isGem = r.family === 'gemini';
      const thinking = r.results.find((t) => t.id === (isGem ? 'test-gemini-thinking' : 'test-thinking-probe'));
      const sig = r.results.find((t) => t.id === (isGem ? 'test-gemini-schema' : 'test-thinking-signature'));
      const toolUse = r.results.find((t) => t.id === (isGem ? 'test-gemini-function-call' : 'test-tool-use'));
      const tok = r.tokenMetrics?.totalTokens ?? 0;
      const cacheRate = r.tokenMetrics?.cacheRate ?? 0;
      const injection = r.injectionCheck ? INJECTION_VIEW[r.injectionCheck.status].label : '-';
      const firstToken = r.ttft?.firstTokenAvgMs != null ? `${r.ttft.firstTokenAvgMs}ms` : '-';
      const effTtft = r.ttft?.effectiveAvgMs != null ? `${r.ttft.effectiveAvgMs}ms` : '-';
      const head = `| \`${m}\` | ${r.scoreSkipped ? '未评分' : `${r.overallScore}分`} | ${r.bedrockProbability}% | ${r.latencyAvgMs}ms | ${injection} | ${firstToken} | ${effTtft} | ${tok} tok | ${cacheRate}% |`;
      if (r.family === 'gpt') {
        const ok = (id: string) => (r.results.find((t) => t.id === id)?.score === 100 ? '✅ 正确' : '❌');
        const store = r.results.find((t) => t.id === 'test-gpt-store-probe')?.sourceSignal?.gpt?.store;
        const identity = r.results.find((t) => t.id === 'test-gpt-identity')?.sourceSignal?.gpt;
        const storeText = store === 'accepted' ? '接受' : store === 'rewritten' ? '改写为 false' : store === 'rejected' ? '拒绝' : store === 'unsupported' ? '不支持' : '-';
        const idText = identity?.identity === 'none' ? '无注入' : identity?.identity ? identity.identityText || identity.identity : '-';
        return `${head} ${ok('test-gpt-benchmark-strawberry')} | ${ok('test-gpt-benchmark-math')} | ${storeText} | ${idText} | ${r.summary} |`;
      }
      return `${head} ${pelican?.score === 100 ? '✅ 卓越' : pelican?.score ? '⚠️ 基础' : '❌ 无'} | ${thinking?.score === 100 ? (isGem ? '✅ 符合规则' : '✅ 原生') : '❌'} | ${sig?.score === 100 ? (isGem ? '✅ Schema 原生' : '✅ 400拦截') : isGem ? '❌ 不支持' : '❌ 伪造'} | ${toolUse?.score === 100 ? '✅ 原生' : '❌'} | ${r.summary} |`;
    });

    const fams = new Set(selectedModels.map((m) => batchResults[m]?.report?.family).filter(Boolean));
    const mdFamily = fams.size > 1 ? 'mixed' : fams.has('gemini') ? 'gemini' : fams.has('gpt') ? 'gpt' : 'claude';
    const mdTitle =
      mdFamily === 'gemini'
        ? '# Gemini API 批量纯净度体检报告'
        : mdFamily === 'gpt'
        ? '# GPT API 批量纯净度体检报告'
        : mdFamily === 'mixed'
        ? '# 多模型家族 API 批量纯净度体检报告'
        : '# Claude API 批量纯净度体检报告 (16项全维探针)';
    const mdHeader =
      mdFamily === 'gemini'
        ? '| 模型名称 | 纯度得分 | Bedrock置信度 | 平均延迟 | 提示词注入 | 首 Token | 有效 TTFT 均值 | Token消耗 | 缓存率 | 鹈鹕测试 | 思考配置 | 结构化输出 | 函数调用 | 测试结论 |'
        : mdFamily === 'gpt'
        ? '| 模型名称 | 纯度得分 | Bedrock置信度 | 平均延迟 | 提示词注入 | 首 Token | 有效 TTFT 均值 | Token消耗 | 缓存率 | 字母计数 | 数学计算 | store 探针 | 身份探针 | 测试结论 |'
        : mdFamily === 'mixed'
        ? '| 模型名称 | 纯度得分 | Bedrock置信度 | 平均延迟 | 提示词注入 | 首 Token | 有效 TTFT 均值 | Token消耗 | 缓存率 | 鹈鹕测试/字母计数 | 思考链/思考配置/数学 | Signature/结构化输出/store | ToolUse/函数调用/身份 | 测试结论 |'
        : '| 模型名称 | 纯度得分 | Bedrock置信度 | 平均延迟 | 提示词注入 | 首 Token | 有效 TTFT 均值 | Token消耗 | 缓存率 | 鹈鹕测试 | 思考链 | Signature防伪 | ToolUse | 测试结论 |';
    const md = [
      mdTitle,
      `- 节点地址: \`${baseUrl}\``,
      `- 测试模型数: ${selectedModels.length}`,
      `- 生成时间: ${new Date().toLocaleString()}`,
      ``,
      mdHeader,
      `| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |`,
      ...rows,
    ].join('\n');

    navigator.clipboard.writeText(md);
    setCopyStatus('批量报告已复制！');
    setTimeout(() => setCopyStatus(null), 2500);
  };

  // 导出：onlyActive 为 true 时只导出当前聚焦的单个模型报告，否则导出整批结果
  const handleExport = async (format: 'csv' | 'json' | 'html' | 'brief', onlyActive = false) => {
    const data = onlyActive && activeReport
      ? buildExportData(baseUrl, apiKey, target, [activeReport.testedModel], {}, activeReport, clientGeo)
      : buildExportData(baseUrl, apiKey, target, selectedModels, batchResults, undefined, clientGeo);
    if (data.summary.testedCount === 0) {
      alert('还没有可导出的测试结果');
      return;
    }
    const signed = await signExport(data);
    const name = `ai-purity-report-${signed.reportId}`;
    if (format === 'csv') downloadFile(`${name}.csv`, buildCsv(data), 'text/csv;charset=utf-8');
    else if (format === 'json') downloadFile(`${name}.json`, JSON.stringify(signed, null, 2), 'application/json');
    else if (format === 'brief') downloadFile(`${name}-brief.html`, buildBriefHtmlReport(signed), 'text/html;charset=utf-8');
    else downloadFile(`${name}.html`, buildHtmlReport(signed), 'text/html;charset=utf-8');
  };

  const filteredResults = currentTestResults.filter((r) => {
    if (activeTab === 'all') return true;
    if (activeTab === 'benchmark') return r.category === 'benchmark';
    if (activeTab === 'protocol') return r.category === 'protocol' || r.category === 'speed' || r.category === 'source';
    if (activeTab === 'thinking') return r.category === 'thinking' || r.category === 'cache';
    return true;
  });

  return (
    <div className="min-h-screen bg-th-page text-slate-100 antialiased selection:bg-cyan-500 selection:text-black">
      {/* 顶部彩色装饰线 */}
      <div className="h-1 w-full bg-gradient-to-r from-amber-500 via-cyan-500 to-indigo-500" />

      {/* 头部导航 */}
      <header className="border-b border-slate-800/80 bg-th-header/90 backdrop-blur sticky top-0 z-40">
        <div className="max-w-screen-2xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <div className="flex items-center space-x-3">
            <div className="p-2 rounded-xl bg-gradient-to-tr from-amber-500/20 to-cyan-500/10 border border-amber-500/30 text-amber-400">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center space-x-2">
                <span className="font-bold text-lg tracking-tight bg-gradient-to-r from-white via-slate-200 to-slate-400 bg-clip-text text-transparent">
                  AI Purity Guard
                </span>
                <span className="text-xs px-2 py-0.5 rounded-full bg-amber-950/70 border border-amber-800/50 text-amber-400 font-mono">
                  批量验真系统
                </span>
              </div>
              <p className="text-xs text-slate-400 hidden sm:block">
                参照 cctest.ai 与 hvoyai 算法架构 · 支持 15 种特供别名与全维度鹈鹕测试
              </p>
            </div>
          </div>

          <div className="flex items-center space-x-3 text-xs">
            <div className="flex items-center bg-slate-900 border border-slate-800 rounded-xl p-1">
              <button
                type="button"
                onClick={() => setMainView('tester')}
                className={`px-3 py-1.5 rounded-lg transition-colors cursor-pointer font-medium ${
                  mainView === 'tester'
                    ? 'bg-amber-500 text-black font-semibold'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                🧪 纯净度检测看板
              </button>
              <button
                type="button"
                onClick={() => setMainView('docs')}
                className={`px-3 py-1.5 rounded-lg transition-colors cursor-pointer font-medium ${
                  mainView === 'docs'
                    ? 'bg-amber-500 text-black font-semibold'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                📖 检测说明与原理手册
              </button>
            </div>

            <span className="hidden lg:inline-flex items-center space-x-1.5 px-3 py-1.5 rounded-full bg-slate-900 border border-slate-800 text-slate-300">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
              <span>{modelList.length} 个模型</span>
            </span>

            <ThemeSwitcher />
          </div>
        </div>
      </header>

      {/* 主体区域 */}
      <main className="max-w-screen-2xl mx-auto px-4 sm:px-6 py-8 space-y-8">
        {mainView === 'docs' ? (
          <DocsSection defaultFamily={family} />
        ) : (
          <>
        {/* 输入面板与配置 */}
        <section className="bg-gradient-to-b from-th-grad-from to-th-grad-to rounded-2xl border border-slate-800/90 shadow-2xl p-6 sm:p-8 space-y-6">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-800/80 pb-5">
            <div>
              <h2 className="text-xl font-semibold text-white flex items-center gap-2">
                <Cpu className="w-5 h-5 text-amber-400" />
                中转节点凭证配置
              </h2>
              <p className="text-sm text-slate-400 mt-1">
                支持 OneAPI / NewAPI / 官方 Bedrock 直连中转通道，通过后端代理彻底避免跨域 CORS 拦截。
              </p>
            </div>

            {/* 模式切换与操作 */}
            <div className="flex items-center gap-3">
              <div className="flex items-center bg-slate-900 border border-slate-800 rounded-xl p-1 text-xs">
                <button
                  type="button"
                  onClick={() => setTestMode('batch')}
                  className={`px-3 py-1.5 rounded-lg transition-colors cursor-pointer ${
                    testMode === 'batch'
                      ? 'bg-amber-500 text-black font-semibold'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  批量测试模式
                </button>
                <button
                  type="button"
                  onClick={() => setTestMode('single')}
                  className={`px-3 py-1.5 rounded-lg transition-colors cursor-pointer ${
                    testMode === 'single'
                      ? 'bg-amber-500 text-black font-semibold'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  单模型深入体检
                </button>
              </div>

              {testMode === 'batch' && (
                <label
                  className="flex items-center gap-1.5 text-xs text-slate-400"
                  title={`单个模型超过这个时间就中止并跳过，整轮结束后等 ${RETRY_DELAY_SEC} 秒自动复测一次`}
                >
                  <Clock className="w-3.5 h-3.5" />
                  单模型超时
                  <input
                    type="number"
                    min={10}
                    step={10}
                    value={modelTimeoutSec}
                    disabled={isBatchRunning}
                    onChange={(e) => setModelTimeoutSec(Number(e.target.value) || 0)}
                    className="w-16 bg-slate-950 border border-slate-800 focus:border-amber-500 rounded-lg px-2 py-1 text-xs text-slate-200 font-mono disabled:opacity-50"
                  />
                  秒
                </label>
              )}

              {testMode === 'batch' ? (
                isBatchRunning ? (
                  <button
                    type="button"
                    onClick={handleStopBatch}
                    className="px-5 py-2.5 rounded-xl bg-rose-900/80 hover:bg-rose-800 border border-rose-700 text-white font-medium text-xs flex items-center gap-2 transition-all cursor-pointer"
                  >
                    <Square className="w-4 h-4 fill-white" />
                    终止批量测试
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleStartBatch}
                    className="px-6 py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-black font-bold text-xs flex items-center gap-2 transition-all shadow-lg shadow-amber-500/20 active:scale-95 cursor-pointer"
                  >
                    <Play className="w-4 h-4 fill-black" />
                    开始批量测试 ({selectedModels.length} 个模型)
                  </button>
                )
              ) : (
                <>
                <select
                  value={singleTargetModel}
                  disabled={singleRunning || modelList.length === 0}
                  onChange={(e) => setSingleTargetModel(e.target.value)}
                  title={isFetchingModels ? '正在从中转拉取模型...' : '模型来自当前中转地址的模型列表 (GET /v1/models)'}
                  className="max-w-[16rem] bg-slate-950 border border-slate-800 focus:border-cyan-500 rounded-lg px-2 py-2 text-xs text-slate-200 font-mono disabled:opacity-50 cursor-pointer"
                >
                  {modelList.length === 0 && <option value="">（无可用模型）</option>}
                  {modelList.map((m) => (
                    <option key={m} value={m}>{m}</option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => {
                  resetIfSourceChanged();
                  executeModelTest(singleTargetModel);
                }}
                  disabled={singleRunning || !singleTargetModel}
                  className="px-6 py-2.5 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-black font-bold text-xs flex items-center gap-2 transition-all shadow-lg shadow-cyan-500/20 active:scale-95 cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw className={`w-4 h-4 ${singleRunning ? 'animate-spin' : ''}`} />
                  {singleRunning ? '测试中...' : `测试 ${singleTargetModel}`}
                </button>
                </>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {/* Base URL */}
            <div className="space-y-2">
              <label className="block text-xs font-medium text-slate-300 uppercase tracking-wider flex items-center justify-between">
                <span>API Base URL (中转地址)</span>
                <span className="text-[11px] text-slate-500 lowercase">https://...</span>
              </label>
              <input
                type="text"
                value={baseUrl}
                onChange={(e) => setBaseUrl(e.target.value)}
                placeholder="https://your-relay.example.com"
                className="w-full bg-th-card-alt border border-slate-700/80 focus:border-amber-500 focus:ring-1 focus:ring-amber-500 rounded-xl px-4 py-2.5 text-sm text-slate-100 placeholder-slate-600 font-mono transition-colors"
              />
            </div>

            {/* API Key */}
            <div className="space-y-2">
              <label className="block text-xs font-medium text-slate-300 uppercase tracking-wider flex items-center justify-between">
                <span>API Key (密钥)</span>
                <button
                  type="button"
                  onClick={() => setShowKey(!showKey)}
                  className="text-amber-400 hover:text-amber-300 text-xs flex items-center gap-1 cursor-pointer"
                >
                  {showKey ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  <span>{showKey ? '隐藏' : '显示'}</span>
                </button>
              </label>
              <input
                type={showKey ? 'text' : 'password'}
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
                placeholder="sk-..."
                className="w-full bg-th-card-alt border border-slate-700/80 focus:border-amber-500 focus:ring-1 focus:ring-amber-500 rounded-xl px-4 py-2.5 text-sm text-slate-100 placeholder-slate-600 font-mono transition-colors"
              />
            </div>
          </div>

          {/* 快速预设中转站按钮 */}
          <div className="p-4 rounded-xl bg-slate-800/40 border border-slate-700/60 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-300 uppercase tracking-wider">
                🚀 快速预设中转站
              </span>
              <span className="text-[11px] text-slate-500">一键切换中转节点配置</span>
            </div>
            {(['claude', 'gemini', 'gpt'] as const).map((fam) => (
              <div key={fam} className="flex flex-wrap items-center gap-2">
                <span className="text-[11px] text-slate-500 w-14 shrink-0">{fam === 'claude' ? 'Claude' : fam === 'gemini' ? 'Gemini' : 'GPT'}</span>
                {RELAY_PRESETS.filter((p) => (p.family ?? 'claude') === fam).map((preset) => (
                  <button
                    key={preset.name}
                    type="button"
                    onClick={() => handleSelectPreset(preset)}
                    className={`px-3 py-1.5 rounded-lg border text-xs font-medium transition-all cursor-pointer ${
                      target && preset.source === target
                        ? 'bg-amber-500/15 border-amber-500 text-amber-400'
                        : 'bg-slate-900/80 hover:bg-slate-800 border-slate-700 hover:border-amber-500/50 text-slate-300 hover:text-amber-400'
                    }`}
                    title={preset.description}
                  >
                    <span>
                      {preset.category === 'performance' ? '⚡' : preset.category === 'official-api' || preset.category === 'aws-bedrock' ? '🔐' : '🔄'} {preset.name}
                    </span>
                  </button>
                ))}
              </div>
            ))}
            {relayMessage && (
              <div className={`px-3 py-2 rounded-lg text-xs font-mono ${relayMessage.includes('✅') ? 'bg-emerald-950/50 text-emerald-300' : 'bg-amber-950/50 text-amber-300'}`}>
                {relayMessage}
              </div>
            )}
          </div>
          <div className="p-3.5 rounded-xl bg-slate-900/70 border border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={handleFetchRemoteModels}
                disabled={isFetchingModels}
                className="px-4 py-2 rounded-lg bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-black font-semibold flex items-center gap-2 transition-all cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isFetchingModels ? 'animate-spin' : ''}`} />
                <span>{isFetchingModels ? '正在连接中转探测模型...' : `从当前中转地址拉取支持的模型 (GET ${
                  family === 'gemini' ? '/v1beta/models' :
                  family === 'gpt' ? (isAzureOpenAIHost(baseUrl) ? '/openai/v1/models' : '/v1/models') :
                  '/v1/models'
                })`}</span>
              </button>

              <label className="flex items-center gap-1.5 text-slate-300 select-none cursor-pointer">
                <input
                  type="checkbox"
                  checked={filterClaudeOnly}
                  onChange={(e) => setFilterClaudeOnly(e.target.checked)}
                  className="rounded border-slate-700 text-amber-500 focus:ring-amber-500"
                />
                <span>仅筛选 {family === 'gemini' ? 'Gemini' : family === 'gpt' ? 'GPT' : 'Claude'} 相关模型</span>
              </label>
            </div>

            {fetchMessage && (
              <span className={`text-[11px] font-mono ${fetchMessage.includes('失败') ? 'text-rose-400' : 'text-emerald-400'}`}>
                {fetchMessage}
              </span>
            )}
          </div>

          {/* 纯净度得分分布直方图 (使用 Recharts) */}
          <ScoreDistributionChart
            perfMode={perfMode}
            batchResults={batchResults}
            selectedModels={selectedModels}
            onSelectModel={(m) => {
              setFocusedModel(m);
              const rep = batchResults[m]?.report;
              if (rep) {
                setActiveReport(rep);
                setCurrentTestResults(rep.results);
              } else {
                retestModel(m);
              }
            }}
          />

          {/* 模型管理卡片（完全还原用户图片中的 15 个模型标签面板） */}
          <div className="space-y-3 pt-2">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold text-slate-200 tracking-wider uppercase">
                  测试模型列表 ({modelList.length} 个模型，已选 {selectedModels.length} 个)
                </span>
                <span className="text-[11px] px-2 py-0.5 rounded-full bg-amber-950/60 text-amber-400 border border-amber-800/40">
                  用户自定义别名库
                </span>
              </div>

              <div className="flex items-center gap-2 text-xs">
                <button
                  type="button"
                  onClick={selectAll}
                  className="text-slate-400 hover:text-amber-400 transition-colors cursor-pointer"
                >
                  全选
                </button>
                <span className="text-slate-600">|</span>
                <button
                  type="button"
                  onClick={deselectAll}
                  className="text-slate-400 hover:text-amber-400 transition-colors cursor-pointer"
                >
                  全不选
                </button>
                <span className="text-slate-600">|</span>
                <button
                  type="button"
                  onClick={resetToPreset}
                  className="text-slate-400 hover:text-amber-400 transition-colors cursor-pointer"
                >
                  恢复图片15模型
                </button>
              </div>
            </div>

            {/* 模型药丸网格（2列布局，复刻截图中的 15 个模型，带有 ☀️ 图标和删除/选中开关） */}
            <div className="p-4 rounded-2xl bg-th-card-alt border border-slate-800 space-y-3">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2 max-h-72 overflow-y-auto pr-1">
                {modelList.map((m) => {
                  const isChecked = selectedModels.includes(m);
                  return (
                    <div
                      key={m}
                      onClick={() => toggleModelSelect(m)}
                      className={`flex items-center justify-between px-3 py-2 rounded-xl border text-xs font-mono transition-all cursor-pointer select-none ${
                        isChecked
                          ? 'bg-slate-900/90 border-amber-500/40 text-slate-100 shadow-sm'
                          : 'bg-slate-950/40 border-slate-800 text-slate-500 hover:border-slate-700'
                      }`}
                    >
                      <div className="flex items-center space-x-2.5 overflow-hidden">
                        {/* 复刻截图中的太阳花朵图标 */}
                        <span className="text-amber-500 text-sm leading-none shrink-0">🔆</span>
                        <span className={`truncate ${isChecked ? 'text-slate-100 font-medium' : 'text-slate-500'}`}>
                          {m}
                        </span>
                      </div>

                      <div className="flex items-center space-x-2 shrink-0">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            removeModel(m);
                          }}
                          className="text-slate-500 hover:text-rose-400 transition-colors p-0.5 rounded cursor-pointer"
                          title="移除该模型"
                        >
                          ✕
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* 底部信息栏（复刻截图中 '15 个模型' 以及快速添加输入框） */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-slate-800/80 text-xs text-slate-400">
                <div className="flex items-center space-x-2">
                  <span className="font-medium text-slate-300">{modelList.length} 个模型</span>
                  <span className="text-slate-600">·</span>
                  <span>勾选的模型将在批量测试时依次下发 16 项全网主流纯度探针</span>
                </div>

                <div className="flex items-center space-x-2">
                  <input
                    type="text"
                    value={newModelInput}
                    onChange={(e) => setNewModelInput(e.target.value)}
                    placeholder="输入其他模型标识，如 claude-3-7-sonnet..."
                    className="bg-slate-950 border border-slate-800 focus:border-amber-500 rounded-lg px-2.5 py-1 text-xs text-slate-200 placeholder-slate-600 font-mono"
                    onKeyDown={(e) => e.key === 'Enter' && handleAddModel()}
                  />
                  <button
                    type="button"
                    onClick={handleAddModel}
                    className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5 text-amber-400" />
                    <span>添加</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 实时速率监控与 429 防封禁自适应退避看板 */}
        <RateLimitMonitor
          data={rateMonitor}
          onDelayChange={(newDelay) =>
            setRateMonitor((prev) => ({ ...prev, currentDelayMs: newDelay }))
          }
        />

        {/* 批量测试进度指示条 */}
        {isBatchRunning && (
          <section className="p-5 rounded-2xl bg-th-card border border-amber-500/40 shadow-xl space-y-3 animate-pulse">
            <div className="flex items-center justify-between text-xs font-semibold">
              <span className="text-amber-400 flex items-center gap-2">
                <RefreshCw className="w-4 h-4 animate-spin" />
                {retryCountdownSec > 0
                  ? `部分模型超时已跳过，${retryCountdownSec} 秒后自动复测`
                  : `正在批量执行纯净度体检: [${batchProgress.current} / ${batchProgress.total}]`}
              </span>
              <span className="font-mono text-slate-300">
                当前模型: <span className="text-amber-300">{batchProgress.currentModel}</span>
              </span>
            </div>
            <div className="w-full bg-slate-900 rounded-full h-2.5 overflow-hidden">
              <div
                className="bg-gradient-to-r from-amber-500 to-orange-500 h-2.5 rounded-full transition-all duration-300"
                style={{
                  width: `${(batchProgress.current / Math.max(1, batchProgress.total)) * 100}%`,
                }}
              />
            </div>
          </section>
        )}

        {/* 批量结果对比矩阵表格 (Batch Matrix) */}
        {selectedModels.length > 0 && Object.keys(batchResults).length > 0 && (
          <section className="bg-gradient-to-b from-th-grad-from to-th-grad-to rounded-2xl border border-slate-800/90 shadow-2xl p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h3 className="text-lg font-semibold text-white flex items-center gap-2">
                  <ListOrdered className="w-5 h-5 text-amber-400" />
                  批量纯净度对比看板 (共 {selectedModels.length} 个模型)
                </h3>
                {cacheInfo && <p className="text-[11px] text-emerald-400 mt-0.5">{cacheInfo}</p>}
                <p className="text-xs text-slate-400 mt-0.5">
                  点击表格中的任一模型行，可在下方即时查看其 16 项细项测试（含 Signature 防篡改、Tool Use、Canary 注入审计与鹈鹕 SVG 渲染）
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleExport('html')}
                  disabled={isBatchRunning}
                  title="生成带报告编号与 SHA-256 校验的正式报告，可在浏览器中打印为 PDF"
                  className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-black text-xs font-semibold flex items-center gap-2 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  <FileCheck2 className="w-4 h-4" />
                  <span>出具测试报告 (HTML/PDF)</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleExport('brief')}
                  disabled={isBatchRunning}
                  title="只含平均延迟、提示词注入、首 Token、有效 TTFT、鹈鹕测试、Thinking、Signature 防伪与测试结论"
                  className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-medium flex items-center gap-2 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  <FileCheck2 className="w-4 h-4 text-amber-400" />
                  <span>简短版报告 (HTML/PDF)</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleExport('csv')}
                  disabled={isBatchRunning}
                  className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-medium flex items-center gap-2 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  <Download className="w-4 h-4 text-amber-400" />
                  <span>导出 Excel (CSV)</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleExport('json')}
                  disabled={isBatchRunning}
                  className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-medium flex items-center gap-2 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  <Download className="w-4 h-4 text-amber-400" />
                  <span>导出原始数据 (JSON)</span>
                </button>
                <button
                  type="button"
                  onClick={handleClearCache}
                  disabled={isBatchRunning}
                  title={cacheInfo ?? '测试结果会自动缓存在本浏览器，刷新页面不丢失'}
                  className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-medium flex items-center gap-2 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  <Trash2 className="w-4 h-4 text-rose-400" />
                  <span>清除缓存</span>
                </button>
                <button
                  type="button"
                  onClick={copyBatchMarkdown}
                  className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-medium flex items-center gap-2 transition-colors cursor-pointer"
                >
                  <Copy className="w-4 h-4 text-amber-400" />
                  <span>{copyStatus || '复制 Markdown'}</span>
                </button>
              </div>
            </div>

            <div className="overflow-x-auto rounded-xl border border-slate-800">
              <table className="w-full text-left text-xs text-slate-300">
                <thead className="bg-th-card-alt text-slate-400 text-[11px] font-medium border-b border-slate-800">
                  <tr className="[&>th]:whitespace-nowrap [&>th]:py-2.5 [&>th]:px-2 [&>th]:font-medium">
                    <th className="sticky left-0 z-10 bg-th-card-alt">模型标识</th>
                    <th>状态</th>
                    <th>{perfMode ? '性能评分' : '纯净度评分'}</th>
                    <th>Token 消耗</th>
                    <th>缓存率</th>
                    <th>平均延迟</th>
                    {!perfMode && <th>提示词注入</th>}
                    <th>首 Token</th>
                    <th>有效 TTFT</th>
                    {/* 性能模式只测核心指标，不跑这三项 */}
                    {!perfMode && (
                      <>
                        <th>鹈鹕测试</th>
                        <th>Thinking</th>
                        {/* 只有 Claude 的 thinking 块带可校验的 signature */}
                        {family === 'claude' && <th>Signature 防伪</th>}
                      </>
                    )}
                    <th>测试地 IP</th>
                    <th className="min-w-[260px]">测试结论</th>
                    <th className="text-right sticky right-0 z-10 bg-th-card-alt">操作</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80 font-mono">
                  {selectedModels.map((m) => {
                    const item = batchResults[m];
                    const isFocused = focusedModel === m;
                    const rep = item?.report;

                    const pelicanTest = rep?.results.find((t) => t.id === 'test-benchmark-pelican');
                    const thinkingCell = thinkingView(rep);
                    const sigCell = signatureView(rep);
                    const firstToken = firstTokenOf(rep);
                    const effectiveTtft = effectiveTtftOf(rep);

                    return (
                      <tr
                        key={m}
                        onClick={() => {
                          setFocusedModel(m);
                          if (rep) {
                            setActiveReport(rep);
                            setCurrentTestResults(rep.results);
                          } else {
                            retestModel(m);
                          }
                        }}
                        className={`hover:bg-slate-800/50 transition-colors cursor-pointer ${
                          isFocused ? 'bg-amber-950/20' : ''
                        }`}
                      >
                        <td className={`py-2.5 px-2 font-semibold text-slate-200 whitespace-nowrap sticky left-0 z-[1] ${isFocused ? 'bg-th-focus' : 'bg-th-hover'}`}>
                          <span className="text-amber-500 mr-1.5">🔆</span>
                          <span>{m}</span>
                        </td>

                        <td className="py-2.5 px-2 whitespace-nowrap">
                          {item?.status === 'running' ? (
                            <span className="text-amber-400 flex items-center gap-1">
                              <RefreshCw className="w-3 h-3 animate-spin" />
                              测试中
                            </span>
                          ) : item?.status === 'completed' ? (
                            <span className="text-emerald-400 flex items-center gap-1">
                              <CheckCircle2 className="w-3 h-3" />
                              完成
                            </span>
                          ) : item?.status === 'failed' ? (
                            <span className="text-rose-400 flex items-center gap-1">
                              <XCircle className="w-3 h-3" />
                              失败
                            </span>
                          ) : item?.status === 'timeout' ? (
                            <span className="text-orange-400 flex items-center gap-1" title={item.error}>
                              <Clock className="w-3 h-3" />
                              超时跳过
                            </span>
                          ) : (
                            <span className="text-slate-500">待执行</span>
                          )}
                        </td>

                        <td className="py-2.5 px-2 whitespace-nowrap">
                          {rep?.mode === 'perf' ? (
                            <span
                              className={`px-2 py-0.5 rounded text-[11px] font-bold ${perfScoreClass(rep.overallScore)}`}
                              title={rep.perf ? `首 Token ${rep.perf.firstTokenScore} 分 × 50% + 有效 TTFT ${rep.perf.effectiveScore} 分 × 50%` : undefined}
                            >
                              {rep.overallScore} 分
                            </span>
                          ) : rep ? (
                            rep.scoreSkipped ? (
                              <span className="px-2 py-0.5 rounded text-[11px] font-bold bg-slate-800 text-slate-400 border border-slate-700">
                                未评分
                              </span>
                            ) : (
                              <span
                                className={`px-2 py-0.5 rounded text-[11px] font-bold ${
                                  rep.overallScore >= 80
                                    ? 'bg-emerald-950 text-emerald-400 border border-emerald-800'
                                    : rep.overallScore >= 50
                                    ? 'bg-amber-950 text-amber-400 border border-amber-800'
                                    : 'bg-rose-950 text-rose-400 border border-rose-800'
                                }`}
                              >
                                {rep.overallScore} 分
                              </span>
                            )
                          ) : (
                            <span className="text-slate-600">-</span>
                          )}
                        </td>

                        <td className="py-2.5 px-2 whitespace-nowrap">
                          {rep?.tokenMetrics ? (
                            <div className="flex flex-col">
                              <span className="text-slate-200 font-semibold">
                                {rep.tokenMetrics.totalTokens.toLocaleString()} tok
                              </span>
                              <span className="text-[10px] text-slate-500">
                                入:{rep.tokenMetrics.inputTokens + rep.tokenMetrics.cacheCreationTokens + rep.tokenMetrics.cacheReadTokens} / 出:{rep.tokenMetrics.outputTokens}
                              </span>
                            </div>
                          ) : (
                            <span className="text-slate-600">-</span>
                          )}
                        </td>

                        <td className="py-2.5 px-2 whitespace-nowrap">
                          {rep?.tokenMetrics ? (
                            <span
                              className={`px-2 py-0.5 rounded text-[11px] font-semibold ${
                                rep.tokenMetrics.cacheRate >= 50
                                  ? 'bg-cyan-950/90 text-cyan-300 border border-cyan-800/70'
                                  : rep.tokenMetrics.cacheRate > 0
                                  ? 'bg-blue-950/80 text-blue-300 border border-blue-800/60'
                                  : 'bg-slate-900 text-slate-500 border border-slate-800'
                              }`}
                            >
                              {rep.tokenMetrics.cacheRate}%
                            </span>
                          ) : (
                            <span className="text-slate-600">-</span>
                          )}
                        </td>

                        <td className="py-2.5 px-2 whitespace-nowrap">
                          {rep ? `${rep.latencyAvgMs}ms` : <span className="text-slate-600">-</span>}
                        </td>

                        {!perfMode && (
                        <td className="py-2.5 px-2 whitespace-nowrap font-sans">
                          {rep?.injectionCheck ? (
                            <span className={INJECTION_VIEW[rep.injectionCheck.status].className} title={rep.injectionCheck.detail}>
                              {INJECTION_VIEW[rep.injectionCheck.status].label}
                            </span>
                          ) : (
                            <span className="text-slate-600">-</span>
                          )}
                        </td>
                        )}

                        <td className="py-2.5 px-2 whitespace-nowrap">
                          {firstToken != null ? (
                            <span title={rep?.perf ? perfTooltip(rep.perf.firstTokenSamples, '首 Token') : rep?.ttft ? ttftTooltip(rep.ttft) : undefined}>{firstToken}ms</span>
                          ) : (
                            <span className="text-slate-600" title={rep ? '没有成功的流式请求（快速判断未通过或中转不支持流式）' : undefined}>-</span>
                          )}
                        </td>

                        <td className="py-2.5 px-2 whitespace-nowrap">
                          {effectiveTtft != null ? (
                            <span className="text-sky-300" title={rep?.perf ? perfTooltip(rep.perf.effectiveSamples, '有效 TTFT') : rep?.ttft ? ttftTooltip(rep.ttft) : undefined}>{effectiveTtft}ms</span>
                          ) : (
                            <span className="text-slate-600">-</span>
                          )}
                        </td>

                        {!perfMode && (
                        <>
                        <td className="py-2.5 px-2 whitespace-nowrap">
                          {pelicanTest ? (
                            pelicanTest.score >= 90 ? (
                              <span className="text-emerald-400">✅ 卓越</span>
                            ) : pelicanTest.score >= 50 ? (
                              <span className="text-amber-400">⚠️ 基础</span>
                            ) : (
                              <span className="text-rose-400">❌ 缺失</span>
                            )
                          ) : (
                            <span className="text-slate-600">-</span>
                          )}
                        </td>

                        <td className="py-2.5 px-2 whitespace-nowrap">
                          <span className={CAPABILITY_TONE[thinkingCell.tone]} title={thinkingCell.title}>
                            {CAPABILITY_ICON[thinkingCell.tone]}{thinkingCell.text}
                          </span>
                        </td>

                        {family === 'claude' && (
                        <td className="py-2.5 px-2 whitespace-nowrap">
                          <span className={CAPABILITY_TONE[sigCell.tone]} title={sigCell.title}>
                            {CAPABILITY_ICON[sigCell.tone]}{sigCell.text}
                          </span>
                        </td>
                        )}
                        </>
                        )}

                        <td className="py-2.5 px-2 whitespace-nowrap font-mono text-[11px]">
                          {clientGeo ? (
                            <div className="flex flex-col gap-0.5">
                              <span className="text-slate-200">{clientGeo.ip}</span>
                              {clientGeo.city && (
                                <span className="text-slate-500 font-sans">
                                  {clientGeo.city}{clientGeo.country ? ` · ${clientGeo.country}` : ''}
                                </span>
                              )}
                            </div>
                          ) : (
                            <span className="text-slate-600">获取中…</span>
                          )}
                        </td>

                        <td className="py-2.5 px-2 min-w-[260px]">
                          {rep?.mode === 'perf' ? (
                            <div className="space-y-0.5 font-sans">
                              <span className={`inline-block text-[11px] font-bold ${rep.level === 'FAILED' ? 'text-orange-400' : rep.overallScore >= 70 ? 'text-emerald-400' : rep.overallScore >= 50 ? 'text-amber-400' : 'text-rose-400'}`}>
                                {rep.level === 'FAILED' ? '❌ 测试失败' : `⚡ ${rep.perf ? PERF_GRADE_LABELS[rep.perf.grade] : '-'}`}
                              </span>
                              <p className="text-[11px] text-slate-400 leading-snug" title={rep.summary}>
                                {rep.summary}
                              </p>
                            </div>
                          ) : rep ? (
                            <div className="space-y-0.5 font-sans">
                              <span
                                className={`inline-block text-[11px] font-bold ${
                                  rep.level === 'OFFICIAL_ANTHROPIC_API'
                                    ? 'text-cyan-400'
                                    : rep.level === 'AWS_BEDROCK'
                                    ? 'text-emerald-400'
                                    : rep.level === 'PERSONAL_SUBSCRIPTION'
                                    ? 'text-blue-400'
                                    : rep.level === 'GEMINI_VERTEX'
                                    ? 'text-emerald-400'
                                    : rep.level === 'GEMINI_AISTUDIO'
                                    ? 'text-cyan-400'
                                    : rep.level === 'GEMINI_PERSONAL'
                                    ? 'text-blue-400'
                                    : rep.level === 'GENUINE_GEMINI'
                                    ? 'text-teal-400'
                                    : rep.level === 'AZURE_OPENAI'
                                    ? 'text-emerald-400'
                                    : rep.level === 'OPENAI_OFFICIAL'
                                    ? 'text-cyan-400'
                                    : rep.level === 'CHATGPT_PERSONAL'
                                    ? 'text-blue-400'
                                    : rep.level === 'GENUINE_GPT'
                                    ? 'text-teal-400'
                                    : rep.level === 'SOURCE_MISMATCH'
                                    ? 'text-rose-400'
                                    : rep.level === 'SOURCE_UNCONFIRMED'
                                    ? 'text-slate-300'
                                    : rep.level === 'GENUINE_CLAUDE'
                                    ? 'text-teal-400'
                                    : rep.level === 'SUSPECTED_DILUTED'
                                    ? 'text-amber-400'
                                    : rep.level === 'FAILED'
                                    ? 'text-orange-400'
                                    : 'text-rose-400'
                                }`}
                              >
                                {rep.level === 'OFFICIAL_ANTHROPIC_API'
                                  ? '☑️ 正品 Claude 官網'
                                  : rep.level === 'AWS_BEDROCK'
                                  ? '✅ 正品 AWS Bedrock'
                                  : rep.level === 'PERSONAL_SUBSCRIPTION'
                                  ? '💎 ccmax 个人订阅'
                                  : rep.level === 'GEMINI_VERTEX'
                                  ? '✅ 正品 Vertex AI Gemini'
                                  : rep.level === 'GEMINI_AISTUDIO'
                                  ? '☑️ 正品 AI Studio Gemini'
                                  : rep.level === 'GEMINI_PERSONAL'
                                  ? '💎 Gemini 个人订阅'
                                  : rep.level === 'GENUINE_GEMINI'
                                  ? '✅ 正品 Gemini（渠道未验证）'
                                  : rep.level === 'AZURE_OPENAI'
                                  ? '✅ 正品 Azure OpenAI'
                                  : rep.level === 'OPENAI_OFFICIAL'
                                  ? '☑️ 正品 OpenAI 官方 Key'
                                  : rep.level === 'CHATGPT_PERSONAL'
                                  ? '💎 ChatGPT 个人订阅'
                                  : rep.level === 'GENUINE_GPT'
                                  ? '✅ 正品 GPT（渠道未验证）'
                                  : rep.level === 'SOURCE_MISMATCH'
                                  ? '❌ 来源不符'
                                  : rep.level === 'SOURCE_UNCONFIRMED'
                                  ? '❓ 来源无法确认'
                                  : rep.level === 'GENUINE_CLAUDE'
                                  ? '✅ 正品 Claude（渠道未验证）'
                                  : rep.level === 'SUSPECTED_DILUTED'
                                  ? '⚠️ 疑似降智/掺水'
                                  : rep.level === 'FAILED'
                                  ? '❌ 测试失败'
                                  : '❌ 虚假套壳/异常'}
                              </span>
                              <p className="text-[11px] text-slate-400 leading-snug" title={rep.summary}>
                                {rep.summary}
                              </p>
                            </div>
                          ) : (
                            <span className="text-slate-600">-</span>
                          )}
                        </td>

                        <td className={`py-2.5 px-2 text-right whitespace-nowrap sticky right-0 z-[1] ${isFocused ? 'bg-th-focus' : 'bg-th-hover'}`}>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              retestModel(m);
                            }}
                            disabled={singleRunning || isBatchRunning}
                            className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-[11px] transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                          >
                            {item?.status === 'running' ? '测试中…' : '单独重测'}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* 批量测试完成后的汇总测试结论卡片 */}
            {(() => {
              const completedItems = selectedModels
                .map((m) => batchResults[m])
                .filter((item) => item && (item.status === 'completed' || item.status === 'failed') && item.report);
              if (completedItems.length === 0) return null;

              const genuineCount = completedItems.filter(
                (i) => GENUINE_LEVELS.has(i.report!.level)
              ).length;
              const dilutedCount = completedItems.filter(
                (i) => i.report!.level === 'SUSPECTED_DILUTED'
              ).length;
              const fakeCount = completedItems.filter(
                (i) => i.report!.level === 'FAKE_REVERSE' || i.report!.level === 'FAILED'
              ).length;
              // 来源不符只说明渠道与声称不一致，模型本身可能是正品，单独计数，不混进「伪造」
              const mismatchCount = completedItems.filter((i) => i.report!.level === 'SOURCE_MISMATCH').length;
              const batchFamilies = new Set(completedItems.map((i) => i.report!.family ?? 'claude'));
              const batchFamily: 'claude' | 'gemini' | 'mixed' = batchFamilies.size > 1 ? 'mixed' : batchFamilies.has('gemini') ? 'gemini' : 'claude';
              const genuineAllText =
                batchFamily === 'gemini'
                  ? ' 该 API Key 整体纯净度很高，已测模型均为正品 Gemini，可放心用于 Gemini CLI 与生产研发。'
                  : batchFamily === 'mixed'
                  ? ' 该 API Key 整体纯净度很高，已测模型均为正品（Claude / Gemini），可放心用于生产研发。'
                  : ' 该 API Key 整体纯净度很高，已测模型均为正品 Claude，可放心用于 Claude Code 与生产研发。';
              const fakeWarnText =
                batchFamily === 'gemini'
                  ? ' 警告：当前所测模型普遍未通过 Gemini 原生协议与模型规则校验，强烈建议更换中转服务商。'
                  : ' 警告：当前所测模型普遍未通过原生协议与加密签名防伪校验，强烈建议更换中转服务商。';
              const totalBatchTokens = completedItems.reduce(
                (acc, i) => acc + (i.report!.tokenMetrics?.totalTokens || 0),
                0
              );
              const avgBatchCacheRate =
                Math.round(
                  (completedItems.reduce((acc, i) => acc + (i.report!.tokenMetrics?.cacheRate || 0), 0) /
                    completedItems.length) *
                    10
                ) / 10;
              const scoredItems = completedItems.filter((i) => !i.report!.scoreSkipped);
              const avgBatchScore: number | null = scoredItems.length
                ? Math.round(scoredItems.reduce((acc, i) => acc + i.report!.overallScore, 0) / scoredItems.length)
                : null;
              const bestModel = [...completedItems].filter((i) => !i.report?.scoreSkipped && i.report?.level !== 'FAILED').sort(
                (a, b) => (b.report?.overallScore || 0) - (a.report?.overallScore || 0)
              )[0];

              if (completedItems.every((i) => i.report!.mode === 'perf')) {
                const ok = completedItems.filter((i) => i.report!.level !== 'FAILED');
                const fast = ok.filter((i) => i.report!.overallScore >= 70).length;
                const failedN = completedItems.length - ok.length;
                const avgPerf = ok.length ? Math.round(ok.reduce((a, i) => a + i.report!.overallScore, 0) / ok.length) : null;
                const best = bestModel?.report;
                return (
                  <div className="mt-4 p-5 rounded-xl bg-gradient-to-r from-slate-900/95 via-th-card to-slate-900/95 border border-indigo-500/40 space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-800 pb-3">
                      <div className="flex items-center gap-2">
                        <Zap className="w-5 h-5 text-indigo-300" />
                        <span className="text-sm font-bold text-white">{isBatchRunning ? '性能测试实时阶段结论' : '🎉 性能测试完成 · 汇总'}</span>
                        <span className="text-xs px-2 py-0.5 rounded-full bg-indigo-500/20 text-indigo-300 font-mono">
                          已测 {completedItems.length}/{selectedModels.length} 个模型
                        </span>
                      </div>
                      <div className="flex items-center gap-4 text-xs font-mono">
                        <span className="text-slate-300">总 Token 消耗: <strong className="text-amber-400">{totalBatchTokens.toLocaleString()} tok</strong></span>
                        <span className="text-slate-300">平均缓存率: <strong className="text-cyan-400">{avgBatchCacheRate}%</strong></span>
                        <span className="text-slate-300">平均性能评分: <strong className="text-emerald-400">{avgPerf === null ? '-' : `${avgPerf} 分`}</strong></span>
                      </div>
                    </div>
                    <p className="text-xs text-slate-200 leading-relaxed">
                      <strong className="text-indigo-300">【性能结论】</strong> 中转节点 <code className="text-amber-300 font-mono">{baseUrl}</code> 的 {completedItems.length} 个模型中，
                      <strong className="text-emerald-400">{fast} 个达到「快」以上（≥70 分）</strong>、
                      <strong className="text-amber-400">{ok.length - fast} 个一般或偏慢</strong>
                      {failedN > 0 && (
                        <>
                          、<strong className="text-rose-400">{failedN} 个测试失败</strong>
                        </>
                      )}
                      。
                      {best?.perf && (
                        <>
                          {' '}响应最快的是 <strong className="text-emerald-300 font-mono">{bestModel!.modelName}</strong>（{best.overallScore} 分，首 Token {best.perf.firstTokenMs ?? '-'}ms，有效 TTFT {best.perf.effectiveTtftMs ?? '-'}ms）。
                        </>
                      )}
                      {' '}评分只看首 Token 与有效 TTFT，越低分越高；本测试不验证来源与模型真伪。
                    </p>
                  </div>
                );
              }

              return (
                <div className="mt-4 p-5 rounded-xl bg-gradient-to-r from-slate-900/95 via-th-card to-slate-900/95 border border-amber-500/40 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-800 pb-3">
                    <div className="flex items-center gap-2">
                      <ShieldCheck className="w-5 h-5 text-amber-400" />
                      <span className="text-sm font-bold text-white">
                        {isBatchRunning ? '批量巡检实时阶段结论' : '🎉 批量测试完成 · 最终综合鉴定结论'}
                      </span>
                      <span className="text-xs px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 font-mono">
                        已测 {completedItems.length}/{selectedModels.length} 个模型
                      </span>
                    </div>
                    <div className="flex items-center gap-4 text-xs font-mono">
                      <span className="text-slate-300">
                        总 Token 消耗: <strong className="text-amber-400">{totalBatchTokens.toLocaleString()} tok</strong>
                      </span>
                      <span className="text-slate-300">
                        平均缓存率: <strong className="text-cyan-400">{avgBatchCacheRate}%</strong>
                      </span>
                      <span className="text-slate-300">
                        批次均分: <strong className="text-emerald-400">{avgBatchScore === null ? '-' : `${avgBatchScore} 分`}</strong>
                      </span>
                    </div>
                  </div>

                  <p className="text-xs text-slate-200 leading-relaxed">
                    <strong className="text-amber-400">【全局结论】</strong> 本次针对中转节点 <code className="text-amber-300 font-mono">{baseUrl}</code> 的 {completedItems.length} 个模型体检中：
                    共检出 <strong className="text-emerald-400">{genuineCount} 个正品高纯度通道</strong>、
                    <strong className="text-amber-400">{dilutedCount} 个疑似降智/掺水通道</strong>、
                    <strong className="text-rose-400">{fakeCount} 个伪造/异常不可用通道</strong>
                    {mismatchCount > 0 && (
                      <>
                        、<strong className="text-rose-300">{mismatchCount} 个来源与声称不符</strong>
                      </>
                    )}
                    。
                    {bestModel?.report && (
                      <>
                        {' '}当前表现最优模型为 <strong className="text-emerald-300 font-mono">{bestModel.modelName}</strong>（综合得分 {bestModel.report.overallScore} 分，缓存率 {bestModel.report.tokenMetrics?.cacheRate ?? 0}%）。
                      </>
                    )}
                    {genuineCount === completedItems.length
                      ? genuineAllText
                      : mismatchCount === completedItems.length
                      ? ' 该 Key 不是所声称的来源，请向供应商核实。'
                      : genuineCount > 0
                      ? ' 该中转站存在“真假混排或部分槽位降级”现象，建议在客户端只使用上表中判定为正品的模型。'
                      : fakeCount > 0
                      ? fakeWarnText
                      : mismatchCount > 0
                      ? ' 部分模型来源与声称不符，请向供应商核实。'
                      : ''}
                  </p>
                </div>
              );
            })()}
          </section>
        )}

        {/* 综合评估报告看板 (针对当前聚焦的模型展示) */}
        {activeReport && (
          <section className="bg-gradient-to-r from-th-card via-th-card-alt to-th-card rounded-2xl border border-amber-900/40 p-6 sm:p-8 shadow-2xl relative overflow-hidden">
            <div className="absolute top-0 right-0 w-96 h-96 bg-amber-500/10 rounded-full blur-3xl pointer-events-none" />

            <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-6 pb-6 border-b border-slate-800">
              <div className="space-y-2">
                <div className="flex items-center gap-3">
                  <span
                    className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wider ${
                      activeReport.level === 'OFFICIAL_ANTHROPIC_API'
                        ? 'bg-cyan-500/20 text-cyan-400 border border-cyan-500/30'
                        : activeReport.level === 'AWS_BEDROCK'
                        ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                        : activeReport.level === 'PERSONAL_SUBSCRIPTION' || activeReport.level === 'GEMINI_PERSONAL' || activeReport.level === 'CHATGPT_PERSONAL'
                        ? 'bg-blue-500/20 text-blue-400 border border-blue-500/30'
                        : activeReport.level === 'GEMINI_VERTEX' || activeReport.level === 'AZURE_OPENAI'
                        ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                        : activeReport.level === 'GEMINI_AISTUDIO' || activeReport.level === 'OPENAI_OFFICIAL'
                        ? 'bg-cyan-500/20 text-cyan-400 border border-cyan-500/30'
                        : activeReport.level === 'GENUINE_GEMINI' || activeReport.level === 'GENUINE_GPT'
                        ? 'bg-teal-500/20 text-teal-400 border border-teal-500/30'
                        : activeReport.level === 'SOURCE_MISMATCH'
                        ? 'bg-rose-500/20 text-rose-400 border border-rose-500/30'
                        : activeReport.level === 'SOURCE_UNCONFIRMED'
                        ? 'bg-slate-500/20 text-slate-300 border border-slate-500/30'
                        : activeReport.level === 'GENUINE_CLAUDE'
                        ? 'bg-teal-500/20 text-teal-400 border border-teal-500/30'
                        : activeReport.level === 'SUSPECTED_DILUTED'
                        ? 'bg-amber-500/20 text-amber-400 border border-amber-500/30'
                        : activeReport.level === 'FAILED'
                        ? 'bg-orange-500/20 text-orange-400 border border-orange-500/30'
                        : activeReport.level === 'PERFORMANCE'
                        ? 'bg-indigo-500/20 text-indigo-300 border border-indigo-500/30'
                        : 'bg-rose-500/20 text-rose-400 border border-rose-500/30'
                    }`}
                  >
                    {activeReport.level === 'PERFORMANCE' && <Zap className="w-3.5 h-3.5" />}
                    {activeReport.level === 'PERFORMANCE' && `⚡ 性能测试 · ${activeReport.perf ? PERF_GRADE_LABELS[activeReport.perf.grade] : '-'}`}
                    {activeReport.level === 'OFFICIAL_ANTHROPIC_API' && <ShieldCheck className="w-3.5 h-3.5" />}
                    {activeReport.level === 'AWS_BEDROCK' && <ShieldCheck className="w-3.5 h-3.5" />}
                    {activeReport.level === 'PERSONAL_SUBSCRIPTION' && <ShieldCheck className="w-3.5 h-3.5" />}
                    {activeReport.level === 'SUSPECTED_DILUTED' && <AlertTriangle className="w-3.5 h-3.5" />}
                    {activeReport.level === 'FAILED' && <AlertTriangle className="w-3.5 h-3.5" />}
                    {activeReport.level === 'FAKE_REVERSE' && <XCircle className="w-3.5 h-3.5" />}
                    {activeReport.level === 'OFFICIAL_ANTHROPIC_API' && '✓ 正品 Claude 官方 API'}
                    {activeReport.level === 'AWS_BEDROCK' && '✓ 官方正品 AWS Bedrock'}
                    {activeReport.level === 'PERSONAL_SUBSCRIPTION' && '💎 正品 Claude 个人订阅（ccmax）'}
                    {activeReport.level === 'SOURCE_MISMATCH' && <XCircle className="w-3.5 h-3.5" />}
                    {activeReport.level === 'SOURCE_MISMATCH' && `❌ 来源不符（声称 ${activeReport.claimedSource ? CLAIMED_SOURCE_LABELS[activeReport.claimedSource] : ''}）`}
                    {activeReport.level === 'SOURCE_UNCONFIRMED' && <AlertTriangle className="w-3.5 h-3.5" />}
                    {activeReport.level === 'SOURCE_UNCONFIRMED' && `❓ 无法确认为 ${activeReport.claimedSource ? CLAIMED_SOURCE_LABELS[activeReport.claimedSource] : ''}`}
                    {activeReport.level === 'GENUINE_CLAUDE' && <ShieldCheck className="w-3.5 h-3.5" />}
                    {activeReport.level === 'GENUINE_CLAUDE' && '✅ 正品 Claude（渠道未验证）'}
                    {(activeReport.level === 'GEMINI_VERTEX' || activeReport.level === 'GEMINI_AISTUDIO' || activeReport.level === 'GEMINI_PERSONAL' || activeReport.level === 'GENUINE_GEMINI') && <ShieldCheck className="w-3.5 h-3.5" />}
                    {activeReport.level === 'GEMINI_VERTEX' && '✓ 正品 Vertex AI Gemini'}
                    {activeReport.level === 'GEMINI_AISTUDIO' && '✓ 正品 Google AI Studio Gemini'}
                    {activeReport.level === 'GEMINI_PERSONAL' && '💎 正品 Gemini 个人订阅'}
                    {activeReport.level === 'GENUINE_GEMINI' && '✅ 正品 Gemini（渠道未验证）'}
                    {(activeReport.level === 'AZURE_OPENAI' || activeReport.level === 'OPENAI_OFFICIAL' || activeReport.level === 'CHATGPT_PERSONAL' || activeReport.level === 'GENUINE_GPT') && <ShieldCheck className="w-3.5 h-3.5" />}
                    {activeReport.level === 'AZURE_OPENAI' && '✓ 正品 Azure OpenAI'}
                    {activeReport.level === 'OPENAI_OFFICIAL' && '✓ 正品 OpenAI 官方 Key'}
                    {activeReport.level === 'CHATGPT_PERSONAL' && '💎 ChatGPT 个人订阅（号池）'}
                    {activeReport.level === 'GENUINE_GPT' && '✅ 正品 GPT（渠道未验证）'}
                    {activeReport.level === 'SUSPECTED_DILUTED' && '⚠️ 疑似降级 / 掺水降智'}
                    {activeReport.level === 'FAILED' && '⚠️ 测试执行失败'}
                    {activeReport.level === 'FAKE_REVERSE' && '❌ 虚假冒牌 / 网页版逆向'}
                  </span>
                  {activeReport.detectedGeneration && (
                    <span
                      className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wider ${
                        activeReport.detectedGeneration === 'new_gen_adaptive'
                          ? 'bg-cyan-500/20 text-cyan-400 border border-cyan-500/30'
                          : activeReport.detectedGeneration === 'old_gen_extended'
                          ? 'bg-violet-500/20 text-violet-400 border border-violet-500/30'
                          : 'bg-slate-500/20 text-slate-400 border border-slate-500/30'
                      }`}
                    >
                      {activeReport.detectedGeneration === 'new_gen_adaptive' && '✨ 新代 Adaptive'}
                      {activeReport.detectedGeneration === 'old_gen_extended' && '🔮 旧代 Extended'}
                      {activeReport.detectedGeneration === 'unknown' && '❓ 未知代数'}
                    </span>
                  )}
                  <span className="text-xs text-slate-400 font-mono">体检时间: {activeReport.testedAt}</span>
                </div>
                <h3 className="text-2xl font-bold text-white tracking-tight">{activeReport.summary}</h3>
                <button
                  type="button"
                  onClick={() => handleExport('html', true)}
                  disabled={singleRunning}
                  className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  <FileCheck2 className="w-3.5 h-3.5 text-amber-400" />
                  <span>导出该模型测试报告</span>
                </button>
                <p className="text-sm text-slate-300">
                  目标中转: <span className="font-mono text-amber-400">{baseUrl}</span> | 当前检视模型: <span className="font-mono text-slate-100 font-bold">{activeReport.testedModel}</span>
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3 sm:gap-4">
                <div className="text-center px-4 py-2 rounded-xl bg-slate-900/80 border border-slate-800">
                  {activeReport.scoreSkipped && activeReport.mode !== 'perf' ? (
                    <div className="text-xl sm:text-2xl font-extrabold text-slate-400 font-mono">未评分</div>
                  ) : (
                    <div className="text-2xl sm:text-3xl font-extrabold text-transparent bg-clip-text bg-gradient-to-r from-amber-400 to-orange-400 font-mono">
                      {activeReport.overallScore}
                    </div>
                  )}
                  <div className="text-[11px] text-slate-400 font-medium uppercase mt-0.5">
                    {activeReport.mode === 'perf' ? '性能评分（首 Token + 有效 TTFT）' : activeReport.scoreSkipped ? '来源不符 · 未测纯净度' : '综合纯度得分'}
                  </div>
                </div>

                {activeReport.mode !== 'perf' && (
                <div className="text-center px-4 py-2 rounded-xl bg-slate-900/80 border border-slate-800">
                  <div
                    className={`text-xl sm:text-2xl font-extrabold ${
                      activeReport.sourceVerdict?.verdict === 'match'
                        ? 'text-emerald-400'
                        : activeReport.sourceVerdict?.verdict === 'mismatch'
                        ? 'text-rose-400'
                        : 'text-slate-300'
                    }`}
                  >
                    {activeReport.sourceVerdict?.verdict === 'match'
                      ? '通过'
                      : activeReport.sourceVerdict?.verdict === 'mismatch'
                      ? '不符'
                      : activeReport.sourceVerdict
                      ? '无法确认'
                      : '未验真'}
                  </div>
                  <div className="text-[11px] text-slate-400 font-medium uppercase mt-0.5">
                    来源验真{activeReport.claimedSource ? ` · ${CLAIMED_SOURCE_LABELS[activeReport.claimedSource]}` : ''}
                  </div>
                </div>
                )}

                <div className="text-center px-4 py-2 rounded-xl bg-slate-900/80 border border-slate-800">
                  <div className="text-2xl sm:text-3xl font-extrabold text-purple-400 font-mono">
                    {activeReport.tokenMetrics?.totalTokens?.toLocaleString() || 0}
                  </div>
                  <div className="text-[11px] text-slate-400 font-medium uppercase mt-0.5">
                    总 Token 消耗 (入:{(activeReport.tokenMetrics?.inputTokens || 0) + (activeReport.tokenMetrics?.cacheCreationTokens || 0) + (activeReport.tokenMetrics?.cacheReadTokens || 0)}/出:{activeReport.tokenMetrics?.outputTokens || 0})
                  </div>
                </div>

                <div className="text-center px-4 py-2 rounded-xl bg-slate-900/80 border border-slate-800">
                  <div className="text-2xl sm:text-3xl font-extrabold text-cyan-400 font-mono">
                    {activeReport.tokenMetrics?.cacheRate ?? 0}%
                  </div>
                  <div className="text-[11px] text-slate-400 font-medium uppercase mt-0.5">实测缓存命中率</div>
                </div>

                <div className="text-center px-4 py-2 rounded-xl bg-slate-900/80 border border-slate-800">
                  <div className="text-2xl sm:text-3xl font-extrabold text-sky-400 font-mono">
                    {activeReport.latencyAvgMs}ms
                  </div>
                  <div className="text-[11px] text-slate-400 font-medium uppercase mt-0.5">平均端到端延迟</div>
                </div>

                {activeReport.injectionCheck && (
                  <div
                    className="text-center px-4 py-2 rounded-xl bg-slate-900/80 border border-slate-800"
                    title={activeReport.injectionCheck.detail}
                  >
                    <div className={`text-xl sm:text-2xl font-extrabold ${INJECTION_VIEW[activeReport.injectionCheck.status].className}`}>
                      {INJECTION_VIEW[activeReport.injectionCheck.status].label}
                    </div>
                    <div className="text-[11px] text-slate-400 font-medium uppercase mt-0.5">
                      提示词注入{activeReport.injectionCheck.inputTokens !== null ? ` · input ${activeReport.injectionCheck.inputTokens} tok` : ''}
                    </div>
                  </div>
                )}

                <div
                  className="text-center px-4 py-2 rounded-xl bg-slate-900/80 border border-slate-800"
                  title={activeReport.perf ? perfTooltip(activeReport.perf.firstTokenSamples, '首 Token') : activeReport.ttft ? ttftTooltip(activeReport.ttft) : undefined}
                >
                  <div className="text-2xl sm:text-3xl font-extrabold text-indigo-300 font-mono">
                    {firstTokenOf(activeReport) != null ? `${firstTokenOf(activeReport)}ms` : '-'}
                  </div>
                  <div className="text-[11px] text-slate-400 font-medium uppercase mt-0.5">
                    {activeReport.perf ? `首 Token 中位数 · ${activeReport.perf.firstTokenScore} 分` : '首 Token 时间'}
                  </div>
                </div>

                <div
                  className="text-center px-4 py-2 rounded-xl bg-slate-900/80 border border-slate-800"
                  title={activeReport.perf ? perfTooltip(activeReport.perf.effectiveSamples, '有效 TTFT') : activeReport.ttft ? ttftTooltip(activeReport.ttft) : undefined}
                >
                  <div className="text-2xl sm:text-3xl font-extrabold text-sky-300 font-mono">
                    {effectiveTtftOf(activeReport) != null ? `${effectiveTtftOf(activeReport)}ms` : '-'}
                  </div>
                  <div className="text-[11px] text-slate-400 font-medium uppercase mt-0.5">
                    {activeReport.perf
                      ? `有效 TTFT 中位数 · ${activeReport.perf.effectiveScore} 分`
                      : `有效 TTFT 均值${activeReport.ttft?.effectiveSamples ? ` · ${activeReport.ttft.effectiveSamples} 次` : ''}`}
                  </div>
                </div>
              </div>
            </div>

            {/* 测试完成深度鉴定结论与使用建议横幅 */}
            <div className="mt-5 p-4 rounded-xl bg-slate-950/80 border border-amber-500/30 space-y-2">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <div className="text-xs font-bold text-amber-400 flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4" />
                  <span>{activeReport.mode === 'perf' ? '测试完成 · 性能测试结论' : '测试完成 · 深度鉴定结论'} ({activeReport.testedModel})</span>
                </div>
                {activeReport.tokenMetrics && (
                  <div className="text-[11px] font-mono text-slate-400 flex items-center gap-3">
                    <span>普通输入: <strong className="text-slate-200">{activeReport.tokenMetrics.inputTokens}</strong></span>
                    <span>缓存创建: <strong className="text-cyan-300">{activeReport.tokenMetrics.cacheCreationTokens}</strong></span>
                    <span>缓存命中: <strong className="text-emerald-300">{activeReport.tokenMetrics.cacheReadTokens}</strong></span>
                    <span>输出: <strong className="text-amber-300">{activeReport.tokenMetrics.outputTokens}</strong></span>
                  </div>
                )}
              </div>
              <p className="text-xs text-slate-200 leading-relaxed whitespace-pre-line">{activeReport.detailedConclusion}</p>
              <div className="pt-1 text-xs font-medium text-cyan-300 border-t border-slate-800/80">
                <span className="text-slate-400">使用建议：</span>
                {activeReport.recommendation}
              </div>
            </div>

            {/* 快速判断：通过后才进行深度纯正度检查 */}
            {activeReport.quickCheck && (
              <div
                className={`mt-4 p-4 rounded-xl border space-y-2 ${
                  activeReport.quickCheck.status === 'pass'
                    ? 'bg-emerald-950/30 border-emerald-500/30'
                    : activeReport.quickCheck.status === 'fail'
                    ? 'bg-rose-950/30 border-rose-500/30'
                    : 'bg-slate-900/60 border-slate-700'
                }`}
              >
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <div className="text-sm font-bold text-slate-100">
                    第一步 · 快速判断
                    <span className="ml-2">
                      {activeReport.quickCheck.status === 'pass' ? '✅ 通过' : activeReport.quickCheck.status === 'fail' ? '❌ 未通过' : '❓ 未能证实'}
                    </span>
                  </div>
                  <span className="text-[11px] px-2 py-0.5 rounded-full bg-slate-800 text-slate-300 border border-slate-700">
                    {activeReport.quickCheck.deepSkipped ? '已跳过深度检查' : '已继续深度检查'}
                  </span>
                </div>
                <p className="text-xs text-slate-200 leading-relaxed">{activeReport.quickCheck.reason}</p>
                <ul className="text-xs text-slate-300 space-y-1">
                  {activeReport.quickCheck.indicators.map((ind) => (
                    <li key={ind.label}>
                      <span className="mr-1.5">{ind.status === 'pass' ? '✅' : ind.status === 'fail' ? '❌' : '❓'}</span>
                      <span className="font-medium text-slate-100">{ind.label}</span>
                      <span className="text-slate-400">：{ind.detail}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {/* 指标说明：总表每个指标的判定原因与实测情况 */}
            <div className="mt-4 p-4 rounded-xl border bg-slate-900/60 border-slate-700 space-y-2">
              <div className="text-sm font-bold text-slate-100">指标说明</div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs text-slate-300">
                  <thead className="text-[11px] text-slate-400 border-b border-slate-800">
                    <tr className="[&>th]:py-1.5 [&>th]:px-2 [&>th]:font-medium [&>th]:whitespace-nowrap">
                      <th>指标</th>
                      <th>结果</th>
                      <th>判定</th>
                      <th>原因 / 实测情况</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/80">
                    {explainIndicators(activeReport).map((n) => (
                      <tr key={n.label} className="[&>td]:py-1.5 [&>td]:px-2 align-top">
                        <td className="whitespace-nowrap font-medium text-slate-100">{n.label}</td>
                        <td className="whitespace-nowrap font-mono">{n.value}</td>
                        <td className={`whitespace-nowrap ${NOTE_VIEW[n.status]}`}>{NOTE_STATUS_TEXT[n.status]}</td>
                        <td className="leading-relaxed">{n.reason}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {activeReport.injectionCheck?.injectedContent ? (
                <div className="space-y-1">
                  <div className="text-[11px] font-semibold text-amber-400">中转注入的系统提示词（模型复述，可能不完整或被改写）</div>
                  <pre className="text-[11px] text-slate-300 whitespace-pre-wrap break-words p-2 rounded-lg bg-th-inset border border-slate-800 max-h-60 overflow-auto">
                    {activeReport.injectionCheck.injectedContent}
                  </pre>
                </div>
              ) : activeReport.injectionCheck?.contentFailure && activeReport.injectionCheck.status !== 'clean' ? (
                <div className="text-[11px] text-slate-400 leading-relaxed">
                  没有拿到注入内容：{activeReport.injectionCheck.contentFailure}
                </div>
              ) : null}
            </div>

            {/* 来源验真：声称来源与实测证据的比对 */}
            {activeReport.sourceVerdict && activeReport.claimedSource && (
              <div
                className={`mt-4 p-4 rounded-xl border space-y-3 ${
                  activeReport.sourceVerdict.verdict === 'match'
                    ? 'bg-emerald-950/30 border-emerald-500/30'
                    : activeReport.sourceVerdict.verdict === 'mismatch'
                    ? 'bg-rose-950/30 border-rose-500/30'
                    : 'bg-slate-900/60 border-slate-700'
                }`}
              >
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <div className="text-sm font-bold text-slate-100">
                    来源验真：这个 Key 是否为「{CLAIMED_SOURCE_LABELS[activeReport.claimedSource]}」
                    <span className="ml-2">
                      {activeReport.sourceVerdict.verdict === 'match'
                        ? '✅ 是'
                        : activeReport.sourceVerdict.verdict === 'mismatch'
                        ? '❌ 不是'
                        : '❓ 无法确认'}
                    </span>
                  </div>
                  <span className="text-[11px] px-2 py-0.5 rounded-full bg-slate-800 text-slate-300 border border-slate-700">
                    置信度：
                    {activeReport.sourceVerdict.confidence === 'high'
                      ? '高（有专属 ID 或响应头）'
                      : activeReport.sourceVerdict.confidence === 'medium'
                      ? '中（行为推断）'
                      : '低（证据不足）'}
                  </span>
                </div>
                <p className="text-xs text-slate-200 leading-relaxed">{activeReport.sourceVerdict.reason}</p>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div>
                    <div className="text-[11px] font-semibold text-emerald-400 mb-1">
                      支持的证据（{activeReport.sourceVerdict.supporting.length}）
                    </div>
                    <ul className="text-xs text-slate-300 space-y-1 list-disc pl-4">
                      {activeReport.sourceVerdict.supporting.length === 0 && <li className="text-slate-500">没有</li>}
                      {activeReport.sourceVerdict.supporting.map((t) => (
                        <li key={t}>{t}</li>
                      ))}
                    </ul>
                  </div>
                  <div>
                    <div className="text-[11px] font-semibold text-rose-400 mb-1">
                      矛盾的证据（{activeReport.sourceVerdict.contradicting.length}）
                    </div>
                    <ul className="text-xs text-slate-300 space-y-1 list-disc pl-4">
                      {activeReport.sourceVerdict.contradicting.length === 0 && <li className="text-slate-500">没有</li>}
                      {activeReport.sourceVerdict.contradicting.map((t) => (
                        <li key={t}>{t}</li>
                      ))}
                    </ul>
                  </div>
                </div>
                {activeReport.sourceVerdict.limitation && (
                  <p className="text-[11px] text-amber-300/90">局限：{activeReport.sourceVerdict.limitation}</p>
                )}
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-5">
              <div className="p-3.5 rounded-xl bg-slate-900/60 border border-slate-800/80 flex items-start gap-3">
                <Brain className="w-5 h-5 text-indigo-400 shrink-0 mt-0.5" />
                <div>
                  <div className="text-xs font-semibold text-slate-200">{probeCard(activeReport, 0).title}</div>
                  <div className="text-xs text-slate-400 mt-1">
                    {probeCard(activeReport, 0).verdict}
                  </div>
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-slate-900/60 border border-slate-800/80 flex items-start gap-3">
                <Layers className="w-5 h-5 text-cyan-400 shrink-0 mt-0.5" />
                <div>
                  <div className="text-xs font-semibold text-slate-200">{probeCard(activeReport, 1).title}</div>
                  <div className="text-xs text-slate-400 mt-1">
                    {probeCard(activeReport, 1).verdict}
                  </div>
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-slate-900/60 border border-slate-800/80 flex items-start gap-3">
                <Activity className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
                <div>
                  <div className="text-xs font-semibold text-slate-200">{probeCard(activeReport, 2).title}</div>
                  <div className="text-xs text-slate-400 mt-1">
                    {probeCard(activeReport, 2).verdict}
                  </div>
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-slate-900/60 border border-slate-800/80 flex items-start gap-3">
                <ShieldCheck className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
                <div>
                  <div className="text-xs font-semibold text-slate-200">{probeCard(activeReport, 3).title}</div>
                  <div className="text-xs text-slate-400 mt-1">
                    {probeCard(activeReport, 3).verdict}
                  </div>
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-slate-900/60 border border-slate-800/80 flex items-start gap-3">
                <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
                <div>
                  <div className="text-xs font-semibold text-slate-200">{probeCard(activeReport, 4).title}</div>
                  <div className="text-xs text-slate-400 mt-1">
                    {probeCard(activeReport, 4).verdict}
                  </div>
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-slate-900/60 border border-slate-800/80 flex items-start gap-3">
                <AlertTriangle className="w-5 h-5 text-orange-400 shrink-0 mt-0.5" />
                <div>
                  <div className="text-xs font-semibold text-slate-200">{probeCard(activeReport, 5).title}</div>
                  <div className="text-xs text-slate-400 mt-1">
                    {probeCard(activeReport, 5).verdict}
                  </div>
                </div>
              </div>
            </div>
          </section>
        )}

        {/* 细项测试列表与展开渲染 */}
        <section className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <h3 className="text-lg font-semibold text-white flex items-center gap-2">
              <FileCheck2 className="w-5 h-5 text-amber-400" />
              当前模型探针明细: <span className="font-mono text-amber-300">{focusedModel}</span> ({currentTestResults.length} 项)
            </h3>

            <div className="flex items-center bg-slate-900 border border-slate-800 rounded-xl p-1 text-xs">
              <button
                type="button"
                onClick={() => setActiveTab('all')}
                className={`px-3 py-1.5 rounded-lg transition-colors cursor-pointer ${
                  activeTab === 'all' ? 'bg-amber-500 text-black font-semibold' : 'text-slate-400 hover:text-white'
                }`}
              >
                全部测试
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('thinking')}
                className={`px-3 py-1.5 rounded-lg transition-colors cursor-pointer ${
                  activeTab === 'thinking' ? 'bg-amber-500 text-black font-semibold' : 'text-slate-400 hover:text-white'
                }`}
              >
                思考链 & 缓存
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('benchmark')}
                className={`px-3 py-1.5 rounded-lg transition-colors cursor-pointer ${
                  activeTab === 'benchmark' ? 'bg-amber-500 text-black font-semibold' : 'text-slate-400 hover:text-white'
                }`}
              >
                认知与鹈鹕
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('protocol')}
                className={`px-3 py-1.5 rounded-lg transition-colors cursor-pointer ${
                  activeTab === 'protocol' ? 'bg-amber-500 text-black font-semibold' : 'text-slate-400 hover:text-white'
                }`}
              >
                协议与延迟
              </button>
            </div>
          </div>

          <div className="space-y-3">
            {filteredResults.map((test) => {
              const isExpanded = expandedTestId === test.id;
              const isRunningCurrent = singleRunning && singleRunningTestId === test.id;

              return (
                <div
                  key={test.id}
                  className={`rounded-xl border transition-all duration-200 overflow-hidden ${
                    test.status === 'success'
                      ? 'bg-th-card border-emerald-900/30 hover:border-emerald-700/50'
                      : test.status === 'warning'
                      ? 'bg-th-focus border-amber-900/30 hover:border-amber-700/50'
                      : test.status === 'fail'
                      ? 'bg-th-hover border-rose-900/30 hover:border-rose-700/50'
                      : 'bg-th-hover border-slate-800'
                  }`}
                >
                  <div
                    onClick={() => setExpandedTestId(isExpanded ? null : test.id)}
                    className="p-4 sm:p-5 flex items-center justify-between cursor-pointer select-none"
                  >
                    <div className="flex items-center gap-3.5">
                      <div className="shrink-0">
                        {test.status === 'running' || isRunningCurrent ? (
                          <RefreshCw className="w-5 h-5 text-amber-400 animate-spin" />
                        ) : test.status === 'success' ? (
                          <CheckCircle2 className="w-5 h-5 text-emerald-400" />
                        ) : test.status === 'warning' ? (
                          <AlertTriangle className="w-5 h-5 text-amber-400" />
                        ) : (
                          <XCircle className="w-5 h-5 text-rose-400" />
                        )}
                      </div>

                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold text-sm text-slate-100">{test.name}</span>
                          <span className="text-[11px] px-2 py-0.5 rounded-full bg-slate-800/80 text-slate-400 font-mono">
                            {test.category}
                          </span>
                          {test.tokenMetrics && test.tokenMetrics.totalTokens > 0 && (
                            <span className="text-[11px] px-2 py-0.5 rounded-md bg-purple-950/70 text-purple-300 border border-purple-800/50 font-mono">
                              Token消耗: {test.tokenMetrics.totalTokens} (入:{test.tokenMetrics.inputTokens + test.tokenMetrics.cacheCreationTokens + test.tokenMetrics.cacheReadTokens} / 出:{test.tokenMetrics.outputTokens})
                            </span>
                          )}
                          {test.tokenMetrics && (
                            <span
                              className={`text-[11px] px-2 py-0.5 rounded-md font-mono ${
                                test.tokenMetrics.cacheRate > 0
                                  ? 'bg-cyan-950/80 text-cyan-300 border border-cyan-800/60'
                                  : 'bg-slate-900/90 text-slate-500 border border-slate-800'
                              }`}
                            >
                              缓存率: {test.tokenMetrics.cacheRate}%
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-400 line-clamp-1">{test.description}</p>
                        <div className="text-xs text-amber-300/90 font-medium flex items-center gap-1.5 pt-0.5">
                          <span className="text-slate-500 font-mono">[测试结论]</span>
                          <span>{test.verdict}</span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-4 shrink-0">
                      {test.elapsedMs !== undefined && (
                        <div className="hidden sm:flex items-center gap-1 text-xs text-slate-400 font-mono">
                          <Clock className="w-3.5 h-3.5 text-slate-500" />
                          <span>{test.elapsedMs}ms</span>
                        </div>
                      )}

                      <div className="text-right">
                        <div
                          className={`text-sm font-bold font-mono ${
                            test.score >= 80
                              ? 'text-emerald-400'
                              : test.score >= 50
                              ? 'text-amber-400'
                              : 'text-rose-400'
                          }`}
                        >
                          {test.score} 分
                        </div>
                        <div className="text-[11px] text-slate-400 font-mono">
                          {test.status === 'success'
                            ? '✅ 通过'
                            : test.status === 'warning'
                            ? '⚠️ 警告'
                            : test.status === 'fail'
                            ? '❌ 异常'
                            : '⏳ 待测'}
                        </div>
                      </div>

                      <div className="text-slate-500 hover:text-slate-300">
                        {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                      </div>
                    </div>
                  </div>

                  {/* 展开的详情日志与 Raw 报文 */}
                  {isExpanded && (
                    <div className="px-5 pb-5 pt-1 border-t border-slate-800/60 bg-th-overlay space-y-3">
                      {test.tokenMetrics && (
                        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 p-3 rounded-lg bg-slate-950/90 border border-slate-800 text-xs font-mono">
                          <div>
                            <span className="text-slate-500 block text-[10px]">总 Token 消耗</span>
                            <span className="text-purple-300 font-bold">{test.tokenMetrics.totalTokens} tok</span>
                          </div>
                          <div>
                            <span className="text-slate-500 block text-[10px]">未缓存输入 / 输出</span>
                            <span className="text-slate-200">{test.tokenMetrics.inputTokens} / {test.tokenMetrics.outputTokens}</span>
                          </div>
                          <div>
                            <span className="text-slate-500 block text-[10px]">缓存新建 (Create)</span>
                            <span className="text-cyan-300">{test.tokenMetrics.cacheCreationTokens} tok</span>
                          </div>
                          <div>
                            <span className="text-slate-500 block text-[10px]">缓存命中 (Read)</span>
                            <span className="text-emerald-300">{test.tokenMetrics.cacheReadTokens} tok</span>
                          </div>
                          <div>
                            <span className="text-slate-500 block text-[10px]">实测缓存率</span>
                            <span className="text-amber-300 font-bold">{test.tokenMetrics.cacheRate}%</span>
                          </div>
                        </div>
                      )}
                      {test.extractedSvg && (
                        <div className="space-y-2 p-4 rounded-xl bg-slate-950/80 border border-amber-500/40">
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-semibold text-amber-400 flex items-center gap-1.5">
                              <Sparkles className="w-4 h-4" />
                              鹈鹕测试 (Pelican on a Bicycle) 矢量图渲染预览
                            </span>
                            <span className="text-[11px] text-slate-400 font-mono">
                              SVG 长度: {test.extractedSvg.length} 字符
                            </span>
                          </div>
                          <div
                            className="w-full flex items-center justify-center p-6 bg-th-inset rounded-lg border border-slate-800/80 overflow-hidden min-h-[260px] [&>svg]:max-h-[300px] [&>svg]:w-auto"
                            dangerouslySetInnerHTML={{ __html: test.extractedSvg }}
                          />
                        </div>
                      )}

                      {test.details && (
                        <div className="p-3 rounded-lg bg-slate-900/80 border border-slate-800 text-xs text-slate-300">
                          <span className="font-semibold text-amber-400">执行结果摘要: </span>
                          {test.details}
                        </div>
                      )}

                      {test.rawResponse && (
                        <div className="space-y-1">
                          <div className="text-[11px] font-mono text-slate-400 flex items-center gap-1.5">
                            <Terminal className="w-3.5 h-3.5 text-slate-500" />
                            <span>中转节点原始返回 (Raw JSON)</span>
                          </div>
                          <pre className="p-3 rounded-lg bg-th-inset border border-slate-800/80 text-[11px] text-emerald-400/90 font-mono overflow-x-auto max-h-64">
                            {JSON.stringify(test.rawResponse, null, 2)}
                          </pre>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
        </>
        )}
      </main>
    </div>
  );
}
