import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { CalendarRange, Link2 } from "lucide-react";
import { api } from "../api";
import CrudPage from "../components/CrudPage";
import {
  Badge,
  ErrorBox,
  Loading,
  Modal,
  statusTone,
  useApp,
} from "../components/ui";
import { opts, useMasters } from "../hooks";

function Assignments({ employee, m, onClose, onChanged }) {
  const app = useApp();
  const [list, setList] = useState(null);
  const [proc, setProc] = useState("");
  const [role, setRole] = useState("PRIMARY");
  const [error, setError] = useState("");
  const brand = (id) => m.brands.find((b) => b.id === id)?.name || id;
  const label = (p) => `${brand(p.brand_id)} – ${p.type}`;

  const load = () =>
    api("/assignments")
      .then((a) => setList(a.filter((x) => x.employee_id === employee.id)))
      .catch((e) => setError(e.message));
  useEffect(() => {
    load();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  async function add() {
    if (!proc) return;
    try {
      await api("/assignments", {
        method: "POST",
        body: { employee_id: employee.id, process_id: proc, role },
      });
      setProc("");
      await load();
      onChanged();
    } catch (e) {
      setError(e.message);
    }
  }
  async function del(id) {
    try {
      await api(`/assignments/${id}`, { method: "DELETE" });
      await load();
      onChanged();
      app.toast("Assignment removed", "ok");
    } catch (e) {
      setError(e.message);
    }
  }
  const taken = new Set((list || []).map((a) => a.process_id));
  return (
    <Modal
      title={`Assignments – ${employee.name}`}
      onClose={onClose}
      wide
      footer={
        <button className="btn" onClick={onClose}>
          Done
        </button>
      }
    >
      <ErrorBox error={error} />
      <p className="muted">
        Primary = the person who normally works this process. Backup = only
        pulled in to cover gaps (e.g. relief staff).
      </p>
      {list === null ? (
        <Loading />
      ) : (
        <div className="tablewrap mb">
          <table className="t">
            <thead>
              <tr>
                <th>Brand – process</th>
                <th>Role</th>
                <th className="right">Remove</th>
              </tr>
            </thead>
            <tbody>
              {list.map((a) => (
                <tr key={a.id}>
                  <td>{a.process_label}</td>
                  <td>
                    <Badge tone={a.role === "PRIMARY" ? "blue" : "grey"}>
                      {a.role}
                    </Badge>
                  </td>
                  <td className="right">
                    <button className="btn sm danger" onClick={() => del(a.id)}>
                      Remove
                    </button>
                  </td>
                </tr>
              ))}
              {!list.length && (
                <tr>
                  <td colSpan={3}>
                    <div className="empty">No assignments yet.</div>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
      <div className="row wrap">
        <select
          value={proc}
          onChange={(e) => setProc(e.target.value)}
          aria-label="Process"
          style={{ minWidth: 240 }}
        >
          <option value="">Add process…</option>
          {m.processes
            .filter((p) => !taken.has(p.id))
            .map((p) => (
              <option key={p.id} value={p.id}>
                {label(p)}
              </option>
            ))}
        </select>
        <select
          value={role}
          onChange={(e) => setRole(e.target.value)}
          aria-label="Role"
        >
          <option>PRIMARY</option>
          <option>BACKUP</option>
        </select>
        <button className="btn primary" onClick={add} disabled={!proc}>
          <Link2 size={14} />
          Assign
        </button>
      </div>
    </Modal>
  );
}

export default function Employees() {
  const { m, error, reload } = useMasters();
  const nav = useNavigate();
  const [assignFor, setAssignFor] = useState(null);
  const [rk, setRk] = useState(0);
  if (error) return <ErrorBox error={error} />;
  if (!m) return <Loading />;
  const pod = (id) => m.pods.find((p) => p.id === id)?.name || "—";

  const columns = [
    { key: "id", label: "ID" },
    {
      key: "name",
      label: "Name",
      render: (r) => (
        <div>
          <b>{r.name}</b>
          <div className="muted small">{r.designation}</div>
        </div>
      ),
    },
    { key: "email", label: "Email" },
    { key: "pod_id", label: "Pod", render: (r) => pod(r.pod_id) },
    {
      key: "brands",
      label: "Assigned brands",
      render: (r) => {
        const prim = [
          ...new Set(
            r.assignments
              .filter((a) => a.role === "PRIMARY")
              .map((a) => a.brand_name),
          ),
        ];
        const back = new Set(
          r.assignments
            .filter((a) => a.role === "BACKUP")
            .map((a) => a.brand_name),
        ).size;
        return (
          <div className="chips">
            {prim.slice(0, 3).map((b) => (
              <Badge key={b} tone="blue">
                {b}
              </Badge>
            ))}
            {prim.length > 3 && <Badge>+{prim.length - 3}</Badge>}
            {back > 0 && (
              <Badge>
                {back} backup brand{back > 1 ? "s" : ""}
              </Badge>
            )}
            {!prim.length && !back && <span className="muted">—</span>}
          </div>
        );
      },
    },
    {
      key: "processes",
      label: "Processes",
      render: (r) => {
        const prim = r.assignments.filter((a) => a.role === "PRIMARY");
        return (
          <div className="chips">
            {[...new Set(prim.map((a) => a.type))].map((t) => (
              <Badge key={t} tone="violet">
                {t}
              </Badge>
            ))}
            {r.is_floater && <Badge tone="amber">Relief pool</Badge>}
          </div>
        );
      },
    },
    { key: "active", label: "Status", render: (r) => statusTone(r.active) },
  ];
  const fields = [
    { key: "name", label: "Employee name", required: true },
    {
      key: "id",
      label: "Employee ID",
      createOnly: true,
      help: "Leave empty to auto-generate",
    },
    { key: "email", label: "Email", type: "email" },
    { key: "designation", label: "Designation" },
    {
      key: "pod_id",
      label: "Pod",
      type: "select",
      options: opts(m.pods, "id", "name"),
    },
    {
      key: "max_consecutive",
      label: "Max consecutive working days",
      type: "number",
      min: 1,
      max: 13,
    },
    {
      key: "preferred_off",
      label: "Preferred weekly off (soft preference)",
      type: "weekdays",
      full: true,
      help: "Honoured when client coverage allows; coverage always wins.",
    },
    {
      key: "is_floater",
      label: "Relief-pool resource (can back up other brands)",
      type: "checkbox",
    },
    { key: "active", label: "Active", type: "checkbox" },
  ];
  const filters = [
    {
      key: "pod",
      label: "Pod",
      options: opts(m.pods, "id", "name"),
      test: (r, v) => r.pod_id === v,
    },
    {
      key: "brand",
      label: "Brand",
      options: opts(m.brands, "id", "name"),
      test: (r, v) => r.assignments.some((a) => a.brand_id === v),
    },
    {
      key: "status",
      label: "Status",
      options: [
        { value: "active", label: "Active" },
        { value: "inactive", label: "Inactive" },
      ],
      test: (r, v) => (v === "active") === r.active,
    },
  ];
  return (
    <>
      <CrudPage
        title="Employees"
        endpoint="employees"
        singular="employee"
        addLabel="Add employee"
        deactivate
        reloadKey={rk}
        columns={columns}
        fields={fields}
        filters={filters}
        defaults={{
          max_consecutive: 6,
          preferred_off: [],
          is_floater: false,
          active: true,
        }}
        searchText={(r) =>
          `${r.id} ${r.name} ${r.email} ${r.designation} ${r.assignments.map((a) => a.brand_name + a.type).join(" ")}`
        }
        rowActions={(r) => (
          <>
            <button className="btn sm" onClick={() => setAssignFor(r)}>
              <Link2 size={13} />
              Assign
            </button>
            <button
              className="btn sm"
              onClick={() => nav(`/roster?view=employee&id=${r.id}`)}
            >
              <CalendarRange size={13} />
              Schedule
            </button>
          </>
        )}
      />
      {assignFor && (
        <Assignments
          employee={assignFor}
          m={m}
          onClose={() => setAssignFor(null)}
          onChanged={() => {
            reload();
            setRk((x) => x + 1);
          }}
        />
      )}
    </>
  );
}
