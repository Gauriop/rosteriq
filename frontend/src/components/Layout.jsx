import { useEffect, useState } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import {
  Bell,
  Building2,
  CalendarDays,
  CalendarRange,
  FileBarChart,
  LayoutDashboard,
  ListChecks,
  LogOut,
  Network,
  Search,
  Settings,
  ShieldAlert,
  Users,
} from "lucide-react";
import { api, setToken } from "../api";
import { monthLabel } from "../utils";
import { useApp } from "./ui";

const NAV = [
  ["/", "Overview", LayoutDashboard],
  ["/employees", "Employees", Users],
  ["/brands", "Brands", Building2],
  ["/processes", "Processes", ListChecks],
  ["/pods", "Pods & Teams", Network],
  ["/availability", "Availability", CalendarDays],
  ["/roster", "Roster Planner", CalendarRange],
  ["/conflicts", "Conflicts", ShieldAlert],
  ["/reports", "Reports", FileBarChart],
  ["/settings", "Settings", Settings],
];

export default function Layout() {
  const app = useApp();
  const nav = useNavigate();
  const loc = useLocation();
  const [badge, setBadge] = useState(0);
  const [q, setQ] = useState("");
  const title = (NAV.find(([p]) =>
    p === "/" ? loc.pathname === "/" : loc.pathname.startsWith(p),
  ) || NAV[0])[1];

  useEffect(() => {
    api(`/dashboard?month=${app.month}`)
      .then((d) => setBadge(d.cards.unresolved_conflicts))
      .catch(() => {});
  }, [app.month, loc.pathname, app.tick]);

  function logout() {
    setToken(null);
    nav("/login");
  }

  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="brand">
          <div className="logo">
            <CalendarRange size={18} />
          </div>
          RosterIQ
        </div>
        <nav className="nav">
          {NAV.map(([to, label, Icon]) => (
            <NavLink
              key={to}
              to={to}
              end={to === "/"}
              className={({ isActive }) => (isActive ? "active" : "")}
            >
              <Icon size={17} />
              {label}
            </NavLink>
          ))}
        </nav>
        <div className="profile">
          <div className="row">
            <div className="avatar">{(app.user?.name || "A")[0]}</div>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontWeight: 600 }}>{app.user?.name}</div>
              <div
                className="muted small"
                style={{ overflow: "hidden", textOverflow: "ellipsis" }}
              >
                {app.user?.email}
              </div>
            </div>
          </div>
          <div className="row">
            <button className="btn sm grow" onClick={() => nav("/settings")}>
              <Settings size={13} />
              Profile
            </button>
            <button className="btn sm grow" onClick={logout}>
              <LogOut size={13} />
              Logout
            </button>
          </div>
        </div>
      </aside>
      <div className="main">
        <header className="topbar">
          <div className="grow">
            <div className="crumbs">RosterIQ / {title}</div>
            <div className="page-title">{title}</div>
          </div>
          <form
            className="search"
            onSubmit={(e) => {
              e.preventDefault();
              if (q.trim()) nav(`/employees?q=${encodeURIComponent(q.trim())}`);
            }}
          >
            <Search size={15} />
            <input
              placeholder="Search employees…"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              aria-label="Search employees"
            />
          </form>
          <label
            className="row small muted"
            title="Month used by overview, roster, conflicts and reports"
          >
            Month
            <input
              type="month"
              value={app.month}
              onChange={(e) => e.target.value && app.setMonth(e.target.value)}
              aria-label="Month"
            />
          </label>
          <button
            className="iconbtn"
            onClick={() => nav("/conflicts")}
            title={`${badge} unresolved critical conflicts in ${monthLabel(app.month)}`}
            aria-label="Notifications"
          >
            <Bell size={17} />
            {badge > 0 && <span className="dot">{badge}</span>}
          </button>
        </header>
        <main className="content">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
