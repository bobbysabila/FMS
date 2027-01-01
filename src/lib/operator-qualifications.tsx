"use client";

import { requestApi } from "./api";
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import {
  INITIAL_OPERATORS,
  compareOperators,
  normalizeOperatorIdNumber,
  normalizeOperatorName,
  type ModelQualification,
  type NewOperator,
  type Operator,
  type OperatorQualifiers,
  type OperatorRoster,
} from "../data/operators";
import { useStoreActions } from "./store";

const rosterEndpoint = "/api/operators";
const qualificationsEndpoint = "/api/operator-qualifications";
const LOCAL_ROSTER_KEY = "fms_operator_roster_v1";
const jsonHeaders = { "Content-Type": "application/json" };
const pairKey = (operatorId: string, modelKey: string) => JSON.stringify([operatorId, modelKey]);

type Roster = { operators: readonly Operator[]; saved: OperatorQualifiers };
type Qualifications = Roster & {
  savingQualifications: boolean;
  pendingQualification: (operatorId: string, modelKey: string) => boolean | undefined;
  status: "loading" | "ready" | "error";
  refresh: () => void;
  addOperator: (operator: NewOperator) => Promise<Operator>;
  removeOperator: (operatorId: string) => Promise<void>;
  setQualification: (operatorId: string, modelKey: string, qualifies: boolean) => Promise<void>;
};

const QualificationsContext = createContext<Qualifications | null>(null);

function toSavedMap(qualifications: readonly ModelQualification[]): Map<string, Set<string>> {
  const saved = new Map<string, Set<string>>();
  for (const { operatorId, modelKey } of qualifications) {
    const models = saved.get(operatorId) ?? new Set<string>();
    models.add(modelKey);
    saved.set(operatorId, models);
  }
  return saved;
}

function fromSavedMap(saved: OperatorQualifiers): ModelQualification[] {
  const out: ModelQualification[] = [];
  saved.forEach((models, operatorId) => {
    models.forEach((modelKey) => {
      out.push({ operatorId, modelKey });
    });
  });
  return out;
}

function loadLocalRoster(): Roster {
  try {
    if (typeof window !== "undefined") {
      const raw = localStorage.getItem(LOCAL_ROSTER_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<OperatorRoster>;
        if (Array.isArray(parsed?.operators)) {
          const quals = Array.isArray(parsed.qualifications) ? parsed.qualifications : [];
          return {
            operators: [...parsed.operators].sort(compareOperators),
            saved: toSavedMap(quals),
          };
        }
      }
    }
  } catch {
    /* ignore storage errors */
  }
  return {
    operators: [...INITIAL_OPERATORS].sort(compareOperators),
    saved: new Map(),
  };
}

function saveLocalRoster(roster: Roster) {
  try {
    if (typeof window !== "undefined") {
      const payload: OperatorRoster = {
        operators: [...roster.operators],
        qualifications: fromSavedMap(roster.saved),
      };
      localStorage.setItem(LOCAL_ROSTER_KEY, JSON.stringify(payload));
    }
  } catch {
    /* ignore storage errors */
  }
}

function withoutOperator(roster: Roster, operatorId: string): Roster {
  const saved = new Map(roster.saved);
  saved.delete(operatorId);
  return { operators: roster.operators.filter((operator) => operator.id !== operatorId), saved };
}

