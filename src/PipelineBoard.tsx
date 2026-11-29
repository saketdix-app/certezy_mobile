import { useCallback, useEffect, useState } from "react";
import { Alert, FlatList, Pressable, RefreshControl, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { api } from "./api";
import { CLOSED, REASON_STAGES, STAGES, fmtDateTime, isOverdue, money, stageLabel } from "./crm";
import { pickDateTime } from "./pickDateTime";
import { Avatar, STAGE_DOT, daysSince, fmtTotals } from "./newUi";
import { Button, Chip, Field, Loading, Sheet } from "./ui";
import { C } from "./theme";

type Col = { stage: string; count: number; totals: { currency: string; amount: number }[] | null; leads: any[] };

/**
 * Pipeline board (new design): swipe between stage columns; each shows its
 * count, ₹ total (Super Admin) and cards. Long-press a card to move it.
 */
export default function PipelineBoard({ query, showOwner }: { query: Record<string, unknown>; showOwner: boolean }) {
  const router = useRouter();
  const { width } = useWindowDimensions();
  const colW = Math.min(340, width - 56);
  const [data, setData] = useState<{ columns: Col[]; money_visible: boolean } | null>(null);
  const [error, setError] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const [moving, setMoving] = useState<any | null>(null);
  const [more, setMore] = useState<string | null>(null);
  // Columns fill the height left on screen (a horizontal list doesn't stretch them)
  const [boardH, setBoardH] = useState(0);
  const key = JSON.stringify(query);

  const load = useCallback(async () => {
    try {
      setData(await api("/crm/leads/pipeline", { query: JSON.parse(key) }));
      setError("");
    } catch (e: any) {
      setError(e.message);
      setData((d) => d ?? { columns: [], money_visible: false });
    }
  }, [key]);
  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  const loadMore = async (col: Col) => {
    setMore(col.stage);
    try {
      const r = await api("/crm/leads/pipeline", { query: { ...JSON.parse(key), stage: col.stage, offset: col.leads.length } });
      const extra = r.columns?.[0]?.leads ?? [];
      setData((d) => d && { ...d, columns: d.columns.map((c) => (c.stage === col.stage ? { ...c, leads: [...c.leads, ...extra] } : c)) });
    } catch (e: any) {
      Alert.alert("Couldn't load more", e.message);
    } finally {
      setMore(null);
    }
  };

  if (!data) return <Loading />;
  return (
    <View style={{ flex: 1 }}>
      {error ? <Text style={st.error}>{error}</Text> : null}
      <View style={{ flex: 1 }} onLayout={(e) => setBoardH(e.nativeEvent.layout.height)}>
      <FlatList
        horizontal
        data={data.columns}
        keyExtractor={(c) => c.stage}
        snapToInterval={colW + 10}
        decelerationRate="fast"
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ paddingHorizontal: 14, paddingBottom: 12, gap: 10 }}
        renderItem={({ item: col }) => (
          <View style={[st.col, { width: colW, height: Math.max(220, boardH - 12) }]}>
            <View style={st.colHead}>
              <View style={[st.dot, { backgroundColor: STAGE_DOT[col.stage] ?? C.faint }]} />
              <Text style={st.colTitle} numberOfLines={1}>
                {stageLabel(col.stage)}
              </Text>
              <Text style={st.count}>{col.count}</Text>
            </View>
            {data.money_visible ? <Text style={st.total}>Total {fmtTotals(col.totals)}</Text> : null}
            <FlatList
              data={col.leads}
              keyExtractor={(l) => String(l.id)}
              contentContainerStyle={{ padding: 8, gap: 8 }}
              refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} />}
              ListEmptyComponent={<Text style={st.empty}>No leads</Text>}
              ListFooterComponent={
                col.leads.length < col.count ? (
                  <Pressable onPress={() => loadMore(col)} disabled={more === col.stage} style={st.more}>
                    <Text style={st.moreText}>{more === col.stage ? "Loading…" : `Show more (${col.count - col.leads.length} left)`}</Text>
                  </Pressable>
                ) : null
              }
              renderItem={({ item: l }) => <BoardCard lead={l} showOwner={showOwner} onOpen={() => router.push(`/lead/${l.id}`)} onMove={() => setMoving(l)} />}
            />
          </View>
        )}
      />
      </View>
      <Text style={st.hint}>Swipe for more stages · long-press a lead to move it</Text>
      <MoveSheet
        lead={moving}
        onClose={() => setMoving(null)}
        onMoved={() => {
          setMoving(null);
          load();
        }}
      />
    </View>
  );
}

