# Timetable Manager - Frontend (React + Vite)

A dashboard for your existing Express/MongoDB backend. It adds **no** backend code and changes **no** backend file.

## 1. Set it up (first time only)

1. Make sure Node.js 18 or newer is installed. In a VS Code terminal run `node -v`.
2. Put this `frontend` folder **next to** your `backend` folder:
   ```
   your-project/
     backend/
     frontend/     <- this folder
   ```
3. Open a **new terminal** in VS Code (Terminal > New Terminal) and run:
   ```bash
   cd frontend
   npm install
   ```
   This downloads React, Vite, the router, the charts and the icons into `frontend/node_modules` (it takes a minute).

## 2. Run everything (two terminals)

**Terminal 1 - backend** (as you already do):
```bash
cd backend
npm start
```
Wait for `MongoDB connected` and `Server running on port 5000`. If your database is empty, load the sample data once with `npm run seed`.

**Terminal 2 - frontend:**
```bash
cd frontend
npm run dev
```
Open **http://localhost:5173** in your browser. The bottom of the left sidebar shows a green dot when the backend answers.

## 3. How the frontend talks to the backend

Your backend has no CORS settings, so the browser must not call port 5000 directly. Instead:

* The frontend calls `/api/...` on its own address (port 5173).
* `vite.config.js` forwards every `/api` request to `http://localhost:5000`.
* So no backend change is needed, and nothing secret is in the frontend (the MongoDB string stays in the backend `.env`).

To use a different backend address, copy `.env.example` to `.env` and change `VITE_BACKEND_URL`, then restart `npm run dev`.

## 4. Pages and the endpoints they use

| Page | Backend endpoints used |
|---|---|
| Dashboard | `GET /classrooms`, `/sections`, `/timetable`, `/utilization`, `/utilization/history` |
| Generate Timetable | `GET /sections`, `/timeslots`, `/timetable`; `POST /timetable/generate` |
| View Timetable | `GET /timetable?section=|faculty=|classroom=`, `/timetable/validate`, `/sections`, `/faculty`, `/classrooms`, `/subjects`, `/timeslots` |
| Classroom Utilization | `GET /utilization`, `/classrooms`, `/timetable`, `/timeslots`, `/utilization/history`; `POST /utilization/evaluate` |
| Algorithm Comparison | `POST /timetable/generate` twice (greedy, genetic) with `dryRun: true` |
| Manage Data | `GET/POST/PATCH/DELETE` on `/sections`, `/subjects`, `/faculty`, `/classrooms`, `/timeslots`, `/availability` |

## 5. Things the backend does not provide (and what the frontend does instead)

1. **Choosing days/time slots for one generation run** - the backend always uses every teaching slot. The Generate page shows them read-only; to change them edit **Manage Data > Time slots**. *Backend work needed:* accept `days` / `slotIds` in `POST /timetable/generate`.
2. **A comparison endpoint** - `npm run compare` only works offline in the terminal. The Comparison page runs both algorithms live as dry runs. "Rooms used" and "utilization of used rooms" are computed in the browser from the generated periods; execution time is the browser's request time. *Backend work needed (optional):* a `GET /compare` endpoint returning the same table.
3. **Saved unscheduled-session reasons** - the backend reports them only in the generate response, so the Generate page shows them right after a run. View Timetable shows missing periods (required vs scheduled) from `/timetable/validate`.
4. **Activity log** - the dashboard's "Recent timetable activity" is built from `createdAt` timestamps of timetable entries and saved utilization snapshots. It is not a true audit log. *Backend work needed:* an activity/audit collection.
5. **GA time-limit warning** - when the genetic algorithm stops at its time limit, the backend only writes a warning to its own terminal. *Backend work needed:* include the GA report in the generate response.
6. **The backend still returns `optimized: false`** for every strategy. The frontend never says "optimized" unless real results support it.

## 6. Folder guide

```
src/
  api/          client.js (the only fetch), index.js (one function per endpoint)
  hooks/        useAsync.js (load data + loading/error state)
  utils/        format.js, timetable.js (grid + comparison maths), activity.js
  config/       resources.jsx (fields/columns of each Manage Data tab)
  components/
    ui/         Button, Card, Alert, Modal, Toast, ... (reusable)
    layout/     AppLayout (navy sidebar)
    charts/     recharts wrappers
    timetable/  TimetableGrid
    data/       ResourceManager (generic table + add/edit/delete form)
  pages/        one file per page
  styles/       global.css (colours are CSS variables at the top)
```

## 7. Troubleshooting

* **"Backend not reachable" / red dot** - the backend is not running. Start it in Terminal 1.
* **`npm install` fails** - check `node -v` is 18+, and your internet connection.
* **Port 5173 busy** - Vite picks the next free port and prints it. Use the address it prints.
* **Changed `.env`** - stop and restart `npm run dev`.
* **"Cannot delete: ... used in the timetable"** - this is the backend protecting your data. Delete the timetable entries first (or regenerate with "Replace existing timetable").
* **Generation says timetable already exists (409)** - tick "Replace existing timetable", or use "Preview only".
* **Build for production** - `npm run build` creates `dist/`. (The production build needs its own proxy or CORS on the backend, because the Vite proxy only exists in `npm run dev`.)

## 8. What was and was not verified

The frontend was written without the ability to install React/Vite in the authoring environment, so it has **never been opened in a browser**. What was checked: every file parses, all of your own imports resolve (bundle check with stand-in packages), and the calculation helpers were run against your real backend generator - the browser-side "rooms used" and utilization values matched the backend's own utilization calculator exactly. Package-specific details (chart props, icon names in `lucide-react`) could not be checked, so if `npm run dev` shows an error, send me the message and I will fix it.
