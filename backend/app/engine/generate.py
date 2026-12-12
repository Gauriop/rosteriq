"""Deterministic roster generator (greedy, most-constrained-first, cost based)."""
from __future__ import annotations
from .core import (Ctx, Entry, WORK, WO, PH, staffing, candidate_backups)


def generate(ctx: Ctx, preset: dict | None = None) -> dict:
    preset = preset or {}
    roster: dict = {}
    cover_count = {eid: 0 for eid in ctx.emps}
    wo_count = {d.isoformat(): 0 for d in ctx.dates}

    # ---- 1. lock fixed facts: leaves, comp-offs, closed days, manual (locked) entries ----
    for e in ctx.emps.values():
        for d in ctx.dates:
            ds, k = d.isoformat(), (e.id, d.isoformat())
            pre = preset.get(k)
            if pre is not None and pre.locked:
                roster[k] = Entry(pre.status, True, list(pre.covering))
                if pre.status == WO:
                    wo_count[ds] += 1
            elif k in ctx.leaves:
                roster[k] = Entry(ctx.leaves[k])
            elif ctx.own[e.id] and not ctx.own_required(e.id, d):
                # every process this person works on is closed -> a "free" off (holiday or Sunday)
                roster[k] = Entry(PH if ds in ctx.holidays else WO)
            else:
                roster[k] = Entry(WORK)

    def fill_cover(pid, d):
        ds = d.isoformat()
        while len(staffing(ctx, roster, pid, d)) < ctx.minreq(pid, d):
            cands = candidate_backups(ctx, roster, pid, d)
            if not cands:
                return
                        # prefer a person already covering this brand today (one person per brand-day), then relief staff, then least used
            cands.sort(key=lambda b: (0 if roster[(b, ds)].covering else 1, 0 if ctx.emps[b].is_floater else 1, cover_count[b], b))
            b = cands[0]
            roster[(b, ds)].covering.append(pid)
            cover_count[b] += 1

    def cost(e, d):
        ds = d.isoformat()
        c = 0.0
        for pid in ctx.own_required(e.id, d):
            need = ctx.minreq(pid, d)
            have = staffing(ctx, roster, pid, d)
            remain = len(have) - (1 if e.id in have else 0)
            if remain < need:
                short = need - remain
                avail = len(candidate_backups(ctx, roster, pid, d))
                c += 30 * min(short, avail) + 1000 * max(0, short - avail)
        c += 1000 * len(roster[(e.id, ds)].covering)   # never leave a day where this person is covering
        c += 2 * wo_count[ds]                           # spread offs across the month (fairness)
        if d.weekday() in e.preferred_off:
            c -= 12                                     # soft preference
        c += d.weekday() * 0.01                         # deterministic tie-break
        return c

    def give_wo(e, dates):
        cands = [d for d in dates if roster[(e.id, d.isoformat())].status == WORK
                 and not roster[(e.id, d.isoformat())].locked]
        if not cands:
            return False
        d = min(cands, key=lambda x: cost(e, x))
        ds = d.isoformat()
        en = roster[(e.id, ds)]
        lost = list(en.covering)
        en.status, en.covering = WO, []
        wo_count[ds] += 1
        for pid in ctx.own_required(e.id, d):
            fill_cover(pid, d)
        for pid in lost:
            fill_cover(pid, d)
        return True

    def tightness(e):
        t = 0
        for d in ctx.dates:
            for pid in ctx.own_required(e.id, d):
                if len(ctx.primaries[pid]) <= ctx.minreq(pid, d):
                    t += 1
        return -t

    def weekly_offs(emps):
        for e in emps:
            for week in ctx.weeks():
                if len(week) >= 7 and all(roster[(e.id, d.isoformat())].status == WORK for d in week):
                    give_wo(e, week)

    regulars = sorted([e for e in ctx.emps.values() if not e.is_floater], key=lambda e: (tightness(e), e.id))
    floaters = sorted([e for e in ctx.emps.values() if e.is_floater], key=lambda e: e.id)

    # ---- 2. gaps caused by leaves / comp-offs are fixed facts: reserve backups for them FIRST ----
    for pid in ctx.procs:
        for d in ctx.dates:
            fill_cover(pid, d)
    # ---- 3. weekly offs, most constrained people first (they get the safest days) ----
    weekly_offs(regulars)
    for pid in ctx.procs:
        for d in ctx.dates:
            fill_cover(pid, d)
    # ---- 4. relief staff take their own offs last, on days they are not covering ----
    weekly_offs(floaters)
    # ---- 5. enforce max consecutive working days ----
    for e in ctx.emps.values():
        for _ in range(12):
            run, bad = [], None
            for d in ctx.dates:
                if roster[(e.id, d.isoformat())].status == WORK:
                    run.append(d)
                    if len(run) > e.max_consecutive:
                        bad = list(run)
                        break
                else:
                    run = []
            if not bad or not give_wo(e, bad):
                break
    for pid in ctx.procs:
        for d in ctx.dates:
            fill_cover(pid, d)
    return roster