# Fleet Management System

**Live app:** [https://3000-igfb7by3srjeuga5xzkdp.e2b.app](https://3000-igfb7by3srjeuga5xzkdp.e2b.app)

Plan fuel use for a heavy equipment fleet and dispatch it live during a shift. Built for mine-site operations: a 24-hour fuel ceiling, a live dispatch board with TUM status codes, actual fuel tracking, and per-machine burn rates.

## Features

- **Dashboard** — fleet availability, planned vs. actual fuel, live shift donut, weekly fuel chart, alerts, and recent shifts at a glance.
- **Plan** — set a 24-hour fuel ceiling and allocate ready hours across Day and Night shifts using Equal, Priority, or Manual modes, with a live tank visualization and suggestions.
- **Dispatch** — drag machines onto the board, assign haul trucks to excavators, record TUM status codes live, and watch the shift timeline fill in. Dig-unit delays automatically push assigned trucks to `WAIT DIG UNIT`.
- **Actuals** — compare planned fuel against actual day/night consumption, enter dipsheet values, and analyze variance, cumulative fuel, and fuel by machine type.
- **Shifts** — every dispatch is saved automatically with availability, utilisation, production, and estimated fuel; reopen any shift in Dispatch.
- **Codes** — the full TUM status code book (OK Tedi Operations Metrics Book) with search and filters by category and machine type.
- **Burn rates** — fleet list with editable L/hr burn rates, status (Up / Standby / Down), and planning priority.
- **Exports** — styled Excel workbooks and print-ready PDF shift summaries, plus CSV/Excel exports for plans, actuals, and burn rates.
- **Theming** — dark and light dispatch-console themes with a graphite / bone / ignition-orange palette.

## Tech Stack

- **Next.js** (App Router) + **React 19** + **TypeScript**
- **Tailwind CSS v4** for styling
- **PostgreSQL** with **Drizzle ORM** for persistence
- **Recharts** for charts, **Motion** for transitions, **lucide-react** for icons
- **xlsx / xlsx-js-style** for Excel exports

## Getting Started

### Prerequisites

- Node.js 18+
- A PostgreSQL database

### Setup

1. Clone the repository:

   ```bash
   git clone https://github.com/bobbysabila/FMS.git
   cd FMS
   ```

2. Install dependencies:

   ```bash
   npm install
   ```

3. Configure the database connection in `.env`:

   ```env
   DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:5432/app_db
   ```

4. Apply the database schema:

   ```bash
   npx drizzle-kit push
   ```

5. Start the development server:

   ```bash
   npm run dev
   ```

   Open [http://localhost:3000](http://localhost:3000) in your browser.

## How It Works

- **Time usage model (TUM)** — every machine carries a status code during a shift. Codes map to Ready (`OT`), Delay (`OD`), Standby (`OS`), or Down (`BLO`, `BL`, `PL`). Availability = time not down; Utilisation = operating ÷ (operating + standby); Production = Ready time ÷ shift time.
- **Fuel estimation** — estimated fuel is operating hours multiplied by each model's burn rate (L/hr). Shift totals can be sent straight to Actuals.
- **Persistence** — the app state is saved in the browser and synchronized to PostgreSQL through `/api/state`, so the fleet, plans, shifts, and actuals survive reloads and devices.

## Project Structure

```
src/
├── app/            # Next.js App Router pages, layout, global styles, API routes
│   └── api/
│       ├── health/ # Health check endpoint
│       └── state/  # GET/POST application state (PostgreSQL)
├── components/     # Shared UI primitives, charts, timeline, shift summary
├── data/           # TUM codes, fleet seed data, locations, formatters
├── db/             # Drizzle ORM client and schema
├── lib/            # State store, exports, hooks, navigation
├── views/          # Dashboard, Plan, Dispatch, Actuals, Shifts, Codes, Rates
└── App.tsx         # App shell with navigation and theming
```

## License

This project is private and intended for internal fleet operations use.
