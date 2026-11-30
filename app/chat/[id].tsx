import { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  AppState,
  DeviceEventEmitter,
  FlatList,
  Image,
  KeyboardAvoidingView,
  Linking,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { Stack, useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as ImagePicker from "expo-image-picker";
import * as DocumentPicker from "expo-document-picker";
import { useAuth } from "../../src/auth";
import { C, R } from "../../src/theme";
import { Button, Loading } from "../../src/ui";
import { Avatar } from "../../src/chatUi";
import {
  CHAT_FILE_TYPES,
  CHAT_MAX_FILE,
  CHAT_READ,
  ChatMessage,
  ChatRoom,
  ROLE_LABEL,
  chatApi,
  dayLabel,
  fileSize,
  newClientId,
  sameDay,
  setOpenChat,
  timeOf,
  useChatSocket,
} from "../../src/chat";

/** One chat: messages, typing, photos and files. */
export default function ChatScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const roomId = Number(id);
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { user: me } = useAuth();
  const { socket } = useChatSocket();
  const [room, setRoom] = useState<ChatRoom | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]); // oldest → newest
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [older, setOlder] = useState(false);
  const [text, setText] = useState("");
  const [editing, setEditing] = useState<ChatMessage | null>(null);
  const [typing, setTyping] = useState<Record<number, string | undefined>>({});
  const lastTyping = useRef(0);
  const focused = useRef(false);

  const loadRoom = useCallback(
    () =>
      chatApi
        .room(roomId)
        .then((r) => {
          setRoom(r);
          return r;
        })
        .catch((e) => {
          Alert.alert("Team Chat", e?.message ?? "Chat not found");
          router.back();
          return null;
        }),
    [roomId, router]
  );

  const markRead = useCallback(() => {
    if (!focused.current || AppState.currentState !== "active") return;
    chatApi
      .read(roomId)
      .then(() => DeviceEventEmitter.emit(CHAT_READ))
      .catch(() => {});
  }, [roomId]);

  const loadMessages = useCallback(async () => {
    const d = await chatApi.messages(roomId);
    setMessages(d.items);
    setHasMore(d.has_more);
    markRead();
  }, [roomId, markRead]);

  useEffect(() => {
    (async () => {
      const r = await loadRoom();
      if (r?.is_member) await loadMessages().catch((e) => Alert.alert("Team Chat", e?.message));
      setLoading(false);
    })();
  }, [loadRoom, loadMessages]);

  // On screen: its notifications don't pop up; mark read
  useFocusEffect(
    useCallback(() => {
      focused.current = true;
      setOpenChat(roomId);
      markRead();
      loadRoom();
      return () => {
        focused.current = false;
        setOpenChat(null);
      };
    }, [roomId, markRead, loadRoom])
  );

  // Live
  useEffect(() => {
    const timers: Record<number, ReturnType<typeof setTimeout>> = {};
    const onMessage = (m: ChatMessage) => {
      if (m.room_id !== roomId) return;
      setMessages((list) => {
        if (list.some((x) => x.id === m.id)) return list;
        const i = m.client_id ? list.findIndex((x) => x.client_id === m.client_id) : -1;
        if (i >= 0) return list.map((x, j) => (j === i ? m : x));
        return [...list, m];
      });
      if (m.user) setTyping((t) => ({ ...t, [m.user!.id]: undefined }));
      if (m.kind === "system") loadRoom();
      if (m.user?.id !== me?.id) markRead();
    };
    const onUpdated = (m: ChatMessage) => m.room_id === roomId && setMessages((list) => list.map((x) => (x.id === m.id ? m : x)));
    const onTyping = (p: { room_id: number; user_id: number; name: string }) => {
      if (p.room_id !== roomId) return;
      setTyping((t) => ({ ...t, [p.user_id]: p.name }));
      clearTimeout(timers[p.user_id]);
      timers[p.user_id] = setTimeout(() => setTyping((t) => ({ ...t, [p.user_id]: undefined })), 3500);
    };
    const onRoom = (p: { room_id: number }) => p.room_id === roomId && loadRoom();
    const onRemoved = (p: { room_id: number }) => {
      if (p.room_id !== roomId) return;
      Alert.alert("Team Chat", "You're no longer in this chat");
      router.back();
    };
    // Back online: fetch what was missed
    const onConnect = () =>
      setMessages((list) => {
        const last = [...list].reverse().find((x) => typeof x.id === "number");
        if (last)
          chatApi
            .messages(roomId, { after: last.id as number, limit: 100 })
            .then((d) => setMessages((l) => [...l, ...d.items.filter((m) => !l.some((x) => x.id === m.id))]))
            .catch(() => {});
        return list;
      });
    socket.on("chat:message", onMessage);
    socket.on("chat:message_updated", onUpdated);
    socket.on("chat:typing", onTyping);
    socket.on("chat:room", onRoom);
    socket.on("chat:room_removed", onRemoved);
    socket.on("connect", onConnect);
    const app = AppState.addEventListener("change", (s) => s === "active" && markRead());
    return () => {
      Object.values(timers).forEach(clearTimeout);
      socket.off("chat:message", onMessage);
      socket.off("chat:message_updated", onUpdated);
      socket.off("chat:typing", onTyping);
      socket.off("chat:room", onRoom);
      socket.off("chat:room_removed", onRemoved);
      socket.off("connect", onConnect);
      app.remove();
    };
  }, [socket, roomId, me?.id, loadRoom, markRead, router]);

  const loadOlder = async () => {
    if (older || !hasMore) return;
    const first = messages.find((m) => typeof m.id === "number");
    if (!first) return;
    setOlder(true);
    try {
      const d = await chatApi.messages(roomId, { before: first.id as number });
      setMessages((list) => [...d.items, ...list]);
      setHasMore(d.has_more);
    } catch {
      // try again on the next scroll
    } finally {
      setOlder(false);
    }
  };

  const send = async (body: string, attachment?: { key: string; name: string; mime: string; size: number; preview?: string } | null, clientId = newClientId()) => {
    if (!me) return;
    const pending: ChatMessage = {
      id: clientId,
      client_id: clientId,
      room_id: roomId,
      kind: attachment ? (attachment.mime.startsWith("image/") ? "image" : "file") : "text",
      body,
      user: { id: me.id, name: me.name },
      file: attachment ? { name: attachment.name, mime: attachment.mime, size: attachment.size, url: attachment.preview ?? null } : null,
      created_at: new Date().toISOString(),
      pending: true,
    };
    setMessages((list) => [...list.filter((m) => m.client_id !== clientId), pending]);
    try {
      const m = await chatApi.send(roomId, {
        body,
        client_id: clientId,
        attachment: attachment ? { key: attachment.key, name: attachment.name, mime: attachment.mime, size: attachment.size } : null,
      });
      setMessages((list) => {
        const without = list.filter((x) => x.id !== m.id);
        const i = without.findIndex((x) => x.client_id === clientId);
        return i >= 0 ? without.map((x, j) => (j === i ? m : x)) : [...without, m];
      });
    } catch (e: any) {
      setMessages((list) => list.map((x) => (x.client_id === clientId ? { ...x, pending: false, failed: e?.message ?? "Not sent" } : x)));
    }
  };

  const submit = async () => {
    const body = text.trim();
    if (!body) return;
    if (editing) {
      try {
        const m = await chatApi.edit(editing.id as number, body);
        setMessages((list) => list.map((x) => (x.id === m.id ? m : x)));
        setEditing(null);
        setText("");
      } catch (e: any) {
        Alert.alert("Couldn't save", e?.message);
      }
      return;
    }
    setText("");
    send(body);
  };

  const uploadAndSend = async (file: { uri: string; name: string; mime: string; size: number }) => {
    if (!CHAT_FILE_TYPES.includes(file.mime)) return Alert.alert("Can't send this file", "Send a photo, PDF, Word, Excel, PowerPoint, CSV, text or ZIP file.");
    if (file.size > CHAT_MAX_FILE) return Alert.alert("File too large", "Files can be up to 25 MB.");
    const clientId = newClientId();
    const caption = text.trim();
    setText("");
    const preview = file.mime.startsWith("image/") ? file.uri : undefined;
    setMessages((list) => [
      ...list,
      {
        id: clientId,
        client_id: clientId,
        room_id: roomId,
        kind: preview ? "image" : "file",
        body: caption,
        user: { id: me!.id, name: me!.name },
        file: { name: file.name, mime: file.mime, size: file.size, url: preview ?? null },
        created_at: new Date().toISOString(),
        pending: true,
      },
    ]);
    try {
      const att = await chatApi.upload(roomId, file);
      await send(caption, { ...att, preview }, clientId);
    } catch (e: any) {
      setMessages((list) => list.map((x) => (x.client_id === clientId ? { ...x, pending: false, failed: e?.message ?? "Upload failed" } : x)));
    }
  };

  const pickPhoto = async () => {
    const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 0.8 });
    const a = r.assets?.[0];
    if (r.canceled || !a) return;
    const mime = a.mimeType ?? "image/jpeg";
    uploadAndSend({ uri: a.uri, name: a.fileName ?? `photo.${mime.split("/")[1] ?? "jpg"}`, mime, size: a.fileSize ?? 0 });
  };
  const pickFile = async () => {
    const r = await DocumentPicker.getDocumentAsync({ copyToCacheDirectory: true, type: CHAT_FILE_TYPES });
    const a = r.assets?.[0];
    if (r.canceled || !a) return;
    uploadAndSend({ uri: a.uri, name: a.name, mime: a.mimeType ?? "application/octet-stream", size: a.size ?? 0 });
  };
  const attach = () =>
    Alert.alert("Send", undefined, [
      { text: "Photo", onPress: pickPhoto },
      { text: "File (PDF, Word, Excel…)", onPress: pickFile },
      { text: "Cancel", style: "cancel" },
    ]);

  const isGroup = room?.type !== "direct";
  const amAdmin = room?.my_role === "admin";

  const actions = (m: ChatMessage) => {
    if (typeof m.id !== "number" || m.deleted || m.kind === "system") return;
    const mine = m.user?.id === me?.id;
    const canDelete = mine || (isGroup && amAdmin);
    const opts: any[] = [];
    if (mine && m.kind === "text")
      opts.push({
        text: "Edit",
        onPress: () => {
          setEditing(m);
          setText(m.body ?? "");
        },
      });
    if (canDelete)
      opts.push({
        text: "Delete for everyone",
        style: "destructive",
        onPress: async () => {
          try {
            const d = await chatApi.remove(m.id as number);
            setMessages((list) => list.map((x) => (x.id === d.id ? d : x)));
          } catch (e: any) {
            Alert.alert("Couldn't delete", e?.message);
          }
        },
      });
    if (!opts.length) return;
    Alert.alert("Message", undefined, [...opts, { text: "Cancel", style: "cancel" }]);
  };

  const openFile = async (m: ChatMessage) => {
    if (typeof m.id !== "number") return;
    try {
      const { url } = await chatApi.fileLink(m.id, m.kind !== "image");
      Linking.openURL(url);
    } catch (e: any) {
      Alert.alert("Couldn't open", e?.message);
    }
  };

  const typers = Object.values(typing)
    .filter(Boolean)
    .map((n) => n!.split(" ")[0]);
  const subtitle = typers.length
    ? `${typers.join(", ")} ${typers.length === 1 ? "is" : "are"} typing…`
    : room
      ? isGroup
        ? `${room.members?.length ?? room.member_count ?? 0} members · ${room.type === "private" ? "Private" : "Public"}`
        : ROLE_LABEL[room.other_user?.role ?? ""] ?? ""
      : "";

  const header = (
    <Stack.Screen
      options={{
        headerTitle: () => (
          <Pressable onPress={() => room && router.push(`/chat/info/${roomId}`)} style={{ flexDirection: "row", alignItems: "center", gap: 10, maxWidth: 260 }}>
            {room && <Avatar name={room.name} src={room.other_user?.avatar} id={room.other_user?.id ?? room.id} group={isGroup} type={room.type} size={34} />}
            <View style={{ flexShrink: 1 }}>
              <Text style={{ color: "#fff", fontWeight: "800", fontSize: 16 }} numberOfLines={1}>
                {room?.name ?? "Chat"}
              </Text>
              {!!subtitle && (
                <Text style={{ color: "#C9DCEC", fontSize: 12 }} numberOfLines={1}>
                  {subtitle}
                </Text>
              )}
            </View>
          </Pressable>
        ),
        headerRight: () =>
          room ? (
            <Pressable onPress={() => router.push(`/chat/info/${roomId}`)} hitSlop={10} accessibilityLabel="Chat details">
              <Ionicons name="information-circle-outline" size={24} color="#fff" />
            </Pressable>
          ) : null,
      }}
    />
  );

  if (loading) {
    return (
      <>
        {header}
        <Loading />
      </>
    );
  }

  if (room && !room.is_member) {
    return (
      <View style={st.preview}>
        {header}
        <Avatar group type={room.type} size={64} />
        <Text style={st.previewName}>{room.name}</Text>
        {!!room.description && <Text style={st.previewDesc}>{room.description}</Text>}
        <Text style={st.previewDesc}>{room.members?.length ?? 0} members</Text>
        {room.can_join ? (
          <Button
            title="Join group"
            onPress={async () => {
              try {
                await chatApi.join(roomId);
                const r = await loadRoom();
                if (r?.is_member) await loadMessages();
              } catch (e: any) {
                Alert.alert("Couldn't join", e?.message);
              }
            }}
          />
        ) : (
          <Text style={st.previewDesc}>This group is private. Ask a group admin to add you.</Text>
        )}
      </View>
    );
  }

  const data = [...messages].reverse(); // newest first for the inverted list
  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined} keyboardVerticalOffset={Platform.OS === "ios" ? 90 : 0}>
      {header}
      <FlatList
        inverted
        data={data}
        keyExtractor={(m) => String(m.pending && m.client_id ? m.client_id : m.id)}
        contentContainerStyle={{ paddingHorizontal: 10, paddingVertical: 12 }}
        onEndReached={loadOlder}
        onEndReachedThreshold={0.3}
        keyboardShouldPersistTaps="handled"
        ListFooterComponent={
          older ? <ActivityIndicator color={C.primary} style={{ margin: 10 }} /> : !hasMore && messages.length ? <Text style={st.start}>Start of the chat</Text> : null
        }
        ListEmptyComponent={<Text style={[st.start, { transform: [{ scaleY: -1 }] }]}>No messages yet. Say hello 👋</Text>}
        renderItem={({ item: m, index }) => {
          const prev = data[index + 1]; // the message before this one in time
          const showDay = !prev || !sameDay(prev.created_at, m.created_at);
          const mine = m.user?.id === me?.id;
          const grouped =
            !showDay && prev && prev.kind !== "system" && m.kind !== "system" && prev.user?.id === m.user?.id && new Date(m.created_at).getTime() - new Date(prev.created_at).getTime() < 5 * 60e3;
          return (
            <View>
              {showDay && (
                <View style={st.dayWrap}>
                  <Text style={st.day}>{dayLabel(m.created_at)}</Text>
                </View>
              )}
              {m.kind === "system" ? (
                <Text style={st.system}>{m.body}</Text>
              ) : (
                <View style={[st.msgRow, { justifyContent: mine ? "flex-end" : "flex-start", marginTop: grouped ? 2 : 10 }]}>
                  {!mine && isGroup && <View style={{ width: 30 }}>{!grouped && <Avatar name={m.user?.name} src={m.user?.avatar} id={m.user?.id} size={30} />}</View>}
                  <Pressable
                    onLongPress={() => actions(m)}
                    delayLongPress={300}
                    style={[st.bubble, mine ? st.mine : st.theirs, m.deleted && st.deleted, m.pending && { opacity: 0.7 }]}
                  >
                    {!mine && isGroup && !grouped && <Text style={st.sender}>{m.user?.name}</Text>}
                    {m.deleted ? (
                      <Text style={st.deletedText}>This message was deleted</Text>
                    ) : (
                      <>
                        {m.file && m.kind === "image" && m.file.url ? (
                          <Pressable onPress={() => openFile(m)}>
                            <Image source={{ uri: m.file.url }} style={st.image} resizeMode="cover" />
                          </Pressable>
                        ) : m.file ? (
                          <Pressable onPress={() => openFile(m)} style={[st.file, mine && { backgroundColor: "rgba(255,255,255,0.15)" }]}>
                            <Ionicons name="document-text-outline" size={28} color={mine ? "#fff" : C.primary} />
                            <View style={{ flexShrink: 1 }}>
                              <Text style={[st.fileName, mine && { color: "#fff" }]} numberOfLines={1}>
                                {m.file.name}
                              </Text>
                              <Text style={[st.fileSize, mine && { color: "rgba(255,255,255,0.75)" }]}>{fileSize(m.file.size)}</Text>
                            </View>
                          </Pressable>
                        ) : null}
                        {!!m.body && (
                          <Text style={[st.body, mine && { color: "#fff" }]} selectable>
                            {m.body}
                          </Text>
                        )}
                      </>
                    )}
                    <Text style={[st.meta, mine && !m.deleted && { color: "rgba(255,255,255,0.75)" }]}>
                      {m.edited_at && !m.deleted ? "edited · " : ""}
                      {m.pending ? "Sending…" : timeOf(m.created_at)}
                    </Text>
                    {!!m.failed && (
                      <Pressable onPress={() => (m.file ? Alert.alert("Not sent", "Attach the file again.") : send(m.body ?? "", null, m.client_id ?? undefined))}>
                        <Text style={st.failed}>{m.failed} · Tap to try again</Text>
                      </Pressable>
                    )}
                  </Pressable>
                </View>
              )}
            </View>
          );
        }}
      />

      <View style={[st.composer, { paddingBottom: 8 + insets.bottom }]}>
        {editing && (
          <View style={st.editing}>
            <Ionicons name="pencil" size={14} color="#92400E" />
            <Text style={{ color: "#92400E", flex: 1, fontWeight: "600" }}>Editing message</Text>
            <Pressable
              onPress={() => {
                setEditing(null);
                setText("");
              }}
              hitSlop={10}
              accessibilityLabel="Cancel editing"
            >
              <Ionicons name="close" size={18} color="#92400E" />
            </Pressable>
          </View>
        )}
        <View style={st.inputRow}>
          {!editing && (
            <Pressable onPress={attach} hitSlop={8} style={st.attach} accessibilityLabel="Send a photo or file">
              <Ionicons name="attach" size={24} color={C.muted} />
            </Pressable>
          )}
          <TextInput
            value={text}
            onChangeText={(v) => {
              setText(v);
              const now = Date.now();
              if (now - lastTyping.current > 2000) {
                lastTyping.current = now;
                socket.emit("chat:typing", { room_id: roomId });
              }
            }}
            placeholder={`Message ${isGroup ? room?.name ?? "" : room?.name?.split(" ")[0] ?? ""}`}
            placeholderTextColor={C.faint}
            multiline
            maxLength={4000}
            style={st.input}
          />
          <Pressable onPress={submit} disabled={!text.trim()} style={[st.send, !text.trim() && { opacity: 0.45 }]} accessibilityLabel={editing ? "Save" : "Send"}>
            <Ionicons name={editing ? "checkmark" : "send"} size={19} color="#fff" />
          </Pressable>
        </View>
      </View>
    </KeyboardAvoidingView>
  );
}

