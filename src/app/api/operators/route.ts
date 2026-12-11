import { randomUUID } from "node:crypto";
import { asc, eq, isNull } from "drizzle-orm";
import {
  isOperatorCrew,
  isOperatorIdNumber,
  normalizeOperatorIdNumber,
  normalizeOperatorName,
  OPERATOR_ID_NUMBER_LIMIT,
  OPERATOR_NAME_LIMIT,
  type Operator,
  type OperatorRoster,
} from "@/data/operators";
import { db } from "@/db";
import { ensureOperatorRoster, operatorIdentityKey } from "@/db/operators";
import { operatorQualificationsTable, operatorsTable } from "@/db/schema";

export const dynamic = "force-dynamic";

const operatorFields = {
  id: operatorsTable.id,
  name: operatorsTable.name,
  idNumber: operatorsTable.idNumber,
  crew: operatorsTable.crew,
};

const isValidName = (name: string) =>
  name.length > 0 && name.length <= OPERATOR_NAME_LIMIT && /\p{L}/u.test(name) &&
  !/[\p{Cc}\p{Cs}]/u.test(name);

export async function GET() {
  try {
    await ensureOperatorRoster();
    const rows = await db.select({ ...operatorFields, modelKey: operatorQualificationsTable.modelKey })
      .from(operatorsTable)
      .leftJoin(operatorQualificationsTable, eq(operatorsTable.id, operatorQualificationsTable.operatorId))
      .where(isNull(operatorsTable.removedAt))
      .orderBy(asc(operatorsTable.crew), asc(operatorsTable.name), asc(operatorsTable.id));

    const operators = new Map<string, Operator>();
    const qualifications: OperatorRoster["qualifications"] = [];
    for (const { id, name, idNumber, crew, modelKey } of rows) {
      operators.set(id, { id, name, idNumber, crew });
      if (modelKey !== null) qualifications.push({ operatorId: id, modelKey });
    }
    return Response.json({ operators: [...operators.values()], qualifications } satisfies OperatorRoster, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch {
    return Response.json({ error: "Could not load the operator roster." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  if (!request.headers.get("content-type")?.toLowerCase().startsWith("application/json")) {
    return Response.json({ error: "Expected a JSON operator." }, { status: 415 });
  }
  const body: unknown = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return Response.json({ error: "Enter the operator details." }, { status: 400 });
  }

  const {
    name: rawFullName,
    firstName: rawFirstName,
    lastName: rawLastName,
    idNumber: rawIdNumber,
    crew,
  } = body as Record<string, unknown>;
  const firstName = typeof rawFirstName === "string" ? normalizeOperatorName(rawFirstName) : "";
  const lastName = typeof rawLastName === "string" ? normalizeOperatorName(rawLastName) : "";
  const combined =
    typeof rawFullName === "string" && rawFullName.trim()
      ? normalizeOperatorName(rawFullName)
      : normalizeOperatorName(`${firstName} ${lastName}`);
  const idNumber = typeof rawIdNumber === "string" ? normalizeOperatorIdNumber(rawIdNumber) : "";

  if (!isValidName(combined)) {
    return Response.json({ error: "Enter a valid first and last name." }, { status: 400 });
  }
  if (!isOperatorIdNumber(idNumber)) {
    return Response.json({ error: `Enter a valid ID number (up to ${OPERATOR_ID_NUMBER_LIMIT} letters, numbers, dots, dashes, underscores or slashes).` }, { status: 400 });
  }
  if (crew !== null && !isOperatorCrew(crew)) {
    return Response.json({ error: "Choose Crew A, B, C, or Unassigned." }, { status: 400 });
  }

  try {
    await ensureOperatorRoster();
    const operatorInput = { name: combined, idNumber, crew };
    const [operator] = await db.insert(operatorsTable).values({
      id: randomUUID(),
      ...operatorInput,
      identityKey: operatorIdentityKey(operatorInput),
    }).onConflictDoNothing().returning(operatorFields);
    if (!operator) {
      return Response.json({ error: "That ID number already exists, or this name is already in the selected crew." }, { status: 409 });
    }
    return Response.json({ operator }, { status: 201 });
  } catch {
    return Response.json({ error: "Could not add the operator. Please try again." }, { status: 500 });
  }
}
