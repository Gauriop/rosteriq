import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  Legend,
} from "recharts";
import { Building2, CalendarDays, Play, UserPlus } from "lucide-react";
import { api } from "../api";
import { monthLabel } from "../utils";
import { Badge, ErrorBox, Loading, Stat, useApp } from "../components/ui";

const COLORS = [
  "#1e2a78",
  "#4f46e5",
  "#818cf8",
  "#a5b4fc",
  "#c7d2fe",
  "#6366f1",
];

export default function Overview() {
  const app = useApp();
  const nav = useNavigate();
  const [d, setD] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setD(null);
    api(`/dashboard?month=${app.month}`)
      .then(setD)
      .catch((e) => setError(e.message));
  }, [app.month, app.tick]);

  async function generate() {
    setBusy(true);
    try {
      await api(`/roster/${app.month}/generate`, {
        method: "POST",
        body: { keep_locked: true },
      });
      app.toast("Roster generated", "ok");
      nav("/roster");
    } catch (e) {
      app.toast(e.message, "error");
    } finally {
      setBusy(false);
    }
  }

  if (error) return <ErrorBox error={error} />;
  if (!d) return <Loading />;
  const c = d.cards,
    r = d.roster;
  return (
    <div className="col" style={{ gap: 16 }}>
      <div className="grid g4">
        <Stat label="Total employees" value={c.total_employees} />
        <Stat label="Active brands" value={c.active_brands} />
        <Stat label="Operational pods" value={c.pods} />
        <Stat label="Active processes" value={c.active_processes} />
        <Stat label="Working today" value={c.working_today} />
        <Stat label="On leave today" value={c.on_leave_today} />
        <Stat
          label="Unresolved conflicts"
          value={c.unresolved_conflicts}
          tone={c.unresolved_conflicts ? "bad" : "good"}
        />
        <Stat
          label={`Coverage – ${monthLabel(app.month)}`}
          value={c.coverage_pct == null ? "No roster" : `${c.coverage_pct}%`}
          tone={
            c.coverage_pct === 100
              ? "good"
              : c.coverage_pct == null
                ? ""
                : "bad"
          }
        />
      </div>

      <div className="grid g2">
        <div className="card">
          <div className="row between">
            <h2>Monthly roster overview</h2>
            <Badge
              tone={
                r.status === "published"
                  ? "green"
                  : r.generated
                    ? "amber"
                    : "grey"
              }
            >
              {r.generated ? r.status : "not generated"}
            </Badge>
          </div>
          {r.generated ? (
            <div
              className="grid"
              style={{
                gridTemplateColumns: "repeat(auto-fit,minmax(110px,1fr))",
              }}
            >
              <div className="stat">
                <span className="label">Working assignments</span>
                <span className="value">{r.working}</span>
              </div>
              <div className="stat">
                <span className="label">Weekly offs</span>
                <span className="value">{r.weekly_offs}</span>
              </div>
              <div className="stat">
                <span className="label">Leaves / comp-offs</span>
                <span className="value">{r.leaves}</span>
              </div>
              <div className="stat">
                <span className="label">Coverage gaps</span>
                <span className={`value ${r.gaps ? "bad" : "good"}`}>
                  {r.gaps}
                </span>
              </div>
            </div>
          ) : (
            <div className="empty">
              No roster yet for {monthLabel(app.month)}. Use “Generate roster”.
            </div>
          )}
        </div>
        <div className="card">
          <h2>Quick actions</h2>
          <div className="row wrap">
            <Link className="btn" to="/employees?add=1">
              <UserPlus size={15} />
              Add employee
            </Link>
            <Link className="btn" to="/brands?add=1">
              <Building2 size={15} />
              Add brand
            </Link>
            <button className="btn primary" disabled={busy} onClick={generate}>
              <Play size={15} />
              {busy ? "Generating…" : "Generate roster"}
            </button>
            <Link className="btn" to="/availability">
              <CalendarDays size={15} />
              Manage availability
            </Link>
          </div>
        </div>
      </div>

      <div className="grid g2">
        <div className="card">
          <h2>Employee distribution by pod</h2>
          <div className="chartbox">
            <ResponsiveContainer>
              <PieChart>
                <Pie
                  data={d.pod_distribution}
                  dataKey="value"
                  nameKey="name"
                  innerRadius={55}
                  outerRadius={90}
                  label
                >
                  {d.pod_distribution.map((_, i) => (
                    <Cell key={i} fill={COLORS[i % COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip />
                <Legend />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>
        <div className="card">
          <h2>Brand-wise coverage (lowest first)</h2>
          {d.brand_coverage.length ? (
            <div className="chartbox">
              <ResponsiveContainer>
                <BarChart
                  data={d.brand_coverage}
                  layout="vertical"
                  margin={{ left: 30 }}
                >
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis type="number" domain={[0, 100]} unit="%" />
                  <YAxis
                    type="category"
                    dataKey="name"
                    width={110}
                    fontSize={11}
                  />
                  <Tooltip formatter={(v) => `${v}%`} />
                  <Bar
                    dataKey="coverage"
                    fill="#4f46e5"
                    radius={[0, 4, 4, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="empty">Generate a roster to see coverage.</div>
          )}
        </div>
      </div>

      <div className="grid g2">
        <div className="card">
          <h2>Upcoming approved leaves</h2>
          {d.upcoming_leaves.length ? (
            <ul className="list">
              {d.upcoming_leaves.map((l, i) => (
                <li key={i}>
                  <span>{l.employee}</span>
                  <span className="row">
                    <Badge tone={l.type === "COMP_OFF" ? "violet" : "red"}>
                      {l.type === "COMP_OFF" ? "Comp-off" : "Leave"}
                    </Badge>
                    <span className="muted">{l.date}</span>
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <div className="empty">No upcoming leaves.</div>
          )}
        </div>
        <div className="card">
          <div className="row between">
            <h2>Recent unresolved conflicts</h2>
            <Link to="/conflicts" className="small">
              View all
            </Link>
          </div>
          {d.recent_conflicts.length ? (
            <ul className="list">
              {d.recent_conflicts.map((c2) => (
                <li key={c2.id}>
                  <span>{c2.message}</span>
                </li>
              ))}
            </ul>
          ) : (
            <div className="empty">No unresolved critical conflicts.</div>
          )}
        </div>
      </div>
    </div>
  );
}
