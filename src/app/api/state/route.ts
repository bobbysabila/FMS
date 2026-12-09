import { db } from "@/db";
import { fmsState } from "@/db/schema";
import { eq } from "drizzle-orm";
import type { State } from "@/lib/store";

export const dynamic = "force-dynamic";

const DEFAULT_ID = "default";

export async function GET() {
  try {
    const rows = await db
      .select()
      .from(fmsState)
      .where(eq(fmsState.id, DEFAULT_ID))
      .limit(1);

    if (!rows.length) {
      return Response.json({ state: null });
    }
    return Response.json({ state: rows[0].data });
  } catch {
    return Response.json({ state: null });
  }
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as State;
    if (!body || !Array.isArray(body.machines)) {
      return Response.json({ error: "Invalid state payload" }, { status: 400 });
    }

    await db
      .insert(fmsState)
      .values({
        id: DEFAULT_ID,
        data: body,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: fmsState.id,
        set: {
          data: body,
          updatedAt: new Date(),
        },
      });

    return Response.json({ ok: true });
  } catch {
    return Response.json({ ok: false }, { status: 500 });
  }
}
