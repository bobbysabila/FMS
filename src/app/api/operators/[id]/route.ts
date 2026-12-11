import { and, eq, isNull } from "drizzle-orm";
import { isOperatorId } from "@/data/operators";
import { db } from "@/db";
import { ensureOperatorRoster } from "@/db/operators";
import { operatorQualificationsTable, operatorsTable } from "@/db/schema";

export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isOperatorId(id)) {
    return Response.json({ error: "Invalid operator ID." }, { status: 400 });
  }

  try {
    await ensureOperatorRoster();
    await db.transaction(async (tx) => {
      // Keep the record so the original roster seed never re-adds this operator.
      const [removed] = await tx.update(operatorsTable).set({ removedAt: new Date() })
        .where(and(eq(operatorsTable.id, id), isNull(operatorsTable.removedAt)))
        .returning({ id: operatorsTable.id });
      if (removed) {
        await tx.delete(operatorQualificationsTable).where(eq(operatorQualificationsTable.operatorId, id));
      }
    });
    return Response.json({ ok: true });
  } catch {
    return Response.json({ error: "Could not remove the operator. Please try again." }, { status: 500 });
  }
}
