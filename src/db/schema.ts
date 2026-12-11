import { sql } from "drizzle-orm";
import { doublePrecision, pgTable, text, integer, jsonb, primaryKey, timestamp, uniqueIndex } from "drizzle-orm/pg-core";
import type { OperatorCrew } from "@/data/operators";
import type { Machine } from "@/data/machines";
import type { PlanDay, ShiftRec, Act, State } from "@/lib/store";

export const fmsState = pgTable("fms_state", {
  id: text("id").primaryKey(),
  data: jsonb("data").$type<State>().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const machinesTable = pgTable("fms_machines", {
  id: text("id").primaryKey(),
  make: text("make").notNull(),
  model: text("model").notNull(),
  type: text("type").$type<Machine["type"]>().notNull(),
  rate: doublePrecision("rate").notNull(),
  status: text("status").$type<Machine["status"]>().notNull(),
  priority: text("priority").$type<Machine["priority"]>().notNull(),
  raw: jsonb("raw").$type<Machine>(),
  archivedAt: timestamp("archived_at", { withTimezone: true }),
});

export const plansTable = pgTable("fms_plans", {
  date: text("date").primaryKey(),
  cap: integer("cap").notNull(),
  win: integer("win").notNull(),
  mode: text("mode").notNull(),
  data: jsonb("data").$type<PlanDay>().notNull(),
});

export const shiftsTable = pgTable("fms_shifts", {
  id: text("id").primaryKey(),
  date: text("date").notNull(),
  shift: text("shift").notNull(),
  state: text("state").notNull(),
  data: jsonb("data").$type<ShiftRec>().notNull(),
});

export const actualsTable = pgTable("fms_actuals", {
  date: text("date").primaryKey(),
  day: integer("day").notNull(),
  night: integer("night").notNull(),
  data: jsonb("data").$type<Act[string]>(),
});

export const operatorsTable = pgTable(
  "fms_operators",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    idNumber: text("id_number"),
    crew: text("crew").$type<OperatorCrew>(),
    identityKey: text("identity_key").notNull(),
    removedAt: timestamp("removed_at", { withTimezone: true }),
  },
  (table) => [
    uniqueIndex("fms_operators_active_identity_idx")
      .on(table.identityKey)
      .where(sql`${table.removedAt} is null`),
    uniqueIndex("fms_operators_active_id_number_idx")
      .on(table.idNumber)
      .where(sql`${table.removedAt} is null and ${table.idNumber} is not null`),
  ],
);

export const operatorQualificationsTable = pgTable(
  "fms_operator_qualifications",
  {
    operatorId: text("operator_id").notNull(),
    modelKey: text("model_key").notNull(),
  },
  (table) => [primaryKey({ columns: [table.operatorId, table.modelKey] })]
);
