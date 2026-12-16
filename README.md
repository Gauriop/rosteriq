# RosterIQ: Smart Roster Management System

Built for the Datastraw AI + Tech Intern assessment. RosterIQ helps an operations manager plan, generate,
validate and change monthly rosters for many brands, processes and pods, and it **never silently produces an
invalid roster**: if coverage cannot be met, it says exactly where, why, and what could fix it.

|                        |                                                                                                           |
| ---------------------- | --------------------------------------------------------------------------------------------------------- |
| **Live app**           | https://rosteriq-blond-one.vercel.app                                                                     |
| **API (Swagger docs)** | https://rosteriq-bvvu.onrender.com/docs                                                                   |
| **GitHub**             | https://github.com/Gauriop/rosteriq                                                                       |
| **Demo login**         | `admin@rosteriq.demo` / `Admin@12345` (demo-only account, created by the seed)                            |
| **Stack**              | React + Vite (Vercel) · FastAPI + SQLAlchemy (Render) · PostgreSQL (Neon) · pure-Python scheduling engine |

> The backend runs on Render's free tier and sleeps when idle. The first request after a pause can take
> 30–60 seconds; after that it is fast.

## What it does

- **Master data, editable without code changes:** employees, brands, process types, brand-specific processes,
  pods and pod leads, and employee-to-process assignments (primary or backup).
- **Working rules per process:** operating calendar (365 days / daily except holidays / off Sundays and holidays),
  minimum staffing, different minimums on specific weekdays (e.g. weekends need 2), and rules for specific dates.
- **Availability:** preferred weekly offs, planned leaves with an approval status, comp-offs, public holidays.
- **Monthly roster generation** with a deterministic algorithm, plus **validation** of any roster.
- **Five views:** company, pod, brand, process, employee, each with coverage rows (working / needed per day).
- **Editing with impact analysis:** click any cell and see what the change breaks or fixes _before_ saving.
- **Handling changes:** the "What-if leave" tool shows the coverage impact of a leave and proposes backups.
- **Conflict log:** critical / warning / resolved, with filters and suggested resolutions.
- **Publishing is blocked** while critical conflicts exist; editing a published roster returns it to draft.
- Dashboard, reports, CSV export, change history, JWT login with salted password hashes.

## Architecture

```
React SPA (Vercel)  ──HTTPS/JSON──▶  FastAPI (Render)  ──SQLAlchemy──▶  PostgreSQL (Neon)
                                          │
                                          └── app/engine  (pure Python: no database or web imports)
                                               core.py      calendar rules + staffing counts
                                               generate.py  roster generator
                                               validate.py  validator + fix proposals
                                               changes.py   what-if analysis
```

The engine is deliberately free of database and web code. The API loads data, hands it to the engine, and saves
the result. That keeps the scheduling logic easy to unit test and easy to explain.

## Project structure

```
rosteriq/
├── Jenkinsfile                 CI/CD pipeline (see "CI/CD with Jenkins")
├── backend/
│   ├── app/
│   │   ├── main.py             FastAPI app, CORS, startup (create tables, admin user, seed)
│   │   ├── models.py           SQLAlchemy tables
│   │   ├── schemas.py          Pydantic request validation
│   │   ├── auth.py             scrypt password hashing + JWT
│   │   ├── seed.py             demo data: 40 employees, 25 brands, 5 pods
│   │   ├── services.py         database ⇄ engine bridge
│   │   ├── engine/             scheduling engine (pure Python)
│   │   └── routers/            auth, crud, roster, insights
│   ├── tests/                  26 tests (engine, seed, API)
│   ├── requirements.txt
│   └── .env.example
└── frontend/
    ├── src/
    │   ├── pages/              Overview, Employees, Brands, Processes, Pods, Availability,
    │   │                       Roster, Conflicts, Reports, Settings, Login
    │   ├── components/         Layout, generic CRUD page, change-impact dialog, UI kit
    │   └── api.js, hooks.js, utils.js, index.css
    ├── package.json, vite.config.js, vercel.json
    └── .env.example
```

