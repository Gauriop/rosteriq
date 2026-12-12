"""What-if analysis: apply proposed changes to a copy and diff the validation results."""
from __future__ import annotations
import copy
from .core import Ctx, Entry, LEAVE, COMP_OFF
from .validate import validate


def apply_changes(ctx: Ctx, roster: dict, changes: list[dict]) -> None:
    for ch in changes:
        k = (ch["employee_id"], ch["date"])
        en = roster.get(k) or Entry()
        st = ch["status"]
        if st in (LEAVE, COMP_OFF):
            ctx.leaves[k] = st
        en.status = st
        en.locked = True
        en.covering = list(ch.get("covering") or [])
        roster[k] = en


def evaluate(ctx: Ctx, roster: dict, changes: list[dict]) -> dict:
    before = validate(ctx, roster)
    ctx2 = copy.copy(ctx)
    ctx2.leaves = dict(ctx.leaves)
    roster2 = copy.deepcopy(roster)
    apply_changes(ctx2, roster2, changes)
    after = validate(ctx2, roster2)
    b_ids, a_ids = {i.id for i in before}, {i.id for i in after}
    new = [i for i in after if i.id not in b_ids]
    resolved = [i for i in before if i.id not in a_ids]
    proposals = []
    for i in new:
        for p in i.proposals:
            proposals.append({**p, "for_issue": i.id})
    return {
        "new_issues": [i.to_dict() for i in new],
        "resolved_issues": [i.to_dict() for i in resolved],
        "proposals": proposals,
        "errors_before": sum(1 for i in before if i.severity == "ERROR"),
        "errors_after": sum(1 for i in after if i.severity == "ERROR"),
        "new_errors": sum(1 for i in new if i.severity == "ERROR"),
        "_after_ctx": ctx2, "_after_roster": roster2,
    }