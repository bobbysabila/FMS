import { and, eq, isNull } from "drizzle-orm";
import { isBurnRate, isFleetNumber, isMachinePriority, isMachineStatus, type MachineSettings } from "@/data/machines";
import { db } from "@/db";
import { ensureFleetRegistry, machineFields } from "@/db/machines";
import { machinesTable } from "@/db/schema";

type MachineRoute = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, { params }: MachineRoute) {
  const { id } = await params;
  if (!isFleetNumber(id)) return Response.json({ error: "Invalid fleet number." }, { status: 400 });
  if (!request.headers.get("content-type")?.toLowerCase().startsWith("application/json")) {
    return Response.json({ error: "Expected JSON machine settings." }, { status: 415 });
  }
  const body: unknown = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return Response.json({ error: "Enter valid machine settings." }, { status: 400 });
  }
  const { rate, status, priority } = body as Record<string, unknown>;
  const patch: MachineSettings = {};
  if (rate !== undefined) {
    if (!isBurnRate(rate)) return Response.json({ error: "Invalid burn rate." }, { status: 400 });
    patch.rate = rate;
  }
  if (status !== undefined) {
    if (!isMachineStatus(status)) return Response.json({ error: "Invalid machine status." }, { status: 400 });
    patch.status = status;
  }
  if (priority !== undefined) {
    if (!isMachinePriority(priority)) return Response.json({ error: "Invalid machine priority." }, { status: 400 });
    patch.priority = priority;
  }
  if (!Object.keys(patch).length) return Response.json({ error: "No settings to save." }, { status: 400 });

  try {
    await ensureFleetRegistry();
    const [row] = await db.update(machinesTable).set(patch)
      .where(and(eq(machinesTable.id, id), isNull(machinesTable.archivedAt))).returning(machineFields);
    if (!row) return Response.json({ error: "This machine is no longer in the active fleet." }, { status: 404 });
    const { archivedAt: _archivedAt, ...machine } = row;
    return Response.json({ machine });
  } catch {
    return Response.json({ error: "Could not save the machine settings. Please try again." }, { status: 500 });
  }
}

export async function DELETE(_request: Request, { params }: MachineRoute) {
  const { id } = await params;
  if (!isFleetNumber(id)) return Response.json({ error: "Invalid fleet number." }, { status: 400 });
  try {
    await ensureFleetRegistry();
    const [changed] = await db.update(machinesTable).set({ archivedAt: new Date() })
      .where(and(eq(machinesTable.id, id), isNull(machinesTable.archivedAt))).returning(machineFields);
    const row = changed ?? (await db.select(machineFields).from(machinesTable).where(eq(machinesTable.id, id)).limit(1))[0];
    if (!row?.archivedAt) return Response.json({ error: "Machine not found." }, { status: 404 });
    const { archivedAt, ...machine } = row;
    return Response.json({ machine: { ...machine, archivedAt: archivedAt.toISOString() } });
  } catch {
    return Response.json({ error: "Could not remove the machine. Please try again." }, { status: 500 });
  }
}
