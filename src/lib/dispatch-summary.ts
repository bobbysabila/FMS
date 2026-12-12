import { TYPES, type MType } from "../data/ffp";
import { machineModelKey } from "../data/operators";
import type { Machine, Unit } from "./store";

type ModelCount = { make: string; model: string; ids: string[] };
type Dump = { name: string; trucks: string[] };

/** Count from the shift record, not from the tray or the visible excavator cards.
 * An assigned truck is still one truck, with a single current dump. */
export function dispatchSummary(units: Record<string, Unit>, machines: ReadonlyMap<string, Machine>) {
  const byType = new Map<MType, Map<string, ModelCount>>();
  const byDump = new Map<string, Dump>();
  const unassigned: string[] = [];
  let truckCount = 0;
  let unitCount = 0;
  for (const [id, unit] of Object.entries(units)) {
    const machine = machines.get(id);
    if (!machine) continue;
    unitCount++;
    const { type, make, model } = machine;
    const models = byType.get(type) ?? new Map<string, ModelCount>();
    const modelKey = machineModelKey(machine);
    const group = models.get(modelKey) ?? { make, model, ids: [] };
    group.ids.push(id);
    models.set(modelKey, group);
    byType.set(type, models);

    if (type !== "Haul truck") continue;
    truckCount++;
    const name = unit.dump[unit.dump.length - 1]?.n.trim();
    if (!name) {
      unassigned.push(id);
      continue;
    }
    const key = name.toLowerCase();
    const dump = byDump.get(key) ?? { name, trucks: [] };
    dump.trucks.push(id);
    byDump.set(key, dump);
  }
  const types = TYPES.flatMap((type) => {
    const group = byType.get(type);
    if (!group) return [];
    const models = [...group.values()].sort((a, b) => a.model.localeCompare(b.model, undefined, { numeric: true }));
    return [{ type, models, count: models.reduce((sum, m) => sum + m.ids.length, 0) }];
  });
  const dumps = [...byDump.values()].sort((a, b) => a.name.localeCompare(b.name));
  return { types, unitCount, dumps, unassigned, truckCount };
}
