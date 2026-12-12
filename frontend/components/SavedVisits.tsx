import {useCallback, useRef, useState} from "react";
import {useFocusEffect} from "expo-router";
import {getSubmissions} from "@/services/submissions";
import {Button, FlatList, StyleSheet, Text, View} from "react-native";
import {getDb} from "@/services/db";
import {enqueueDraft, listQueuedVisits, markVisitCreated, updateVisitStatus} from "@/services/queue";
import VisitCard, {VisitCardInfo} from "@/components/VisitCard";
import Separator from "@/components/Separator";
import {SegmentedButton, Tab} from "@/components/SegmentedButton";
import {getSite} from "@/services/sites";
import {compareDesc, parseISO} from "date-fns";
import {mergeCompleted, toCardInfo} from "@/lib/visitCardInfo";
import type {Site, Submission, SubmissionBody} from "@/types/form";
import {createDraft} from "@/services/drafts";
import {saveSites, saveSupplyItems} from "@/services/catalogue";

function SavedVisits({username}: { username: string | null }) {
  const [pending, setPending] = useState<VisitCardInfo[]>([]);
  const [completed, setCompleted] = useState<VisitCardInfo[]>([]);
  const [tab, setTab] = useState<Tab>("pending");
  const [serverError, setServerError] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const queuedLoadId = useRef(0);
  const completedLoadId = useRef(0);

  // for testing
  async function addVisit() {
    const db = await getDb();
    const SEEDS = {
      id: 1,
      name: "Inga seeds",
      category: "seeds",
      unit: "kg",
      quantity_kind: "measure" as const,
    };
    const SAPLINGS = {
      id: 2,
      name: "Inga saplings",
      category: "saplings",
      unit: "plants",
      quantity_kind: "count" as const,
    };

    if (username != null) {
      await saveSites(db, username, 1, [{
        id: 1,
        project: 1,
        region: { id: 1, name: "La Ceiba", latitude: null, longitude: null },
        name: "Finca Agroforestal Comunitaria Santa María de los Ángeles del Río Cangrejal",
        address: "Aldea San Juan de Dios, Caserío El Porvenir, kilómetro 14 carretera a Olanchito, La Ceiba, Atlántida",
        description: "",
      }]);
      const draft = await createDraft(db, username, {
        project_id: 1,
        site_id: 1,
        deliveries: [{item: 1, quantity: "2.5"}],
        metadata: {"Soil tested": true},
      })
      await saveSupplyItems(db, username, [SEEDS, SAPLINGS])
      await enqueueDraft(db, username, draft.uuid);
      const all = await listQueuedVisits(db, username);
      if (all.length % 4 === 1) await updateVisitStatus(db, username, draft.uuid, "sending");
      if (all.length % 4 === 2) await updateVisitStatus(db, username, draft.uuid, "failed", "The server didn't respond.");
      if (all.length % 4 === 0) await markVisitCreated(db, username, draft.uuid);
      await loadQueued();
    }
  }

  // TEMP (dev only): delete this worker's queued visits and their photos
  async function clearVisits() {
    if (username === null) return;
    const db = await getDb();
    await db.withExclusiveTransactionAsync(async (txn) => {
      await txn.runAsync("DELETE FROM queued_photos WHERE worker_id = ?", [username]);
      await txn.runAsync("DELETE FROM queued_visits WHERE worker_id = ?", [username]);
    });
    await loadQueued();
    await loadCompleted();
  }

  const loadQueued = useCallback(async () => {
    const id = ++queuedLoadId.current;

    if (username === null) {
      setPending([]);
      return;
    }

    // Everything not yet confirmed as sent: waiting, sending and failed.
    const db = await getDb();
    const unsent = await listQueuedVisits(db, username, ["queued", "sending", "failed"]);

    unsent.sort((a, b) =>
      compareDesc(parseISO(a.request.recorded_at), parseISO(b.request.recorded_at)),
    );
    const newPending = unsent.map(toCardInfo);

    if (id !== queuedLoadId.current) return; // a newer load has started
    setPending(newPending);
  }, [username]);

  const loadCompleted = useCallback(async () => {
    const id = ++completedLoadId.current;

    if (username === null) {
      setCompleted([]);
      return;
    }

    // Sent from this phone: always available, even if the server isn't.
    const db = await getDb();
    const sentOnPhone = await listQueuedVisits(db, username, "sent");

    // Only on the server: skipped if the server can't be reached.
    let submissions: Submission[] = [];
    const siteById = new Map<number, Site>();
    let serverFailed = false;
    try {
      submissions = await getSubmissions();
      const siteIds = [...new Set(submissions.map((s) => s.site))];
      const results = await Promise.allSettled(siteIds.map((siteId) => getSite(siteId)));
      for (const r of results) {
        if (r.status === "fulfilled") siteById.set(r.value.id, r.value);
      }
    } catch (error) {
      console.warn("Couldn't load submissions from the server", error);
      serverFailed = true;
    }

    const result = mergeCompleted(sentOnPhone, submissions, siteById);

    if (id !== completedLoadId.current) return; // a newer load has started
    setCompleted(result);
    setServerError(serverFailed);
  }, [username]);


  useFocusEffect(
    useCallback(() => {
      loadQueued();
      loadCompleted();
    }, [loadQueued, loadCompleted])
  );

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await Promise.all([loadQueued(), loadCompleted()]);
    } finally {
      setRefreshing(false);
    }
  }, [loadQueued, loadCompleted]);

  function handleTabChange(next: Tab) {
    if (next === tab) return;
    setTab(next);

    if (next === "pending") {
      loadQueued();
    } else {
      loadCompleted();
    }
  }

  return (
    <View style={styles.container}>
      {__DEV__ && <Button title="add pending visit" onPress={addVisit}></Button>}
      {__DEV__ && <Button title="clear saved visits" onPress={clearVisits} />}

      <Text style={styles.title}>Saved visits</Text>

      <SegmentedButton value={tab} onChange={handleTabChange}/>

      {
        tab === "pending" ? (
          <FlatList
            refreshing={refreshing}
            onRefresh={handleRefresh}
            style={styles.list}
            contentContainerStyle={styles.contentContainer}
            data={pending}
            keyExtractor={(item) => item.uuid}
            renderItem={({item}) => (
              <VisitCard visit={item}/>
            )}
            ItemSeparatorComponent={() => (<Separator/>)}
            ListEmptyComponent={
              <View style={styles.noItems}>
                <Text>No pending visits found.</Text>
              </View>
            }
            showsVerticalScrollIndicator={true}
            indicatorStyle="black"
          />
        ) : (
          <FlatList
            refreshing={refreshing}
            onRefresh={handleRefresh}
            style={styles.list}
            contentContainerStyle={styles.contentContainer}
            data={completed}
            keyExtractor={(item) => item.uuid}
            renderItem={({item}) => (
              <VisitCard visit={item}/>
            )}
            ItemSeparatorComponent={() => (<Separator/>)}
            ListHeaderComponent={
              serverError ? (
                <View style={styles.notice}>
                  <Text style={styles.noticeTitle}>Couldn't load visits from the server.</Text>
                  <Text>
                    {completed.length > 0
                      ? "Visits sent from this phone are still shown below. "
                      : ""}
                    Check your connection and try again.
                  </Text>
                  <Button title="Try again" onPress={loadCompleted} />
                </View>
              ) : undefined
            }
            ListEmptyComponent={
              <View style={styles.noItems}>
                <Text>No completed visits found.</Text>
              </View>
            }
            showsVerticalScrollIndicator={true}
            indicatorStyle="black"
          />
        )
      }
    </View>
  );
}

export default SavedVisits

const styles = StyleSheet.create({
  container: {
    flex: 1,
    borderBottomWidth: 1,
    borderBottomColor: "#ddd",
  },
  title: {
    fontSize: 24,
    fontWeight: "600",
    alignSelf: "center",
    paddingBottom: 12,
  },
  list: {
    flex: 1,
  },
  contentContainer: {
    flexGrow: 1,
  },
  notice: {
    padding: 12,
    borderRadius: 8,
    backgroundColor: "#fdecea",
    gap: 4,
    marginBottom: 8,
  },
  noticeTitle: {
    fontWeight: "600",
  },
  noItems: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
  },
  item: {
    paddingVertical: 16,
  },
  metadata: {
    flexDirection: "row",
    gap: "5"
  },
  label: {
    fontWeight: 600,
  },

});
