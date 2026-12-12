import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { CalendarRange, Users } from "lucide-react";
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

function Members({ pod, m, onClose, onChanged }) {
  const app = useApp();
  const [pick, setPick] = useState("");
  const members = m.employees.filter((e) => e.pod_id === pod.id && e.active);
  const others = m.employees.filter((e) => e.pod_id !== pod.id && e.active);
  async function move(emp, podId) {
    try {
      await api(`/employees/${emp.id}`, {
        method: "PUT",
        body: { ...emp, pod_id: podId },
      });
      app.toast(podId ? "Added to pod" : "Removed from pod", "ok");
      onChanged();
    } catch (e) {
      app.toast(e.message, "error");
    }
  }
  return (
    <Modal
      title={`${pod.name} – members`}
      onClose={onClose}
      footer={
        <button className="btn" onClick={onClose}>
          Done
        </button>
      }
    >
      <ul className="list">
        {members.map((e) => (
          <li key={e.id}>
            <span>
              <b>{e.name}</b>{" "}
              {e.id === pod.lead_id && <Badge tone="amber">Pod lead</Badge>}{" "}
              <span className="muted small">{e.designation}</span>
            </span>
            <button className="btn sm danger" onClick={() => move(e, null)}>
              Remove
            </button>
          </li>
        ))}
        {!members.length && <li className="muted">No members.</li>}
      </ul>
      <div className="row mt">
        <select
          value={pick}
          onChange={(e) => setPick(e.target.value)}
          style={{ flex: 1 }}
          aria-label="Add member"
        >
          <option value="">Add employee…</option>
          {others.map((e) => (
            <option key={e.id} value={e.id}>
              {e.name} (
              {m.pods.find((p) => p.id === e.pod_id)?.name || "no pod"})
            </option>
          ))}
        </select>
        <button
          className="btn primary"
          disabled={!pick}
          onClick={() => {
            move(
              m.employees.find((e) => e.id === pick),
              pod.id,
            );
            setPick("");
          }}
        >
          Add
        </button>
      </div>
    </Modal>
  );
}

export default function Pods() {
  const { m, error, reload } = useMasters();
  const nav = useNavigate();
  const [members, setMembers] = useState(null);
  const [rk, setRk] = useState(0);
  if (error) return <ErrorBox error={error} />;
  if (!m) return <Loading />;
  const brandsOf = (podId) => {
    const ids = new Set(
      m.employees
        .filter((e) => e.pod_id === podId && e.active)
        .flatMap((e) =>
          e.assignments
            .filter((a) => a.role === "PRIMARY")
            .map((a) => a.brand_name),
        ),
    );
    return [...ids];
  };
  const columns = [
    { key: "id", label: "ID" },
    { key: "name", label: "Pod", render: (r) => <b>{r.name}</b> },
    { key: "lead_name", label: "Pod lead", render: (r) => r.lead_name || "—" },
    { key: "member_count", label: "Employees" },
    {
      key: "brands",
      label: "Assigned brands",
      render: (r) => {
        const b = brandsOf(r.id);
        return (
          <div className="chips">
            {b.slice(0, 4).map((x) => (
              <Badge key={x} tone="blue">
                {x}
              </Badge>
            ))}
            {b.length > 4 && <Badge>+{b.length - 4}</Badge>}
          </div>
        );
      },
    },
    { key: "active", label: "Status", render: (r) => statusTone(r.active) },
  ];
  const fields = [
    { key: "name", label: "Pod name", required: true },
    {
      key: "id",
      label: "Pod ID",
      createOnly: true,
      help: "Leave empty to auto-generate",
    },
    {
      key: "lead_id",
      label: "Pod lead",
      type: "select",
      options: opts(
        m.employees.filter((e) => e.active),
        "id",
        (e) => `${e.name} (${e.id})`,
      ),
    },
    { key: "active", label: "Active", type: "checkbox" },
  ];
  return (
    <>
      <CrudPage
        title="Pods"
        endpoint="pods"
        singular="pod"
        addLabel="Create pod"
        deactivate
        columns={columns}
        fields={fields}
        reloadKey={rk}
        defaults={{ active: true }}
        searchText={(r) => `${r.id} ${r.name} ${r.lead_name}`}
        rowActions={(r) => (
          <>
            <button className="btn sm" onClick={() => setMembers(r)}>
              <Users size={13} />
              Members
            </button>
            <button
              className="btn sm"
              onClick={() => nav(`/roster?view=pod&id=${r.id}`)}
            >
              <CalendarRange size={13} />
              Roster
            </button>
          </>
        )}
      />
      {members && (
        <Members
          pod={members}
          m={m}
          onClose={() => setMembers(null)}
          onChanged={() => {
            reload();
            setRk((x) => x + 1);
          }}
        />
      )}
    </>
  );
}
