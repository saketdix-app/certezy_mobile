import { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Image, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { C, R } from "./theme";
import { ChatUser, ROLE_LABEL, chatApi } from "./chat";

const COLORS = ["#0284C7", "#059669", "#7C3AED", "#D97706", "#E11D48", "#0D9488", "#4F46E5", "#C026D3"];

export function Avatar({ name, src, id = 0, size = 40, group, type }: { name?: string | null; src?: string | null; id?: number; size?: number; group?: boolean; type?: string }) {
  const [broken, setBroken] = useState(false);
  if (group) {
    return (
      <View style={[st.groupAv, { width: size, height: size, borderRadius: size * 0.3 }]}>
        <Ionicons name={type === "private" ? "lock-closed" : "globe-outline"} size={size * 0.48} color={C.primary} />
      </View>
    );
  }
  if (src && !broken) return <Image source={{ uri: src }} onError={() => setBroken(true)} style={{ width: size, height: size, borderRadius: size / 2 }} />;
  const initials =
    String(name ?? "?")
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((w) => w[0]?.toUpperCase())
      .join("") || "?";
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: COLORS[Number(id) % COLORS.length], alignItems: "center", justifyContent: "center" }}>
      <Text style={{ color: "#fff", fontWeight: "800", fontSize: size * 0.38 }}>{initials}</Text>
    </View>
  );
}

/** Pick people on the team. `single`: tap one to choose. */
export function PeoplePicker({ selected = [], onChange, exclude = [], single, onPick }: { selected?: number[]; onChange?: (ids: number[]) => void; exclude?: number[]; single?: boolean; onPick?: (id: number) => void }) {
  const [people, setPeople] = useState<ChatUser[] | null>(null);
  const [q, setQ] = useState("");
  useEffect(() => {
    chatApi
      .people()
      .then(setPeople)
      .catch(() => setPeople([]));
  }, []);
  const list = useMemo(() => {
    const skip = new Set(exclude);
    const s = q.trim().toLowerCase();
    return (people ?? []).filter((p) => !skip.has(p.id) && (!s || p.name.toLowerCase().includes(s) || (ROLE_LABEL[p.role ?? ""] ?? "").toLowerCase().includes(s)));
  }, [people, q, exclude]);
  return (
    <View>
      <View style={st.search}>
        <Ionicons name="search" size={17} color={C.faint} />
        <TextInput value={q} onChangeText={setQ} placeholder="Search people" placeholderTextColor={C.faint} style={st.searchInput} />
      </View>
      {people === null && <ActivityIndicator color={C.primary} style={{ margin: 16 }} />}
      {people !== null && !list.length && <Text style={st.none}>No one found</Text>}
      {list.map((p) => {
        const on = selected.includes(p.id);
        return (
          <Pressable
            key={p.id}
            onPress={() => (single ? onPick?.(p.id) : onChange?.(on ? selected.filter((x) => x !== p.id) : [...selected, p.id]))}
            style={({ pressed }) => [st.person, pressed && { backgroundColor: C.pale }]}
            accessibilityRole={single ? "button" : "checkbox"}
            accessibilityState={single ? undefined : { checked: on }}
          >
            <Avatar name={p.name} src={p.avatar} id={p.id} size={38} />
            <View style={{ flex: 1 }}>
              <Text style={st.personName} numberOfLines={1}>
                {p.name}
              </Text>
              <Text style={st.personRole}>{ROLE_LABEL[p.role ?? ""] ?? p.role}</Text>
            </View>
            {!single && <Ionicons name={on ? "checkbox" : "square-outline"} size={24} color={on ? C.primary : C.faint} />}
          </Pressable>
        );
      })}
    </View>
  );
}

const st = StyleSheet.create({
  groupAv: { backgroundColor: C.pale, alignItems: "center", justifyContent: "center" },
  search: { flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: C.surface, borderWidth: 1, borderColor: C.line, borderRadius: R.md, paddingHorizontal: 12, marginBottom: 6 },
  searchInput: { flex: 1, paddingVertical: 10, fontSize: 15, color: C.ink },
  none: { color: C.muted, textAlign: "center", padding: 16 },
  person: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 9, paddingHorizontal: 4, borderRadius: R.md },
  personName: { fontSize: 15, fontWeight: "700", color: C.ink },
  personRole: { fontSize: 12.5, color: C.muted, marginTop: 1 },
});
