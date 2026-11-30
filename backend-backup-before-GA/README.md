# Timetable Backend – Optimized Timetable Generation for Efficient Classroom Utilization

Node.js + Express + MongoDB Atlas (Mongoose), plain JavaScript (CommonJS), MVC-style folders.

> **Status:** the backend generates a **valid** timetable (all hard constraints satisfied).
> It is **not optimized** – no optimization algorithm (e.g. Genetic Algorithm) has been implemented yet.
> The API responses say `"optimized": false` on purpose.

---

## 1. Adding this to your EXISTING project

1. Copy the folders `models/ controllers/ routes/ services/ middleware/ utils/ seed/ tests/` into your existing `backend/` folder.
2. **`.env` – do not replace it.** Your existing `.env` already works. It only needs a variable holding your Atlas connection string, named `MONGO_URI` (or `MONGODB_URI`), and optionally `PORT`. If your variable has a different name, change the one line `process.env.MONGO_URI || process.env.MONGODB_URI` in `config/db.js`. `.env.example` is only an example and contains no credentials.
3. **`config/db.js` / `server.js`** – if you want to keep your own working `db.js`, you can: it only has to export one async function that connects. Otherwise use the one provided. Replace your `server.js` with the provided one (it keeps port 5000 by default) or copy the `app.use(...)` route lines into yours.
4. **`package.json`** – keep yours; just add the `scripts` block from the provided one (`seed`, `test`, `test:api`, `dev`).
5. This project uses CommonJS (`require`). If your `package.json` contains `"type": "module"`, remove that line (or the code must be converted to `import`).

### Dependencies

You already have `express`, `mongoose` and `dotenv`. Nothing else is required.

```bash
npm install express mongoose dotenv          # only if something is missing
npm install --save-dev nodemon               # optional: auto-restart in development
```

Node.js 18 or newer is needed (for the built-in test runner and `fetch`).

### Start the server

```bash
npm start          # node server.js
npm run dev        # with nodemon (auto restart)
```

You should see `MongoDB connected (database: ...)` and `Server running on port 5000`.
Check it: open <http://localhost:5000/api/health>.

---

## 2. Folder structure

```
backend/
  config/db.js                    Atlas connection
  models/                         8 Mongoose models
  controllers/                    request handlers (one per module)
  routes/                         URL -> controller mapping
  services/
    constraintValidator.js        HARD constraints (pure functions)
    timetableGenerator.js         generator + pluggable strategies + soft-objective metrics
    utilizationCalculator.js      utilization formula (pure functions)
  middleware/
    errorHandler.js               central error handling + 404
    validateObjectId.js           rejects malformed ids
  utils/                          AppError, asyncHandler, crudFactory, constants
  seed/                           sample data + seed script
  tests/                          unit tests + API smoke test
  server.js
```

`utils/crudFactory.js` is an extra helper (not in your list): it builds the standard create / read / update / delete handlers once so the six simple controllers stay short and behave identically (whitelisted fields, immutable fields, 404/409 handling).

---

## 3. Model relationships

```
Faculty ◄──────────── Subject.faculty[]          (a subject can have several teachers)
   ▲  ▲
   │  └─────────────── FacultyAvailability.faculty
   │
   └──── Timetable.faculty ───┐
Section ◄─ Timetable.section ─┤   ONE Timetable document = ONE period of ONE class:
Subject ◄─ Timetable.subject ─┤   (section, subject, faculty, classroom, day, start, end)
Classroom ◄ Timetable.classroom ┘
Classroom ◄──────────── UtilizationResult.classroom
TimeSlot  (standalone: defines the weekly grid; Timetable stores day/start/end that must match a teaching slot)
```

* **Section ↔ Subject** is *not* a stored link. A section studies every subject with the **same department and semester**. This avoids a duplicate join table.
* **Timetable stores day/start/end** (as you specified) instead of a TimeSlot reference. The validator guarantees they match a real teaching `TimeSlot`.
* A lab session of 2 periods is stored as **2 consecutive Timetable documents**.
* Business ids (`facultyId`, `sectionId`, `subjectCode`, `roomId`) are unique, upper-cased and **cannot be changed after creation**. References between documents use MongoDB `_id` (ObjectId).
* Indexes: unique ids; unique `(day, startTime)` per section, per faculty and per classroom in `Timetable` (database-level safety net against double booking); unique time slots; unique availability records; lookup indexes on `department+semester`, `faculty`, `classroom+evaluationDate`.

