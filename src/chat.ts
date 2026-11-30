import { useCallback, useEffect, useState } from "react";
import { AppState, DeviceEventEmitter } from "react-native";
import { io, Socket } from "socket.io-client";
import { api, getToken } from "./api";
import { API_BASE } from "./config";

/**
 * Team Chat for the team: public / private groups and 1-to-1 chats.
 * New messages arrive live over Socket.io (/api/socket.io); the app signs in
 * with its access token. When the token has expired, a normal API call renews
 * it and the connection tries again.
 */

export type ChatUser = { id: number; name: string; role?: string; avatar?: string | null; active?: boolean };
export type ChatFile = { name: string; mime: string; size: number; url: string | null };
export type ChatMessage = {
  id: number | string;
  room_id: number;
  kind: "text" | "image" | "file" | "system";
  body: string | null;
  user: ChatUser | null;
  file: ChatFile | null;
  created_at: string;
  edited_at?: string | null;
  deleted?: boolean;
  client_id?: string | null;
  pending?: boolean;
  failed?: string;
  progress?: number;
};
export type ChatRoom = {
  id: number;
  type: "public" | "private" | "direct";
  name: string;
  description?: string | null;
  other_user?: ChatUser | null;
  my_role?: "admin" | "member";
  muted?: boolean;
  unread?: number;
  member_count?: number;
  last_message?: { id: number; text: string | null; kind: string; user_id: number | null; user_name: string | null; created_at: string } | null;
  last_message_at?: string;
  is_member?: boolean;
  can_join?: boolean;
  members?: { id: number; name: string; user_role: string; avatar?: string | null; is_active: boolean; role: "admin" | "member" }[];
};
export type DiscoverRoom = { id: number; type: "public" | "private"; name: string; description?: string | null; member_count: number; can_join: boolean };

export const ROLE_LABEL: Record<string, string> = {
  super_admin: "Super Admin",
  admin: "Admin",
  sub_admin: "Sub-Admin",
  consultant: "Consultant",
  exam_coordinator: "Exam Coordinator",
};

export const CHAT_MAX_FILE = 25 * 1024 * 1024;
export const CHAT_FILE_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "image/heic",
  "application/pdf",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.ms-powerpoint",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  "text/csv",
  "text/plain",
  "application/zip",
  "application/x-zip-compressed",
];

// ── API ───────────────────────────────────────────────────────────────────
export const chatApi = {
  rooms: () => api<ChatRoom[]>("/chat/rooms"),
  discover: () => api<DiscoverRoom[]>("/chat/rooms/discover"),
  unread: () => api<{ unread: number }>("/chat/unread"),
  people: () => api<ChatUser[]>("/chat/people"),
  room: (id: number) => api<ChatRoom>(`/chat/rooms/${id}`),
  createGroup: (body: { type: "public" | "private"; name: string; description?: string; member_ids: number[] }) => api<ChatRoom>("/chat/rooms", { method: "POST", body }),
  updateGroup: (id: number, body: { name?: string; description?: string; type?: "public" | "private" }) => api<ChatRoom>(`/chat/rooms/${id}`, { method: "PATCH", body }),
  openDirect: (userId: number) => api<ChatRoom>("/chat/direct", { method: "POST", body: { user_id: userId } }),
  join: (id: number) => api<ChatRoom>(`/chat/rooms/${id}/join`, { method: "POST", body: {} }),
  leave: (id: number) => api(`/chat/rooms/${id}/leave`, { method: "POST", body: {} }),
  addMembers: (id: number, userIds: number[]) => api<ChatRoom>(`/chat/rooms/${id}/members`, { method: "POST", body: { user_ids: userIds } }),
  removeMember: (id: number, userId: number) => api<ChatRoom>(`/chat/rooms/${id}/members/${userId}`, { method: "DELETE" }),
  setRole: (id: number, userId: number, role: "admin" | "member") => api<ChatRoom>(`/chat/rooms/${id}/members/${userId}`, { method: "PATCH", body: { role } }),
  mute: (id: number, muted: boolean) => api(`/chat/rooms/${id}/mute`, { method: "PUT", body: { muted } }),
  read: (id: number) => api(`/chat/rooms/${id}/read`, { method: "POST", body: {} }),
  messages: (id: number, query?: { before?: number; after?: number; limit?: number }) =>
    api<{ items: ChatMessage[]; has_more: boolean }>(`/chat/rooms/${id}/messages`, { query }),
  send: (id: number, body: { body?: string; client_id?: string; attachment?: { key: string; name: string; mime: string; size: number } | null }) =>
    api<ChatMessage>(`/chat/rooms/${id}/messages`, { method: "POST", body }),
  edit: (messageId: number, body: string) => api<ChatMessage>(`/chat/messages/${messageId}`, { method: "PATCH", body: { body } }),
  remove: (messageId: number) => api<ChatMessage>(`/chat/messages/${messageId}`, { method: "DELETE" }),
  fileLink: (messageId: number, download?: boolean) => api<{ url: string }>(`/chat/messages/${messageId}/file`, { query: download ? { download: 1 } : undefined }),

  /** Upload a picked file straight to storage; returns the attachment to send. */
  upload: async (roomId: number, file: { uri: string; name: string; mime: string; size: number }) => {
    const r = await api<{ key: string; upload_url: string; headers: Record<string, string> }>(`/chat/rooms/${roomId}/attachments`, {
      method: "POST",
      body: { file_name: file.name, mime: file.mime, size: file.size },
    });
    const blob = await (await fetch(file.uri)).blob();
    const put = await fetch(r.upload_url, { method: "PUT", headers: { ...(r.headers || {}), "Content-Type": file.mime }, body: blob });
    if (!put.ok) throw new Error("Upload failed. Check your network and try again.");
    return { key: r.key, name: file.name, mime: file.mime, size: file.size };
  },
};

