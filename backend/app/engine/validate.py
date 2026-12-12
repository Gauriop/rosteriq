"""Roster validator: works on ANY roster (generated or hand-edited)."""
from __future__ import annotations
from dataclasses import dataclass, field
from .core import (Ctx, WORK, WO, staffing, candidate_backups)

ERROR, WARNING = "ERROR", "WARNING"


@dataclass
class Issue:
    severity: str
    code: str
    message: str
    date: str | None = None
    process_id: str | None = None
    employee_id: str | None = None
    brand_id: str | None = None
    suggestions: list = field(default_factory=list)
    proposals: list = field(default_factory=list)

    @property
    def id(self) -> str:
        return f"{self.code}|{self.process_id or ''}|{self.employee_id or ''}|{self.date or ''}"

    def to_dict(self) -> dict:
        return {"id": self.id, "severity": self.severity, "code": self.code, "message": self.message,
                "date": self.date, "process_id": self.process_id, "employee_id": self.employee_id,
                "brand_id": self.brand_id, "suggestions": self.suggestions, "proposals": self.proposals}


def suggest_cover(ctx: Ctx, roster, pid, d):
    ds = d.isoformat()
    props, texts = [], []
    for eid in candidate_backups(ctx, roster, pid, d)[:4]:
        en = roster[(eid, ds)]
        brand = ctx.brand_of(pid)
        # one person covers the whole brand for the day: include every other short process they are assigned to
        extra = [q for q in ctx.procs if q != pid and ctx.brand_of(q) == brand and (eid, q) in ctx.role
                 and q not in en.covering and len(staffing(ctx, roster, q, d)) < ctx.minreq(q, d)]
        covering = sorted(set(en.covering + [pid] + extra))
        kind = "relief staff" if ctx.emps[eid].is_floater else "backup"
        label = f"Assign {ctx.emps[eid].name} ({kind}) to cover " + ", ".join(ctx.label(c) for c in covering)
        props.append({"label": label, "change": {"employee_id": eid, "date": ds, "status": WORK, "covering": covering}})
        texts.append(label)
    for eid in ctx.primaries[pid]:
        en = roster.get((eid, ds))
        if en and en.status == WO and not en.locked:
            texts.append(f"Move {ctx.emps[eid].name}'s weekly off away from {ds}")
    if not props:
        texts.append(f"No assigned backup is free on {ds}. Add a backup resource for {ctx.label(pid)}, "
                     "reschedule the leave, or accept the gap with a manager override.")
    return texts, props