---

## 4. Assumptions I made (please check them)

| # | Assumption |
|---|-----------|
| 1 | `academicYear` is free text (e.g. `"2026-2027"`). |
| 2 | A section studies all subjects with the same `department` and `semester`. |
| 3 | The working week = the days that have `teaching` time slots. Breaks/lunch are stored as slots with `slotType` `break`/`lunch` and are never used for classes. |
| 4 | Time is 24-hour `"HH:mm"`. Time slots on one day may not overlap. |
| 5 | A multi-period session (e.g. 2-period lab) must use **back-to-back** slots – it cannot span a break. |
| 6 | `periodsPerWeek` must be an exact multiple of `periodsPerSession`. |
| 7 | Practical/laboratory subjects always need a `laboratory` room; theory subjects may not use a laboratory. Allowed room types: `classroom`, `laboratory`, `lecture_hall`. |
| 8 | Faculty availability: no records = always available; an `unavailable` record blocks overlapping slots; if a teacher has at least one `available` record, they can **only** teach in slots fully covered by an `available` record. |
| 9 | One faculty member and one room are used for all periods of a session. |
| 10 | `Classroom.department` and `Classroom.facilities` are stored but **not enforced** yet. |
| 11 | No room-availability model exists, so every room is assumed available in every teaching slot. |
| 12 | There is no authentication (not requested). |

### Utilization calculation

```
utilization % = occupied teaching periods / total available teaching periods × 100
```

* **Period:** one teaching week.
* **Total available periods** of a room = number of `teaching` time slots in the week (breaks/lunch excluded).
* **Occupied periods** = distinct teaching slots where the room has a Timetable entry (a 2-period lab counts as 2).
* If there are 0 teaching slots the result is **0 %** (no division by zero). Rounded to 2 decimals.

### Hard constraints vs optimization objectives

| Hard constraints (must hold – enforced) | Optimization objectives (nice to have – only *measured*) |
|---|---|
| no faculty / classroom / section double booking | fewer idle periods in a section's day |
| capacity ≥ student count | same one-period subject not twice a day |
| lab ↔ laboratory room rule | fewer unused seats |
| faculty availability | *(future)* balance teacher workload, balance room usage, higher utilization |
| only valid teaching slots | |
| weekly periods not exceeded (and reported if not met) | |
| teacher assigned to subject, subject matches section | |

The current `greedy` strategy only guarantees the left column. `scoreTimetable()` *measures* the right column so a future algorithm can use it as a fitness function.

**Adding a Genetic Algorithm later:** write `services/geneticAlgorithm.js` exporting `(context) => ({ entries, unscheduled })`, call `registerStrategy('genetic', fn)`, then send `{"strategy": "genetic"}` to the generate endpoint. Nothing else changes. Only claim "optimized" after it is implemented **and evaluated** against the greedy baseline.

---

## 5. API reference

Base URL: `http://localhost:5000/api`. All bodies are JSON (`Content-Type: application/json`).
Success: `{ "success": true, "data": ... }`. Error: `{ "success": false, "message": "...", "details": [...] }`.

| Status | Meaning |
|---|---|
| 200 / 201 | OK / created |
| 400 | invalid input, malformed id, unknown field, immutable field change |
| 404 | record or referenced record not found, unknown URL |
| 409 | duplicate record, timetable clash, delete blocked by references |
| 422 | timetable entry breaks a rule (capacity, room type, availability, …) |
| 500 | unexpected server error (details are hidden from the client) |

### CRUD resources (identical pattern)

`GET /` · `GET /:id` · `POST /` · `PUT /:id` or `PATCH /:id` (both are partial updates) · `DELETE /:id`

