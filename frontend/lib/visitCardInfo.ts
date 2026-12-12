import {compareDesc, parseISO} from "date-fns";
import type { QueuedVisit } from "@/services/queue";
import type { VisitCardInfo } from "@/components/VisitCard";
import type { SiteWithVillage } from "@/services/catalogue";
import {Site, Submission, SubmissionBody} from "@/types/form";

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

/**
 * Completed tab: visits sent from this phone (timed by recorded_at, saved names)
 * plus submissions only the server knows about (timed by the server's created_at).
 * A visit in both lists is shown once, using the phone's copy.
 */
export function mergeCompleted(
  sentOnPhone: QueuedVisit[],
  serverSubmissions: Submission[],
  siteById: Map<number, Site>,
): VisitCardInfo[] {
  const local = sentOnPhone.map(toCardInfo);
  const localUuids = new Set(local.map((c) => c.uuid));

  const serverOnly: VisitCardInfo[] = serverSubmissions
    .filter((s) => !localUuids.has(s.uuid))
    .map((s) => {
      const site = siteById.get(s.site);
      return {
        uuid: s.uuid,
        recordedAt: parseISO(s.created_at), // the server has no recorded_at
        status: "sent" as const,
        siteName: site?.name || `Farm #${s.site}`,
        address: site?.address ?? "",
        regionName: site?.region?.name ?? null,
        villageName: null,
      };
    });

  return [...local, ...serverOnly].sort((a, b) =>
    compareDesc(a.recordedAt, b.recordedAt),
  );
}
