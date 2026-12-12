from app.engine.core import Ctx, Emp, Proc, Assign, Entry, WORK, WO, PH, LEAVE, COMP_OFF
from app.engine.generate import generate
from app.engine.validate import validate
from app.engine.changes import evaluate

M = "2027-01"          # Jan 2027: 1st is a Friday; Sundays = 3,10,17,24,31
BRANDS = {"b1": "Alpha", "b2": "Beta", "b3": "Gamma"}


def build(emps, procs, asg, holidays=None, leaves=None):
    return Ctx(M, emps, procs, asg, holidays or {}, leaves or {}, BRANDS)


def errors(issues, code=None):
    return [i for i in issues if i.severity == "ERROR" and (code is None or i.code == code)]


def test_single_resource_brand_on_leave_creates_critical_gap():
    ctx = build([Emp("e1", "Solo")], [Proc("p1", "b1", "CS", "ALL_365")], [Assign("e1", "p1")],
                leaves={("e1", "2027-01-12"): LEAVE})
    issues = validate(ctx, generate(ctx))
    gap = [i for i in errors(issues, "NO_COVERAGE") if i.date == "2027-01-12"]
    assert gap and "Unavailable: Solo (LEAVE)" in gap[0].message
    assert gap[0].suggestions  # the manager is told what to do


def test_relief_staff_is_pulled_in_automatically_for_leave():
    ctx = build([Emp("e1", "Solo"), Emp("r1", "Relief", is_floater=True)],
                [Proc("p1", "b1", "CS", "ALL_365")], [Assign("e1", "p1"), Assign("r1", "p1", "BACKUP")],
                leaves={("e1", "2027-01-12"): LEAVE})
    roster = generate(ctx)
    assert roster[("r1", "2027-01-12")].covering == ["p1"]
    assert not errors(validate(ctx, roster))


def test_three_person_brand_one_unavailable_remaining_cover():
    emps = [Emp("a", "A"), Emp("b", "B"), Emp("c", "C")]
    ctx = build(emps, [Proc("p1", "b1", "CS", "ALL_365")], [Assign(x, "p1") for x in "abc"],
                leaves={("a", "2027-01-12"): LEAVE})
    assert not errors(validate(ctx, generate(ctx)))


def test_min_staffing_two_with_one_unavailable_is_understaffed():
    emps = [Emp("a", "A"), Emp("b", "B")]
    ctx = build(emps, [Proc("p1", "b1", "CS", "ALL_365", min_coverage=2)], [Assign("a", "p1"), Assign("b", "p1")],
                leaves={("a", "2027-01-12"): LEAVE})
    issues = validate(ctx, generate(ctx))
    assert any(i.code == "UNDER_STAFFED" and i.date == "2027-01-12" for i in issues)


def test_public_holiday_rules():
    procs = [Proc("p1", "b1", "CS", "ALL_365"), Proc("p2", "b1", "NDR", "EXCEPT_HOLIDAYS")]
    ctx = build([Emp("e1", "E")], procs, [Assign("e1", "p1")], holidays={"2027-01-26": "Republic Day"})
    d = ctx.dates[25]
    assert ctx.required("p1", d) is True        # 365-day brand still works on the holiday
    assert ctx.required("p2", d) is False       # 'except holidays' process is closed


def test_sunday_rule_and_free_off():
    ctx = build([Emp("e1", "E")], [Proc("p1", "b1", "ACC", "EXCEPT_SUN_HOLIDAYS")], [Assign("e1", "p1")],
                holidays={"2027-01-26": "Republic Day"})
    roster = generate(ctx)
    assert not ctx.required("p1", ctx.dates[2])                 # Sunday Jan 3 closed
    assert roster[("e1", "2027-01-03")].status == WO            # automatic free off
    assert roster[("e1", "2027-01-26")].status == PH            # holiday off
    assert not errors(validate(ctx, roster))


def test_weekday_specific_minimum_staffing():
    emps = [Emp("a", "A"), Emp("b", "B"), Emp("c", "C")]
    proc = Proc("p1", "b1", "CS", "ALL_365", 1, weekday_min={5: 2, 6: 2})
    ctx = build(emps, [proc], [Assign(x, "p1") for x in "abc"])
    assert ctx.minreq("p1", ctx.dates[1]) == 2    # Sat Jan 2
    assert ctx.minreq("p1", ctx.dates[3]) == 1    # Mon Jan 4
    assert not errors(validate(ctx, generate(ctx)))


