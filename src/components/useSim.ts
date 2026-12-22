"use client";

// One authoritative calculation per distinct set of inputs. Identical inputs share a result.
import { useCallback, useEffect, useState } from "react";
import type { WireProfile } from "@/domain/schema";
import { api, RequestError, type Result } from "./api";

const cache = new Map<string, Result>();
const pending = new Map<string, Promise<Result>>();
const CACHE_LIMIT = 80;

export function calculate(profile: WireProfile): Promise<Result> {
  const key = JSON.stringify(profile);
  const known = cache.get(key);
  if (known) return Promise.resolve(known);
  let request = pending.get(key);
  if (!request) {
    request = api
      .simulate(profile)
      .then((result) => {
        if (cache.size >= CACHE_LIMIT) cache.delete(cache.keys().next().value!);
        cache.set(key, result);
        return result;
      })
      .finally(() => pending.delete(key));
    pending.set(key, request);
  }
  return request;
}

export const clearCalculations = () => cache.clear();

export interface Sim {
  /** The latest successful result. It can be for earlier inputs while `current` is false. */
  result: Result | null;
  current: boolean;
  error: RequestError | null;
  retry: () => void;
}

export function useSim(profile: WireProfile | null, onExpired?: () => void): Sim {
  const key = profile ? JSON.stringify(profile) : null;
  const [last, setLast] = useState<{ key: string; result: Result } | null>(null);
  const [failure, setFailure] = useState<{ key: string; attempt: number; error: RequestError } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const cached = key ? cache.get(key) : undefined;
  const retry = useCallback(() => setAttempt((n) => n + 1), [setAttempt]);

  useEffect(() => {
    if (!key || cache.has(key)) return;
    let live = true;
    const timer = setTimeout(() => {
      calculate(JSON.parse(key) as WireProfile).then(
        (result) => live && setLast({ key, result }),
        (error: RequestError) => {
          if (!live) return;
          if (error.status === 401) onExpired?.();
          setFailure({ key, attempt, error });
        },
      );
    }, 140);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [key, attempt, onExpired]);

  // Keep the last figures on screen while newer inputs are calculated, and remember them.
  if (cached && key && last?.key !== key) setLast({ key, result: cached });

  const error = failure && failure.key === key && failure.attempt === attempt && !cached ? failure.error : null;
  return {
    result: key ? (cached ?? last?.result ?? null) : null,
    current: !!key && !!(cached ?? (last?.key === key ? last.result : null)),
    error,
    retry,
  };
}
