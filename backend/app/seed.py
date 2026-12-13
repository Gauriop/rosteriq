"""Realistic demo dataset: 40 employees, 25 brands (80% single-resource), 5 pods."""
from datetime import date, timedelta
from . import models as m

NAMES = [
    "Aarav Mehta", "Diya Nair", "Kabir Shah", "Isha Verma", "Rohan Iyer", "Ananya Rao", "Vihaan Joshi",
    "Meera Kulkarni", "Arjun Patil", "Sneha Desai", "Karan Malhotra", "Pooja Singh", "Aditya Kapoor",
    "Riya Sharma", "Nikhil Bhat", "Tanvi Gupta", "Yash Chavan", "Priya Menon", "Siddharth Roy",
    "Neha Jain", "Manav Sethi", "Kavya Reddy", "Harsh Agarwal", "Simran Kaur", "Omkar Pawar",
    "Shruti Naik", "Dev Khanna", "Aisha Khan", "Varun Bose", "Lakshmi Pillai", "Rahul Deshmukh",
    "Tara Fernandes", "Zoya Ansari", "Imran Qureshi", "Gauri Kale", "Ishaan Trivedi", "Mansi Joshi",
    "Rajat Nambiar", "Farah Siddiqui", "Jay Thakkar",
]
POD_NAMES = ["Alpha", "Bravo", "Charlie", "Delta", "Echo"]
SOLO_BRANDS = [
    "Glowberry", "UrbanThread", "NutriNest", "PetPlush", "Kalaa Kraft", "BrewBox", "FitFuel", "Aurelia Jewels",
    "TinyTots", "LeafLore", "Zenwear", "SnackSutra", "HomeHaven", "Bloom & Co", "GadgetGully", "Velvet Vows",
    "SpiceRoute", "AquaPure", "Ink & Oak", "TrailMate",
]
MULTI_BRANDS = ["MegaMart Fashion", "Heritage Tea", "LumiSkin", "CartKing", "FreshCrate"]
FLOATERS = [f"e{n}" for n in range(33, 41)]   # 8 relief staff


def next_month_start(today=None) -> date:
    t = today or date.today()
    return date(t.year + (t.month == 12), 1 if t.month == 12 else t.month + 1, 1)