function BoardCard({ lead: l, showOwner, onOpen, onMove }: { lead: any; showOwner: boolean; onOpen: () => void; onMove: () => void }) {
  const quiet = daysSince(l.last_activity_at ?? l.created_at);
  return (
    <Pressable onPress={onOpen} onLongPress={onMove} delayLongPress={350} style={({ pressed }) => [st.card, l.payment_alert && st.cardAlert, pressed && { opacity: 0.85 }]}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
        {l.is_new ? <View style={st.newDot} accessibilityLabel="New lead, not opened yet" /> : null}
        <Text style={st.name} numberOfLines={2}>
          {l.name}
        </Text>
      </View>
      {l.course_title ? <Text style={st.meta} numberOfLines={1}>{l.course_title}</Text> : null}
      {l.ticket_size != null ? (
        <Text style={st.meta}>
          <Text style={{ fontWeight: "700", color: C.ink }}>Ticket </Text>
          {money(l.ticket_size, l.ticket_currency)}
        </Text>
      ) : null}
      {l.stage === "exam_scheduled" && l.exam_scheduled_at ? (
        <Text style={st.meta}>
          <Text style={{ fontWeight: "700", color: C.ink }}>Exam </Text>
          {fmtDateTime(l.exam_scheduled_at)}
        </Text>
      ) : null}
      <View style={st.foot}>
        {showOwner ? (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 5, flexShrink: 1 }}>
            {l.owner_name ? <Avatar name={l.owner_name} size={18} /> : null}
            <Text style={[st.small, !l.owner_name && { color: "#B45309", fontWeight: "700" }]} numberOfLines={1}>
              {l.owner_name ?? "Unassigned"}
            </Text>
          </View>
        ) : (
          <View />
        )}
        {l.next_follow_up_at ? (
          <Text style={[st.small, isOverdue(l.next_follow_up_at) && { color: C.red, fontWeight: "800" }]}>
            <Ionicons name="alarm-outline" size={11} /> {fmtDateTime(l.next_follow_up_at)}
          </Text>
        ) : null}
      </View>
      <Text style={[st.small, { marginTop: 4 }, l.payment_alert ? { color: C.red, fontWeight: "800" } : quiet != null && quiet >= 7 ? { color: "#B45309", fontWeight: "700" } : null]}>
        {l.payment_alert ? "Exam done · payment due" : quiet == null || quiet < 1 ? "Activity today" : `No activity for ${quiet} day${quiet === 1 ? "" : "s"}`}
      </Text>
    </Pressable>
  );
}

