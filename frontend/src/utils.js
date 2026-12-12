export const DAY_NAMES = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
export const CAL_LABEL = {
  ALL_365: "365 days",
  EXCEPT_HOLIDAYS: "Daily except holidays",
  EXCEPT_SUN_HOLIDAYS: "Off Sundays & holidays",
};
export const CAL_OPTIONS = Object.entries(CAL_LABEL).map(([value, label]) => ({
  value,
  label,
}));
export const STATUS_LABEL = {
  WORK: "Working",
  WO: "Weekly off",
  PH: "Public holiday",
  LEAVE: "Leave",
  COMP_OFF: "Comp-off",
};
export const STATUS_CODE = {
  WORK: "W",
  WO: "WO",
  PH: "PH",
  LEAVE: "L",
  COMP_OFF: "CO",
};

export function defaultMonth() {
  const t = new Date();
  const d = new Date(t.getFullYear(), t.getMonth() + 1, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

export function daysOf(month) {
  const [y, m] = month.split("-").map(Number);
  const n = new Date(y, m, 0).getDate();
  return Array.from({ length: n }, (_, i) => {
    const date = new Date(y, m - 1, i + 1);
    const iso = `${month}-${String(i + 1).padStart(2, "0")}`;
    return { iso, day: i + 1, weekday: (date.getDay() + 6) % 7 }; // Mon=0..Sun=6
  });
}

export function monthLabel(month) {
  const [y, m] = month.split("-").map(Number);
  return new Date(y, m - 1, 1).toLocaleString("en", {
    month: "long",
    year: "numeric",
  });
}

export function shortId(id) {
  let h = 0;
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) % 9973;
  return `C-${String(h).padStart(4, "0")}`;
}

export function toCsv(rows, columns) {
  const esc = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  return [
    columns.map((c) => esc(c.label)).join(","),
    ...rows.map((r) => columns.map((c) => esc(r[c.key])).join(",")),
  ].join("\n");
}

export function saveText(name, text) {
  const url = URL.createObjectURL(new Blob([text], { type: "text/csv" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}
