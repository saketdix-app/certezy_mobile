import { useCallback, useState } from "react";
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import { api } from "../../src/api";
import { fmtDateTime, money, stageLabel } from "../../src/crm";
import { fmtTotals } from "../../src/newUi";
import { Card, Chip, Empty, Loading, SectionTitle, StageBadge } from "../../src/ui";
import { C } from "../../src/theme";

// Chart series colours, fixed order (same as the website; checked for colour-blind separation)
const SERIES = ["#2a78d6", "#eb6834", "#1baf7a", "#eda100", "#e87ba4"];
const ACT_TYPES: [string, string][] = [
  ["call", "Calls"],
  ["whatsapp", "WhatsApp"],
  ["message", "Messages"],
  ["email", "Emails"],
  ["note", "Notes"],
];
const PIPE = ["new", "attempting_contact", "in_conversation", "prospect", "application", "exam_scheduled", "no_response", "on_hold"];
const monthLabel = (m: string) => new Date(`${m}-01T00:00:00`).toLocaleDateString("en-IN", { month: "short" });

/** Sales dashboard (new design): headline numbers, won by month, pipeline, activity, exam forecast. */
export default function Dashboard() {
  const router = useRouter();
  const [months, setMonths] = useState(12);
  const [d, setD] = useState<any | null>(null);
  const [error, setError] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const [picked, setPicked] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setD(await api("/crm/sales-dashboard", { query: { months } }));
      setError("");
    } catch (e: any) {
      setError(e.message);
    }
  }, [months]);
  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  if (!d) return error ? <Text style={st.error}>{error}</Text> : <Loading />;
  const k = d.kpis;
  const moneyOn = d.money_visible;
  const both = (t: any) => [t?.INR ? money(t.INR, "INR") : null, t?.USD ? money(t.USD, "USD") : null].filter(Boolean).join(" + ") || money(0, "INR");
  const maxDeals = Math.max(1, ...d.won_by_month.map((r: any) => r.deals));
  const stages = d.by_stage.filter((s: any) => PIPE.includes(s.stage));
  const maxStage = Math.max(1, ...stages.map((s: any) => s.count));
  const maxAct = Math.max(1, ...d.activity_by_rep.map((r: any) => r.total));
  const pickedRow = d.won_by_month.find((r: any) => r.month === picked);

  return (
    <ScrollView
      contentContainerStyle={{ padding: 14, paddingBottom: 30 }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} />}
    >
      {error ? <Text style={st.error}>{error}</Text> : null}
      <View style={{ flexDirection: "row", gap: 7 }}>
        {[3, 6, 12].map((m) => (
          <Chip key={m} label={`${m} months`} active={months === m} onPress={() => { setPicked(null); setMonths(m); }} />
        ))}
      </View>

      <View style={st.kpis}>
        <Kpi label={`Won · ${months} mo`} value={moneyOn ? both(k.won) : String(k.won_deals)} hint={moneyOn ? `${k.won_deals} deals` : "deals paid or done"} />
        <Kpi label="Open pipeline" value={moneyOn ? both(k.open_pipeline) : String(k.open_leads)} hint={moneyOn ? "ticket size, open leads" : "open leads"} />
        <Kpi label="Win rate" value={k.win_rate == null ? "—" : `${k.win_rate}%`} hint={`of ${k.closed} closed`} />
        <Kpi label="Days to close" value={k.avg_days_to_close == null ? "—" : String(k.avg_days_to_close)} hint="added → paid, average" />
      </View>

      <SectionTitle>Deals won by month</SectionTitle>
      <Card>
        <View style={st.bars}>
          {d.won_by_month.map((r: any) => (
            <Pressable key={r.month} onPress={() => setPicked(picked === r.month ? null : r.month)} style={st.barCol} accessibilityLabel={`${monthLabel(r.month)}: ${r.deals} deals`}>
              <View style={{ flex: 1, justifyContent: "flex-end", width: "100%", alignItems: "center" }}>
                {r.deals ? <Text style={st.barVal}>{r.deals}</Text> : null}
                <View style={[st.bar, { height: `${(r.deals / maxDeals) * 82}%`, opacity: picked && picked !== r.month ? 0.45 : 1 }]} />
              </View>
              <Text style={st.barLabel}>{monthLabel(r.month)}</Text>
            </Pressable>
          ))}
        </View>
        <Text style={st.hint}>
          {pickedRow
            ? `${monthLabel(pickedRow.month)}: ${pickedRow.deals} deal${pickedRow.deals === 1 ? "" : "s"}${moneyOn ? ` · ${both(pickedRow)}` : ""}`
            : "Tap a month for its details"}
        </Text>
      </Card>

      <SectionTitle>Pipeline by stage</SectionTitle>
      <Card style={{ gap: 9 }}>
        {stages.map((s: any) => (
          <View key={s.stage}>
            <View style={st.hRow}>
              <Text style={st.hLabel}>{stageLabel(s.stage)}</Text>
              <Text style={st.hVal}>
                {s.count}
                {moneyOn && s.totals?.length ? <Text style={st.hint}>  {fmtTotals(s.totals)}</Text> : null}
              </Text>
            </View>
            <View style={st.track}>
              <View style={[st.fill, { width: `${Math.max(s.count ? 2 : 0, (s.count / maxStage) * 100)}%` }]} />
            </View>
          </View>
        ))}
      </Card>

      <SectionTitle>Activity · last 30 days</SectionTitle>
      <Card style={{ gap: 10 }}>
        <View style={st.legend}>
          {ACT_TYPES.map(([t, label], i) => (
            <View key={t} style={st.legendItem}>
              <View style={[st.swatch, { backgroundColor: SERIES[i] }]} />
              <Text style={st.legendText}>{label}</Text>
            </View>
          ))}
        </View>
        {d.activity_by_rep.length === 0 ? (
          <Text style={st.hint}>Nothing logged in the last 30 days.</Text>
        ) : (
          d.activity_by_rep.map((r: any) => (
            <View key={r.id}>
              <View style={st.hRow}>
                <Text style={st.hLabel}>{r.name}</Text>
                <Text style={st.hVal}>{r.total}</Text>
              </View>
              <View style={[st.stack, { width: `${(r.total / maxAct) * 100}%` }]}>
                {ACT_TYPES.map(([t], i) => (r[t] ? <View key={t} style={{ flex: r[t], backgroundColor: SERIES[i] }} /> : null))}
              </View>
              <Text style={st.hint}>{ACT_TYPES.filter(([t]) => r[t]).map(([t, label]) => `${r[t]} ${label.toLowerCase()}`).join(" · ")}</Text>
            </View>
          ))
        )}
      </Card>

      <SectionTitle>Exam & payment forecast</SectionTitle>
      {d.forecast.length === 0 ? (
        <Empty icon="school-outline" text="No leads in Application or Exam Scheduled." />
      ) : (
        <View style={{ gap: 8 }}>
          {d.forecast.map((r: any) => (
            <Pressable key={r.id} onPress={() => router.push(`/lead/${r.id}`)}>
              <Card style={r.payment_alert ? { borderColor: "#FCA5A5", backgroundColor: "#FFF5F5" } : undefined}>
                <View style={st.hRow}>
                  <Text style={st.fName} numberOfLines={1}>{r.name}</Text>
                  <StageBadge stage={r.stage} />
                </View>
                <Text style={st.hint}>
                  {r.exam_scheduled_at ? `Exam ${fmtDateTime(r.exam_scheduled_at)}` : "Exam not scheduled"}
                  {r.owner_name ? ` · ${r.owner_name}` : ""}
                  {moneyOn && r.ticket_size != null ? ` · ${money(r.ticket_size, r.ticket_currency)}` : ""}
                </Text>
              </Card>
            </Pressable>
          ))}
        </View>
      )}
    </ScrollView>
  );
}

