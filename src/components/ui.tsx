"use client";

import {
  useState,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
} from "react";
import { AnimatePresence, motion } from "motion/react";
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
import { CATS, ICON_PATHS, TL, type CatKey, type MType } from "../data/ffp";
import type { MStatus } from "../lib/store";

export type Route = "dash" | "plan" | "disp" | "act" | "hist" | "reports" | "codes" | "operators" | "rates";

export const TYPE_COLORS: Record<string, string> = {
  "Haul truck": "#5b93f5",
  Excavator: "#d4ff24",
  Dozer: "#ffc000",
  Grader: "#8db4e2",
  Drill: "#b1a0c7",
  Aux: "#92d050",
  Other: "#a0a89a",
};

/* ---------------- primitives ---------------- */

export function Hazard({ className = "" }: { className?: string }) {
  void className;
  return null;
}

export function Panel({
  title,
  right,
  children,
  className = "",
  bodyClass = "p-4",
  headerClass = "px-5 py-4",
}: {
  title?: string;
  right?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClass?: string;
  headerClass?: string;
}) {
  return (
    <section
      className={`rounded-xl border border-line bg-card shadow-[var(--shadow)] overflow-hidden ${className}`}
    >
      {title && (
        <header className={`flex items-center justify-between gap-3 ${headerClass}`}>
          <div className="flex min-w-0 items-center gap-2.5">
            <h2 className="truncate font-display text-lg font-bold tracking-tight text-ink">
              {title}
            </h2>
          </div>
          {right}
        </header>
      )}
      <div className={bodyClass}>{children}</div>
    </section>
  );
}

type BtnProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "default" | "hi" | "ghost" | "danger" | "primary";
};

export function Btn({ variant = "default", className = "", ...p }: BtnProps) {
  const base =
    "inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg font-sans text-sm font-semibold transition-all duration-200 disabled:pointer-events-none disabled:opacity-40 active:scale-[0.98]";
  const v = {
    default: "bg-tint text-ink hover:bg-line border border-line",
    hi: "bg-orange text-white hover:brightness-110 shadow-sm",
    primary: "bg-orange text-white hover:brightness-110 shadow-sm",
    ghost: "text-mut hover:bg-tint",
    danger: "bg-dn/10 text-dn hover:bg-dn hover:text-white border border-dn/20",
  }[variant];
  return <button className={`${base} ${v} ${className}`} {...p} />;
}

export const inputCls =
  "w-full rounded-lg border border-line bg-tint px-4 py-2.5 font-sans text-sm text-ink outline-none transition-all placeholder:text-mut focus:border-hi focus:ring-2 focus:ring-hi/20";

export function TextInput(props: InputHTMLAttributes<HTMLInputElement>) {
  const { className = "", ...rest } = props;
  return <input {...rest} className={`${inputCls} ${className}`} />;
}

export function SelectInput(props: SelectHTMLAttributes<HTMLSelectElement>) {
  const { className = "", ...rest } = props;
  return (
    <div className="relative">
      <select
        {...rest}
        className={`${inputCls} cursor-pointer appearance-none pr-10 ${className}`}
      />
      <div className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2">
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 6" className="size-2.5 stroke-mut fill-none stroke-[1.5]">
          <path d="M1 1l4 4 4-4" />
        </svg>
      </div>
    </div>
  );
}

export function Field({
  label,
  children,
  hint,
  className = "",
}: {
  label: string;
  children: ReactNode;
  hint?: string;
  className?: string;
}) {
  return (
    <label className={`block ${className}`}>
      <span className="mb-2 block font-sans text-xs font-bold uppercase tracking-wider text-mut">
        {label}
      </span>
      {children}
      {hint && <span className="mt-1.5 block font-sans text-[0.7rem] text-mut/80">{hint}</span>}
    </label>
  );
}

const TONES = {
  neutral: "bg-tint text-mut",
  up: "bg-up/10 text-up",
  sb: "bg-sb/10 text-sb",
  dn: "bg-dn/10 text-dn",
  dl: "bg-dl/10 text-dl",
  hi: "bg-hi/15 text-ink font-bold",
} as const;