// ── Live connection ───────────────────────────────────────────────────────
let socket: Socket | null = null;
let renewing = false;
let watchingApp = false;

const origin = () => {
  const m = /^(https?:\/\/[^/]+)/.exec(API_BASE);
  return m ? m[1] : API_BASE;
};

export function getChatSocket(): Socket {
  if (socket) return socket;
  const s = io(origin(), {
    path: "/api/socket.io",
    transports: ["websocket"],
    auth: (cb) => cb({ token: getToken() }),
    reconnectionDelay: 2000,
    reconnectionDelayMax: 20000,
  });
  s.on("connect_error", async (err: any) => {
    const code = err?.data?.code;
    if (code === "NOT_TEAM") return s.disconnect();
    if (["TOKEN_EXPIRED", "BAD_TOKEN", "NO_TOKEN"].includes(code) && !renewing) {
      renewing = true;
      try {
        await chatApi.unread(); // renews the token if needed
        if (!s.connected) s.connect();
      } catch {
        // offline or signed out
      } finally {
        renewing = false;
      }
    }
  });
  // Back in the app: make sure we're connected
  if (!watchingApp) {
    watchingApp = true;
    AppState.addEventListener("change", (st) => {
      if (st === "active" && socket && !socket.connected) socket.connect();
    });
  }
  socket = s;
  return s;
}

/** Signing out: close the connection. */
export function closeChatSocket() {
  socket?.disconnect();
  socket = null;
}

export function useChatSocket() {
  const [s] = useState(() => getChatSocket());
  const [connected, setConnected] = useState(() => s.connected);
  useEffect(() => {
    const on = () => setConnected(true);
    const off = () => setConnected(false);
    s.on("connect", on);
    s.on("disconnect", off);
    if (!s.connected) s.connect();
    return () => {
      s.off("connect", on);
      s.off("disconnect", off);
    };
  }, [s]);
  return { socket: s, connected };
}

export const CHAT_READ = "certezy.chat-read";

/** Which chat is open on screen (so its notifications don't pop up). */
let openRoom: number | null = null;
export const setOpenChat = (id: number | null) => {
  openRoom = id;
};
export const openChat = () => openRoom;

/** Unread chat messages (badge on the Chat tab). Live. */
export function useChatUnread(enabled: boolean) {
  const [count, setCount] = useState(0);
  const load = useCallback(() => {
    if (!enabled) return;
    chatApi
      .unread()
      .then((d) => setCount(Number(d?.unread ?? 0)))
      .catch(() => {});
  }, [enabled]);
  useEffect(() => {
    if (!enabled) return;
    const s = getChatSocket();
    let t: ReturnType<typeof setTimeout> | null = null;
    const soon = () => {
      if (t) clearTimeout(t);
      t = setTimeout(load, 400);
    };
    load();
    const poll = setInterval(load, 60 * 1000);
    const app = AppState.addEventListener("change", (st) => st === "active" && load());
    const read = DeviceEventEmitter.addListener(CHAT_READ, soon);
    const events = ["chat:message", "chat:read", "chat:room", "chat:room_removed", "connect"];
    events.forEach((e) => s.on(e, soon));
    return () => {
      if (t) clearTimeout(t);
      clearInterval(poll);
      app.remove();
      read.remove();
      events.forEach((e) => s.off(e, soon));
    };
  }, [enabled, load]);
  return count;
}

// ── Formatting ────────────────────────────────────────────────────────────
const dayKey = (d: Date) => d.toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" });

export const timeOf = (v: string) => new Date(v).toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata", hour: "numeric", minute: "2-digit" });

export const shortTime = (v?: string | null) => {
  if (!v) return "";
  const d = new Date(v);
  const now = new Date();
  if (dayKey(d) === dayKey(now)) return timeOf(v);
  if (dayKey(d) === dayKey(new Date(now.getTime() - 864e5))) return "Yesterday";
  if (now.getTime() - d.getTime() < 6 * 864e5) return d.toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", weekday: "short" });
  return d.toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short" });
};

export const dayLabel = (v: string) => {
  const d = new Date(v);
  const now = new Date();
  if (dayKey(d) === dayKey(now)) return "Today";
  if (dayKey(d) === dayKey(new Date(now.getTime() - 864e5))) return "Yesterday";
  return d.toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", weekday: "long", day: "numeric", month: "long" });
};
export const sameDay = (a: string, b: string) => dayKey(new Date(a)) === dayKey(new Date(b));

export const fileSize = (n?: number | null) => {
  const b = Number(n || 0);
  if (b >= 1024 * 1024) return `${(b / 1024 / 1024).toFixed(1)} MB`;
  if (b >= 1024) return `${Math.round(b / 1024)} KB`;
  return `${b} B`;
};

let seq = 0;
export const newClientId = () => `m${Date.now().toString(36)}${(seq++).toString(36)}`;
