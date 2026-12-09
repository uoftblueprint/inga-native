import { useCallback, useEffect, useState } from "react";
import {
  getProjects,
  getSites,
  type ProjectList,
  type SiteList,
} from "@/services/projects";

// Main's lint-safe version (no setState at the top of the effect), plus:
// - `error`: the error itself, so a screen can say what went wrong
// - the last list stays on screen while it reloads (pull to refresh)
function useLoad<T>(load: () => Promise<T>) {
  const [result, setResult] = useState<{
    load: () => Promise<T>;
    tick: number;
    data?: T;
    error: unknown;
  }>();
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let cancelled = false;
    load()
      .then((d) => {
        if (!cancelled) setResult({ load, tick, data: d, error: null });
      })
      .catch((e: unknown) => {
        // Keep the list we already had (same loader) if a reload fails
        if (!cancelled) {
          setResult((prev) => ({
            load,
            tick,
            data: prev?.load === load ? prev.data : undefined,
            error: e,
          }));
        }
      });
    return () => {
      cancelled = true;
    };
  }, [load, tick]);

  const refetch = useCallback(() => setTick((t) => t + 1), []);
  const sameLoad = result?.load === load; // result belongs to this screen's loader
  const current = sameLoad && result.tick === tick; // ...and to the latest refresh
  const error = current ? result.error : null;
  return {
    data: sameLoad ? result.data : undefined,
    isPending: !current,
    isError: error !== null,
    error,
    refetch,
  };
}

// `data` stays a plain list, so existing screens don't change
export function useProjects() {
  const { data, ...rest } = useLoad<ProjectList>(getProjects);
  return { data: data?.projects, fromSaved: data?.fromSaved ?? false, ...rest };
}

// fromSaved tells the screen to show "Showing saved farms"; reloads when projectId changes
export function useSites(projectId: number) {
  const load = useCallback(() => getSites(projectId), [projectId]);
  const { data, ...rest } = useLoad<SiteList>(load);
  return { data: data?.sites, fromSaved: data?.fromSaved ?? false, ...rest };
}

export function useProject(projectId: number) {
  const { data, isPending, isError, refetch } = useProjects();
  const project = data?.find((p) => p.id === projectId);
  return {
    data: project,
    isPending,
    isError: isError || (!isPending && !project),
    refetch,
  };
}
