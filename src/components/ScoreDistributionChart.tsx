import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  Cell
} from 'recharts';
import { AlertCircle, CheckCircle2, ShieldAlert, BarChart3 } from 'lucide-react';
import { BatchModelResult } from '../services/claudeTester';
import { useEffect, useState } from 'react';
import { useTheme } from '../contexts/ThemeContext';

interface ScoreDistributionChartProps {
  batchResults: Record<string, BatchModelResult>;
  selectedModels: string[];
  onSelectModel?: (modelName: string) => void;
  /** 性能测试模式：分数是性能评分（首 Token + 有效 TTFT），文案随之改变 */
  perfMode?: boolean;
}

interface BinData {
  range: string;
  shortRange: string;
  count: number;
  color: string;
  models: { name: string; score: number }[];
  description: string;
}

export default function ScoreDistributionChart({
  batchResults,
  selectedModels,
  onSelectModel,
  perfMode = false
}: ScoreDistributionChartProps) {
  const { theme } = useTheme();
  // SVG attributes can't resolve var(), so read the theme's chart colors after data-theme updates
  const [chartColors, setChartColors] = useState({ axis: '#64748b', grid: '#334155', cursor: 'rgba(255,255,255,0.04)' });
  useEffect(() => {
    const s = getComputedStyle(document.documentElement);
    setChartColors({
      axis: s.getPropertyValue('--chart-axis').trim() || '#64748b',
      grid: s.getPropertyValue('--chart-grid').trim() || '#334155',
      cursor: s.getPropertyValue('--chart-cursor').trim() || 'rgba(255,255,255,0.04)',
    });
  }, [theme]);
  const { axis: chartAxis, grid: chartGrid, cursor: chartCursor } = chartColors;
  // 提取已完成测试的模型得分
  const testedList = selectedModels
    .map((m) => {
      const item = batchResults[m];
      // 来源不符而跳过深度检查的模型没有纯净度分数，不放进直方图
      if (item && item.report && typeof item.report.overallScore === 'number' && !item.report.scoreSkipped) {
        return { name: m, score: item.report.overallScore };
      }
      return null;
    })
    .filter((v): v is { name: string; score: number } => v !== null);

  // 初始化 5 个得分直方图桶
  const bins: BinData[] = [
    {
      range: '0 - 20 分 (严重异常/冒牌)',
      shortRange: '0-20分',
      count: 0,
      color: '#f43f5e',
      models: [],
      description: '极大概率为非官方伪造或严重掺假模型',
    },
    {
      range: '21 - 40 分 (疑似降级/套壳)',
      shortRange: '21-40分',
      count: 0,
      color: '#fb923c',
      models: [],
      description: '多项常识陷阱或思考链失败，疑似被偷换降级',
    },
    {
      range: '41 - 60 分 (掺水/特性缺失)',
      shortRange: '41-60分',
      count: 0,
      color: '#fbbf24',
      models: [],
      description: '部分特性未开放，存在劣化特征',
    },
    {
      range: '61 - 80 分 (基础正品)',
      shortRange: '61-80分',
      count: 0,
      color: '#38bdf8',
      models: [],
      description: '具备正品主要能力，部分高级扩展被网关截断',
    },
    {
      range: '81 - 100 分 (满血正品 Bedrock)',
      shortRange: '81-100分',
      count: 0,
      color: '#34d399',
      models: [],
      description: '各项指标全通，支持思考链、缓存与高精度几何代码',
    },
  ];

  // 聚合各模型到对应直方图桶
  testedList.forEach((item) => {
    const s = item.score;
    if (s <= 20) {
      bins[0].count++;
      bins[0].models.push(item);
    } else if (s <= 40) {
      bins[1].count++;
      bins[1].models.push(item);
    } else if (s <= 60) {
      bins[2].count++;
      bins[2].models.push(item);
    } else if (s <= 80) {
      bins[3].count++;
      bins[3].models.push(item);
    } else {
      bins[4].count++;
      bins[4].models.push(item);
    }
  });

  const lowScoreCount = bins[0].count + bins[1].count + bins[2].count;
  const highScoreCount = bins[4].count;

  // 自定义 Tooltip
  const CustomTooltip = ({ active, payload }: any) => {
    if (active && payload && payload.length) {
      const data: BinData = payload[0].payload;
      return (
        <div className="p-3 bg-th-tooltip border border-slate-700/80 rounded-xl shadow-2xl text-xs max-w-xs space-y-2">
          <div className="flex items-center justify-between border-b border-slate-800 pb-1.5">
            <span className="font-bold text-slate-100">{data.range}</span>
            <span className="font-mono text-amber-400 font-bold px-1.5 py-0.5 rounded bg-slate-900 border border-slate-800">
              {data.count} 个模型
            </span>
          </div>
          <p className="text-[11px] text-slate-400">{data.description}</p>
          {data.models.length > 0 && (
            <div className="pt-1 space-y-1">
              <span className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold block">
                落入此区间的模型:
              </span>
              <div className="flex flex-wrap gap-1 max-h-32 overflow-y-auto pr-0.5">
                {data.models.map((m) => (
                  <span
                    key={m.name}
                    onClick={() => onSelectModel?.(m.name)}
                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-800/80 border border-slate-700 text-slate-200 text-[10px] font-mono cursor-pointer hover:border-amber-500"
                  >
                    <span>{m.name}</span>
                    <strong className="text-amber-400">({m.score}分)</strong>
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      );
    }
    return null;
  };

  return (
    <div className="p-5 rounded-2xl bg-gradient-to-b from-th-grad-from to-th-grad-to border border-slate-800 shadow-xl space-y-4">
      {/* 头部摘要 */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-800/80 pb-3.5">
        <div className="flex items-center space-x-2.5">
          <div className="p-2 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-400">
            <BarChart3 className="w-4 h-4" />
          </div>
          <div>
            <h4 className="text-sm font-bold text-slate-100 flex items-center gap-2">
              {perfMode ? '性能评分分布直方图' : '纯净度得分分布直方图'}
              <span className="text-[11px] font-normal text-slate-400 font-mono">
                (已测 {testedList.length} / {selectedModels.length} 模型)
              </span>
            </h4>
            <p className="text-xs text-slate-400">
              {perfMode ? '按性能评分统计各模型的首字延迟表现，分数越高响应越快' : '按分数梯度统计各模型质量分布，快速筛查中转站是否存在掺假与低分异常'}
            </p>
          </div>
        </div>

        {/* 状态徽标与低分预警 */}
        <div className="flex items-center gap-2 text-xs">
          {testedList.length > 0 && lowScoreCount > 0 ? (
            <div className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-rose-950/70 border border-rose-800/60 text-rose-300 font-medium animate-pulse">
              <ShieldAlert className="w-3.5 h-3.5 text-rose-400" />
              <span>{perfMode ? `发现 ${lowScoreCount} 个响应偏慢的模型 (≤60分)` : `发现 ${lowScoreCount} 个低分异常模型 (≤60分)`}</span>
            </div>
          ) : testedList.length > 0 ? (
            <div className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-950/70 border border-emerald-800/60 text-emerald-300 font-medium">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
              <span>{perfMode ? '响应速度表现良好 (全部高于 60 分)' : '纯净度表现优异 (高分率 100%)'}</span>
            </div>
          ) : (
            <div className="text-slate-500 text-xs flex items-center gap-1">
              <AlertCircle className="w-3.5 h-3.5" />
              <span>等待批量测试生成得分数据</span>
            </div>
          )}
        </div>
      </div>

      {/* 直方图渲染区域 */}
      <div className="w-full h-48 sm:h-56">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            data={bins}
            margin={{ top: 12, right: 12, left: -20, bottom: 0 }}
          >
            <XAxis
              dataKey="shortRange"
              stroke={chartAxis}
              fontSize={11}
              tickLine={false}
              axisLine={{ stroke: chartGrid }}
            />
            <YAxis
              allowDecimals={false}
              stroke={chartAxis}
              fontSize={11}
              tickLine={false}
              axisLine={{ stroke: chartGrid }}
            />
            <Tooltip
              content={<CustomTooltip />}
              cursor={{ fill: chartCursor }}
            />
            <Bar
              dataKey="count"
              radius={[6, 6, 0, 0]}
              animationDuration={800}
            >
              {bins.map((entry, index) => (
                <Cell key={`cell-${index}`} fill={entry.color} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>

      {/* 底部各区间说明小标签栏 */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 pt-2 border-t border-slate-800/60 text-[11px] font-mono">
        {bins.map((b) => (
          <div
            key={b.shortRange}
            className="flex items-center justify-between p-2 rounded-lg bg-slate-950/60 border border-slate-800"
          >
            <div className="flex items-center space-x-1.5 overflow-hidden">
              <span
                className="w-2 h-2 rounded-full shrink-0"
                style={{ backgroundColor: b.color }}
              />
              <span className="truncate text-slate-300">{b.shortRange}</span>
            </div>
            <strong className="text-slate-100 font-bold ml-1">{b.count}</strong>
          </div>
        ))}
      </div>
    </div>
  );
}
