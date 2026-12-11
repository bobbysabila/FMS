import { TYPES, type MType } from "./ffp";
import { normalizeMachineName } from "./machines";

export const OPERATOR_CREWS = ["A", "B", "C"] as const;
export type OperatorCrew = (typeof OPERATOR_CREWS)[number];
export const isOperatorCrew = (value: unknown): value is OperatorCrew =>
  OPERATOR_CREWS.some((crew) => crew === value);
export type Operator = {
  id: string;
  name: string;
  idNumber: string | null;
  crew: OperatorCrew | null;
};

export type NewOperator = Pick<Operator, "name" | "idNumber" | "crew">;
export const OPERATOR_ID_NUMBER_LIMIT = 40;
export const normalizeOperatorIdNumber = (value: string) => value.normalize("NFC").trim().toUpperCase();
export const isOperatorIdNumber = (value: unknown): value is string =>
  typeof value === "string" && value.length > 0 && value.length <= OPERATOR_ID_NUMBER_LIMIT &&
  /^[\p{L}\p{N}][\p{L}\p{N}._/-]*$/u.test(value);
export const OPERATOR_NAME_LIMIT = 80;
export const normalizeOperatorName = (name: string) => name.normalize("NFC").trim().replace(/\s+/gu, " ");
export const isOperatorId = (value: unknown): value is string =>
  typeof value === "string" && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value) && value.length <= 128;

// Operator roster imported from the crew sheet: [name, ID number].
const rosterSeed: [OperatorCrew | null, [string, string][]][] = [
  ["A", [
    ["Loli Homoko", "C9023130"], ["Nathan Trisa", "21483"], ["Naiman Kauc", "25331"],
    ["Ralph Henao", "28017"], ["Jerom Jeff", "C9022061"], ["Augustine Vunuvung", "27998"],
    ["Nuson Numwaya", "27959"], ["Gray Tommy", "25360"], ["Wilson Komaip", "22180"],
    ["Emil Samuel", "22695"], ["Joseph Amandus", "25692"], ["Regina Bineng", "24068"],
    ["Peter Chain", "31766"], ["Pandea Karu", "C9010059"], ["Bobby Sabila", "30917"],
    ["Rex Tandowa", "29565"], ["Ten Tams", "29396"], ["Roland Gilak", "27205"],
  ]],
  ["B", [
    ["Naiven Berry", "20396"], ["Rex Laumbo", "25174"], ["Alex Kelly", "24828"],
    ["John Wangapi", "23219"], ["Andrew Kali", "C9023249"], ["Apam Gauren", "27997"],
    ["Yanjol Pele", "27981"], ["Nick Leo", "29251"], ["Rachael Ondu", "20175"],
    ["Joffy Warum", "C901686"], ["Stuard Pena", "C9020250"], ["Meki Dom", "31478"],
    ["Wensis Douglas", "21273"], ["Madlyn Mambukie", "28002"], ["Otma Bayop", "24880"],
    ["John Pombra", "23759"],
  ]],
  ["C", [
    ["Davat Dapupa", "9018217"], ["Jerry Boti", "24131"], ["Junior Nandang", "25280"],
    ["Moses Kanu", "22243"], ["Manasseh Frank", "20618"], ["Hanwan Qualieng", "C9017670"],
    ["Benjamin Dominic", "17175"], ["Ruben Simon", "26595"], ["Mercy Harry", "13889"],
    ["Andrew Pati", "20148"], ["Cletus Pius", "28024"], ["Bruce Junior Ding", "30250"],
    ["Monica John", "22988"], ["Francis Kaiman", "31769"], ["Philip Kuglame", "23364"],
    ["Melissa Manuai", "25865"], ["Marcus Mai", "9013806"], ["James Vagi", "30127"],
    ["Daniel Tom", "32183"], ["James Werake", "23423"],
  ]],
  [null, [["Nonny Hanye", "15553"]]],
];

const legacyKeys: Record<string, string> = { "Naiman Kauc": "naiman-kauo" };

export const INITIAL_OPERATORS: readonly Operator[] = rosterSeed.flatMap(([crew, people]) =>
  people.map(([name, idNumber]) => ({
    id: legacyKeys[name] ?? name.toLowerCase().replaceAll(" ", "-"),
    name,
    idNumber,
    crew,
  }))
);

export function compareOperators(a: Operator, b: Operator) {
  return (a.crew ?? "Z").localeCompare(b.crew ?? "Z") || a.name.localeCompare(b.name) || a.id.localeCompare(b.id);
}

type ModelIdentity = { make: string; model: string };
export type FleetModel = ModelIdentity & { key: string; type: MType };

export const machineModelKey = ({ make, model }: ModelIdentity) =>
  JSON.stringify([normalizeMachineName(make).toLowerCase(), normalizeMachineName(model).toLowerCase()]);

export function isMachineModelKey(value: unknown): value is string {
  if (typeof value !== "string" || value.length > 300) return false;
  try {
    const pair: unknown = JSON.parse(value);
    if (!Array.isArray(pair) || pair.length !== 2) return false;
    const [make, model] = pair;
    return typeof make === "string" && typeof model === "string" &&
      make.length > 0 && model.length > 0 && machineModelKey({ make, model }) === value;
  } catch {
    return false;
  }
}

export function fleetModels(machines: readonly (ModelIdentity & { type: MType })[]): FleetModel[] {
  const byKey = new Map<string, FleetModel>();
  for (const { make, model, type } of machines) {
    if (!make.trim() || !model.trim()) continue;
    const key = machineModelKey({ make, model });
    if (!byKey.has(key)) byKey.set(key, { key, make, model, type });
  }
  return [...byKey.values()].sort((a, b) =>
    TYPES.indexOf(a.type) - TYPES.indexOf(b.type) ||
    a.make.localeCompare(b.make) ||
    a.model.localeCompare(b.model, undefined, { numeric: true })
  );
}

export type ModelQualification = { operatorId: string; modelKey: string };
export type OperatorQualifiers = ReadonlyMap<string, ReadonlySet<string>>;
export type OperatorRoster = { operators: Operator[]; qualifications: ModelQualification[] };

export function operatorsForModel(
  machine: ModelIdentity,
  operators: readonly Operator[],
  qualified: OperatorQualifiers,
) {
  const key = machineModelKey(machine);
  return operators.filter((operator) => qualified.get(operator.id)?.has(key))
    .sort((a, b) => a.name.localeCompare(b.name) || compareOperators(a, b));
}
