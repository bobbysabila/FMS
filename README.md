# Fleet Management System

**Live site (GitHub Pages):** [https://bobbysabila.github.io/FMS/](https://bobbysabila.github.io/FMS/)

The root `index.html` is the entry point for GitHub Pages; it loads hashed ES-module chunks from `pages-assets/` and self-hosted fonts from `fonts/`. Deploy the generated root output together using **Source: Deploy from a branch** → **`main` / `/ (root)`**. All fleet machines, operators (with ID numbers and crews), model qualifications, plans, dispatches, actuals, and equipment-log reports persist in `localStorage` on GitHub Pages and also sync with PostgreSQL when running the Next.js server.

Plan fuel use for a heavy equipment fleet and dispatch it live during a shift. Built for mine-site operations: a 24-hour fuel ceiling, a live dispatch board with TUM status codes, actual fuel tracking, and per-machine burn rates.

## Features

- **Dashboard** — fleet availability, planned vs. actual fuel, live shift donut, weekly fuel chart, alerts, and recent shifts at a glance.
- **Plan** — set a 24-hour fuel ceiling and allocate ready hours across Day and Night shifts using Equal, Priority, or Manual modes, with a live tank visualization and suggestions.
- **Dispatch** — drag machines onto the board, assign haul trucks to excavators, and watch the shift timeline fill in. The board header summarizes on-shift counts by machine type and model, plus truck counts and IDs by dump, with End/Reopen shift actions kept at the right. Dump assignments include trucks attached to excavators; the truck location selector also shows these counts. Bulk truck reassignment supports either ticking assigned-truck boxes or Ctrl/⌘-clicking their cards. On each machine, choose a TUM colour filter (Ready/green, Delay/yellow, Standby/blue, Down/red) to show only applicable status descriptions in the code picker. Selecting a description records the status immediately; add or edit an optional comment inline on the machine card without a pop-up. Choosing a colour alone does not record a status. Work location is typed in for non-truck units, and dig units also carry a **Source location** for their specific working area. Dig-unit delays automatically push assigned trucks to `WAIT DIG UNIT`.
- **Fuel usage (estimate)** — a Reports tab comparing planned fuel against SMU-derived estimates per shift and machine, with variance, cumulative fuel, and machine-type analysis. SMU readings entered in Equipment logs sync here automatically.
- **Shifts** — every dispatch is saved automatically with availability, utilisation, production, and estimated fuel; reopen any shift in Dispatch.
- **Operators** — add operators by first name, last name, ID number, and crew, then tick the machine models they can operate. To remove someone, use the trash icon next to their name and confirm. Removed operators are no longer offered for new Dispatch assignments; existing shift records are unchanged.
- **Reports** — editable equipment logs for each date, shift, and machine. All active fleet machines have tabs by default except **HE018**, even when they have not been dispatched. Use **Add tab** to show a hidden machine (or opt in to HE018), the **×** beside a tab to hide it without deleting its report, and **Restore default tabs** to reset the selection. Day and Night tab preferences are saved separately. Logs include qualified operator selection and interval-by-interval corrections with **Restore original**, SMU readings, a 15-minute TUM grid with drag-to-fill, source rows, category totals, per-activity comments, Dispatch status comments, a shift-summary tab, and printing. **Adhoc (Monthly)** lets you choose the assets included each month and provides auto-saved daily Day/Night rows for start/finish meter readings, ready/standby and availability hours, tons, operator, location, department, comments, and load, with a per-month editable Standby heading and Excel export.
- **Codes** — the full TUM status code book (OK Tedi Operations Metrics Book) with search and filters by category and machine type.
- **Burn rates** — add or remove machines and edit burn rates, status, and planning priority. Each new make/model gets an **Operates** column automatically; matching machines share one column. When the last active unit for a model is removed, its column hides and any qualifications stay saved for that model. Removed machines remain visible in recorded shifts.
- **Exports** — styled Excel workbooks and print-ready PDF shift summaries, plus CSV/Excel exports for plans, actuals, and burn rates.
- **Theming** — dark and light dispatch-console themes with a graphite / bone / ignition-orange palette.

## PWA and icons

The app installs as a PWA named **FMS** with the orange-and-white droplet icon: `public/manifest.webmanifest`, `public/icons/icon-192.png`, `public/icons/icon-512.png`, `public/icons/maskable-512.png`, `public/favicon.png`, and `public/apple-touch-icon.png`. `scripts/build-pages.mjs` copies these next to the generated `index.html`, versions the icon URLs, and sets the installed app ID/start URL/scope to `/FMS/`. The generated `404.html` sends stale project-page launch paths back to [https://bobbysabila.github.io/FMS/](https://bobbysabila.github.io/FMS/). Rebuild and deploy the Pages bundle after changing the icons or manifest.

## Updating GitHub Pages

After editing the source, run `npm install` and `node scripts/build-pages.mjs`, then commit the regenerated root `index.html`, `.nojekyll`, `pages-assets/`, `fonts/`, and PWA assets along with the source changes. Keep Pages set to **Deploy from a branch → main → / (root)**. The browser-hosted version saves data on that browser/device; hiding a report tab does not delete its log.

## Selected UI options

- **Add operator:** Option B
- **Operator roster:** Option A
- **Add machine:** Option A

## Tech Stack

- **Next.js** (App Router) + **React 19** + **TypeScript**
- **Tailwind CSS v4** for styling
- **PostgreSQL** with **Drizzle ORM** for persistence
- **Recharts** for charts, **Motion** for transitions, **lucide-react** for icons
- **xlsx / xlsx-js-style** for Excel exports

## Getting Started

### Prerequisites

- Node.js 20.9+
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

4. Apply the database schema. Run this again when upgrading an existing deployment to enable machine and operator management:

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
│       ├── state/  # GET/POST application state (PostgreSQL)
│       ├── machines/                # Active and archived fleet records
│       ├── operators/               # Operator roster and model qualifications
│       └── operator-qualifications/ # Save operator eligibility by machine model
├── components/     # Shared UI primitives, charts, timeline, shift summary
├── data/           # TUM codes, fleet seed data, locations, formatters
├── db/             # Drizzle ORM client and schema
├── lib/            # State store, exports, hooks, navigation
├── views/          # Dashboard, Plan, Dispatch, Actuals, Shifts, Reports, Codes, Operators, Rates
└── App.tsx         # App shell with navigation and theming
```

## License

This project is private and intended for internal fleet operations use.
