/* ============================================================
   Fleet Fuel Planner — reference data
   TUM status codes from the OK Tedi Operations Metrics Book
   ============================================================ */

export const TYPES = [
  "Haul truck",
  "Excavator",
  "Dozer",
  "Grader",
  "Drill",
  "Aux",
  "Other",
] as const;
export type MType = (typeof TYPES)[number];

export const PLURAL: Record<MType, string> = {
  "Haul truck": "Haul trucks",
  Excavator: "Excavators",
  Dozer: "Dozers",
  Grader: "Graders",
  Drill: "Drills",
  Aux: "Auxiliary",
  Other: "Other",
};

/* one-letter type codes used by the code book */
export const TL: Record<string, string> = {
  "Haul truck": "T",
  Excavator: "D",
  Dozer: "Z",
  Grader: "G",
  Drill: "R",
  Aux: "A",
  Other: "A",
};

export type CatKey = "OT" | "OD" | "DS" | "SB" | "BLO" | "BL" | "PL";
export type Bucket = "ot" | "od" | "os" | "dn";

export const CATS: Record<CatKey, { n: string; tc: string; c: string }> = {
  OT: { n: "Ready", tc: "OT", c: "#92d050" },
  OD: { n: "Delay", tc: "OD", c: "#ffc000" },
  DS: { n: "Delay", tc: "OS", c: "#ffc000" },
  SB: { n: "Standby", tc: "OS", c: "#8db4e2" },
  BLO: { n: "Down", tc: "BLO", c: "#b1a0c7" },
  BL: { n: "Down", tc: "BL", c: "#e6b8b7" },
  PL: { n: "Down", tc: "PL", c: "#d99694" },
};
export const CAT_ORDER: CatKey[] = ["OT", "OD", "DS", "SB", "BLO", "BL", "PL"];

export const BUCKET_OF: Record<CatKey, Bucket> = {
  OT: "ot",
  OD: "od",
  DS: "os",
  SB: "os",
  BLO: "dn",
  BL: "dn",
  PL: "dn",
};

export const BUCKET_LABEL: Record<Bucket, string> = {
  ot: "Ready h",
  od: "Delay h",
  os: "Standby h",
  dn: "Down h",
};

export const ALLT = "DTZGRA";

export type Code = { code: number; d: string; cat: CatKey; ty: string };

const mkc = (cat: CatKey, arr: [number, string, string?][], pre = ""): Code[] =>
  arr.map(([code, d, ty]) => ({ code, d: pre + d, cat, ty: ty || "*" }));

