import type { Operator } from "../data/operators";
import type { OperatorStamp, ReportLog } from "./store";

type OperatorPeriod = {
  key: string;
  from: number;
  to: number;
  original: { name: string; idNumber?: string | null; crew?: string | null } | null;
};

/** Keep swaps and clear markers as separate intervals. A later swap only changes
 * the end of the previous interval, never the identity of a correction. */
export function logOperatorPeriods(
  stamps: readonly OperatorStamp[],
  operators: readonly Operator[],
  report: ReportLog | undefined,
  start: number,
  end: number
) {
  const periods: OperatorPeriod[] = stamps.map((stamp, i) => {
    const roster = stamp.operatorId
      ? operators.find((o) => o.id === stamp.operatorId)
      : operators.find((o) => o.name.toLowerCase() === stamp.n.toLowerCase());
    return {
      key: `${stamp.t}-${i}`,
      from: stamp.t,
      to: stamps[i + 1]?.t ?? end,
      original: stamp.n ? { name: stamp.n, idNumber: roster?.idNumber, crew: roster?.crew } : null,
    };
  });

  // Logs can exist without Dispatch. If a unit joins later, keep the manual
  // operator for the time before its first assignment.
  const header = report?.header;
  if (!periods.length || (start < periods[0].from && (report?.operatorOverrides?.shift || header?.operatorName))) {
    periods.unshift({
      key: "shift",
      from: start,
      to: periods[0]?.from ?? end,
      original: header?.operatorName
        ? { name: header.operatorName, idNumber: header.operatorId, crew: header.crew }
        : null,
    });
  }

  return periods.map((period) => {
    const override = report?.operatorOverrides?.[period.key];
    return {
      ...period,
      edited: override !== undefined,
      operator: override !== undefined ? override : period.original,
    };
  });
}