## Data model (main tables)

`pods` · `employees` (pod, preferred_off, max_consecutive, is_floater) · `brands` · `process_types` ·
`processes` (brand + type + calendar + min_coverage + weekday_min + day_overrides) ·
`assignments` (employee ↔ process, PRIMARY | BACKUP, unique pair) · `holidays` ·
`leaves` (LEAVE | COMP_OFF, pending | approved | rejected) · `roster_entries` (employee, date, status, locked,
covering) · `roster_meta` · `roster_changes` (history) · `conflict_log` (open / resolved) · `admin_users` · `settings`.

Employees are deactivated, never deleted, so historical rosters stay intact.

## How the roster is generated

1. **Lock fixed facts:** approved leaves and comp-offs; days when _all_ of a person's processes are closed
   (a Sunday or a holiday) become automatic offs; manual edits are kept.
2. **Reserve cover for leaves first.** A leave is a fact and a weekly off is a choice, so leaves get backups first.
3. **Weekly offs, most constrained people first.** Each employee without an off in a full Mon–Sun week gets one,
   on the day with the lowest cost: coverage lost (1000 per uncovered slot, 30 if a backup can cover),
   fairness (spread offs across weekdays), and preference (−12 on a preferred weekday).
4. **Relief staff take their own offs last,** on days they are not covering anyone.
5. **Maximum consecutive working days** (default 6) is enforced with extra offs where needed.

Mandatory rules always outweigh preferences, because the coverage penalty is far larger than the preference bonus.

## How it is validated

`validate()` runs on any roster, generated or hand-edited, and returns issues:

- **Critical (mandatory):** nobody working on a required process, an under-staffed process, working during leave
  or comp-off, double-booked cover (two brands in one day), cover by someone not assigned to that process.
- **Warning (soft):** a missing weekly off, too many consecutive days, a preferred weekly-off day not honoured.

Each coverage gap states who is unavailable and lists concrete fixes (for example "Assign Farah Siddiqui (relief
staff) to cover Glowberry – CS, Glowberry – ACC"). `evaluate()` applies a change to a _copy_ of the roster,
re-validates, and diffs before and after, so the manager sees new and resolved conflicts before anything is saved.

## API overview

| Area               | Endpoints                                                                                                                                            |
| ------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| Auth               | `POST /api/auth/login` · `GET /api/auth/me` · `POST /api/auth/change-password`                                                                       |
| Master data (CRUD) | `/api/employees` · `/brands` · `/process-types` · `/processes` · `/pods` · `/assignments` · `/holidays` · `/leaves`                                  |
| Roster             | `GET /api/roster/{month}` · `POST …/generate` · `…/validate` · `…/evaluate` · `…/apply` · `…/publish` · `GET …/history` · `…/conflicts` · `…/export` |
| Insights           | `GET /api/dashboard` · `/api/reports` · `GET/PUT /api/settings`                                                                                      |

Full interactive documentation is at `/docs` on the API URL.

## Run locally

Requirements: Python 3.11 and Node 18+.

```bash
# backend (terminal 1)
cd backend
python -m venv .venv
.venv\Scripts\activate            # macOS/Linux: source .venv/bin/activate
python -m pip install -r requirements.txt
copy .env.example .env            # optional; the defaults use a local SQLite file
python -m uvicorn app.main:app --port 8000

# frontend (terminal 2)
cd frontend
copy .env.example .env
npm install
npm run dev                       # http://localhost:5173
```

The first start creates the tables, the admin user and the demo data. Set `DATABASE_URL` to a Postgres URL to use
PostgreSQL (Neon).

### Environment variables

