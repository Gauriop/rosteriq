import { createContext, useContext } from "react";
import { X } from "lucide-react";

export const AppCtx = createContext(null);
export const useApp = () => useContext(AppCtx);

export function Modal({ title, onClose, children, footer, wide }) {
  return (
    <div
      className="overlay"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div
        className={`modal ${wide ? "wide" : ""}`}
        role="dialog"
        aria-label={title}
      >
        <div className="head">
          <h2 style={{ margin: 0 }}>{title}</h2>
          <button className="btn ghost sm" onClick={onClose} aria-label="Close">
            <X size={16} />
          </button>
        </div>
        <div className="body">{children}</div>
        {footer && <div className="foot">{footer}</div>}
      </div>
    </div>
  );
}

export const Badge = ({ tone = "grey", children }) => (
  <span className={`badge b-${tone}`}>{children}</span>
);
export const Loading = ({ text = "Loading…" }) => (
  <div className="loading">
    <span className="spinner" />
    {text}
  </div>
);
export const ErrorBox = ({ error }) =>
  error ? <div className="alert err">{error}</div> : null;

export function Stat({ label, value, tone }) {
  return (
    <div className="card stat">
      <span className="label">{label}</span>
      <span className={`value ${tone || ""}`}>{value}</span>
    </div>
  );
}

export function Tabs({ tabs, value, onChange }) {
  return (
    <div className="tabs" role="tablist">
      {tabs.map((t) => (
        <button
          key={t.id}
          role="tab"
          className={value === t.id ? "on" : ""}
          onClick={() => onChange(t.id)}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}

export function Toasts({ items }) {
  return (
    <div className="toasts" aria-live="polite">
      {items.map((t) => (
        <div key={t.id} className={`toast ${t.type}`}>
          {t.text}
        </div>
      ))}
    </div>
  );
}

export const statusTone = (active) =>
  active ? (
    <Badge tone="green">Active</Badge>
  ) : (
    <Badge tone="grey">Inactive</Badge>
  );
