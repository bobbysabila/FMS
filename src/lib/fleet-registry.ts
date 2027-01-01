"use client";

import { requestApi } from "./api";
import { useCallback, useEffect, useRef, useState } from "react";
import type { ArchivedMachine, FleetRegistry, Machine, MachineSettings } from "../data/machines";

const endpoint = "/api/machines";
const headers = { "Content-Type": "application/json" };
type FleetUpdate = (current: FleetRegistry) => FleetRegistry;

export function useFleetRegistry(apply: (update: FleetUpdate) => void) {
  const [status, setStatus] = useState<"loading" | "ready" | "error">("ready");
  const reader = useRef<AbortController | null>(null);
  const pending = useRef(new Set<string>());
  const [saving, setSaving] = useState<ReadonlySet<string>>(() => new Set());

  const refresh = useCallback(async () => {
    if (pending.current.size) return;
    reader.current?.abort();
    const controller = new AbortController();
    reader.current = controller;
    try {
      const response = await requestApi(endpoint, { cache: "no-store", signal: controller.signal });
      if (!response || !response.ok) {
        if (!controller.signal.aborted) setStatus("ready");
        return;
      }
      const fleet: FleetRegistry = await response.json();
      if (controller.signal.aborted || !Array.isArray(fleet?.machines)) return;
      apply(() => ({
        machines: fleet.machines,
        archivedMachines: Array.isArray(fleet.archivedMachines) ? fleet.archivedMachines : [],
      }));
      setStatus("ready");
    } catch {
      if (!controller.signal.aborted) setStatus("ready");
    } finally {
      if (reader.current === controller) reader.current = null;
    }
  }, [apply]);

  useEffect(() => {
    const refreshTimer = window.setTimeout(() => void refresh(), 0);
    const onFocus = () => void refresh();
    window.addEventListener("focus", onFocus);
    return () => {
      window.clearTimeout(refreshTimer);
      reader.current?.abort();
      window.removeEventListener("focus", onFocus);
    };
  }, [refresh]);

  const addMachine = useCallback(async (input: Machine) => {
    if (pending.current.has(input.id)) throw new Error("This machine is still saving. Please try again.");
    reader.current?.abort();
    pending.current.add(input.id);
    setSaving(new Set(pending.current));
    try {
      const response = await requestApi(endpoint, {
        method: "POST",
        headers,
        body: JSON.stringify(input),
      });

      if (response) {
        if (response.ok) {
          const { machine }: { machine: Machine } = await response.json();
          apply((current) => ({
            ...current,
            machines: [...current.machines.filter((m) => m.id !== machine.id), machine],
          }));
          return machine;
        }
        if (response.status === 400 || response.status === 409) {
          const body = await response.json().catch(() => null);
          throw new Error(typeof body?.error === "string" ? body.error : "Could not add the machine.");
        }
      }

      /* Client-side fallback for static hosting (GitHub Pages) */
      apply((current) => {
        const exists =
          current.machines.some((m) => m.id.toUpperCase() === input.id.toUpperCase()) ||
          current.archivedMachines.some((m) => m.id.toUpperCase() === input.id.toUpperCase());
        if (exists) {
          throw new Error("That fleet number is already in use or reserved by a removed machine.");
        }
        return {
          ...current,
          machines: [...current.machines, input],
        };
      });
      return input;
    } finally {
      pending.current.delete(input.id);
      setSaving(new Set(pending.current));
    }
  }, [apply]);

  const updateMachine = useCallback(async (id: string, patch: MachineSettings) => {
    if (pending.current.has(id)) throw new Error("This machine is still saving. Please try again.");
    reader.current?.abort();
    pending.current.add(id);
    setSaving(new Set(pending.current));
    try {
      const response = await requestApi(`${endpoint}/${encodeURIComponent(id)}`, {
        method: "PATCH",
        headers,
        body: JSON.stringify(patch),
      });

      if (response?.ok) {
        const { machine }: { machine: Machine } = await response.json();
        apply((current) => ({
          ...current,
          machines: current.machines.map((m) => (m.id === id ? machine : m)),
        }));
        return;
      }

      /* Client-side fallback for static hosting (GitHub Pages) */
      apply((current) => ({
        ...current,
        machines: current.machines.map((m) => (m.id === id ? { ...m, ...patch } : m)),
      }));
    } finally {
      pending.current.delete(id);
      setSaving(new Set(pending.current));
    }
  }, [apply]);

  const removeMachine = useCallback(async (id: string) => {
    if (pending.current.has(id)) throw new Error("This machine is still saving. Please try again.");
    reader.current?.abort();
    pending.current.add(id);
    setSaving(new Set(pending.current));
    try {
      const response = await requestApi(`${endpoint}/${encodeURIComponent(id)}`, { method: "DELETE" });
      if (response?.ok) {
        const { machine }: { machine: ArchivedMachine } = await response.json();
        apply((current) => ({
          machines: current.machines.filter((m) => m.id !== id),
          archivedMachines: [...current.archivedMachines.filter((m) => m.id !== id), machine],
        }));
        return;
      }

      /* Client-side fallback for static hosting (GitHub Pages) */
      apply((current) => {
        const target = current.machines.find((m) => m.id === id);
        if (!target) return current;
        const archived: ArchivedMachine = { ...target, archivedAt: new Date().toISOString() };
        return {
          machines: current.machines.filter((m) => m.id !== id),
          archivedMachines: [...current.archivedMachines.filter((m) => m.id !== id), archived],
        };
      });
    } finally {
      pending.current.delete(id);
      setSaving(new Set(pending.current));
    }
  }, [apply]);

  return { status, saving, refresh, addMachine, updateMachine, removeMachine };
}