| Resource | Path | Filters on `GET /` |
|---|---|---|
| Faculty | `/api/faculty` | `department`, `designation` |
| Sections | `/api/sections` | `department`, `academicYear`, `semester` |
| Subjects | `/api/subjects` | `department`, `semester`, `subjectType` |
| Classrooms | `/api/classrooms` | `roomType`, `department` |
| Time slots | `/api/timeslots` | `dayOfWeek`, `slotType` |
| Faculty availability | `/api/availability` | `faculty` (_id), `dayOfWeek`, `status` |

`GET` lists also accept `?page=1&limit=100` (max 500). Unknown body fields are rejected with 400, and `facultyId`, `sectionId`, `subjectCode`, `roomId` (and an availability record's `faculty`) cannot be changed.

### Example bodies

```json
// POST /api/faculty
{ "facultyId": "F007", "name": "Dr. Test Teacher", "department": "CSE",
  "email": "test.teacher@example.edu", "designation": "Professor" }

// POST /api/sections
{ "sectionId": "CSE-3C", "department": "CSE", "academicYear": "2026-2027",
  "semester": 3, "sectionName": "C", "studentCount": 50 }

// POST /api/classrooms
{ "roomId": "CR103", "roomName": "Classroom 103", "capacity": 60,
  "roomType": "classroom", "facilities": ["projector"] }

// POST /api/timeslots
{ "dayOfWeek": "Saturday", "startTime": "09:00", "endTime": "09:50", "slotType": "teaching" }

// POST /api/subjects   (faculty = array of Faculty _id values from GET /api/faculty)
{ "subjectCode": "CS305", "subjectName": "Computer Organization", "department": "CSE",
  "semester": 3, "subjectType": "theory", "periodsPerWeek": 3, "periodsPerSession": 1,
  "faculty": ["<faculty _id>"] }

// POST /api/availability
{ "faculty": "<faculty _id>", "dayOfWeek": "Friday", "startTime": "13:25",
  "endTime": "15:05", "status": "unavailable" }
```

### Timetable

| Method & path | Purpose |
|---|---|
| `GET /api/timetable` | list entries (readable, sorted Mon→Sun). Filters: `section`, `faculty`, `classroom` (ids), `dayOfWeek` |
| `GET /api/timetable/:id` | one entry |
| `POST /api/timetable` | add ONE period manually – all hard constraints checked |
| `PUT/PATCH /api/timetable/:id` | change an entry – result is re-validated |
| `DELETE /api/timetable/:id` | delete one entry |
| `DELETE /api/timetable?confirm=true` | delete the whole timetable (add `&section=<id>` for one section) |
| `POST /api/timetable/generate` | generate (see below) |
| `GET /api/timetable/validate` | audit the saved timetable: violations + sections/subjects with missing periods |

```json
// POST /api/timetable
{ "section": "<section _id>", "subject": "<subject _id>", "faculty": "<faculty _id>",
  "classroom": "<classroom _id>", "dayOfWeek": "Monday", "startTime": "09:00", "endTime": "09:50" }
```

A rejected entry returns 409 (clash) or 422 (other rule) with the list of reasons:

```json
{ "success": false, "message": "This timetable entry breaks one or more hard constraints",
  "details": [ { "type": "FACULTY_CLASH", "message": "The faculty member is already teaching another class at this time" } ] }
```

Violation types: `SECTION_CLASH`, `FACULTY_CLASH`, `CLASSROOM_CLASH`, `CAPACITY`, `ROOM_TYPE`, `FACULTY_AVAILABILITY`, `NOT_WORKING_SLOT`, `WEEKLY_LIMIT`, `FACULTY_NOT_ASSIGNED`, `SUBJECT_SECTION_MISMATCH`.

### Generation

```json
// POST /api/timetable/generate   (every field optional)
{ "strategy": "greedy", "sectionIds": ["<section _id>"], "replaceExisting": false, "dryRun": false }
```

* `dryRun: true` – computes and returns a readable `preview`, saves nothing. **Try this first.**
* If the chosen sections already have entries, it answers 409 unless `replaceExisting: true`.
* Entries of other sections are kept and respected (no teacher/room clashes with them).
* Response contains `stats`, `unscheduled` (with the reason for each period it could not place), `objectiveMetrics`, `validation`, and `"optimized": false`.

### Utilization

| Method & path | Purpose |
|---|---|
| `GET /api/utilization` (`?classroom=<id>`) | calculate now, nothing saved. Returns per-room results, an `overall` figure and the `assumptions` |
| `POST /api/utilization/evaluate` | calculate **and save** one `UtilizationResult` per classroom |
| `GET /api/utilization/history` (`?classroom=<id>&limit=50`) | saved results, newest first |

---

## 6. Testing

### a) Unit tests – no database needed

```bash
npm test
```

26 tests: every clash type, capacity, room type, availability, non-teaching slots, weekly limit, generator output (complete + validated), unschedulable demand, strategy plug-in, utilization maths incl. zero slots.

### b) Sample data

```bash
npm run seed          # adds the sample records, skips ones that already exist, deletes nothing
npm run seed:reset    # DELETES the 8 timetable collections first, then adds sample data
```

Sample data: 6 faculty, 3 sections, 9 subjects, 5 rooms, Mon–Fri slots (6 teaching periods/day + break + lunch) and 5 availability rules.

### c) API smoke test – invalid input + conflict detection against the running server

```bash
npm start            # terminal 1
npm run seed         # once
npm run test:api     # terminal 2   (needs an empty timetable; CLEAR=true lets it clear one)
```

It checks malformed ids (400), unknown ids (404), unknown/immutable fields (400), duplicates (409), invalid enums/times/capacity (400), faculty/room/section clashes (409), capacity / room type / availability / break-time violations (422), blocked deletes (409), dry-run, generation, re-validation and utilization.

### d) Manual try-out (Postman, Thunder Client or curl)

1. `POST /api/timetable/generate` with `{ "dryRun": true }` → look at `preview` and `unscheduled`.
2. `POST /api/timetable/generate` with `{}` → saves the timetable (201).
3. `GET /api/timetable/validate` → `isValid: true`, `isComplete: true`.
4. `GET /api/timetable?dayOfWeek=Monday`.
5. `GET /api/utilization` and `POST /api/utilization/evaluate`.
6. Try to break it: `POST /api/timetable` with the same teacher at the same time → 409.

---

## 7. Verify the data is really in MongoDB Atlas

1. Open <https://cloud.mongodb.com> → your project → **Database** → your cluster → **Browse Collections**.
2. Choose the database named in your connection string (the server prints it as `MongoDB connected (database: …)`).
3. You should see collections `faculties`, `sections`, `subjects`, `classrooms`, `timeslots`, `facultyavailabilities`, `timetables`, `utilizationresults`. Mongoose creates each collection on first insert; the unique indexes appear under the **Indexes** tab once the app has started.
4. After `npm run seed`, `faculties` should have 6 documents; after generation, `timetables` should have 42 documents.
5. Refresh the page after each API call. If the API says "saved" but Atlas is empty, you are looking at a different database or cluster than the one in your `.env`.
6. If you cannot see data: Atlas → **Network Access** must allow your IP, and your database user must have read/write rights.

---

## 8. Not implemented yet

* Any optimization algorithm (Genetic Algorithm, simulated annealing, …). Only the plug-in point exists and a basic valid generator.
* Soft objectives are measured (`scoreTimetable`) but not minimized.
* Room availability / maintenance windows, department-reserved rooms, room facilities matching.
* Teacher workload limits (max periods per day/week), preferred slots, lunch rules, consecutive-class limits.
* Electives, combined/merged sections, multiple sessions of one subject on the same day rules.
* Re-validation is not automatic when you edit a section's size, a room or a slot later – run `GET /api/timetable/validate`.
* Database transactions around generation (delete + insert is two steps; a failed insert cleans up but cannot restore replaced entries).
* Authentication/authorization, rate limiting, CORS (add `cors` when you build the frontend), API docs (Swagger), HTTP-level automated tests with a test database.

## 9. Honest note on what was verified

The pure logic (constraint validator, generator, utilization) is covered by the 26 unit tests above, and all files pass a syntax check and a module-wiring check. The Express/Mongoose layers (models, controllers, routes, error handler) could **not** be run against a real MongoDB in the environment where this was written, so please run `npm run seed` and `npm run test:api` on your machine and tell me about any failure.
