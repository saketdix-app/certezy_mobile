import { Pressable, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { C } from "./theme";
import { money } from "./crm";

// Avatar colours: CERTEZY blues with a few warm accents (same as the website)
const AVATAR = ["#2f6496", "#0f766e", "#7c3aed", "#b45309", "#be123c", "#15803d", "#1d4ed8", "#9333ea", "#c2410c", "#0e7490"];
const initials = (name = "") =>
  name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? "")
    .join("") || "?";
const colourOf = (name = "") => {
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return AVATAR[h % AVATAR.length];
};

/** Round initials badge in a colour fixed per name. */
export function Avatar({ name, size = 36 }: { name?: string | null; size?: number }) {
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: colourOf(name ?? ""), alignItems: "center", justifyContent: "center" }}>
      <Text style={{ color: "#fff", fontWeight: "800", fontSize: Math.round(size * 0.38) }}>{initials(name ?? "")}</Text>
    </View>
  );
}

/** Stage colour dots (board columns), same as the website. */
export const STAGE_DOT: Record<string, string> = {
  backlog: "#a8a29e",
  new: "#0ea5e9",
  attempting_contact: "#6366f1",
  in_conversation: "#8b5cf6",
  prospect: "#0d9488",
  application: "#2f6496",
  exam_scheduled: "#d97706",
  course_done: "#059669",
  no_response: "#ea580c",
  on_hold: "#ca8a04",
  not_interested: "#94a3b8",
  junk: "#dc2626",
};

/** "₹70,000 + $500" from [{ currency, amount }] */
export const fmtTotals = (totals?: { currency: string; amount: number }[] | null) =>
  (totals ?? [])
    .filter((t) => t.amount)
    .sort((a, b) => (a.currency === "INR" ? -1 : b.currency === "INR" ? 1 : 0))
    .map((t) => money(t.amount, t.currency))
    .join(" + ") || "—";

export const daysSince = (d?: string | null) => (d ? Math.floor((Date.now() - new Date(d).getTime()) / 86400e3) : null);

/** Two-or-three-way segmented switch (List / Board, timeline tabs). */
export function Segmented<T extends string>({ value, options, onChange }: { value: T; options: [T, string, keyof typeof Ionicons.glyphMap | null][]; onChange: (v: T) => void }) {
  return (
    <View style={st.seg}>
      {options.map(([v, label, icon]) => (
        <Pressable key={v} onPress={() => onChange(v)} accessibilityRole="button" accessibilityState={{ selected: value === v }} style={[st.segBtn, value === v && st.segOn]}>
          {icon ? <Ionicons name={icon} size={14} color={value === v ? "#fff" : C.muted} /> : null}
          <Text style={[st.segText, value === v && { color: "#fff" }]}>{label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

/** Round quick-action button with a label under it (lead screen). */
export function CircleAction({ icon, label, onPress, color = C.primary }: { icon: keyof typeof Ionicons.glyphMap; label: string; onPress: () => void; color?: string }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} style={st.circleWrap}>
      {({ pressed }) => (
        <>
          <View style={[st.circle, pressed && { backgroundColor: C.pale }]}>
            <Ionicons name={icon} size={19} color={color} />
          </View>
          <Text style={st.circleText}>{label}</Text>
        </>
      )}
    </Pressable>
  );
}

const st = StyleSheet.create({
  seg: { flexDirection: "row", backgroundColor: C.surface, borderWidth: 1, borderColor: C.line, borderRadius: 10, padding: 3 },
  segBtn: { flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8 },
  segOn: { backgroundColor: C.primary },
  segText: { fontSize: 13, fontWeight: "700", color: C.muted },
  circleWrap: { alignItems: "center", width: 54, gap: 5 },
  circle: { width: 44, height: 44, borderRadius: 22, borderWidth: 1, borderColor: C.paleLine, backgroundColor: C.surface, alignItems: "center", justifyContent: "center" },
  circleText: { fontSize: 11.5, fontWeight: "700", color: C.muted },
});
