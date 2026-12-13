import { useEffect, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Download } from "lucide-react";
import { api } from "../api";
import { ErrorBox, Loading, Stat, useApp } from "../components/ui";
import { opts, useMasters } from "../hooks";
import { monthLabel, saveText, toCsv } from "../utils";

const COLORS = [
  "#1e2a78",
  "#4f46e5",
  "#818cf8",
  "#a5b4fc",
  "#c7d2fe",
  "#6366f1",
];

export default function Reports() {
  const app = useApp();
  const { m } = useMasters();
  const [f, setF] = useState({ brand: "", pod: "", process: "" });
  const [d, setD] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    setD(null);
    const q = new URLSearchParams({ month: app.month });
    if (f.brand) q.set("brand_id", f.brand);
    if (f.pod) q.set("pod_id", f.pod);
    if (f.process) q.set("process_id", f.process);
    api(`/reports?${q}`)
      .then(setD)
      .catch((e) => setError(e.message));
  }, [app.month, f, app.tick]);

  if (error) return <ErrorBox error={error} />;
  if (!d || !m) return <Loading />;
  const sel = (k, label, options) => (
    <select
      value={f[k]}
      onChange={(e) => setF({ ...f, [k]: e.target.value })}
      aria-label={label}
    >
      <option value="">{label}: all</option>
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  );
  const none = d.coverage_pct == null;
  return (
    <div className="col" style={{ gap: 16 }}>
      <div className="row wrap">
        {sel("brand", "Brand", opts(m.brands, "id", "name"))}
        {sel("pod", "Pod", opts(m.pods, "id", "name"))}
        {sel(
          "process",
          "Process",
          opts(m.processes, "id", (p) => `${p.brand_name} – ${p.type}`),
        )}
        <div className="grow" />
        <button
          className="btn"
          onClick={() =>
            saveText(
              `workload-${app.month}.csv`,
              toCsv(d.workload, [
                { key: "name", label: "Employee" },
                { key: "pod", label: "Pod" },
                { key: "work", label: "Working days" },
                { key: "weekly_off", label: "Weekly offs" },
                { key: "holiday", label: "Holidays" },
                { key: "leave", label: "Leave" },
                { key: "comp_off", label: "Comp-off" },
                { key: "cover_days", label: "Cover days" },
              ]),
            )
          }
        >
          <Download size={14} />
          Export workload CSV
        </button>
      </div>
      {none && (
        <div className="alert warn">
          No roster generated for {monthLabel(app.month)} yet. Staffing figures
          are shown, but workload and coverage need a roster.
        </div>
      )}
      <div className="grid g4">
        <Stat
          label="Overall coverage"
          value={none ? "—" : `${d.coverage_pct}%`}
          tone={d.coverage_pct === 100 ? "good" : none ? "" : "bad"}
        />
        <Stat label="Open conflicts" value={d.conflict_summary.open} />
        <Stat
          label="Critical open"
          value={d.conflict_summary.critical_open}
          tone={d.conflict_summary.critical_open ? "bad" : "good"}
        />
        <Stat label="Resolved conflicts" value={d.conflict_summary.resolved} />
      </div>

      <div className="grid g2">
        <div className="card">
          <h2>Monthly employee workload (days)</h2>
          <div className="chartbox">
            <ResponsiveContainer>
              <BarChart data={d.workload}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="name" hide />
                <YAxis />
                <Tooltip />
                <Legend />
                <Bar dataKey="work" name="Working" stackId="a" fill="#16a34a" />
                <Bar
                  dataKey="weekly_off"
                  name="Weekly off"
                  stackId="a"
                  fill="#6366f1"
                />
                <Bar
                  dataKey="holiday"
                  name="Holiday"
                  stackId="a"
                  fill="#f59e0b"
                />
                <Bar dataKey="leave" name="Leave" stackId="a" fill="#ef4444" />
                <Bar
                  dataKey="comp_off"
                  name="Comp-off"
                  stackId="a"
                  fill="#a855f7"
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
        <div className="card">
          <h2>Weekly-off distribution by weekday</h2>
          <div className="chartbox">
            <ResponsiveContainer>
              <BarChart data={d.wo_distribution}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="day" />
                <YAxis allowDecimals={false} />
                <Tooltip />
                <Bar
                  dataKey="count"
                  name="Weekly offs"
                  fill="#4f46e5"
                  radius={[4, 4, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
        <div className="card">
          <h2>Pod-wise employee distribution</h2>
          <div className="chartbox">
            <ResponsiveContainer>
              <PieChart>
                <Pie
                  data={d.pod_distribution}
                  dataKey="value"
                  nameKey="name"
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
          <h2>Conflicts by type</h2>
          {d.conflict_summary.by_code.length ? (
            <ul className="list">
              {d.conflict_summary.by_code.map((c) => (
                <li key={c.code}>
                  <span>{c.code}</span>
                  <b>{c.count}</b>
                </li>
              ))}
            </ul>
          ) : (
            <div className="empty">No conflicts recorded.</div>
          )}
        </div>
      </div>

      <div className="grid g2">
        <div className="card">
          <h2>Brand-wise staffing & coverage</h2>
          <div className="tablewrap">
            <table className="t">
              <thead>
                <tr>
                  <th>Brand</th>
                  <th>Processes</th>
                  <th>Employees</th>
                  <th>Coverage</th>
                </tr>
              </thead>
              <tbody>
                {d.brand_staffing.map((b) => (
                  <tr key={b.brand}>
                    <td>{b.brand}</td>
                    <td>{b.processes}</td>
                    <td>{b.employees}</td>
                    <td
                      style={{
                        color: b.pct < 100 ? "#b91c1c" : "#166534",
                        fontWeight: 600,
                      }}
                    >
                      {b.pct}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
        <div className="card">
          <h2>Process-wise coverage</h2>
          <div
            className="tablewrap"
            style={{ maxHeight: 420, overflow: "auto" }}
          >
            <table className="t">
              <thead>
                <tr>
                  <th>Process</th>
                  <th>Needed</th>
                  <th>Covered</th>
                  <th>%</th>
                </tr>
              </thead>
              <tbody>
                {d.process_coverage.map((p) => (
                  <tr key={p.process}>
                    <td>{p.process}</td>
                    <td>{p.required}</td>
                    <td>{p.covered}</td>
                    <td
                      style={{
                        color: p.pct < 100 ? "#b91c1c" : "#166534",
                        fontWeight: 600,
                      }}
                    >
                      {p.pct}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <div className="card">
        <h2>Leave summary – {monthLabel(app.month)}</h2>
        {d.leave_summary.length ? (
          <div className="tablewrap">
            <table className="t">
              <thead>
                <tr>
                  <th>Employee</th>
                  <th>Leave days</th>
                  <th>Comp-off days</th>
                </tr>
              </thead>
              <tbody>
                {d.leave_summary.map((l) => (
                  <tr key={l.name}>
                    <td>{l.name}</td>
                    <td>{l.leave}</td>
                    <td>{l.comp_off}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="empty">No leaves in this selection.</div>
        )}
      </div>
    </div>
  );
}
