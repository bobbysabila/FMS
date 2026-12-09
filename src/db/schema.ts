import { pgTable, text, integer, jsonb, timestamp } from "drizzle-orm/pg-core";
import type { Machine, PlanDay, ShiftRec, Act, State } from "@/lib/store";

export const fmsState = pgTable("fms_state", {
  id: text("id").primaryKey(),
  data: jsonb("data").$type<State>().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const machinesTable = pgTable("fms_machines", {
  id: text("id").primaryKey(),
  make: text("make").notNull(),
  model: text("model").notNull(),
  type: text("type").notNull(),
  rate: integer("rate").notNull(),
  status: text("status").notNull(),
  priority: text("priority").notNull(),
  raw: jsonb("raw").$type<Machine>(),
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