function Kpi({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <View style={st.kpi}>
      <Text style={st.kpiLabel}>{label}</Text>
      <Text style={st.kpiValue} numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </Text>
      <Text style={st.kpiHint}>{hint}</Text>
    </View>
  );
}

const st = StyleSheet.create({
  error: { color: C.red, padding: 14 },
  kpis: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 12 },
  kpi: { width: "48.5%", backgroundColor: C.surface, borderWidth: 1, borderColor: C.line, borderRadius: 14, padding: 12 },
  kpiLabel: { fontSize: 11.5, fontWeight: "800", color: C.muted, letterSpacing: 0.6, textTransform: "uppercase" },
  kpiValue: { fontSize: 22, fontWeight: "800", color: C.navy, marginTop: 4 },
  kpiHint: { fontSize: 12, color: C.faint, marginTop: 2 },
  bars: { flexDirection: "row", alignItems: "stretch", height: 150, gap: 3, borderBottomWidth: 1, borderBottomColor: C.line },
  barCol: { flex: 1, alignItems: "center" },
  bar: { width: "70%", maxWidth: 22, backgroundColor: SERIES[0], borderTopLeftRadius: 4, borderTopRightRadius: 4, minHeight: 0 },
  barVal: { fontSize: 10.5, fontWeight: "700", color: C.ink, marginBottom: 2 },
  barLabel: { fontSize: 10, color: C.muted, marginTop: 4 },
  hint: { fontSize: 12.5, color: C.muted, marginTop: 6 },
  hRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  hLabel: { fontSize: 13.5, color: C.ink, flexShrink: 1 },
  hVal: { fontSize: 13.5, fontWeight: "800", color: C.navy },
  track: { height: 10, backgroundColor: "#EEF3F8", borderRadius: 4, marginTop: 4, overflow: "hidden" },
  fill: { height: "100%", backgroundColor: SERIES[0], borderTopRightRadius: 4, borderBottomRightRadius: 4 },
  legend: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  legendItem: { flexDirection: "row", alignItems: "center", gap: 5 },
  swatch: { width: 10, height: 10, borderRadius: 2 },
  legendText: { fontSize: 12.5, color: C.muted },
  stack: { flexDirection: "row", height: 10, gap: 2, marginTop: 4, borderRadius: 3, overflow: "hidden" },
  fName: { flex: 1, fontSize: 15, fontWeight: "800", color: C.primary },
});