export const CODES: Code[] = [
  ...mkc("OT", [[100, "PRODUCTION", ALLT], [101, "RE-DRILLING", "R"], [102, "MOVE NEXT HOLE", "R"]]),
  ...mkc("OD", [
    [200, "TRIMMING", "D"],
    [201, "CLEAN UP", "D"],
    [202, "RE-POSITION", "DR"],
    [203, "RE-LOCATE", "DZR"],
    [204, "WAIT DIG UNIT", "T"],
    [205, "HELD UP", "DT"],
    [206, "WAIT DUMP", "DT"],
    [207, "WAIT CRUSHER", "DT"],
    [208, "WEATHER", ALLT],
    [209, "DISCUSSION", "DZGRA"],
    [210, "REFILL WATER", "R"],
    [211, "BIT CHANGE", "R"],
    [212, "TRAVEL FUEL", "T"],
  ]),
  ...mkc("DS", [
    [230, "REFUEL/LUBE", ALLT],
    [231, "SHIFT CHANGE", ALLT],
    [232, "CRIB", ALLT],
    [233, "SHORT BREAK", ALLT],
    [234, "OPERATOR SWAP", ALLT],
    [235, "PRE-START CHECK", ALLT],
    [236, "BLASTING", ALLT],
    [237, "RC BATTERY FLAT", "Z"],
  ]),
  ...mkc("SB", [
    [300, "WAIT FUEL/LUBE/WATER", ALLT],
    [301, "NO OPERATOR", ALLT],
    [302, "NOT REQUIRED"],
    [303, "RELEASED BY MAINT"],
    [304, "STANDBY WEATHER", ALLT],
    [305, "NO TRUCKS"],
    [306, "NO TIP LOCATION"],
    [307, "NO SHOT/PATTERN", "R"],
    [308, "MEETING", ALLT],
    [309, "INCIDENT"],
    [310, "OPERATIONAL ERROR"],
    [311, "OPS SHUTDOWN"],
  ]),
  ...mkc("BLO", [
    [400, "ACCIDENT DAMAGE"],
    [401, "TYRE DAMAGE/RETORQUE"],
    [402, "DISPATCH HARDWARE"],
    [403, "WALK FOR MAINTENANCE", "DZR"],
    [404, "CHANGE ROD/SUB/BUSH", "R"],
    [405, "WASH MACHINE", ALLT],
    [406, "WAIT FREIGHT"],
    [407, "WAIT CRANE"],
    [408, "WAIT FLOAT"],
    [409, "WAIT LABOUR"],
    [410, "WAIT REPAIRS"],
    [411, "WAIT PARTS"],
    [412, "WAIT P/O"],
    [413, "WAIT POWER/LIGHTING"],
    [414, "WAIT FREIGHT"],
    [415, "WAIT WATERCART"],
    [416, "WAIT WORKSPACE"],
    [417, "CRUSHER BLOCKED"],
    [418, "CRUSHER BELT"],
    [419, "CRUSHER METAL DETECT"],
  ]),
  ...mkc(
    "BL",
    [
      [500, "WAIT MAINTENANCE", ALLT],
      [501, "MAINT ARRIVED"],
      [510, "BRAKES EMERG BRAKE"],
      [511, "BRAKES FAIL STALL TEST"],
      [512, "BRAKES HOSE"],
      [513, "BRAKES LEAKING"],
      [514, "BRAKES PARK BRAKE"],
      [515, "BRAKES SERVICE BRAKE"],
      [520, "DRVTRAIN CYLINDER"],
      [521, "DRVTRAIN DIFF"],
      [522, "DRVTRAIN FINAL DRV"],
      [523, "DRVTRAIN FRONT HUB"],
      [524, "DRVTRAIN HOSES"],
      [525, "DRVTRAIN OIL SYS"],
      [526, "DRVTRAIN TRANNY"],
      [527, "DRVTRAIN T-CONVRTR"],
      [528, "DRVTRAIN U-CARRIAGE"],
      [529, "DRVTRAIN UNI JOINTS"],
      [530, "ELECT ACCESSORIES"],
      [531, "ELECT AIRCON"],
      [532, "ELECT ALTERNATOR"],
      [533, "ELECT BATTERIES"],
      [534, "ELECT LIGHTS"],
      [535, "ELECT RC UNIT"],
      [536, "ELECT STARTER MOTOR"],
      [537, "ELECT WIRE-HARNESS"],
      [538, "ELECT INTERFACE"],
      [540, "GET"],
      [541, "GET STRUCTURAL"],
      [550, "HYDSYS CYLINDER"],
      [551, "HYDSYS HOSE"],
      [552, "HYDSYS PUMP"],
      [553, "HYDSYS ORING"],
      [554, "HYDSYS PTO"],
      [555, "HYDSYS MOTOR"],
      [556, "HYDSYS VALVE"],
      [557, "HYDSYS TANK"],
      [558, "HYDSYS ROTARY HEAD"],
      [560, "MECH ENGINE"],
      [561, "MECH AIR SYSTEM"],
      [562, "MECH COOLING SYS"],
      [563, "MECH EXHAUST SYS"],
      [564, "MECH FUEL SYSTEM"],
      [565, "MECH INDUCTION"],
      [570, "STRUCT TRAY"],
      [571, "STRUCT CHASSIS"],
      [572, "STRUCT WEAR PACK"],
      [573, "STRUCT BUCKET"],
      [574, "STRUCT MAIN STRUCT"],
      [580, "TYRE FAILURE/RUNOUT"],
      [590, "WARRANTY BRAKES"],
      [591, "WARRANTY DRV-TRAIN"],
      [592, "WARRANTY ELECT"],
      [593, "WARRANTY HYD SYS"],
      [594, "WARRANTY MECH"],
      [595, "WARRANTY STRUCT"],
    ],
    "BL "
  ),
  ...mkc(
    "PL",
    [
      [600, "BRAKES PARK BRAKE"],
      [610, "BRAKES SERVICE BRAKE"],
      [611, "BRAKES EMERG BRAKE"],
      [612, "BRAKES HOSE"],
      [620, "DRVTRAIN CYLINDER"],
      [621, "DRVTRAIN DIFF"],
      [622, "DRVTRAIN FINAL DRV"],
      [623, "DRVTRAIN FRONT HUB"],
      [624, "DRVTRAIN HOSES"],
      [625, "DRVTRAIN OIL SYS"],
      [626, "DRVTRAIN TRANNY"],
      [627, "DRVTRAIN T-CONVRTR"],
      [628, "DRVTRAIN U-CARRIAGE"],
      [629, "DRVTRAIN UNI JOINTS"],
      [630, "ELECT ACCESSORIES"],
      [631, "ELECT AIRCON"],
      [632, "ELECT ALTERNATOR"],
      [633, "ELECT BATTERIES"],
      [634, "ELECT LIGHTS"],
      [635, "ELECT RC UNIT"],
      [636, "ELECT STARTR MOTOR"],
      [637, "ELECT WIRE-HARNESS"],
      [638, "ELECT INTERFACE"],
      [640, "HYDSYS CYLINDER"],
      [641, "HYDSYS HOSE"],
      [642, "HYDSYS PUMP"],
      [643, "HYDSYS ORING"],
      [644, "HYDSYS PTO"],
      [645, "HYDSYS MOTOR"],
      [646, "HYDSYS VALVE"],
      [647, "HYDSYS TANK"],
      [648, "HYDSYS ROTARY HEAD"],
      [650, "MECH ENGINE"],
      [651, "MECH AIR SYSTEM"],
      [652, "MECH COOLING SYS"],
      [653, "MECH EXHAUST SYS"],
      [654, "MECH FUEL SYSTEM"],
      [655, "MECH INDUCTION"],
      [660, "SERVICE 250HRS"],
      [661, "SERVICE 500HRS"],
      [662, "SERVICE 1000HRS"],
      [663, "SERVICE COMMISSION"],
      [664, "SERVICE CHANGE OUT"],
      [665, "SERVICE MIDLIFE"],
      [666, "SERVICE"],
      [667, "SERVICE REBUILD"],
      [668, "SERVICE OVERRUN"],
      [670, "STRUCT TRAY"],
      [671, "STRUCT CHASSIS"],
      [672, "STRUCT BUCKET"],
      [673, "STRUCT MAIN STRUCT"],
      [674, "STRUCT WEAR PACK"],
      [680, "TYRE MAINTENANCE"],
    ],
    "PL "
  ),
];

