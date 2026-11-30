import { useCallback, useEffect, useMemo, useState } from "react";
import { Alert, FlatList, Pressable, RefreshControl, StyleSheet, Text, TextInput, View } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useAuth } from "../../src/auth";
import { C, R } from "../../src/theme";
import { Chip, Empty, Loading } from "../../src/ui";
import { Avatar } from "../../src/chatUi";
import { ChatRoom, DiscoverRoom, chatApi, shortTime, useChatSocket } from "../../src/chat";

/** Team Chat: my chats, and public groups to join. */
export default function ChatList() {
  const router = useRouter();
  const { user } = useAuth();
  const { socket, connected } = useChatSocket();
  const [tab, setTab] = useState<"chats" | "find">("chats");
  const [rooms, setRooms] = useState<ChatRoom[] | null>(null);
  const [discover, setDiscover] = useState<DiscoverRoom[] | null>(null);
  const [q, setQ] = useState("");
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(
    () =>
      chatApi
        .rooms()
        .then(setRooms)
        .catch((e) => {
          setRooms((r) => r ?? []);
          if (e?.status) Alert.alert("Team Chat", e.message);
        }),
    []
  );
  const loadDiscover = useCallback(
    () =>
      chatApi
        .discover()
        .then(setDiscover)
        .catch(() => setDiscover([])),
    []
  );

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );
  useEffect(() => {
    if (tab === "find") loadDiscover();
  }, [tab, loadDiscover]);

  // Live: refresh the list when anything changes
  useEffect(() => {
    let t: ReturnType<typeof setTimeout> | null = null;
    const soon = () => {
      if (t) clearTimeout(t);
      t = setTimeout(load, 300);
    };
    const events = ["chat:message", "chat:message_updated", "chat:room", "chat:room_removed", "chat:read", "connect"];
    events.forEach((e) => socket.on(e, soon));
    return () => {
      if (t) clearTimeout(t);
      events.forEach((e) => socket.off(e, soon));
    };
  }, [socket, load]);

  const shown = useMemo(() => {
    const s = q.trim().toLowerCase();
    return (rooms ?? []).filter((r) => !s || r.name?.toLowerCase().includes(s));
  }, [rooms, q]);

  const refresh = async () => {
    setRefreshing(true);
    await (tab === "chats" ? load() : loadDiscover());
    setRefreshing(false);
  };

  return (
    <View style={{ flex: 1 }}>
      <View style={st.top}>
        <View style={{ flexDirection: "row", gap: 8, flex: 1 }}>
          <Chip label="My chats" active={tab === "chats"} onPress={() => setTab("chats")} />
          <Chip label="Find groups" active={tab === "find"} onPress={() => setTab("find")} />
        </View>
        <Pressable onPress={() => router.push("/chat/new?mode=direct")} hitSlop={8} style={st.iconBtn} accessibilityLabel="Message a teammate">
          <Ionicons name="create-outline" size={21} color={C.primary} />
        </Pressable>
        <Pressable onPress={() => router.push("/chat/new?mode=group")} hitSlop={8} style={[st.iconBtn, { backgroundColor: C.primary }]} accessibilityLabel="New group">
          <Ionicons name="people" size={19} color="#fff" />
        </Pressable>
      </View>
      {!connected && (
        <View style={st.offline}>
          <Ionicons name="cloud-offline-outline" size={14} color="#92400E" />
          <Text style={st.offlineText}>Connecting… new messages may be delayed</Text>
        </View>
      )}

      {tab === "chats" ? (
        rooms === null ? (
          <Loading />
        ) : (
          <FlatList
            data={shown}
            keyExtractor={(r) => String(r.id)}
            refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} />}
            keyboardShouldPersistTaps="handled"
            ListHeaderComponent={
              rooms.length > 5 ? (
                <View style={st.search}>
                  <Ionicons name="search" size={17} color={C.faint} />
                  <TextInput value={q} onChangeText={setQ} placeholder="Search chats" placeholderTextColor={C.faint} style={st.searchInput} />
                </View>
              ) : null
            }
            ListEmptyComponent={<Empty icon="chatbubbles-outline" text={q ? "No chats match" : "No chats yet. Message a teammate, create a group, or join one under “Find groups”."} />}
            renderItem={({ item: r }) => {
              const last = r.last_message;
              const who = last ? (last.user_id === user?.id ? "You: " : r.type !== "direct" && last.user_name ? `${last.user_name.split(" ")[0]}: ` : "") : "";
              return (
                <Pressable onPress={() => router.push(`/chat/${r.id}`)} style={({ pressed }) => [st.row, pressed && { backgroundColor: C.pale }]}>
                  <Avatar name={r.name} src={r.other_user?.avatar} id={r.other_user?.id ?? r.id} group={r.type !== "direct"} type={r.type} size={48} />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <View style={st.rowTop}>
                      <Text style={[st.name, !!r.unread && { fontWeight: "900" }]} numberOfLines={1}>
                        {r.name}
                      </Text>
                      {r.muted && <Ionicons name="notifications-off-outline" size={13} color={C.faint} />}
                      <Text style={[st.time, !!r.unread && !r.muted && { color: C.primary, fontWeight: "800" }]}>{shortTime(last?.created_at ?? r.last_message_at)}</Text>
                    </View>
                    <View style={st.rowTop}>
                      <Text style={[st.preview, !!r.unread && { color: C.ink }]} numberOfLines={1}>
                        {last ? `${who}${last.text ?? ""}` : "No messages yet"}
                      </Text>
                      {!!r.unread && (
                        <View style={[st.badge, r.muted && { backgroundColor: C.faint }]}>
                          <Text style={st.badgeText}>{r.unread > 99 ? "99+" : r.unread}</Text>
                        </View>
                      )}
                    </View>
                  </View>
                </Pressable>
              );
            }}
          />
        )
      ) : discover === null ? (
        <Loading />
      ) : (
        <FlatList
          data={discover}
          keyExtractor={(g) => String(g.id)}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} />}
          ListEmptyComponent={<Empty icon="people-outline" text="No other groups to join right now. Create one with the group button above." />}
          renderItem={({ item: g }) => (
            <View style={st.row}>
              <Avatar group type={g.type} size={48} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={st.name} numberOfLines={1}>
                  {g.name}
                </Text>
                <Text style={st.preview} numberOfLines={1}>
                  {g.type === "private" ? "Private · " : ""}
                  {g.member_count} member{g.member_count === 1 ? "" : "s"}
                  {g.description ? ` · ${g.description}` : ""}
                </Text>
              </View>
              {g.can_join ? (
                <Pressable
                  style={st.join}
                  onPress={async () => {
                    try {
                      await chatApi.join(g.id);
                      setTab("chats");
                      load();
                      router.push(`/chat/${g.id}`);
                    } catch (e: any) {
                      Alert.alert("Couldn't join", e?.message);
                    }
                  }}
                >
                  <Text style={st.joinText}>Join</Text>
                </Pressable>
              ) : (
                <Text style={st.time}>Invite only</Text>
              )}
            </View>
          )}
        />
      )}
    </View>
  );
}

