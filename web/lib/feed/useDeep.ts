"use client";

import { useCallback, useEffect, useState } from "react";

import { api, redirectToSignIn } from "@/lib/api-client";

import { cachedDeep, type DeepState, LOADING, pollDeep, rememberDeep } from "./deep";

/**
 * Loads an explainer or briefing (lib/feed/deep.ts) and polls while it is being written.
 * A settled answer younger than `maxAgeMs` is reused without a request. `path` is fixed for the
 * component's life: key the component by it.
 */
export function useDeep<T>(path: string, maxAgeMs: number): { state: DeepState<T>; retry: () => void } {
  const [state, setState] = useState<DeepState<T>>(() => cachedDeep<T>(path, maxAgeMs) ?? LOADING);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (cachedDeep(path, maxAgeMs)) return;
    return pollDeep<T>(
      (signal) => api("GET", path, undefined, { signal }),
      (next) => {
        if (next.status === "error" && next.code === "unauthorized") return redirectToSignIn();
        rememberDeep(path, next);
        setState(next);
      },
    );
  }, [path, maxAgeMs, attempt]);

  const retry = useCallback(() => {
    setState(LOADING);
    setAttempt((n) => n + 1);
  }, []);

  return { state, retry };
}
