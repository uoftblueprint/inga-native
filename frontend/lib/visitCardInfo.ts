import { parseISO } from "date-fns";
import type { QueuedVisit } from "@/services/queue";
import type { VisitCardInfo } from "@/components/VisitCard";
import type { SiteWithVillage } from "@/services/catalogue";

/** What enqueueDraft froze into display_snapshot when the visit was queued. */
type DisplaySnapshot = {
  site: SiteWithVillage | null;
  project: { id: number; name: string } | null;
};

/** region/village may be a nested object or just an id; only the object has a name. */
function nameOf(value: { name: string } | number | null | undefined): string | null {
  return value !== null && typeof value === "object" ? value.name : null;
}

/** Builds a card from the names saved with the visit. No network calls. */
export function toCardInfo(v: QueuedVisit): VisitCardInfo {
  const snapshot = (v.display_snapshot ?? {}) as Partial<DisplaySnapshot>;
  const site = snapshot.site ?? null;

  return {
    uuid: v.uuid,
    recordedAt: parseISO(v.request.recorded_at),
    status: v.status,
    siteName: site?.name || `Farm #${v.site_id}`,
    address: site?.address ?? "",
    regionName: nameOf(site?.region),
    villageName: nameOf(site?.village),
    lastError: v.last_error,
  };
}
