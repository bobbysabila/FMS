export type ReportTabPreferences = {
  hidden: string[];
  added: string[];
};

/** HE018 is opt-in; new fleet machines appear automatically unless explicitly hidden. */
export function visibleReportTabs(availableIds: readonly string[], preferences?: ReportTabPreferences) {
  const hidden = new Set(preferences?.hidden ?? []);
  const added = new Set(preferences?.added ?? []);
  return [...new Set(availableIds)].filter((id) =>
    !hidden.has(id) && (id.toUpperCase() !== "HE018" || added.has(id))
  );
}

export function changeReportTab(
  preferences: ReportTabPreferences | undefined,
  id: string,
  visible: boolean,
): ReportTabPreferences {
  const hidden = new Set(preferences?.hidden ?? []);
  const added = new Set(preferences?.added ?? []);
  if (visible) {
    hidden.delete(id);
    added.add(id);
  } else {
    hidden.add(id);
    added.delete(id);
  }
  return { hidden: [...hidden], added: [...added] };
}
