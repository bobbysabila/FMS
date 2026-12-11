import { and, eq, isNull, ne, sql } from "drizzle-orm";
import { normalizeOperatorName, type NewOperator } from "@/data/operators";
import { db } from "@/db";
import { importedOperators } from "./operator-seed";
import { operatorsTable } from "./schema";

export const operatorIdentityKey = ({ name, crew }: Pick<NewOperator, "name" | "crew">) =>
  JSON.stringify([normalizeOperatorName(name).toLowerCase(), crew]);

let seeded: Promise<void> | undefined;

export function ensureOperatorRoster() {
  seeded ??= (async () => {
    await db.insert(operatorsTable).values(importedOperators.map((operator) => ({
      ...operator,
      identityKey: operatorIdentityKey(operator),
    }))).onConflictDoNothing();

    // Backfill ID numbers (and the corrected spelling) for rosters created before IDs were imported.
    for (const operator of importedOperators) {
      const idTaken = sql`exists (select 1 from ${operatorsTable} other
        where other.id_number = ${operator.idNumber} and other.removed_at is null and other.id <> ${operator.id})`;
      await db.update(operatorsTable)
        .set({ idNumber: operator.idNumber })
        .where(and(eq(operatorsTable.id, operator.id), isNull(operatorsTable.idNumber), sql`not ${idTaken}`));
      await db.update(operatorsTable)
        .set({ name: operator.name, identityKey: operatorIdentityKey(operator) })
        .where(and(eq(operatorsTable.id, operator.id), ne(operatorsTable.name, operator.name),
          sql`not exists (select 1 from ${operatorsTable} other where other.identity_key = ${operatorIdentityKey(operator)}
            and other.removed_at is null and other.id <> ${operator.id})`));
    }
  })().catch((error: unknown) => {
    seeded = undefined;
    throw error;
  });
  return seeded;
}
