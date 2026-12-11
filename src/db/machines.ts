import { eq } from "drizzle-orm";
import { seedMachines } from "@/data/machines";
import { db } from "@/db";
import { fmsState, machinesTable } from "./schema";

export const machineFields = {
  id: machinesTable.id,
  make: machinesTable.make,
  model: machinesTable.model,
  type: machinesTable.type,
  rate: machinesTable.rate,
  status: machinesTable.status,
  priority: machinesTable.priority,
  archivedAt: machinesTable.archivedAt,
};

let initialized: Promise<void> | undefined;

export function ensureFleetRegistry() {
  initialized ??= (async () => {
    const [existing] = await db.select({ id: machinesTable.id }).from(machinesTable).limit(1);
    // Archived rows count as existing, including when the entire active fleet was removed.
    if (existing) return;

    const [legacy] = await db.select({ data: fmsState.data }).from(fmsState)
      .where(eq(fmsState.id, "default")).limit(1);
    const active = Array.isArray(legacy?.data.machines) ? legacy.data.machines : seedMachines();
    const archived = Array.isArray(legacy?.data.archivedMachines) ? legacy.data.archivedMachines : [];
    const rows: (typeof machinesTable.$inferInsert)[] = [
      ...active.map(({ id, make, model, type, rate, status, priority }) => ({ id, make, model, type, rate, status, priority })),
      ...archived.map(({ id, make, model, type, rate, status, priority, archivedAt }) => ({
        id, make, model, type, rate, status, priority, archivedAt: new Date(archivedAt),
      })),
    ];
    if (rows.length) await db.insert(machinesTable).values(rows).onConflictDoNothing();
  })().catch((error: unknown) => {
    initialized = undefined;
    throw error;
  });
  return initialized;
}
