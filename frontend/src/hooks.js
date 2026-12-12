import { useCallback, useEffect, useState } from "react";
import { api } from "./api";

const KEYS = [
  "pods",
  "brands",
  "employees",
  "processes",
  "assignments",
  "process-types",
];

/** Loads the master data most pages need for dropdowns and labels. */
export function useMasters() {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const reload = useCallback(async () => {
    try {
      const res = await Promise.all(KEYS.map((k) => api(`/${k}`)));
      setData(
        Object.fromEntries(KEYS.map((k, i) => [k.replace("-t", "T"), res[i]])),
      );
      setError("");
    } catch (e) {
      setError(e.message);
    }
  }, []);
  useEffect(() => {
    reload();
  }, [reload]);
  return { m: data, error, reload };
}

export const opts = (rows, value, label) =>
  (rows || []).map((r) => ({
    value: r[value],
    label: typeof label === "function" ? label(r) : r[label],
  }));
