import { asc } from "drizzle-orm";
import {
  FLEET_NUMBER_LIMIT, MACHINE_NAME_LIMIT, BURN_RATE_LIMIT,
  isBurnRate, isFleetNumber, isMachineName, isMachinePriority, isMachineStatus, isMachineType,
  normalizeFleetNumber, normalizeMachineName,
  type FleetRegistry,
} from "@/data/machines";
import { db } from "@/db";
import { ensureFleetRegistry, machineFields } from "@/db/machines";
import { machinesTable } from "@/db/schema";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await ensureFleetRegistry();
    const rows = await db.select(machineFields).from(machinesTable).orderBy(asc(machinesTable.id));
    const fleet: FleetRegistry = { machines: [], archivedMachines: [] };
    for (const { archivedAt, ...machine } of rows) {
      if (archivedAt) fleet.archivedMachines.push({ ...machine, archivedAt: archivedAt.toISOString() });
      else fleet.machines.push(machine);
    }
    return Response.json(fleet, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return Response.json({ error: "Could not load the fleet registry." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  if (!request.headers.get("content-type")?.toLowerCase().startsWith("application/json")) {
    return Response.json({ error: "Expected a JSON machine." }, { status: 415 });
  }
  const body: unknown = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return Response.json({ error: "Enter the machine details." }, { status: 400 });
  }
  const { id: rawId, make: rawMake, model: rawModel, type, rate, status = "up", priority = "Normal" } = body as Record<string, unknown>;
  const id = typeof rawId === "string" ? normalizeFleetNumber(rawId) : "";
  const make = typeof rawMake === "string" ? normalizeMachineName(rawMake) : "";
  const model = typeof rawModel === "string" ? normalizeMachineName(rawModel) : "";
  if (!isFleetNumber(id)) {
    return Response.json({ error: `Enter a fleet number up to ${FLEET_NUMBER_LIMIT} characters using letters, numbers, dots, dashes or underscores.` }, { status: 400 });
  }
  if (!isMachineName(make) || !isMachineName(model)) {
    return Response.json({ error: `Enter a make and model, up to ${MACHINE_NAME_LIMIT} characters each.` }, { status: 400 });
  }
  if (!isMachineType(type) || !isMachineStatus(status) || !isMachinePriority(priority)) {
    return Response.json({ error: "Choose a valid machine type, status and priority." }, { status: 400 });
  }
  if (!isBurnRate(rate)) {
    return Response.json({ error: `Enter a burn rate between 0 and ${BURN_RATE_LIMIT} L/hr.` }, { status: 400 });
  }

  try {
    await ensureFleetRegistry();
    const [row] = await db.insert(machinesTable).values({ id, make, model, type, rate, status, priority })
      .onConflictDoNothing().returning(machineFields);
    if (!row) {
      return Response.json({ error: "That fleet number is already in use or reserved by a removed machine." }, { status: 409 });
    }
    const { archivedAt: _archivedAt, ...machine } = row;
    return Response.json({ machine }, { status: 201 });
  } catch {
    return Response.json({ error: "Could not add the machine. Please try again." }, { status: 500 });
  }
}