const st = StyleSheet.create({
  top: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 14, paddingTop: 12, paddingBottom: 6 },
  iconBtn: { width: 38, height: 38, borderRadius: 19, alignItems: "center", justifyContent: "center", backgroundColor: C.pale },
  offline: { flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: "#FFFBEB", paddingHorizontal: 14, paddingVertical: 6 },
  offlineText: { color: "#92400E", fontSize: 12.5, fontWeight: "600" },
  search: { flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: C.surface, borderWidth: 1, borderColor: C.line, borderRadius: R.md, paddingHorizontal: 12, marginHorizontal: 14, marginVertical: 6 },
  searchInput: { flex: 1, paddingVertical: 9, fontSize: 15, color: C.ink },
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 14, paddingVertical: 10, backgroundColor: C.page },
  rowTop: { flexDirection: "row", alignItems: "center", gap: 6 },
  name: { flex: 1, fontSize: 16, fontWeight: "700", color: C.ink },
  time: { fontSize: 12, color: C.muted },
  preview: { flex: 1, fontSize: 13.5, color: C.muted, marginTop: 2 },
  badge: { minWidth: 21, height: 21, borderRadius: 11, backgroundColor: C.primary, alignItems: "center", justifyContent: "center", paddingHorizontal: 6 },
  badgeText: { color: "#fff", fontSize: 11.5, fontWeight: "800" },
  join: { borderWidth: 1, borderColor: C.paleLine, backgroundColor: C.surface, borderRadius: R.sm, paddingHorizontal: 14, paddingVertical: 7 },
  joinText: { color: C.navy, fontWeight: "800" },
});