def seed_database(db, today=None) -> None:
    pad = lambda n: f"{n:02d}"  # noqa: E731
    base = next_month_start(today)

    # ---- pods & employees ----
    for i, n in enumerate(POD_NAMES):
        db.add(m.Pod(id=f"p{i+1}", name=f"Pod {n}", lead_id=f"e{pad(i+1)}"))
    for i, name in enumerate(NAMES):
        eid = f"e{pad(i+1)}"
        first, last = name.lower().split()
        floater = eid in FLOATERS
        desig = "Pod Lead" if i < 5 else ("Relief Associate" if floater else ("Senior Associate" if i % 4 == 0 else "Support Associate"))
        db.add(m.Employee(
            id=eid, name=name, email=f"{first}.{last}@rosteriq.demo", designation=desig, pod_id=f"p{(i % 5) + 1}",
            preferred_off=[6] if i % 3 == 0 else [2] if i % 3 == 1 else [0, 1],
            max_consecutive=6, is_floater=floater, active=True))

    for code, nm, ds in [("CS", "Customer Support", "Inbound tickets, chats and calls"),
                         ("ACC", "Abandoned Cart Conversion", "Recover abandoned carts"),
                         ("NDR", "Non-Delivery Report", "Resolve failed deliveries"),
                         ("RET", "Retention", "Repeat-purchase and win-back outreach")]:
        db.add(m.ProcessType(code=code, name=nm, description=ds))

    all_brands = SOLO_BRANDS + MULTI_BRANDS
    for i, name in enumerate(all_brands):
        db.add(m.Brand(id=f"b{pad(i+1)}", name=name, description=f"{name} D2C store operations", active=True))

    procs, asg = [], []
    counter = {"p": 0, "a": 0}

    def add_proc(brand, typ, cal, mn=1, wmin=None):
        counter["p"] += 1
        pid = f"pr{pad(counter['p'])}"
        procs.append(dict(id=pid, brand=brand, cal=cal, mn=mn, wmin=wmin or {}))
        db.add(m.Process(id=pid, brand_id=brand, type=typ, calendar=cal, min_coverage=mn,
                         weekday_min={str(k): v for k, v in (wmin or {}).items()}, day_overrides={}, active=True))
        return pid

    def assign(emp, pid, role="PRIMARY"):
        counter["a"] += 1
        asg.append((emp, pid, role))
        db.add(m.Assignment(id=f"a{counter['a']:03d}", employee_id=emp, process_id=pid, role=role))

    # ---- 20 single-resource brands: ONE employee handles ALL processes of the brand ----
    for i in range(20):
        brand, emp = f"b{pad(i+1)}", f"e{pad(i+1)}"
        cs_cal = ["ALL_365", "EXCEPT_HOLIDAYS", "EXCEPT_SUN_HOLIDAYS"][i % 3]
        assign(emp, add_proc(brand, "CS", cs_cal))
        if i % 5 != 4:
            assign(emp, add_proc(brand, "ACC", "EXCEPT_HOLIDAYS" if i % 3 == 0 else "EXCEPT_SUN_HOLIDAYS"))
        if i % 4 == 0:
            assign(emp, add_proc(brand, "NDR", "EXCEPT_SUN_HOLIDAYS"))

    # ---- 5 multi-employee brands ----
    b = "b21"  # MegaMart: shared CS (2 needed on Sat/Sun), shared ACC, NDR by one person
    cs = add_proc(b, "CS", "ALL_365", 1, {5: 2, 6: 2}); acc = add_proc(b, "ACC", "EXCEPT_HOLIDAYS"); ndr = add_proc(b, "NDR", "EXCEPT_SUN_HOLIDAYS")
    assign("e21", cs); assign("e22", cs); assign("e22", acc); assign("e23", acc); assign("e23", ndr)
    b = "b22"  # Heritage Tea: three people, one process each
    cs = add_proc(b, "CS", "ALL_365"); ret = add_proc(b, "RET", "EXCEPT_HOLIDAYS"); ndr = add_proc(b, "NDR", "EXCEPT_SUN_HOLIDAYS")
    assign("e24", cs); assign("e25", ret); assign("e26", ndr)
    b = "b23"  # LumiSkin: two people, different processes
    cs = add_proc(b, "CS", "EXCEPT_HOLIDAYS"); acc = add_proc(b, "ACC", "ALL_365")
    assign("e27", cs); assign("e28", acc)
    b = "b24"  # CartKing: two people share ACC which needs 2 every day
    acc = add_proc(b, "ACC", "ALL_365", 2); cs = add_proc(b, "CS", "EXCEPT_SUN_HOLIDAYS")
    assign("e29", acc); assign("e30", acc); assign("e29", cs)
    b = "b25"  # FreshCrate: two people, one acts as backup for the other's process
    cs = add_proc(b, "CS", "ALL_365"); ndr = add_proc(b, "NDR", "EXCEPT_HOLIDAYS")
    assign("e31", cs); assign("e32", ndr); assign("e32", cs, "BACKUP")

    # ---- relief pool: if a brand runs on Sundays and has no spare capacity, two relief staff are
    #      attached as BACKUP to ALL of that brand's processes (one person covers the whole brand for a day) ----
    prim_count = {}
    for emp, pid, role in asg:
        if role == "PRIMARY":
            prim_count[pid] = prim_count.get(pid, 0) + 1
    needs_relief = []
    for p in procs:
        need = max([p["mn"]] + list(p["wmin"].values()))
        if p["cal"] != "EXCEPT_SUN_HOLIDAYS" and prim_count.get(p["id"], 0) <= need and p["brand"] not in needs_relief:
            needs_relief.append(p["brand"])
    nf = len(FLOATERS)
    for k, brand in enumerate(needs_relief):
        for fl in (FLOATERS[k % nf], FLOATERS[(k + nf // 2) % nf]):
            for p in procs:
                if p["brand"] == brand:
                    assign(fl, p["id"], "BACKUP")

    # ---- holidays (sample) and demo leaves in the NEXT month ----
    holidays = [("2026-12-25", "Christmas"), ("2027-01-01", "New Year's Day"), ("2027-01-14", "Makar Sankranti"),
                ("2027-01-26", "Republic Day"), ("2027-08-15", "Independence Day"), ("2027-10-02", "Gandhi Jayanti"),
                ("2027-12-25", "Christmas")]
    mid = (base + timedelta(days=14)).isoformat()
    if mid not in {d for d, _ in holidays}:
        holidays.append((mid, "Company Foundation Day (sample)"))
    for d, nm in holidays:
        db.add(m.Holiday(date=d, name=nm))
    for n, (eid, day, typ) in enumerate([("e26", 11, "LEAVE"), ("e07", 19, "COMP_OFF"), ("e24", 20, "LEAVE"),
                                         ("e21", 12, "LEAVE")], 1):
        db.add(m.Leave(id=f"l{n}", employee_id=eid, date=(base + timedelta(days=day)).isoformat(),
                       type=typ, status="approved", reason="Planned"))
    db.commit()