export const CODE: Record<number, Code> = {};
CODES.forEach((o) => {
  if (!CODE[o.code]) CODE[o.code] = o;
});

export const appliesTo = (o: Code, type: MType) =>
  o.ty === "*" || o.ty.includes(TL[type] || "A");

export const catLabel = (cat: CatKey) => CATS[cat].n + " · " + CATS[cat].tc;

/* ---- seed fleet: [make, model, fleet no., L/hr, type] ---- */
export const RAW: [string, string, string, number, MType][] = [
  ["Caterpillar", "785D", "MD011", 150, "Haul truck"],
  ["Caterpillar", "785D", "MD012", 150, "Haul truck"],
  ["XCMG", "XDE130", "MD017", 70, "Haul truck"],
  ["XCMG", "XDE130", "MD018", 70, "Haul truck"],
  ["Caterpillar", "777F", "MD032", 56, "Haul truck"],
  ["Caterpillar", "777F", "MD033", 56, "Haul truck"],
  ["Caterpillar", "777D", "HT90", 75, "Haul truck"],
  ["Caterpillar", "777D", "HT92", 75, "Haul truck"],
  ["Caterpillar", "6015B", "EX104", 82, "Excavator"],
  ["XCMG", "XE2000", "EX105", 105, "Excavator"],
  ["Hitachi", "1200-6", "EX92", 90, "Excavator"],
  ["XCMG", "XE335C", "HE018", 18, "Excavator"],
  ["Komatsu", "D375A-6", "DZ57", 57, "Dozer"],
];

