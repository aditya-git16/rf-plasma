import { useCallback, useState } from "react";

const KEY = "rfpl.explain";

/** Explain mode: off by default, `?explain=1` turns it on, the toggle is remembered per browser. */
export function useExplain(): [boolean, () => void] {
  const [on, setOn] = useState(() => {
    const q = new URLSearchParams(window.location.search).get("explain");
    if (q === "1") return true;
    if (q === "0") return false;
    try {
      return window.localStorage.getItem(KEY) === "1";
    } catch {
      return false;
    }
  });
  const toggle = useCallback(() => {
    setOn((v) => {
      try {
        window.localStorage.setItem(KEY, v ? "0" : "1");
      } catch {
        /* storage unavailable: keep the in-memory toggle */
      }
      return !v;
    });
  }, []);
  return [on, toggle];
}