export function OperatorQualificationsProvider({ children }: { children: ReactNode }) {
  const { say } = useStoreActions();
  const [roster, setRoster] = useState<Roster>(loadLocalRoster);
  const [status, setStatus] = useState<Qualifications["status"]>("ready");
  const [attempt, setAttempt] = useState(0);
  const changingRoster = useRef(false);
  const pendingRef = useRef(new Map<string, boolean>());
  const [pending, setPending] = useState<ReadonlyMap<string, boolean>>(() => new Map());

  useEffect(() => {
    saveLocalRoster(roster);
  }, [roster]);

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const response = await requestApi(rosterEndpoint, { cache: "no-store", signal: controller.signal });
        if (!response?.ok) return;
        const { operators, qualifications }: OperatorRoster = await response.json();
        if (controller.signal.aborted || !Array.isArray(operators)) return;
        const next: Roster = {
          operators: [...operators].sort(compareOperators),
          saved: toSavedMap(Array.isArray(qualifications) ? qualifications : []),
        };
        setRoster(next);
        saveLocalRoster(next);
        setStatus("ready");
      } catch {
        /* Static hosts (e.g. GitHub Pages) have no /api/operators endpoint — use localStorage roster. */
        if (!controller.signal.aborted) setStatus("ready");
      }
    }
    void load();
    return () => controller.abort();
  }, [attempt]);

  const refresh = useCallback(() => {
    if (changingRoster.current || pendingRef.current.size > 0) return;
    setAttempt((n) => n + 1);
  }, []);

  const addOperator = useCallback(async (input: NewOperator) => {
    if (changingRoster.current) throw new Error("The roster is busy. Please try again.");
    changingRoster.current = true;
    try {
      const response = await requestApi(rosterEndpoint, {
        method: "POST",
        headers: jsonHeaders,
        body: JSON.stringify(input),
      });

      if (response) {
        if (response.ok) {
          const { operator }: { operator: Operator } = await response.json();
          setRoster((prev) => ({
            ...prev,
            operators: [...prev.operators.filter((o) => o.id !== operator.id), operator].sort(compareOperators),
          }));
          return operator;
        }
        if (response.status === 400 || response.status === 409) {
          const body = await response.json().catch(() => null);
          throw new Error(typeof body?.error === "string" ? body.error : "Could not add the operator.");
        }
      }

      /* Client-side fallback for static hosting (GitHub Pages) */
      const name = normalizeOperatorName(input.name);
      const idNumber = input.idNumber ? normalizeOperatorIdNumber(input.idNumber) : null;
      const crew = input.crew;
      let created: Operator | null = null;

      setRoster((prev) => {
        const dupId = idNumber && prev.operators.some((o) => o.idNumber?.toUpperCase() === idNumber);
        const dupName = prev.operators.some(
          (o) => o.name.toLowerCase() === name.toLowerCase() && o.crew === crew
        );
        if (dupId || dupName) {
          throw new Error("That ID number already exists, or this name is already in the selected crew.");
        }
        const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "operator";
        const id = `${slug}-${Date.now().toString(36)}`;
        created = { id, name, idNumber, crew };
        return { ...prev, operators: [...prev.operators, created].sort(compareOperators) };
      });

      if (!created) throw new Error("Could not add the operator.");
      return created;
    } finally {
      changingRoster.current = false;
    }
  }, []);

  const removeOperator = useCallback(async (operatorId: string) => {
    if (changingRoster.current) throw new Error("The roster is busy. Please try again.");
    changingRoster.current = true;
    try {
      await requestApi(`${rosterEndpoint}/${encodeURIComponent(operatorId)}`, { method: "DELETE" });
      setRoster((prev) => withoutOperator(prev, operatorId));
    } finally {
      changingRoster.current = false;
    }
  }, []);

  const setQualification = useCallback(async (operatorId: string, modelKey: string, qualifies: boolean) => {
    const key = pairKey(operatorId, modelKey);
    if (changingRoster.current || pendingRef.current.has(key)) return;
    pendingRef.current.set(key, qualifies);
    setPending(new Map(pendingRef.current));
    try {
      const response = await requestApi(qualificationsEndpoint, {
        method: "PUT",
        headers: jsonHeaders,
        body: JSON.stringify({ operatorId, modelKey, qualifies }),
      });

      if (response?.status === 404 && response.headers.get("content-type")?.includes("application/json")) {
        const body = await response.json().catch(() => null);
        if (body?.error) {
          setRoster((prev) => withoutOperator(prev, operatorId));
          say("That operator is no longer on the roster.");
          return;
        }
      }

      setRoster((prev) => {
        if (!prev.operators.some((operator) => operator.id === operatorId)) return prev;
        const saved = new Map(prev.saved);
        const models = new Set(saved.get(operatorId));
        if (qualifies) models.add(modelKey);
        else models.delete(modelKey);
        if (models.size > 0) saved.set(operatorId, models);
        else saved.delete(operatorId);
        return { ...prev, saved };
      });
    } finally {
      pendingRef.current.delete(key);
      setPending(new Map(pendingRef.current));
    }
  }, [say]);

  return (
    <QualificationsContext.Provider value={{
      ...roster,
      savingQualifications: pending.size > 0,
      pendingQualification: (operatorId, modelKey) => pending.get(pairKey(operatorId, modelKey)),
      status, refresh, addOperator, removeOperator, setQualification,
    }}>
      {children}
    </QualificationsContext.Provider>
  );
}

export function useOperatorQualifications() {
  const context = useContext(QualificationsContext);
  if (!context) throw new Error("Missing operator qualifications provider");
  return context;
}
