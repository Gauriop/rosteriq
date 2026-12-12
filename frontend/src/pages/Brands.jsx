import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { CalendarRange, Eye } from "lucide-react";
import CrudPage from "../components/CrudPage";
import { Badge, ErrorBox, Loading, Modal, statusTone } from "../components/ui";
import { useMasters } from "../hooks";
import { CAL_LABEL, DAY_NAMES } from "../utils";

const wmin = (p) =>
  Object.entries(p.weekday_min || {})
    .map(([d, n]) => `${DAY_NAMES[d]} ${n}`)
    .join(", ");

function Details({ brand, m, onClose }) {
  const nav = useNavigate();
  const procs = m.processes.filter((p) => p.brand_id === brand.id);
  const asg = m.assignments.filter((a) =>
    procs.some((p) => p.id === a.process_id),
  );
  const people = [
    ...new Map(
      asg
        .filter((a) => a.role === "PRIMARY")
        .map((a) => [a.employee_id, a.employee_name]),
    ).entries(),
  ];
  return (
    <Modal
      title={brand.name}
      onClose={onClose}
      wide
      footer={
        <>
          <button
            className="btn"
            onClick={() => nav(`/roster?view=brand&id=${brand.id}`)}
          >
            <CalendarRange size={14} />
            Open brand roster
          </button>
          <button className="btn primary" onClick={onClose}>
            Close
          </button>
        </>
      }
    >
      <div className="row wrap mb">
        {statusTone(brand.active)}
        <Badge tone="blue">
          {people.length === 1
            ? "Single-resource brand"
            : `${people.length} employees`}
        </Badge>
        <span className="muted">{brand.description}</span>
      </div>
      <h3>Processes, working rules and minimum staffing</h3>
      <div className="tablewrap mb">
        <table className="t">
          <thead>
            <tr>
              <th>Process</th>
              <th>Operating calendar</th>
              <th>Min staff</th>
              <th>Assigned employees</th>
            </tr>
          </thead>
          <tbody>
            {procs.map((p) => (
              <tr key={p.id}>
                <td>
                  <Badge tone="violet">{p.type}</Badge>
                </td>
                <td>{CAL_LABEL[p.calendar]}</td>
                <td>
                  {p.min_coverage}
                  {wmin(p) && (
                    <span className="muted small"> (overrides: {wmin(p)})</span>
                  )}
                </td>
                <td>
                  <div className="chips">
                    {asg
                      .filter((a) => a.process_id === p.id)
                      .map((a) => (
                        <Badge
                          key={a.id}
                          tone={a.role === "PRIMARY" ? "blue" : "grey"}
                        >
                          {a.employee_name}
                          {a.role === "BACKUP" ? " (backup)" : ""}
                        </Badge>
                      ))}
                  </div>
                </td>
              </tr>
            ))}
            {!procs.length && (
              <tr>
                <td colSpan={4}>
                  <div className="empty">
                    No processes configured yet. Add them under Processes.
                  </div>
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <h3>Employees working this brand</h3>
      <div className="chips" style={{ marginTop: 6 }}>
        {people.map(([id, name]) => (
          <Badge key={id} tone="blue">
            {name}
          </Badge>
        ))}
        {!people.length && <span className="muted">Nobody assigned.</span>}
      </div>
    </Modal>
  );
}

export default function Brands() {
  const { m, error } = useMasters();
  const [detail, setDetail] = useState(null);
  if (error) return <ErrorBox error={error} />;
  if (!m) return <Loading />;
  const columns = [
    { key: "id", label: "ID" },
    {
      key: "name",
      label: "Brand",
      render: (r) => (
        <div>
          <b>{r.name}</b>
          <div className="muted small">{r.description}</div>
        </div>
      ),
    },
    {
      key: "processes",
      label: "Processes & calendars",
      render: (r) => (
        <div className="chips">
          {r.processes.map((p) => (
            <Badge
              key={p.id}
              tone={p.calendar === "ALL_365" ? "amber" : "violet"}
            >
              {p.type} ·{" "}
              {p.calendar === "ALL_365"
                ? "365"
                : p.calendar === "EXCEPT_HOLIDAYS"
                  ? "Mon–Sun*"
                  : "Mon–Sat*"}
            </Badge>
          ))}
        </div>
      ),
    },
    {
      key: "employee_count",
      label: "Employees",
      render: (r) => r.employee_count,
    },
    {
      key: "min",
      label: "Min staffing",
      render: (r) =>
        r.processes.map((p) => `${p.type}:${p.min_coverage}`).join("  "),
    },
    { key: "active", label: "Status", render: (r) => statusTone(r.active) },
  ];
  const fields = [
    { key: "name", label: "Brand name", required: true },
    {
      key: "id",
      label: "Brand ID",
      createOnly: true,
      help: "Leave empty to auto-generate",
    },
    { key: "description", label: "Description", full: true },
    { key: "active", label: "Active", type: "checkbox" },
  ];
  return (
    <>
      <CrudPage
        title="Brands"
        endpoint="brands"
        singular="brand"
        addLabel="Add brand"
        deactivate
        columns={columns}
        fields={fields}
        defaults={{ active: true, description: "" }}
        searchText={(r) => `${r.id} ${r.name} ${r.description}`}
        filters={[
          {
            key: "status",
            label: "Status",
            options: [
              { value: "active", label: "Active" },
              { value: "inactive", label: "Inactive" },
            ],
            test: (r, v) => (v === "active") === r.active,
          },
        ]}
        intro="* = closed on public holidays (and on Sundays for Mon–Sat). Assign employees and configure calendars under Processes."
        rowActions={(r) => (
          <button className="btn sm" onClick={() => setDetail(r)}>
            <Eye size={13} />
            Details
          </button>
        )}
      />
      {detail && (
        <Details brand={detail} m={m} onClose={() => setDetail(null)} />
      )}
    </>
  );
}
