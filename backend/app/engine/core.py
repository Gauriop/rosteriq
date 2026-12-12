"""Pure-Python scheduling domain. No database or web imports in this package."""
from __future__ import annotations
import calendar as pycal
from dataclasses import dataclass, field
from datetime import date

WORK, WO, PH, LEAVE, COMP_OFF = "WORK", "WO", "PH", "LEAVE", "COMP_OFF"
STATUSES = (WORK, WO, PH, LEAVE, COMP_OFF)

# Weekday convention everywhere: Monday=0 ... Sunday=6 (Python's date.weekday()).


@dataclass
class Emp:
    id: str
    name: str
    pod_id: str | None = None
    preferred_off: list[int] = field(default_factory=list)
    max_consecutive: int = 6
    is_floater: bool = False


@dataclass
class Proc:
    id: str
    brand_id: str
    type: str
    calendar: str = "EXCEPT_HOLIDAYS"  # ALL_365 | EXCEPT_HOLIDAYS | EXCEPT_SUN_HOLIDAYS
    min_coverage: int = 1
    weekday_min: dict[int, int] = field(default_factory=dict)
    day_overrides: dict[str, dict] = field(default_factory=dict)


@dataclass
class Assign:
    employee_id: str
    process_id: str
    role: str = "PRIMARY"  # PRIMARY | BACKUP


@dataclass
class Entry:
    status: str = WORK
    locked: bool = False
    covering: list[str] = field(default_factory=list)  # process ids covered beyond own duties (same brand only)


class Ctx:
    """Everything the engine needs for one month."""

    def __init__(self, month, employees, processes, assignments, holidays, leaves, brands=None):
        y, m = map(int, month.split("-"))
        self.month = month
        self.dates = [date(y, m, i) for i in range(1, pycal.monthrange(y, m)[1] + 1)]
        self.emps = {e.id: e for e in employees}
        self.procs = {p.id: p for p in processes}
        self.holidays = dict(holidays)          # iso -> name
        self.leaves = dict(leaves)              # (employee_id, iso) -> LEAVE | COMP_OFF
        self.brands = dict(brands or {})        # brand_id -> name
        self.role = {}
        self.primaries = {pid: [] for pid in self.procs}
        self.backups = {pid: [] for pid in self.procs}
        self.own = {eid: [] for eid in self.emps}
        for a in assignments:
            if a.employee_id not in self.emps or a.process_id not in self.procs:
                continue
            self.role[(a.employee_id, a.process_id)] = a.role
            if a.role == "PRIMARY":
                self.primaries[a.process_id].append(a.employee_id)
                self.own[a.employee_id].append(a.process_id)
            else:
                self.backups[a.process_id].append(a.employee_id)

    # ---- operating calendar (what the PROCESS needs), separate from employee schedule ----
    def required(self, pid: str, d: date) -> bool:
        p, ds = self.procs[pid], d.isoformat()
        ov = p.day_overrides.get(ds)
        if ov and ov.get("required") is not None:
            return bool(ov["required"])
        hol = ds in self.holidays
        if p.calendar == "ALL_365":
            return True
        if p.calendar == "EXCEPT_HOLIDAYS":
            return not hol
        if p.calendar == "EXCEPT_SUN_HOLIDAYS":
            return (not hol) and d.weekday() != 6
        return True

    def minreq(self, pid: str, d: date) -> int:
        if not self.required(pid, d):
            return 0
        p = self.procs[pid]
        ov = p.day_overrides.get(d.isoformat())
        if ov and ov.get("min_coverage") is not None:
            return int(ov["min_coverage"])
        if d.weekday() in p.weekday_min:
            return int(p.weekday_min[d.weekday()])
        return p.min_coverage

    def own_required(self, eid: str, d: date) -> list[str]:
        return [pid for pid in self.own.get(eid, []) if self.required(pid, d)]

    def label(self, pid: str) -> str:
        p = self.procs[pid]
        return f"{self.brands.get(p.brand_id, p.brand_id)} – {p.type}"

    def brand_of(self, pid: str) -> str:
        return self.procs[pid].brand_id

    def weeks(self) -> list[list[date]]:
        out, cur = [], []
        for d in self.dates:
            if cur and d.weekday() == 0:
                out.append(cur)
                cur = []
            cur.append(d)
        out.append(cur)
        return out


Roster = dict  # (employee_id, iso) -> Entry


def staffing(ctx: Ctx, roster: Roster, pid: str, d: date) -> list[str]:
    """Employees who actually count towards process `pid` on date `d`."""
    ds, out = d.isoformat(), []
    brand = ctx.brand_of(pid)
    for eid in ctx.primaries[pid] + ctx.backups[pid]:
        en = roster.get((eid, ds))
        if not en or en.status != WORK:
            continue
        if pid in en.covering:
            out.append(eid)
        elif ctx.role[(eid, pid)] == "PRIMARY" and all(ctx.brand_of(c) == brand for c in en.covering):
            out.append(eid)  # primaries only count if not deployed to a different brand
    return out


def candidate_backups(ctx: Ctx, roster: Roster, pid: str, d: date) -> list[str]:
    """Backup employees that can take on process `pid` on date `d` without breaking anything else."""
    ds, brand, res = d.isoformat(), ctx.brand_of(pid), []
    for eid in ctx.backups.get(pid, []):
        en = roster.get((eid, ds))
        if not en or en.status != WORK or pid in en.covering:
            continue
        if any(ctx.brand_of(c) != brand for c in en.covering):
            continue  # one person cannot be deployed to two brands in a day
        if not ctx.emps[eid].is_floater:
            ok = True
            for q in ctx.own_required(eid, d):
                if ctx.brand_of(q) == brand:
                    continue
                if len(staffing(ctx, roster, q, d)) - 1 < ctx.minreq(q, d):
                    ok = False
                    break
            if not ok:
                continue
        res.append(eid)
    return res