export function Chip({
  children,
  tone = "neutral",
  className = "",
}: {
  children: ReactNode;
  tone?: keyof typeof TONES;
  className?: string;
}) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-sans text-[0.68rem] font-semibold tracking-wide ${TONES[tone]} ${className}`}
    >
      {children}
    </span>
  );
}

export function Kpi({
  label,
  value,
  sub,
  accent = "var(--line2)",
}: {
  label: string;
  value: ReactNode;
  sub?: string;
  accent?: string;
}) {
  return (
    <div className="rounded-xl border border-line bg-card p-3 shadow-sm lg:p-5">
      <div className="flex items-center gap-2 mb-2">
        <span className="size-1.5 rounded-full" style={{ background: accent }} />
        <p className="font-sans text-xs font-bold uppercase tracking-widest text-mut">{label}</p>
      </div>
      <p className="font-display text-2xl font-extrabold leading-none tracking-tight text-ink tabular-nums">
        {value}
      </p>
      {sub && <p className="mt-2 font-sans text-[0.7rem] leading-snug text-mut/70 font-medium">{sub}</p>}
    </div>
  );
}

export function MachineIcon({ type, className = "" }: { type: MType; className?: string }) {
  const key = TL[type] || "A";
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.7}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden
      dangerouslySetInnerHTML={{ __html: ICON_PATHS[key] }}
    />
  );
}

export function StatusBadge({ status }: { status: MStatus }) {
  const map = {
    up: { c: "var(--up)", l: "Up" },
    standby: { c: "var(--sb)", l: "Standby" },
    down: { c: "var(--dn)", l: "Down" },
  } as const;
  const m = map[status];
  return (
    <span className="inline-flex items-center gap-1.5 font-mono text-[0.65rem] uppercase tracking-wider">
      <i className="size-1.5 rounded-full" style={{ background: m.c }} />
      <span style={{ color: m.c }}>{m.l}</span>
    </span>
  );
}

export function CodeDot({ cat, className = "" }: { cat: CatKey; className?: string }) {
  return (
    <i
      className={`inline-block size-2 shrink-0 rounded-full ${className}`}
      style={{ background: CATS[cat].c }}
      title={`${CATS[cat].n} · ${CATS[cat].tc}`}
    />
  );
}

export function Bar({
  pct,
  color,
  height = "h-2.5",
  track = "bg-tint",
}: {
  pct: number;
  color: string;
  height?: string;
  track?: string;
}) {
  return (
    <div className={`w-full ${track}`}>
      <div
        className={`${height} transition-[width] duration-500`}
        style={{
          width: `${Math.max(0, Math.min(100, pct))}%`,
          background: color,
        }}
      />
    </div>
  );
}

export function PageHead({
  kicker,
  title,
  right,
}: {
  kicker: string;
  title: string;
  right?: ReactNode;
}) {
  return (
    <div className="@container mb-7">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="font-mono text-[0.62rem] uppercase tracking-[0.22em] text-mut">
            {kicker}
          </p>
          <h1 className="mt-2 font-display text-[clamp(2rem,4.6cqw,3.25rem)] font-extrabold uppercase leading-[0.95] tracking-tight text-ink [font-stretch:125%]">
            {title}
          </h1>
        </div>
        {right && <div className="flex flex-wrap items-center gap-2">{right}</div>}
      </div>
    </div>
  );
}

export function Empty({
  title,
  hint,
  action,
}: {
  title: string;
  hint?: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 border border-dashed border-line2 px-6 py-10 text-center">
      <p className="font-mono text-xs uppercase tracking-[0.16em] text-mut">{title}</p>
      {hint && <p className="max-w-sm text-sm leading-relaxed text-mut">{hint}</p>}
      {action}
    </div>
  );
}

export function Modal({
  open,
  onClose,
  title,
  children,
  wide = false,
  size = "md",
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  wide?: boolean;
  size?: "md" | "lg";
}) {
  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.15 }}
          className="no-print fixed inset-0 z-[110] flex items-start justify-center overflow-y-auto bg-black/65 p-4 py-10"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) onClose();
          }}
          onKeyDown={(e) => {
            if (e.key === "Escape" && !e.defaultPrevented) onClose();
          }}
        >
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label={title}
            initial={{ y: 16, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 10, opacity: 0 }}
            transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
            className={`w-full border border-line2 bg-card shadow-[var(--shadow)] ${wide ? "max-w-3xl" : size === "lg" ? "max-w-[640px]" : "max-w-lg"}`}
          >
            <header className="flex items-center justify-between border-b border-line px-4 py-3">
              <div className="flex items-center gap-2.5">
                <span className="size-1.5 bg-hi" />
                <h2 className="font-mono text-[0.68rem] uppercase tracking-[0.18em] text-ink">
                  {title}
                </h2>
              </div>
              <button
                onClick={onClose}
                aria-label="Close"
                className="border border-line2 px-2 py-1 font-mono text-xs text-mut transition-colors hover:border-dn hover:text-dn"
              >
                ESC
              </button>
            </header>
            <div className="max-h-[75vh] overflow-y-auto">{children}</div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/* segmented control */
export function Segmented<T extends string>({
  value,
  onChange,
  options,
  size = "md",
}: {
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: string }[];
  size?: "sm" | "md";
}) {
  return (
    <div className="inline-flex rounded-lg overflow-hidden border border-line">
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button
            key={o.value}
            onClick={() => onChange(o.value)}
            className={`px-4 ${size === "sm" ? "py-1.5 text-[0.68rem]" : "py-2 text-sm"} font-sans font-semibold tracking-wide transition-all ${
              on ? "bg-hi text-hi-ink" : "text-mut hover:bg-tint hover:text-ink"
            }`}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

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
