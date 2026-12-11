import { RAW, TYPES, type MType } from "./ffp";

export const MACHINE_STATUSES = ["up", "standby", "down"] as const;
export const MACHINE_PRIORITIES = ["High", "Normal", "Low"] as const;
export type MStatus = (typeof MACHINE_STATUSES)[number];
export type Priority = (typeof MACHINE_PRIORITIES)[number];

export type Machine = {
  id: string;
  make: string;
  model: string;
  type: MType;
  rate: number;
  status: MStatus;
  priority: Priority;
};
export type ArchivedMachine = Machine & { archivedAt: string };
export type FleetRegistry = { machines: Machine[]; archivedMachines: ArchivedMachine[] };
export type MachineSettings = Partial<Pick<Machine, "rate" | "status" | "priority">>;

export const FLEET_NUMBER_LIMIT = 32;
export const MACHINE_NAME_LIMIT = 60;
export const BURN_RATE_LIMIT = 100_000;

export const normalizeFleetNumber = (value: string) => value.trim().toUpperCase();
export const normalizeMachineName = (value: string) => value.normalize("NFC").trim().replace(/\s+/gu, " ");
export const isFleetNumber = (value: string) =>
  value.length <= FLEET_NUMBER_LIMIT && /^[A-Z0-9][A-Z0-9._-]*$/.test(value);
export const isMachineName = (value: string) =>
  value.length > 0 && value.length <= MACHINE_NAME_LIMIT && !/[\p{Cc}\p{Cs}]/u.test(value);
export const isBurnRate = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= BURN_RATE_LIMIT;
export const isMachineType = (value: unknown): value is MType => TYPES.some((type) => type === value);
export const isMachineStatus = (value: unknown): value is MStatus => MACHINE_STATUSES.some((status) => status === value);
export const isMachinePriority = (value: unknown): value is Priority => MACHINE_PRIORITIES.some((priority) => priority === value);

export function seedMachines(): Machine[] {
  return RAW.map(([make, model, id, rate, type]) => ({ id, make, model, type, rate, status: "up", priority: "Normal" }));
}