/** Move a lead to another stage, asking for what that stage needs. */
function MoveSheet({ lead, onClose, onMoved }: { lead: any | null; onClose: () => void; onMoved: () => void }) {
  const [to, setTo] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const [ticket, setTicket] = useState("");
  const [currency, setCurrency] = useState("INR");
  const [examAt, setExamAt] = useState<Date | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!lead) return;
    setTo(null);
    setReason("");
    setTicket(lead.ticket_size != null ? String(lead.ticket_size) : "");
    setCurrency(lead.ticket_currency || "INR");
    setExamAt(null);
  }, [lead]);
  if (!lead) return null;
  const needsReason = !!to && (REASON_STAGES.includes(to) || CLOSED.includes(lead.stage));
  const needsTicket = to === "application";
  const needsExam = to === "exam_scheduled" && !lead.exam_scheduled_at;
  const targets = STAGES.map(([k]) => k).filter((k) => k !== lead.stage && k !== "backlog" && k !== "course_done");

  const save = async () => {
    if (!to) return;
    if (needsReason && !reason.trim()) return Alert.alert("Reason needed", `Give a reason for ${stageLabel(to)}.`);
    if (needsTicket && !(Number(ticket) > 0)) return Alert.alert("Ticket size needed", "Enter the ticket size.");
    if (needsExam && !examAt) return Alert.alert("Exam date needed", "Choose the exam date and time.");
    setBusy(true);
    try {
      await api(`/crm/leads/${lead.id}/stage`, {
        method: "POST",
        body: {
          stage: to,
          ...(reason.trim() && { reason: reason.trim() }),
          ...(needsTicket && { ticket_size: Number(ticket), ticket_currency: currency }),
          ...(needsExam && examAt && { exam_scheduled_at: examAt.toISOString() }),
        },
      });
      onMoved();
    } catch (e: any) {
      Alert.alert("Couldn't move the lead", e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet visible title={`Move ${lead.name}`} onClose={onClose}>
      <Text style={st.label}>From {stageLabel(lead.stage)} to</Text>
      <View style={st.wrap}>
        {targets.map((k) => (
          <Chip key={k} label={stageLabel(k)} tone={CLOSED.includes(k) ? "danger" : undefined} active={to === k} onPress={() => setTo(k)} />
        ))}
      </View>
      <Text style={[st.small, { marginTop: 8, marginBottom: 12 }]}>Course Done is set by marking the payment as done on the lead.</Text>
      {needsTicket ? (
        <>
          <Text style={st.label}>Ticket size</Text>
          <View style={[st.wrap, { marginBottom: 10 }]}>
            <Chip label="₹ INR" active={currency === "INR"} onPress={() => setCurrency("INR")} />
            <Chip label="$ USD" active={currency === "USD"} onPress={() => setCurrency("USD")} />
          </View>
          <Field value={ticket} onChangeText={setTicket} keyboardType="numeric" placeholder="Amount" />
        </>
      ) : null}
      {needsExam ? (
        <Button
          kind="secondary"
          icon="calendar-outline"
          title={examAt ? fmtDateTime(examAt.toISOString()) : "Choose exam date & time"}
          style={{ marginBottom: 12 }}
          onPress={async () => {
            const d = await pickDateTime(examAt ?? new Date());
            if (d) setExamAt(d);
          }}
        />
      ) : null}
      {needsReason ? <Field label="Reason (required)" value={reason} onChangeText={setReason} multiline /> : null}
      <Button title={to ? `Move to ${stageLabel(to)}` : "Choose a stage"} disabled={!to} busy={busy} onPress={save} />
    </Sheet>
  );
}

const st = StyleSheet.create({
  error: { color: C.red, paddingHorizontal: 14, paddingBottom: 6 },
  col: { backgroundColor: "#EEF3F8", borderRadius: 14, borderWidth: 1, borderColor: C.line, overflow: "hidden" },
  colHead: { flexDirection: "row", alignItems: "center", gap: 7, paddingHorizontal: 12, paddingTop: 11, paddingBottom: 4 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  colTitle: { flex: 1, fontSize: 12.5, fontWeight: "800", color: C.navy, letterSpacing: 0.6, textTransform: "uppercase" },
  count: { fontSize: 12, fontWeight: "800", color: C.muted, backgroundColor: C.surface, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2, overflow: "hidden" },
  total: { paddingHorizontal: 12, fontSize: 12.5, color: C.muted, fontWeight: "600" },
  card: { backgroundColor: C.surface, borderRadius: 12, borderWidth: 1, borderColor: C.line, padding: 11 },
  cardAlert: { borderColor: "#FCA5A5", backgroundColor: "#FFF5F5" },
  newDot: { width: 9, height: 9, borderRadius: 5, backgroundColor: C.red },
  name: { flex: 1, fontSize: 15, fontWeight: "800", color: C.primary },
  meta: { color: C.muted, fontSize: 13, marginTop: 3 },
  foot: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 6, marginTop: 8 },
  small: { fontSize: 12, color: C.muted },
  empty: { textAlign: "center", color: C.faint, paddingVertical: 24 },
  more: { borderWidth: 1, borderColor: C.line, backgroundColor: C.surface, borderRadius: 10, paddingVertical: 9, alignItems: "center" },
  moreText: { color: C.primary, fontWeight: "700", fontSize: 13 },
  hint: { textAlign: "center", color: C.faint, fontSize: 12, paddingBottom: 8 },
  label: { fontSize: 13, fontWeight: "700", color: C.muted, marginBottom: 8 },
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
});