| Backend (`backend/.env.example`) | Purpose                                            |
| -------------------------------- | -------------------------------------------------- |
| `DATABASE_URL`                   | SQLite by default; a `postgresql://…` URL for Neon |
| `JWT_SECRET`, `JWT_EXPIRE_HOURS` | token signing secret and lifetime                  |
| `CORS_ORIGINS`                   | comma-separated list of allowed frontend origins   |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD`  | demo administrator created on first start          |
| `AUTO_SEED`                      | `true` loads the demo data into an empty database  |

| Frontend (`frontend/.env.example`)      | Purpose                                                  |
| --------------------------------------- | -------------------------------------------------------- |
| `VITE_API_URL`                          | backend base URL (no trailing slash)                     |
| `VITE_DEMO_EMAIL`, `VITE_DEMO_PASSWORD` | optional: show a demo-credentials hint on the login page |

## Tests

```bash
cd backend
python -m pytest -q
```

26 tests cover: a single-resource brand on leave, a multi-employee brand with one person out, public-holiday and
Sunday rules, minimum and weekday-specific staffing, one person across several brands, double booking, comp-offs,
weekly offs and consecutive days, different calendars inside one brand, manual edits (validated, locked, and
kept on regeneration), publishing blocked while critical conflicts exist, authentication, CRUD and CSV export.
The same suite also passes against PostgreSQL (set `TEST_DATABASE_URL`; the tests drop all tables, so never point it
at a real database).

## CI/CD with Jenkins

The `Jenkinsfile` at the repository root defines the pipeline:

1. **Backend: install and test.** Creates a virtualenv, installs the requirements, and runs the 26 tests with a
   JUnit report.
2. **Frontend: install and build.** `npm ci` and `npm run build`.
3. **Deploy backend (Render).** Runs on `main` only, and only if stages 1 and 2 passed. It calls the Render deploy
   hook, which is stored as a Jenkins secret credential (`render-deploy-hook`) and never committed.
4. **Smoke test.** Polls `/api/health` of the live API until it responds.

The frontend is deployed by Vercel directly from GitHub pushes, so Jenkins gates the backend deploy.

![Jenkins pipeline](docs/jenkins-pipeline.png)

Jenkins runs locally in this project (a Windows service at `http://localhost:8080`), so it is not publicly
reachable; the screenshot and the demo video show it running. To reproduce: create a _Pipeline_ job, choose
_Pipeline script from SCM → Git_, use this repository and branch `*/main`, set the script path to `Jenkinsfile`, add
the `render-deploy-hook` credential, and adjust `PYTHON` and `API_HEALTH_URL` in the `Jenkinsfile` for your machine.

## Deployment

- **Database:** a Neon PostgreSQL project; the connection string is the `DATABASE_URL` variable on Render.
- **Backend:** Render web service with root directory `backend`, build command `pip install -r requirements.txt`,
  start command `uvicorn app.main:app --host 0.0.0.0 --port $PORT`, and variables `PYTHON_VERSION=3.11.9`,
  `DATABASE_URL`, `JWT_SECRET`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `CORS_ORIGINS`, `AUTO_SEED=true`.
- **Frontend:** Vercel project with root directory `frontend`, framework Vite, and `VITE_API_URL` pointing at the
  Render URL.

## Demo scenarios (seeded data)

1. **Generate** the roster for next month: 100% coverage and no critical conflicts.
2. **A brand with three employees (Heritage Tea):** the brand view shows daily coverage per process.
3. **A solo brand with no backup (NutriNest, Kabir Shah):** What-if leave shows a critical gap on CS and ACC with no
   backup free. Applying needs an explicit override, and publishing stays blocked.
4. **A solo brand with relief staff (Glowberry, Aarav Mehta):** What-if leave proposes relief staff, which applies
   with no new conflict.

## Assumptions

- Each employee gets **one weekly off per full Mon–Sun week**, with at most 6 consecutive working days.
- A weekly-off **preference is soft**; required coverage always wins. A specific day can be pinned by editing the
  roster cell, and manual edits are locked.
