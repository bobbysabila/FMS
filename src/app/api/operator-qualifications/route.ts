import { and, eq, isNull } from "drizzle-orm";
import { isMachineModelKey, isOperatorId } from "@/data/operators";
import { db } from "@/db";
import { ensureOperatorRoster } from "@/db/operators";
import { operatorQualificationsTable, operatorsTable } from "@/db/schema";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await ensureOperatorRoster();
    const qualifications = await db.select({
      operatorId: operatorQualificationsTable.operatorId,
      modelKey: operatorQualificationsTable.modelKey,
    }).from(operatorQualificationsTable)
      .innerJoin(operatorsTable, eq(operatorQualificationsTable.operatorId, operatorsTable.id))
      .where(isNull(operatorsTable.removedAt));
    return Response.json({ qualifications }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return Response.json({ error: "Could not load operator qualifications" }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  const body: unknown = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return Response.json({ error: "Expected a qualification object" }, { status: 400 });
  }
  const { operatorId, modelKey, qualifies } = body as Record<string, unknown>;
  if (!isOperatorId(operatorId) || !isMachineModelKey(modelKey) || typeof qualifies !== "boolean") {
    return Response.json({ error: "Invalid operator or machine model qualification" }, { status: 400 });
  }

  try {
    await ensureOperatorRoster();
    const saved = await db.transaction(async (tx) => {
      // Serialize writes with removal so a removed operator cannot regain a qualification.
      const [operator] = await tx.select({ id: operatorsTable.id }).from(operatorsTable)
        .where(and(eq(operatorsTable.id, operatorId), isNull(operatorsTable.removedAt)))
        .for("update");
      if (!operator) return false;

      if (qualifies) {
        await tx.insert(operatorQualificationsTable).values({ operatorId, modelKey }).onConflictDoNothing();
      } else {
        await tx.delete(operatorQualificationsTable).where(and(
          eq(operatorQualificationsTable.operatorId, operatorId),
          eq(operatorQualificationsTable.modelKey, modelKey),
        ));
      }
      return true;
    });
    if (!saved) {
      return Response.json({ error: "That operator is no longer on the roster." }, { status: 404 });
    }
    return Response.json({ ok: true });
  } catch {
    return Response.json({ error: "Could not save operator qualification" }, { status: 500 });
  }
}