export const DUMP_LOCATIONS = [
  "ROM Pad",
  "Crusher 1",
  "Crusher 2",
  "Waste Dump East",
  "Waste Dump West",
  "Low-grade Stockpile",
  "Topsoil Box",
];

export const WORK_AREAS = [
  "Pit North",
  "Pit South",
  "Pit East Cutback",
  "Push 4",
  "Blast Area 12",
  "Haul Road 3",
  "ROM Floor",
  "Workshop Bay",
];

/* ---- machine type icons (24×24 stroke) ---- */
export const ICON_PATHS: Record<string, string> = {
  T: '<path d="M3 8.5l10-2v7.5H3z"/><path d="M13 9.5h4.2l2.3 3.2V14H13z"/><circle cx="7" cy="17" r="2.2"/><circle cx="16.5" cy="17" r="2.2"/>',
  D: '<rect x="3" y="16" width="11" height="4" rx="2"/><path d="M5 16v-3.5h6V16"/><path d="M8.5 12.5 13.5 5l5.5 3"/><path d="M19 8l1.8 5.5h-4.3"/>',
  Z: '<rect x="3" y="15" width="12" height="4.5" rx="2.2"/><path d="M5.5 15v-4.5h6V15"/><path d="M11.5 12.5H18"/><path d="M19.5 8v11"/>',
  G: '<circle cx="5.5" cy="17" r="2"/><circle cx="11" cy="17" r="2"/><circle cx="19" cy="17" r="2"/><path d="M3.5 14.5h14l3 1.5"/><path d="M13 14.5V8.5h4v6"/><path d="M8 20.2h7"/>',
  R: '<path d="M10 3h4l-1 12h-2z"/><rect x="5" y="16" width="14" height="4" rx="2"/><path d="M12 15v-3"/>',
  A: '<rect x="3" y="8" width="11" height="6.5" rx="3"/><path d="M14 10h4l2.2 3.2V15H14z"/><circle cx="7" cy="17.5" r="2"/><circle cx="17" cy="17.5" r="2"/>',
};

/* ---- small formatting helpers ---- */
export const pad = (n: number) => String(n).padStart(2, "0");
export const ymd = (d: Date) =>
  d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
export const addDays = (s: string, n: number) => {
  const d = new Date(s + "T00:00:00");
  d.setDate(d.getDate() + n);
  return ymd(d);
};
export const todayStr = () => ymd(new Date());
export const fmt = (n: number, d = 0) =>
  Number.isFinite(n)
    ? n.toLocaleString(undefined, { minimumFractionDigits: d, maximumFractionDigits: d })
    : "–";
export const sgn = (n: number) => (n > 0 ? "+" : "") + fmt(n);
export const dl = (s: string, o?: Intl.DateTimeFormatOptions) =>
  new Date(s + "T00:00:00").toLocaleDateString(
    undefined,
    o || { weekday: "short", day: "numeric", month: "short" }
  );
export const longDate = (s: string) =>
  new Date(s + "T00:00:00").toLocaleDateString(undefined, {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
export const clock = (t: number) =>
  new Date(t).toLocaleTimeString(undefined, {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
export const dur = (ms: number) => {
  ms = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(ms / 3600);
  const m = Math.floor((ms % 3600) / 60);
  const s = ms % 60;
  return h ? h + ":" + pad(m) + ":" + pad(s) : m + ":" + pad(s);
};
export const hh = (ms: number) => fmt(ms / 3600000, 1);
export const pct1 = (x: number) => fmt(x * 100, 0) + "%";
