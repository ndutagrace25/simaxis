import { useCallback } from "react";
import { useSearchParams } from "react-router-dom";

// Keeps the selected dashboard section in the URL (?tab=<key>) so reloading
// the page, or sharing the link, opens the same section. Unknown or missing
// keys fall back to `fallback`.
export const useTabParam = (
  validKeys: string[],
  fallback: string
): [string, (key: string) => void] => {
  const [params, setParams] = useSearchParams();
  const fromUrl = params.get("tab");
  const active = fromUrl && validKeys.includes(fromUrl) ? fromUrl : fallback;

  const setActive = useCallback(
    (key: string) => {
      setParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          next.set("tab", key);
          return next;
        },
        { replace: true }
      );
    },
    [setParams]
  );

  return [active, setActive];
};