- A public holiday is an off for a person only if **all** their processes are closed that day.
- **Backups only count when pulled in,** and one person covers **one brand per day** (all of that brand's gaps).
- Approved leaves and comp-offs are blocking; pending and rejected ones are ignored by the generator.
- Rosters are monthly; partial weeks at month edges do not require a weekly off.
- No shift timings are modelled: a day is "working" or "off". Holidays are global rather than per brand.
- Names, brands and sample holidays are fictional.

## Known limitations

- The generator is a greedy heuristic: it is explainable and always validated, but not globally optimal.
- Single administrator role; there is no pod-lead approval workflow or notification system yet.
- Weekly offs are placed per week with no fairness memory across months.
- The free hosting tiers sleep when idle, so the first request can be slow.

---

# Tell us how you think

**1. How did you model employees, brands, processes, pods and their relationships?**
A _process_ is brand-specific: `Process = brand × process type`, and it owns the operating calendar and minimum
staffing. Employees link to processes through an `assignments` table (many-to-many, with role PRIMARY or BACKUP),
so one person can work several brands and one process can have several people. Pods group employees and have a
lead. The key separation is **demand versus supply**: a process calendar says when coverage is _needed_, and a
roster entry says what an _employee_ is doing. Coverage is computed by comparing the two.

**2. How does the system generate a roster and decide it satisfies the constraints?**
A deterministic greedy algorithm: lock fixed facts (leaves, closed days, manual edits), reserve backups for leaves,
then place weekly offs for the most constrained people first using a cost function (coverage loss ≫ fairness >
preference), then relief staff, then consecutive-day limits. Satisfaction is **not assumed**: a separate validator
recomputes staffing for every process and day from the final roster and reports any gap. The validator also checks
hand-edited rosters, so the same rules apply to automatic and manual changes.

**3. How did you handle single-resource brands versus multi-employee brands?**
A single-resource brand has no slack: any weekly off or leave removes all of its coverage. The generator therefore
prefers days when the brand is closed (for example Sunday for Mon–Sat brands) and otherwise books a **relief-pool
person attached as a backup to all of that brand's processes**. Multi-employee brands are counted per process:
slack lets teammates cover for each other, shared processes use a minimum above 1 (or a weekday-specific one), and
offs are staggered so the minimum holds on every required day.

**4. What happens when an employee who manages all processes for a brand is unavailable on a required day?**
If a free backup exists, the system assigns or proposes them as cover for the whole brand that day. If none is free,
it raises a **critical NO_COVERAGE conflict** for each affected process, names who is unavailable, lists what could
fix it, and blocks publishing. In the What-if tool the manager sees this before saving, and can save only by
explicitly accepting the gap (a recorded override).

**5. How does it handle conflicting requirements or insufficient staffing?**
It separates **mandatory** rules (coverage, leave, no double booking) from **soft** ones (preferences, consecutive
days, weekly-off presence). Mandatory rules win automatically, and soft violations become warnings. When the
requirements cannot all be met, the roster is still saved but the gap is flagged as critical with an explanation and
suggestions, never hidden. The conflict log tracks each issue as open or resolved.

**6. What did you automate, and what stays under human control?**
Automated: weekly-off placement, backup assignment, validation, impact analysis, conflict tracking, and proposing
fixes. Human-controlled: approving leave, choosing between proposed covers, overriding a gap, manual cell edits
(which are locked so regeneration does not undo them), and publishing. Those decisions carry client commitments and
accountability, and they depend on context the system does not have.

**7. If the company doubled its team and brand count, what would you change?**
Generation would move to a background job and work per pod. Validation after a change would be incremental (only the
affected processes and days) instead of a full recompute. The data layer would get indexes, pagination and caching.
For global fairness and optimality I would add a constraint solver (for example OR-Tools CP-SAT) behind the same
validator, and add roles (pod leads versus the operations manager) and per-tenant separation.

**8. If you had one more week, what would you improve first?**
First, a pod-lead approval workflow with notifications when a published roster changes. Second, fairness across
months (who worked more weekends) and a comparison of alternative roster plans. Third, shift timings instead of
whole-day statuses. Fourth, browser end-to-end tests in CI and Excel export.
