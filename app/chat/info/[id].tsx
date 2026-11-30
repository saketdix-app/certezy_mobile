import { useCallback, useEffect, useState } from "react";
import { Alert, Pressable, ScrollView, StyleSheet, Switch, Text, View } from "react-native";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useAuth } from "../../../src/auth";
import { C, R } from "../../../src/theme";
import { Button, Card, Field, Loading, SectionTitle, Sheet } from "../../../src/ui";
import { Avatar, PeoplePicker } from "../../../src/chatUi";
import { ChatRoom, ROLE_LABEL, chatApi } from "../../../src/chat";

/** Chat details: group name, public / private, mute, members, leave. */
export default function ChatInfo() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const roomId = Number(id);
  const router = useRouter();
  const { user: me } = useAuth();
  const [room, setRoom] = useState<ChatRoom | null>(null);
  const [busy, setBusy] = useState(false);
  const [edit, setEdit] = useState(false);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [adding, setAdding] = useState(false);
  const [toAdd, setToAdd] = useState<number[]>([]);

  const load = useCallback(
    () =>
      chatApi
        .room(roomId)
        .then(setRoom)
        .catch((e) => {
          Alert.alert("Team Chat", e?.message);
          router.back();
        }),
    [roomId, router]
  );
  useEffect(() => {
    load();
  }, [load]);

  if (!room) return <Loading />;
  const isGroup = room.type !== "direct";
  const amAdmin = room.my_role === "admin";
  const canAdd = isGroup && (room.type === "public" || amAdmin);

  const run = async (fn: () => Promise<any>, after?: () => void) => {
    setBusy(true);
    try {
      const r = await fn();
      if (r?.members) setRoom(r);
      else await load();
      after?.();
    } catch (e: any) {
      Alert.alert("Team Chat", e?.message);
    } finally {
      setBusy(false);
    }
  };

  const memberActions = (p: NonNullable<ChatRoom["members"]>[number]) =>
    Alert.alert(p.name, undefined, [
      p.role === "admin"
        ? { text: "Remove as group admin", onPress: () => run(() => chatApi.setRole(room.id, p.id, "member")) }
        : { text: "Make group admin", onPress: () => run(() => chatApi.setRole(room.id, p.id, "admin")) },
      {
        text: "Remove from group",
        style: "destructive",
        onPress: () => run(() => chatApi.removeMember(room.id, p.id)),
      },
      { text: "Cancel", style: "cancel" },
    ]);

  return (
    <ScrollView contentContainerStyle={{ padding: 14, paddingBottom: 40 }}>
      <Stack.Screen options={{ title: isGroup ? "Group details" : "Chat details" }} />
      <View style={st.head}>
        <Avatar name={room.name} src={room.other_user?.avatar} id={room.other_user?.id ?? room.id} group={isGroup} type={room.type} size={72} />
        <Text style={st.name}>{room.name}</Text>
        {!!room.description && <Text style={st.desc}>{room.description}</Text>}
        {!isGroup && <Text style={st.desc}>{ROLE_LABEL[room.other_user?.role ?? ""] ?? ""}</Text>}
        {isGroup && amAdmin && (
          <Button
            title="Edit name and description"
            kind="ghost"
            small
            onPress={() => {
              setName(room.name);
              setDescription(room.description ?? "");
              setEdit(true);
            }}
          />
        )}
      </View>

      {isGroup && (
        <Card style={{ marginTop: 14 }}>
          <View style={st.line}>
            <Ionicons name={room.type === "private" ? "lock-closed-outline" : "globe-outline"} size={20} color={C.primary} />
            <View style={{ flex: 1 }}>
              <Text style={st.lineTitle}>{room.type === "private" ? "Private group" : "Public group"}</Text>
              <Text style={st.lineHint}>{room.type === "private" ? "Only people a group admin adds can see and join it." : "Anyone on the team can find and join it."}</Text>
            </View>
          </View>
          {amAdmin && (
            <Button
              title={`Make it ${room.type === "private" ? "public" : "private"}`}
              kind="secondary"
              small
              style={{ marginTop: 10, alignSelf: "flex-start" }}
              busy={busy}
              onPress={() => run(() => chatApi.updateGroup(room.id, { type: room.type === "private" ? "public" : "private" }))}
            />
          )}
        </Card>
      )}

      <Card style={{ marginTop: 12 }}>
        <View style={st.line}>
          <Ionicons name="notifications-off-outline" size={20} color={C.primary} />
          <View style={{ flex: 1 }}>
            <Text style={st.lineTitle}>Mute</Text>
            <Text style={st.lineHint}>No phone notifications for this chat</Text>
          </View>
          <Switch value={!!room.muted} disabled={busy} onValueChange={(v) => run(() => chatApi.mute(room.id, v))} trackColor={{ true: C.primary }} />
        </View>
      </Card>

      {isGroup && (
        <>
          <SectionTitle right={canAdd ? <Button title="Add people" icon="person-add-outline" kind="ghost" small onPress={() => setAdding(true)} /> : undefined}>
            {`${room.members?.length ?? 0} members`}
          </SectionTitle>
          <Card style={{ paddingVertical: 4 }}>
            {room.members?.map((p, i) => (
              <Pressable
                key={p.id}
                disabled={!amAdmin || p.id === me?.id}
                onPress={() => memberActions(p)}
                style={[st.member, i > 0 && { borderTopWidth: 1, borderTopColor: C.line }]}
              >
                <Avatar name={p.name} src={p.avatar} id={p.id} size={38} />
                <View style={{ flex: 1 }}>
                  <Text style={st.memberName} numberOfLines={1}>
                    {p.name}
                    {p.id === me?.id ? " (you)" : ""}
                  </Text>
                  <Text style={st.lineHint}>
                    {ROLE_LABEL[p.user_role] ?? p.user_role}
                    {!p.is_active ? " · deactivated" : ""}
                  </Text>
                </View>
                {p.role === "admin" && (
                  <View style={st.adminTag}>
                    <Text style={st.adminText}>Admin</Text>
                  </View>
                )}
                {amAdmin && p.id !== me?.id && <Ionicons name="ellipsis-vertical" size={16} color={C.faint} />}
              </Pressable>
            ))}
          </Card>
          <Button
            title="Leave group"
            kind="danger"
            icon="exit-outline"
            style={{ marginTop: 18 }}
            onPress={() =>
              Alert.alert(`Leave “${room.name}”?`, room.type === "private" ? "You'll need a group admin to add you back." : undefined, [
                { text: "Cancel", style: "cancel" },
                {
                  text: "Leave",
                  style: "destructive",
                  onPress: async () => {
                    try {
                      await chatApi.leave(room.id);
                      router.dismissTo("/chat");
                    } catch (e: any) {
                      Alert.alert("Team Chat", e?.message);
                    }
                  },
                },
              ])
            }
          />
        </>
      )}

      <Sheet visible={edit} title="Edit group" onClose={() => setEdit(false)}>
        <View style={{ gap: 12 }}>
          <Field label="Group name" value={name} onChangeText={setName} maxLength={80} />
          <Field label="Description" value={description} onChangeText={setDescription} maxLength={300} multiline />
          <Button
            title="Save"
            busy={busy}
            disabled={!name.trim()}
            onPress={() => run(() => chatApi.updateGroup(room.id, { name: name.trim(), description: description.trim() }), () => setEdit(false))}
          />
        </View>
      </Sheet>
      <Sheet
        visible={adding}
        title="Add people"
        onClose={() => {
          setAdding(false);
          setToAdd([]);
        }}
      >
        <PeoplePicker selected={toAdd} onChange={setToAdd} exclude={[...(room.members?.map((m) => m.id) ?? []), ...(me ? [me.id] : [])]} />
        <Button
          title={`Add ${toAdd.length || ""}`.trim()}
          style={{ marginTop: 12 }}
          busy={busy}
          disabled={!toAdd.length}
          onPress={() =>
            run(
              () => chatApi.addMembers(room.id, toAdd),
              () => {
                setAdding(false);
                setToAdd([]);
              }
            )
          }
        />
      </Sheet>
    </ScrollView>
  );
}

const st = StyleSheet.create({
  head: { alignItems: "center", gap: 6, marginTop: 6 },
  name: { fontSize: 21, fontWeight: "800", color: C.ink, textAlign: "center" },
  desc: { fontSize: 14, color: C.muted, textAlign: "center" },
  line: { flexDirection: "row", alignItems: "center", gap: 12 },
  lineTitle: { fontSize: 15, fontWeight: "800", color: C.ink },
  lineHint: { fontSize: 12.5, color: C.muted, marginTop: 1 },
  member: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 10 },
  memberName: { fontSize: 15, fontWeight: "700", color: C.ink },
  adminTag: { backgroundColor: C.pale, borderRadius: R.sm, paddingHorizontal: 7, paddingVertical: 3 },
  adminText: { color: C.navy, fontSize: 11.5, fontWeight: "800" },
});
