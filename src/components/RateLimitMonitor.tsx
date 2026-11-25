import { ShieldAlert, Zap, Clock, AlertTriangle, CheckCircle2, RefreshCw, Sliders } from 'lucide-react';

export interface RateMonitorData {
  status: 'idle' | 'calling' | 'waiting' | 'rate_limited';
  currentDelayMs: number;
  successCalls: number;
  rateLimitCalls: number;
  errorCalls: number;
  countdownMs: number;
  activeModelName?: string;
  activeTestName?: string;
  lastBackoffReason?: string;
}

interface RateLimitMonitorProps {
  data: RateMonitorData;
  onDelayChange: (newDelay: number) => void;
}

export default function RateLimitMonitor({ data, onDelayChange }: RateLimitMonitorProps) {
  const isBackoff = data.status === 'rate_limited';
  const isCalling = data.status === 'calling';
  const isWaiting = data.status === 'waiting';

  const countdownSec = (data.countdownMs / 1000).toFixed(1);

  return (
    <div className={`p-4 rounded-2xl border transition-all duration-300 ${
      isBackoff
        ? 'bg-gradient-to-r from-rose-950/40 to-amber-950/30 border-rose-600/60 shadow-lg shadow-rose-950/30'
        : isCalling
        ? 'bg-[#0b1424] border-cyan-500/40 shadow-md'
        : 'bg-[#0a0f18] border-slate-800'
    }`}>
      {/* 429 限流警示横幅 */}
      {isBackoff && (
        <div className="mb-3 px-3.5 py-2.5 rounded-xl bg-rose-950/80 border border-rose-700/60 flex items-center justify-between text-xs text-rose-200 animate-pulse">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
            <span>
              <strong>触发中转站 429 (Too Many Requests) 频率限制！</strong>已自动延长请求延迟至{' '}
              <strong className="text-amber-300 font-mono">{(data.currentDelayMs / 1000).toFixed(1)}s</strong>，退避冷却中...
            </span>
          </div>
          <span className="font-mono text-xs px-2 py-0.5 rounded bg-rose-900 border border-rose-700 text-rose-100 font-bold shrink-0">
            {countdownSec}s
          </span>
        </div>
      )}

      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        {/* 左侧状态标识 */}
        <div className="flex items-center space-x-3.5">
          <div className={`relative flex items-center justify-center w-10 h-10 rounded-xl border ${
            isBackoff
              ? 'bg-rose-900/30 border-rose-500 text-rose-400'
              : isCalling
              ? 'bg-cyan-900/30 border-cyan-500 text-cyan-400'
              : isWaiting
              ? 'bg-amber-900/30 border-amber-500 text-amber-400'
              : 'bg-slate-900 border-slate-800 text-slate-500'
          }`}>
            {isCalling ? (
              <RefreshCw className="w-5 h-5 animate-spin text-cyan-400" />
            ) : isBackoff ? (
              <ShieldAlert className="w-5 h-5 text-rose-400 animate-bounce" />
            ) : isWaiting ? (
              <Clock className="w-5 h-5 text-amber-400" />
            ) : (
              <Zap className="w-5 h-5 text-slate-400" />
            )}
            {(isCalling || isBackoff) && (
              <span className={`absolute -top-1 -right-1 w-3 h-3 rounded-full animate-ping ${
                isBackoff ? 'bg-rose-500' : 'bg-cyan-400'
              }`} />
            )}
          </div>

          <div className="space-y-0.5">
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-200">
                实时速率与防封禁监控
              </span>
              <span className={`text-[11px] px-2 py-0.5 rounded-full font-mono font-medium ${
                isBackoff
                  ? 'bg-rose-950 text-rose-300 border border-rose-800'
                  : isCalling
                  ? 'bg-cyan-950 text-cyan-300 border border-cyan-800'
                  : isWaiting
                  ? 'bg-amber-950 text-amber-300 border border-amber-800'
                  : 'bg-slate-900 text-slate-400 border border-slate-800'
              }`}>
                {isBackoff
                  ? `退避冷却中 (${countdownSec}s)`
                  : isCalling
                  ? 'API 发送中'
                  : isWaiting
                  ? `模型冷却 (${countdownSec}s)`
                  : '就绪 / 空闲'}
              </span>
            </div>
            <p className="text-xs text-slate-400 line-clamp-1">
              {data.activeModelName ? (
                <>当前调度: <span className="font-mono text-slate-200 font-semibold">{data.activeModelName}</span></>
              ) : (
                '待机中，准备发起批量体检'
              )}
            </p>
          </div>
        </div>

        {/* 中间指标计数 */}
        <div className="flex items-center gap-3 text-xs font-mono">
          <div className="px-3 py-1.5 rounded-lg bg-[#070a0e] border border-slate-800 text-center">
            <div className="text-emerald-400 font-bold text-sm">{data.successCalls}</div>
            <div className="text-[10px] text-slate-500 uppercase">成功请求</div>
          </div>

          <div className="px-3 py-1.5 rounded-lg bg-[#070a0e] border border-slate-800 text-center">
            <div className={`font-bold text-sm ${data.rateLimitCalls > 0 ? 'text-rose-400' : 'text-slate-400'}`}>
              {data.rateLimitCalls}
            </div>
            <div className="text-[10px] text-slate-500 uppercase">429 限流拦截</div>
          </div>

          <div className="px-3 py-1.5 rounded-lg bg-[#070a0e] border border-slate-800 text-center">
            <div className="text-slate-300 font-bold text-sm">{data.errorCalls}</div>
            <div className="text-[10px] text-slate-500 uppercase">其他异常</div>
          </div>
        </div>

        {/* 右侧速率与延迟调节器 */}
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2 text-xs">
            <Sliders className="w-3.5 h-3.5 text-amber-400" />
            <span className="text-slate-400">调用间隔:</span>
            <span className="font-mono text-amber-300 font-bold">{data.currentDelayMs}ms</span>
          </div>

          <select
            value={data.currentDelayMs}
            onChange={(e) => onDelayChange(Number(e.target.value))}
            className="bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1 text-xs text-slate-200 font-mono focus:border-amber-500 cursor-pointer"
          >
            <option value={300}>300ms (极速)</option>
            <option value={600}>600ms (平衡)</option>
            <option value={1200}>1200ms (稳健)</option>
            <option value={2000}>2000ms (防限流)</option>
            <option value={4000}>4000ms (严格退避)</option>
            <option value={8000}>8000ms (极严格)</option>
          </select>
        </div>
      </div>
    </div>
  );
}
