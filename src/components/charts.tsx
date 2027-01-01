"use client";

import { useState } from "react";
import {
  PieChart,
  Pie,
  Cell,
  ResponsiveContainer,
  BarChart,
  Bar as ReBar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from "recharts";

export type DonutDatum = { name: string; value: number; machines?: string[] };

function DonutTip({
  active,
  payload,
  valueFormatter,
}: {
  active?: boolean;
  payload?: ReadonlyArray<{ payload?: DonutDatum }>;
  valueFormatter?: (value: number) => string;
}) {
  if (!active || !payload?.length) return null;
  const item = payload[0]?.payload;
  if (!item) return null;
  const machines = item.machines ?? [];
  return (
    <div className="rounded-lg border border-line bg-card px-3 py-2 shadow-[var(--shadow)]">
      <p className="font-sans text-xs font-bold text-ink">
        {item.name} · {valueFormatter ? valueFormatter(item.value) : item.value}
      </p>
      <p className="mt-1 max-w-[240px] font-mono text-[0.62rem] leading-relaxed text-mut [overflow-wrap:anywhere]">
        {machines.length
          ? machines.slice(0, 12).join(", ") + (machines.length > 12 ? ` +${machines.length - 12} more` : "")
          : "No machines"}
      </p>
    </div>
  );
}

export function Donut({
  data,
  colors,
  centerText,
  centerSubtext,
  valueFormatter,
}: {
  data: DonutDatum[];
  colors: string[];
  centerText?: string;
  centerSubtext?: string;
  valueFormatter?: (value: number) => string;
}) {
  // The live data changes every second. Sweep in once, then update in place.
  const [entering, setEntering] = useState(true);
  return (
    <div className="relative isolate h-[180px] min-w-[168px] flex-1">
      {(centerText || centerSubtext) && (
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          {centerText && <span className="font-display text-2xl font-bold leading-none">{centerText}</span>}
          {centerSubtext && <span className="mt-1 font-sans text-[0.65rem] font-bold uppercase text-mut">{centerSubtext}</span>}
        </div>
      )}
      <ResponsiveContainer width="100%" height="100%">
        <PieChart>
          <Pie
            data={data}
            cx="50%"
            cy="50%"
            innerRadius={60}
            outerRadius={80}
            paddingAngle={5}
            dataKey="value"
            isAnimationActive={entering ? "auto" : false}
            animationBegin={0}
            animationDuration={800}
            animationEasing="ease-out"
            onAnimationEnd={() => setEntering(false)}
          >
            {data.map((_, index) => (
              <Cell key={`cell-${index}`} fill={colors[index % colors.length]} stroke="none" />
            ))}
          </Pie>
          <Tooltip
            content={<DonutTip valueFormatter={valueFormatter} />}
            position={{ y: 0 }}
            wrapperStyle={{ zIndex: 10, top: "auto", bottom: "calc(50% + 1.75rem)", maxWidth: "100%" }}
          />
        </PieChart>
      </ResponsiveContainer>
    </div>
  );
}

export function SimpleBarChart({
  data,
  xAxisKey,
  bars,
  height = 300,
}: {
  data: Record<string, string | number>[];
  xAxisKey: string;
  bars: { key: string; color: string; name: string }[];
  height?: number;
}) {
  return (
    <div style={{ width: "100%", height }}>
      <div className="mb-2 flex flex-wrap items-center gap-4">
        {bars.map((b) => (
          <span key={b.key} className="inline-flex items-center gap-1.5 font-sans text-xs font-semibold text-mut">
            <i className="size-2.5 rounded-full" style={{ background: b.color }} aria-hidden />
            {b.name}
          </span>
        ))}
      </div>
      <ResponsiveContainer width="100%" height={height - 30}>
        <BarChart data={data} margin={{ top: 5, right: 10, left: 0, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--line)" />
          <XAxis
            dataKey={xAxisKey}
            axisLine={false}
            tickLine={false}
            tick={{ fontSize: 10, fill: "var(--mut)" }}
            dy={10}
          />
          <YAxis
            axisLine={false}
            tickLine={false}
            tick={{ fontSize: 10, fill: "var(--mut)" }}
          />
          <Tooltip
            cursor={{ fill: "var(--tint)" }}
            contentStyle={{
              borderRadius: "8px",
              border: "none",
              boxShadow: "0 4px 12px rgba(0,0,0,0.1)",
              backgroundColor: "var(--card)",
              color: "var(--ink)",
            }}
          />
          {bars.map((b) => (
            <ReBar
              key={b.key}
              dataKey={b.key}
              fill={b.color}
              name={b.name}
              radius={[4, 4, 0, 0]}
              barSize={24}
              isAnimationActive={false}
            />
          ))}
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