def validate(ctx: Ctx, roster) -> list[Issue]:
    issues: list[Issue] = []

    # ---- per-employee rules ----
    for e in ctx.emps.values():
        for d in ctx.dates:
            ds = d.isoformat()
            en = roster.get((e.id, ds))
            if en is None:
                continue
            if en.status == WORK and (e.id, ds) in ctx.leaves:
                kind = "comp-off" if ctx.leaves[(e.id, ds)] == "COMP_OFF" else "approved leave"
                issues.append(Issue(ERROR, "WORKING_ON_LEAVE", f"{e.name} is rostered to work on {ds} but has {kind}.",
                                    ds, None, e.id))
            if en.covering:
                if en.status != WORK:
                    issues.append(Issue(ERROR, "DOUBLE_BOOKED", f"{e.name} is marked {en.status} on {ds} but is also assigned to cover work.",
                                        ds, en.covering[0], e.id, ctx.brand_of(en.covering[0])))
                brands = {ctx.brand_of(c) for c in en.covering if c in ctx.procs}
                if len(brands) > 1:
                    issues.append(Issue(ERROR, "DOUBLE_BOOKED", f"{e.name} is assigned to cover more than one brand on {ds}.",
                                        ds, en.covering[0], e.id))
                for c in en.covering:
                    if c not in ctx.procs or (e.id, c) not in ctx.role:
                        issues.append(Issue(ERROR, "INVALID_ASSIGNMENT",
                                            f"{e.name} is covering a process they are not assigned to on {ds}.",
                                            ds, c if c in ctx.procs else None, e.id))
                    elif not ctx.required(c, d):
                        issues.append(Issue(WARNING, "COVER_NOT_NEEDED",
                                            f"{e.name} is covering {ctx.label(c)} on {ds}, but that process is closed.",
                                            ds, c, e.id, ctx.brand_of(c)))

        # weekly off / consecutive days
        for week in ctx.weeks():
            if len(week) >= 7 and all(roster[(e.id, x.isoformat())].status == WORK for x in week):
                issues.append(Issue(WARNING, "MISSING_WEEKLY_OFF",
                                    f"{e.name} has no day off in the week starting {week[0].isoformat()}.",
                                    week[0].isoformat(), None, e.id))
        run = 0
        for d in ctx.dates:
            if roster[(e.id, d.isoformat())].status == WORK:
                run += 1
                if run == e.max_consecutive + 1:
                    issues.append(Issue(WARNING, "MAX_CONSECUTIVE",
                                        f"{e.name} works more than {e.max_consecutive} days in a row (from {d.isoformat()}).",
                                        d.isoformat(), None, e.id))
            else:
                run = 0

        # soft preference (reported once per employee per month)
                # only real weekly offs count; automatic offs on days all of the person's processes are closed do not
        wos = [d for d in ctx.dates if roster[(e.id, d.isoformat())].status == WO
               and (not ctx.own[e.id] or ctx.own_required(e.id, d))]
        if e.preferred_off and wos:
            hit = sum(1 for d in wos if d.weekday() in e.preferred_off)
            if hit * 2 < len(wos):
                names = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]
                pref = "/".join(names[i] for i in e.preferred_off)
                issues.append(Issue(WARNING, "PREFERENCE_VIOLATED",
                                    f"{e.name}: only {hit} of {len(wos)} weekly offs fall on the preferred day ({pref}). "
                                    "Required client coverage took priority.", None, None, e.id))

    # ---- coverage per process per day (mandatory) ----
    for pid in ctx.procs:
        for d in ctx.dates:
            need = ctx.minreq(pid, d)
            if need == 0:
                continue
            have = len(staffing(ctx, roster, pid, d))
            if have >= need:
                continue
            ds = d.isoformat()
            texts, props = suggest_cover(ctx, roster, pid, d)
            if have == 0:
                msg = f"{ctx.label(pid)} needs {need} on {ds} but nobody is working."
                code = "NO_COVERAGE"
            else:
                msg = f"{ctx.label(pid)} needs {need} on {ds} but only {have} working."
                code = "UNDER_STAFFED"
            blockers = []
            for eid in ctx.primaries[pid]:
                en = roster.get((eid, ds))
                if en and en.status != WORK:
                    blockers.append(f"{ctx.emps[eid].name} ({en.status})")
            if blockers:
                msg += " Unavailable: " + ", ".join(blockers) + "."
            issues.append(Issue(ERROR, code, msg, ds, pid, None, ctx.brand_of(pid), texts, props))
    return issues


def coverage_grid(ctx: Ctx, roster) -> dict:
    grid = {}
    for pid in ctx.procs:
        row = {}
        for d in ctx.dates:
            need = ctx.minreq(pid, d)
            if need:
                row[d.isoformat()] = [len(staffing(ctx, roster, pid, d)), need]
        grid[pid] = row
    return grid


def stats(ctx: Ctx, roster, issues) -> dict:
    req = cov = 0
    for row in coverage_grid(ctx, roster).values():
        for have, need in row.values():
            req += need
            cov += min(have, need)
    counts = {"WORK": 0, "WO": 0, "PH": 0, "LEAVE": 0, "COMP_OFF": 0}
    for en in roster.values():
        counts[en.status] = counts.get(en.status, 0) + 1
    return {"required_slots": req, "covered_slots": cov,
            "coverage_pct": round(100 * cov / req, 1) if req else 100.0,
            "errors": sum(1 for i in issues if i.severity == ERROR),
            "warnings": sum(1 for i in issues if i.severity == WARNING),
            "counts": counts}