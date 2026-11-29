"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Carrega dados assíncronos. Roda de novo quando `deps` mudam;
 * `reload` recarrega depois de uma alteração.
 */
export function useLoad<T>(fn: () => Promise<T>, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const fnRef = useRef(fn);

  useEffect(() => {
    fnRef.current = fn;
  });

  const key = JSON.stringify(deps);

  useEffect(() => {
    let alive = true;
    fnRef.current()
      .then((d) => {
        if (!alive) return;
        setData(d);
        setError(null);
      })
      .catch((e: Error) => alive && setError(e.message));
    return () => {
      alive = false;
    };
  }, [key, tick]);

  return { data, error, reload: () => setTick((t) => t + 1) };
}