def test_employee_across_multiple_brands_creates_gaps_in_both():
    ctx = build([Emp("e1", "Multi")],
                [Proc("p1", "b1", "CS", "ALL_365"), Proc("p2", "b2", "CS", "ALL_365")],
                [Assign("e1", "p1"), Assign("e1", "p2")], leaves={("e1", "2027-01-12"): LEAVE})
    gaps = [i for i in errors(validate(ctx, generate(ctx)), "NO_COVERAGE") if i.date == "2027-01-12"]
    assert {i.process_id for i in gaps} == {"p1", "p2"}


def test_overlapping_assignment_double_booked_across_brands():
    emps = [Emp("r1", "Relief", is_floater=True)]
    procs = [Proc("p1", "b1", "CS", "ALL_365"), Proc("p2", "b2", "CS", "ALL_365")]
    ctx = build(emps, procs, [Assign("r1", "p1", "BACKUP"), Assign("r1", "p2", "BACKUP")])
    roster = generate(ctx)
    roster[("r1", "2027-01-12")] = Entry(WORK, True, ["p1", "p2"])
    assert any(i.code == "DOUBLE_BOOKED" for i in validate(ctx, roster))


def test_comp_off_is_respected_and_manual_work_on_it_is_flagged():
    ctx = build([Emp("a", "A"), Emp("b", "B")], [Proc("p1", "b1", "CS", "ALL_365")],
                [Assign("a", "p1"), Assign("b", "p1")], leaves={("a", "2027-01-13"): COMP_OFF})
    roster = generate(ctx)
    assert roster[("a", "2027-01-13")].status == COMP_OFF
    res = evaluate(ctx, roster, [{"employee_id": "a", "date": "2027-01-13", "status": WORK}])
    assert any(i["code"] == "WORKING_ON_LEAVE" for i in res["new_issues"])


def test_every_full_week_has_a_weekly_off_and_no_long_streaks():
    emps = [Emp("a", "A"), Emp("b", "B")]
    ctx = build(emps, [Proc("p1", "b1", "CS", "ALL_365")], [Assign("a", "p1"), Assign("b", "p1")])
    roster = generate(ctx)
    issues = validate(ctx, roster)
    assert not [i for i in issues if i.code in ("MISSING_WEEKLY_OFF", "MAX_CONSECUTIVE")]
    assert not errors(issues)


def test_different_calendars_inside_one_brand():
    procs = [Proc("p1", "b1", "CS", "ALL_365"), Proc("p2", "b1", "NDR", "EXCEPT_SUN_HOLIDAYS"),
             Proc("p3", "b1", "RET", "EXCEPT_HOLIDAYS")]
    ctx = build([Emp("e", "E")], procs, [Assign("e", "p1")], holidays={"2027-01-14": "Sankranti"})
    sunday, holiday = ctx.dates[2], ctx.dates[13]
    assert (ctx.required("p1", sunday), ctx.required("p2", sunday), ctx.required("p3", sunday)) == (True, False, True)
    assert (ctx.required("p1", holiday), ctx.required("p2", holiday), ctx.required("p3", holiday)) == (True, False, False)


def test_manual_edit_that_removes_only_worker_is_reported_and_original_untouched():
    ctx = build([Emp("e1", "Solo")], [Proc("p1", "b1", "CS", "EXCEPT_SUN_HOLIDAYS")], [Assign("e1", "p1")])
    roster = generate(ctx)
    before = roster[("e1", "2027-01-12")].status
    res = evaluate(ctx, roster, [{"employee_id": "e1", "date": "2027-01-12", "status": WO}])
    assert res["new_errors"] == 1
    assert roster[("e1", "2027-01-12")].status == before   # evaluation never mutates the saved roster


def test_locked_manual_entries_survive_regeneration():
    ctx = build([Emp("a", "A"), Emp("b", "B")], [Proc("p1", "b1", "CS", "ALL_365")],
                [Assign("a", "p1"), Assign("b", "p1")])
    first = generate(ctx)
    first[("a", "2027-01-20")] = Entry(WO, True, [])
    again = generate(ctx, preset=first)
    assert again[("a", "2027-01-20")].status == WO and again[("a", "2027-01-20")].locked