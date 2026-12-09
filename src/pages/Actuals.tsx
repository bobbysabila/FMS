import { useMemo } from "react";
import { downloadXLSX, planCalc, printReport, useStore } from "../lib/store";
import { addDays, dl, fmt, todayStr } from "../data/ffp";
import { 
  Btn, 
  Kpi, 
  PageHead, 
  Panel, 
  SelectInput 
} from "../components/ui";
import { 
  Calendar, 
  Download, 
  Printer, 
  ChevronLeft, 
  ChevronRight 
} from "lucide-react";
import { 
  BarChart as ReBarChart, 
  Bar, 
  XAxis, 
  YAxis, 
  CartesianGrid, 
  Tooltip, 
  Legend, 
  ResponsiveContainer,
  LineChart,
  Line,
  AreaChart,
  Area,
  Cell
} from "recharts";

export default function Actuals() {
  const { s, set } = useStore();
  const date = s.adate;
  const plan = planCalc(s, date);
  const act = s.act[date];
  const actual = act ? act.day + act.night : 0;

  const weekData = useMemo(() => {
    const out = [];
    let cumulativePlan = 0;
    let cumulativeActual = 0;
    
    for (let i = 6; i >= 0; i--) {
      const d = addDays(date, -i);
      const p = planCalc(s, d);
      const a = s.act[d];
      const actTotal = a ? a.day + a.night : 0;
      
      cumulativePlan += p.totalL;
      cumulativeActual += actTotal;
      
      out.push({
        d,
        name: dl(d, { weekday: 'short' }),
        dateLabel: dl(d, { day: 'numeric', month: 'short' }),
        planned: Math.round(p.totalL),
        actual: Math.round(actTotal),
        day: a ? Math.round(a.day) : 0,
        night: a ? Math.round(a.night) : 0,
        variance: Math.round(actTotal - p.totalL),
        cumPlan: Math.round(cumulativePlan),
        cumAct: Math.round(cumulativeActual),
        has: !!a
      });
    }
    return out;
  }, [s, date]);

  const typeData = useMemo(() => {
    const types: Record<string, { planned: number; actual: number }> = {};
    plan.rows.forEach(r => {
      types[r.m.type] = types[r.m.type] || { planned: 0, actual: 0 };
      types[r.m.type].planned += r.fd + r.fn;
    });
    Object.keys(types).forEach(t => {
      const pRatio = plan.totalL > 0 ? types[t].planned / plan.totalL : 0;
      types[t].actual = actual * pRatio;
    });
    return Object.entries(types).map(([name, v]) => ({
      name,
      planned: Math.round(v.planned),
      actual: Math.round(v.actual)
    }));
  }, [plan, actual]);

  const topMachines = useMemo(() => {
    return plan.rows
      .map(r => ({
        id: r.m.id,
        planned: Math.round(r.fd + r.fn),
        actual: Math.round((actual / (plan.totalL || 1)) * (r.fd + r.fn))
      }))
      .sort((a, b) => b.planned - a.planned)
      .slice(0, 6);
  }, [plan, actual]);

  const exportXls = () =>
    downloadXLSX(`actuals-report-${date}.xlsx`, [{ name: "Actuals", rows: [
      ["Date", "Planned L", "Actual Day L", "Actual Night L", "Total Actual L", "Variance L"],
      ...weekData.map(w => [w.d, w.planned, w.day, w.night, w.actual, w.variance])
    ]}]);

  return (
    <div className="space-y-6">
      <PageHead
        kicker="(Actual fuel consumption)"
        title="Actuals"
        right={
          <div className="flex flex-wrap gap-2">
            <Btn variant="ghost" onClick={() => set(st => st.adate = addDays(st.adate, -1))}><ChevronLeft className="size-4" /></Btn>
            <div className="flex items-center bg-card border border-line rounded-lg px-3 py-1">
              <Calendar className="size-4 text-mut mr-2" />
              <input 
                type="date" 
                value={date} 
                onChange={e => e.target.value && set(st => st.adate = e.target.value)}
                className="bg-transparent text-sm font-sans outline-none"
              />
            </div>
            <Btn variant="ghost" onClick={() => set(st => st.adate = addDays(st.adate, 1))}><ChevronRight className="size-4" /></Btn>
            <Btn variant="default" onClick={() => set(st => st.adate = todayStr())}>Today</Btn>
            <Btn variant="primary" onClick={exportXls}><Download className="size-4" /> Download Excel</Btn>
            <Btn variant="hi" onClick={printReport}><Printer className="size-4" /> Download PDF</Btn>
          </div>
        }
      />

      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <Kpi label="Planned fuel" value={fmt(plan.totalL) + " L"} accent="var(--orange)" />
        <Kpi label="Actual from shifts" value={fmt(actual) + " L"} accent="var(--orange)" />
        <Kpi label="Actual from dipsheet" value={fmt(actual) + " L"} accent="var(--dl)" sub="Manual entry below" />
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <Panel title="Day shift" right={<Btn variant="ghost">+ manual</Btn>}>
          <div className="flex gap-2">
            <SelectInput className="flex-1">
              <option>MD011 (Caterpillar 785D)</option>
            </SelectInput>
            <Btn variant="primary">Add machine</Btn>
          </div>
        </Panel>
        <Panel title="Night shift" right={<Btn variant="ghost">+ manual</Btn>}>
          <div className="flex gap-2">
            <SelectInput className="flex-1">
              <option>MD011 (Caterpillar 785D)</option>
            </SelectInput>
            <Btn variant="primary">Add machine</Btn>
          </div>
        </Panel>
      </div>

      <Panel title={`Week of ${weekData[0].dateLabel} to ${weekData[6].dateLabel}`}>
        <div className="h-[300px] w-full mb-8">
          <ResponsiveContainer width="100%" height="100%">
            <ReBarChart data={weekData}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--line)" />
              <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fontSize: 11 }} />
              <YAxis axisLine={false} tickLine={false} tick={{ fontSize: 11 }} />
              <Tooltip cursor={{ fill: 'var(--tint)' }} />
              <Legend verticalAlign="top" align="left" iconType="circle" wrapperStyle={{ paddingBottom: 20 }} />
              <Bar dataKey="planned" fill="var(--mut)" name="Planned" radius={[4, 4, 0, 0]} barSize={32} />
              <Bar dataKey="actual" fill="var(--orange)" name="Actual" radius={[4, 4, 0, 0]} barSize={32} />
            </ReBarChart>
          </ResponsiveContainer>
        </div>
        
        <div className="overflow-x-auto">
          <table className="tbl w-full">
            <thead>
              <tr className="border-b border-line2 text-mut text-[0.65rem]">
                <th className="py-3">DATE</th>
                <th className="n">PLANNED (L)</th>
                <th className="n">ACTUAL DAY (L)</th>
                <th className="n">ACTUAL NIGHT (L)</th>
                <th className="n">ACTUAL TOTAL (L)</th>
                <th className="n">DIFFERENCE (L)</th>
              </tr>
            </thead>
            <tbody>
              {weekData.map(w => (
                <tr key={w.d} className={`hover:bg-tint transition-colors ${w.d === date ? 'bg-tint font-bold' : ''}`}>
                  <td className="py-3">{w.dateLabel}</td>
                  <td className="n tabular-nums">{fmt(w.planned)}</td>
                  <td className="n tabular-nums text-mut">{fmt(w.day)}</td>
                  <td className="n tabular-nums text-mut">{fmt(w.night)}</td>
                  <td className="n tabular-nums">{fmt(w.actual)}</td>
                  <td className={`n tabular-nums ${w.variance > 0 ? 'text-dn' : 'text-up'}`}>
                    {w.variance > 0 ? '+' : ''}{fmt(w.variance)}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot className="bg-tint/30">
              <tr className="font-bold border-t border-line2">
                <td className="py-3 uppercase">Week total</td>
                <td className="n tabular-nums">{fmt(weekData.reduce((a, b) => a + b.planned, 0))}</td>
                <td className="n tabular-nums">{fmt(weekData.reduce((a, b) => a + b.day, 0))}</td>
                <td className="n tabular-nums">{fmt(weekData.reduce((a, b) => a + b.night, 0))}</td>
                <td className="n tabular-nums">{fmt(weekData.reduce((a, b) => a + b.actual, 0))}</td>
                <td className="n tabular-nums">
                  {fmt(weekData.reduce((a, b) => a + b.variance, 0))}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </Panel>

      <div className="text-[0.65rem] font-bold uppercase tracking-widest text-mut border-b border-line pb-2 mb-4">
        Analysis - last 7 days
      </div>

      <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-4">
        <Panel title="Cumulative fuel" headerClass="px-4 py-3" className="lg:col-span-1">
          <div className="h-[200px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={weekData}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--line)" />
                <XAxis dataKey="name" hide />
                <YAxis hide />
                <Tooltip />
                <Area type="monotone" dataKey="cumPlan" stroke="var(--mut)" fill="var(--mut)" fillOpacity={0.1} name="Planned" />
                <Area type="monotone" dataKey="cumAct" stroke="var(--orange)" fill="var(--orange)" fillOpacity={0.2} name="Actual" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </Panel>

        <Panel title="Variance to plan" headerClass="px-4 py-3">
          <div className="h-[200px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ReBarChart data={weekData}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--line)" />
                <XAxis dataKey="name" hide />
                <YAxis hide />
                <Tooltip />
                <Bar dataKey="variance" radius={[4, 4, 4, 4]}>
                  {weekData.map((entry, index) => (
                    <Cell key={`cell-${index}`} fill={entry.variance > 0 ? 'var(--dn)' : 'var(--up)'} />
                  ))}
                </Bar>
              </ReBarChart>
            </ResponsiveContainer>
          </div>
        </Panel>

        <Panel title="Day and night shift fuel" headerClass="px-4 py-3">
          <div className="h-[200px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={weekData}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--line)" />
                <XAxis dataKey="name" hide />
                <YAxis hide />
                <Tooltip />
                <Line type="monotone" dataKey="day" stroke="var(--orange)" strokeWidth={2} name="Day" dot={{ r: 3 }} />
                <Line type="monotone" dataKey="night" stroke="var(--sb)" strokeWidth={2} name="Night" dot={{ r: 3 }} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </Panel>

        <Panel title="Fuel by machine type" headerClass="px-4 py-3">
          <div className="h-[200px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ReBarChart data={typeData} layout="vertical">
                <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="var(--line)" />
                <XAxis type="number" hide />
                <YAxis dataKey="name" type="category" width={80} tick={{ fontSize: 9 }} />
                <Tooltip />
                <Bar dataKey="planned" fill="var(--line2)" radius={[0, 4, 4, 0]} barSize={10} />
                <Bar dataKey="actual" fill="var(--hi)" radius={[0, 4, 4, 0]} barSize={10} />
              </ReBarChart>
            </ResponsiveContainer>
          </div>
        </Panel>
      </div>

      <Panel title="Top machines by fuel" className="mt-6">
        <div className="h-[300px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <ReBarChart data={topMachines} layout="vertical" margin={{ left: 40, right: 40 }}>
              <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="var(--line)" />
              <XAxis type="number" hide />
              <YAxis dataKey="id" type="category" tick={{ fontSize: 12, fontWeight: 'bold' }} />
              <Tooltip />
              <Bar dataKey="planned" fill="var(--line2)" name="Planned" radius={[0, 4, 4, 0]} barSize={12} />
              <Bar dataKey="actual" fill="var(--orange)" name="Actual" radius={[0, 4, 4, 0]} barSize={12} />
            </ReBarChart>
          </ResponsiveContainer>
        </div>
      </Panel>

      <div className="text-[0.65rem] font-bold uppercase tracking-widest text-mut border-b border-line pb-2 mb-4 mt-8">
        Selected date fuel analysis
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Panel title="Fuel per shift" headerClass="px-4 py-3">
          <div className="h-[240px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ReBarChart data={[{ name: 'Day', planned: plan.dayL, actual: act?.day || 0 }, { name: 'Night', planned: plan.nightL, actual: act?.night || 0 }]}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--line)" />
                <XAxis dataKey="name" />
                <YAxis />
                <Tooltip />
                <Bar dataKey="planned" fill="var(--line2)" radius={[4, 4, 0, 0]} barSize={30} />
                <Bar dataKey="actual" fill="var(--hi)" radius={[4, 4, 0, 0]} barSize={30} />
              </ReBarChart>
            </ResponsiveContainer>
          </div>
        </Panel>
        
        <Panel title="Fuel by machine type" headerClass="px-4 py-3">
           <div className="h-[240px] w-full flex items-center justify-center text-xs text-mut italic">
              Nothing in chart yet.
           </div>
        </Panel>

        <Panel title="Fuel per machine" headerClass="px-4 py-3">
           <div className="h-[240px] w-full flex items-center justify-center text-xs text-mut italic">
              Nothing in chart yet.
           </div>
        </Panel>
      </div>
    </div>
  );
}
