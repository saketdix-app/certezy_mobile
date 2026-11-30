import { useState } from "react";
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useAuth } from "../../src/auth";
import { C, R } from "../../src/theme";
import { Button, Field } from "../../src/ui";
import { PeoplePicker } from "../../src/chatUi";
import { chatApi } from "../../src/chat";

/** New group (name, public / private, people) or a 1-to-1 chat with a teammate. */
export default function NewChat() {
  const { mode } = useLocalSearchParams<{ mode?: string }>();
  const router = useRouter();
  const { user } = useAuth();
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [type, setType] = useState<"public" | "private">("public");
  const [members, setMembers] = useState<number[]>([]);
  const [busy, setBusy] = useState(false);

  if (mode === "direct") {
    return (
      <ScrollView contentContainerStyle={{ padding: 14 }} keyboardShouldPersistTaps="handled">
        <Stack.Screen options={{ title: "Message a teammate" }} />
        <PeoplePicker
          single
          exclude={user ? [user.id] : []}
          onPick={async (id) => {
            try {
              const r = await chatApi.openDirect(id);
              router.replace(`/chat/${r.id}`);
            } catch (e: any) {
              Alert.alert("Couldn't start the chat", e?.message);
            }
          }}
        />
      </ScrollView>
    );
  }

  const create = async () => {
    if (!name.trim()) return Alert.alert("New group", "Give the group a name");
    setBusy(true);
    try {
      const r = await chatApi.createGroup({ name: name.trim(), description: description.trim(), type, member_ids: members });
      router.replace(`/chat/${r.id}`);
    } catch (e: any) {
      Alert.alert("Couldn't create the group", e?.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <ScrollView contentContainerStyle={{ padding: 14, gap: 14, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
      <Stack.Screen options={{ title: "New group" }} />
      <Field label="Group name" value={name} onChangeText={setName} maxLength={80} placeholder="e.g. Sales team" />
      <Field label="Description (optional)" value={description} onChangeText={setDescription} maxLength={300} placeholder="What's this group for?" />
      <View>
        <Text style={st.label}>Who can join</Text>
        <View style={{ gap: 8 }}>
          {(
            [
              ["public", "globe-outline", "Public", "Anyone on the team can find and join it"],
              ["private", "lock-closed-outline", "Private", "Only people a group admin adds"],
            ] as const
          ).map(([k, icon, label, hint]) => (
            <Pressable key={k} onPress={() => setType(k)} style={[st.opt, type === k && st.optOn]} accessibilityRole="radio" accessibilityState={{ checked: type === k }}>
              <Ionicons name={icon} size={20} color={C.primary} />
              <View style={{ flex: 1 }}>
                <Text style={st.optTitle}>{label}</Text>
                <Text style={st.optHint}>{hint}</Text>
              </View>
              <Ionicons name={type === k ? "radio-button-on" : "radio-button-off"} size={20} color={type === k ? C.primary : C.faint} />
            </Pressable>
          ))}
        </View>
      </View>
      <View>
        <Text style={st.label}>Add people{members.length ? ` · ${members.length} selected` : ""}</Text>
        <PeoplePicker selected={members} onChange={setMembers} exclude={user ? [user.id] : []} />
      </View>
      <Button title="Create group" icon="people" onPress={create} busy={busy} />
    </ScrollView>
  );
}

const st = StyleSheet.create({
  label: { fontSize: 13, fontWeight: "700", color: C.muted, marginBottom: 6 },
  opt: { flexDirection: "row", alignItems: "center", gap: 12, borderWidth: 1, borderColor: C.line, backgroundColor: C.surface, borderRadius: R.md, padding: 12 },
  optOn: { borderColor: C.primary, backgroundColor: C.pale },
  optTitle: { fontSize: 15, fontWeight: "800", color: C.ink },
  optHint: { fontSize: 12.5, color: C.muted, marginTop: 1 },
});
