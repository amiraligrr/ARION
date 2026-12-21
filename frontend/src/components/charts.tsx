"use client";

import { Area, AreaChart, Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { formatDateShort, formatNumber, formatDecimal } from "@/lib/utils";
import { useI18n } from "@/i18n/I18nProvider";

interface SeriesConfig {
  key: string;
  label: string;
  color: string;
}

interface ChartTooltipProps {
  active?: boolean;
  payload?: Array<{ name?: string; value?: number | string; color?: string; dataKey?: string }>;
  label?: string | number;
  labelFormatter?: (label: string) => string;
  valueFormatter?: (value: number, key?: string) => string;
}

export function ChartTooltip({ active, payload, label, labelFormatter, valueFormatter }: ChartTooltipProps) {
  const { lang } = useI18n();
  if (!active || !payload || payload.length === 0) return null;
  const rawLabel = label !== undefined ? String(label) : "";
  return (
    <div className="rounded-xl border border-linestrong bg-panelsolid/95 px-3 py-2.5 text-xs shadow-2xl backdrop-blur-xl">
      <div className="mb-1.5 font-medium text-fg">{labelFormatter ? labelFormatter(rawLabel) : formatDateShort(rawLabel, lang)}</div>
      <div className="flex flex-col gap-1">
        {payload.map((entry, idx) => (
          <div key={`${entry.dataKey ?? entry.name ?? idx}`} className="flex items-center justify-between gap-5">
            <span className="flex items-center gap-1.5 text-muted">
              <span className="h-2 w-2 rounded-full" style={{ background: entry.color ?? "var(--accent)" }} />
              {entry.name}
            </span>
            <span className="tnum font-semibold text-fg">
              {typeof entry.value === "number" && valueFormatter ? valueFormatter(entry.value, entry.dataKey) : formatNumber(entry.value as number, lang)}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

interface ActivityChartProps<T extends Record<string, unknown>> {
  data: T[];
  series: SeriesConfig[];
  height?: number;
  valueFormatter?: (value: number, key?: string) => string;
  stacked?: boolean;
}

export function ActivityChart<T extends Record<string, unknown>>({ data, series, height = 270, valueFormatter }: ActivityChartProps<T>) {
  const { lang, dir } = useI18n();
  return (
    <div style={{ width: "100%", height }} dir="ltr">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 10, right: 8, left: dir === "rtl" ? 8 : -12, bottom: 0 }}>
          <defs>
            {series.map((s) => (
              <linearGradient key={s.key} id={`grad-${s.key}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={s.color} stopOpacity={0.42} />
                <stop offset="70%" stopColor={s.color} stopOpacity={0.08} />
                <stop offset="100%" stopColor={s.color} stopOpacity={0} />
              </linearGradient>
            ))}
          </defs>
          <CartesianGrid stroke="var(--grid-line)" strokeDasharray="4 6" vertical={false} />
          <XAxis
            dataKey="date"
            reversed={dir === "rtl"}
            tickFormatter={(v: string) => formatDateShort(v, lang)}
            tick={{ fill: "var(--faint)", fontSize: 11 }}
            axisLine={false}
            tickLine={false}
            tickMargin={10}
            minTickGap={22}
          />
          <YAxis
            orientation={dir === "rtl" ? "right" : "left"}
            tickFormatter={(v: number) => formatNumber(v, lang)}
            tick={{ fill: "var(--faint)", fontSize: 11 }}
            axisLine={false}
            tickLine={false}
            width={44}
            allowDecimals={false}
          />
          <Tooltip
            content={<ChartTooltip valueFormatter={valueFormatter} />}
            cursor={{ stroke: "var(--line-strong)", strokeDasharray: "4 4" }}
          />
          {series.map((s) => (
            <Area
              key={s.key}
              type="monotone"
              dataKey={s.key}
              name={s.label}
              stroke={s.color}
              strokeWidth={2.4}
              fill={`url(#grad-${s.key})`}
              activeDot={{ r: 4, strokeWidth: 2, stroke: "var(--panel-solid)", fill: s.color }}
              dot={false}
              stackId={undefined}
            />
          ))}
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

interface BreakdownChartProps {
  data: Array<{ label: string; value: number; color?: string }>;
  height?: number;
  color?: string;
}

export function BreakdownBarChart({ data, height = 260, color = "#8b5cf6" }: BreakdownChartProps) {
  const { lang, dir } = useI18n();
  return (
    <div style={{ width: "100%", height }} dir="ltr">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 8, left: dir === "rtl" ? 8 : -12, bottom: 0 }}>
          <CartesianGrid stroke="var(--grid-line)" strokeDasharray="4 6" vertical={false} />
          <XAxis
            dataKey="label"
            reversed={dir === "rtl"}
            tick={{ fill: "var(--faint)", fontSize: 11 }}
            axisLine={false}
            tickLine={false}
            tickMargin={8}
            interval={0}
            angle={data.length > 6 ? -25 : 0}
            height={data.length > 6 ? 62 : 34}
            textAnchor={data.length > 6 ? "end" : "middle"}
          />
          <YAxis
            orientation={dir === "rtl" ? "right" : "left"}
            tickFormatter={(v: number) => formatNumber(v, lang)}
            tick={{ fill: "var(--faint)", fontSize: 11 }}
            axisLine={false}
            tickLine={false}
            width={44}
            allowDecimals={false}
          />
          <Tooltip content={<ChartTooltip />} cursor={{ fill: "var(--hover)" }} />
          <Bar dataKey="value" name="Count" fill={color} radius={[6, 6, 0, 0]} maxBarSize={38} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

interface MiniChartProps {
  data: Array<Record<string, unknown>>;
  series: SeriesConfig[];
  height?: number;
}

export function MiniAreaChart({ data, series, height = 96 }: MiniChartProps) {
  const { lang, dir } = useI18n();
  return (
    <div style={{ width: "100%", height }} dir="ltr">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 4, right: 0, left: 0, bottom: 0 }}>
          <defs>
            {series.map((s) => (
              <linearGradient key={s.key} id={`mini-${s.key}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={s.color} stopOpacity={0.4} />
                <stop offset="100%" stopColor={s.color} stopOpacity={0} />
              </linearGradient>
            ))}
          </defs>
          <XAxis dataKey="date" hide reversed={dir === "rtl"} />
          <YAxis hide />
          <Tooltip content={<ChartTooltip valueFormatter={(v) => formatNumber(v, lang)} />} cursor={{ stroke: "var(--line-strong)" }} />
          {series.map((s) => (
            <Area key={s.key} type="monotone" dataKey={s.key} name={s.label} stroke={s.color} strokeWidth={2} fill={`url(#mini-${s.key})`} dot={false} />
          ))}
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

export function Sparkline({ values, color = "#a78bfa", height = 34 }: { values: number[]; color?: string; height?: number }) {
  if (values.length < 2) return <div className="h-[34px]" />;
  const max = Math.max(...values, 1);
  const min = Math.min(...values, 0);
  const range = max - min || 1;
  const w = 110;
  const h = height;
  const points = values.map((v, i) => {
    const x = (i / (values.length - 1)) * w;
    const y = h - 4 - ((v - min) / range) * (h - 8);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });
  const area = `M0,${h} L${points.join(" L")} L${w},${h} Z`;
  const id = `spark-${color.replace(/[^a-z0-9]/gi, "")}`;
  return (
    <svg viewBox={`0 0 ${w} ${h}`} width="100%" height={height} preserveAspectRatio="none" className="overflow-visible">
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity={0.32} />
          <stop offset="100%" stopColor={color} stopOpacity={0} />
        </linearGradient>
      </defs>
      <path d={area} fill={`url(#${id})`} />
      <polyline points={points.join(" ")} fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function ProgressBar({ value, max, color = "#8b5cf6" }: { value: number; max: number; color?: string }) {
  const pct = max > 0 ? Math.min(100, Math.max(0, (value / max) * 100)) : 0;
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/5">
      <div className="h-full rounded-full transition-all" style={{ width: `${pct}%`, background: `linear-gradient(90deg, ${color}, ${color}cc)` }} />
    </div>
  );
}

export function formatCtr(value: number, lang: string): string {
  return `${formatDecimal(value, lang, 2)}%`;
}