const st = StyleSheet.create({
  preview: { flex: 1, alignItems: "center", justifyContent: "center", padding: 28, gap: 10 },
  previewName: { fontSize: 20, fontWeight: "800", color: C.ink },
  previewDesc: { fontSize: 14, color: C.muted, textAlign: "center" },
  start: { textAlign: "center", color: C.faint, fontSize: 12, marginVertical: 10 },
  dayWrap: { alignItems: "center", marginVertical: 10 },
  day: { backgroundColor: C.surface, color: C.muted, fontSize: 12, fontWeight: "700", paddingHorizontal: 12, paddingVertical: 4, borderRadius: 999, overflow: "hidden" },
  system: { textAlign: "center", color: C.muted, fontSize: 12.5, marginVertical: 6 },
  msgRow: { flexDirection: "row", alignItems: "flex-end", gap: 6 },
  bubble: { maxWidth: "80%", borderRadius: 18, paddingHorizontal: 12, paddingVertical: 8 },
  mine: { backgroundColor: C.primary, borderBottomRightRadius: 6 },
  theirs: { backgroundColor: C.surface, borderBottomLeftRadius: 6, borderWidth: 1, borderColor: C.line },
  deleted: { backgroundColor: "transparent", borderWidth: 1, borderColor: C.line },
  deletedText: { color: C.muted, fontStyle: "italic" },
  sender: { color: C.primary, fontWeight: "800", fontSize: 12.5, marginBottom: 2 },
  body: { fontSize: 15.5, color: C.ink, lineHeight: 21 },
  meta: { fontSize: 10.5, color: C.faint, alignSelf: "flex-end", marginTop: 2 },
  failed: { color: "#FECACA", fontWeight: "700", fontSize: 12, marginTop: 4 },
  image: { width: 220, height: 220, borderRadius: 12, marginBottom: 4, backgroundColor: C.pale },
  file: { flexDirection: "row", alignItems: "center", gap: 10, backgroundColor: C.pale, borderRadius: R.md, padding: 9, marginBottom: 4, minWidth: 200 },
  fileName: { fontWeight: "700", color: C.ink },
  fileSize: { fontSize: 12, color: C.muted },
  composer: { borderTopWidth: 1, borderTopColor: C.line, backgroundColor: C.surface, paddingHorizontal: 8, paddingTop: 8 },
  editing: { flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: "#FFFBEB", borderRadius: R.sm, paddingHorizontal: 10, paddingVertical: 6, marginBottom: 6 },
  inputRow: { flexDirection: "row", alignItems: "flex-end", gap: 6 },
  attach: { padding: 8 },
  input: { flex: 1, maxHeight: 130, minHeight: 42, backgroundColor: C.page, borderRadius: 21, borderWidth: 1, borderColor: C.line, paddingHorizontal: 14, paddingTop: 10, paddingBottom: 10, fontSize: 15.5, color: C.ink },
  send: { width: 42, height: 42, borderRadius: 21, backgroundColor: C.primary, alignItems: "center", justifyContent: "center" },
});
