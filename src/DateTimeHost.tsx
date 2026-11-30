import { useEffect, useRef, useState } from "react";
import { DeviceEventEmitter, Modal, Platform, Pressable, StyleSheet, Text, View } from "react-native";
import DateTimePicker from "@react-native-community/datetimepicker";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { C } from "./theme";
import { PICK_EVENT, PickRequest } from "./pickDateTime";

/** iPhone / iPad / Mac: shows the date (and time) picker that pickDateTime() asks for. */
export default function DateTimeHost() {
  const insets = useSafeAreaInsets();
  const [req, setReq] = useState<PickRequest | null>(null);
  const [value, setValue] = useState(new Date());
  const pending = useRef<PickRequest | null>(null);

  useEffect(() => {
    if (Platform.OS === "android") return;
    const sub = DeviceEventEmitter.addListener(PICK_EVENT, (r: PickRequest) => {
      pending.current?.resolve(null); // a new request replaces an open one
      pending.current = r;
      setValue(r.initial);
      setReq(r);
    });
    return () => sub.remove();
  }, []);

  const close = (d: Date | null) => {
    pending.current?.resolve(d);
    pending.current = null;
    setReq(null);
  };

  if (!req) return null;
  return (
    <Modal visible transparent animationType="slide" onRequestClose={() => close(null)}>
      <Pressable style={StyleSheet.absoluteFill} onPress={() => close(null)}>
        <View style={st.dim} />
      </Pressable>
      <View style={[st.sheet, { paddingBottom: 16 + insets.bottom }]}>
        <View style={st.head}>
          <Pressable onPress={() => close(null)} hitSlop={10}>
            <Text style={st.cancel}>Cancel</Text>
          </Pressable>
          <Text style={st.title}>{req.dateOnly ? "Pick a date" : "Pick date and time"}</Text>
          <Pressable onPress={() => close(value)} hitSlop={10}>
            <Text style={st.done}>Done</Text>
          </Pressable>
        </View>
        <DateTimePicker
          value={value}
          mode={req.dateOnly ? "date" : "datetime"}
          display="inline"
          onChange={(_, d) => d && setValue(d)}
          themeVariant="light"
          accentColor={C.primary}
          style={{ alignSelf: "center" }}
        />
      </View>
    </Modal>
  );
}

const st = StyleSheet.create({
  dim: { flex: 1, backgroundColor: "rgba(15,23,42,0.45)" },
  sheet: { position: "absolute", left: 0, right: 0, bottom: 0, backgroundColor: C.surface, borderTopLeftRadius: 22, borderTopRightRadius: 22, paddingTop: 8 },
  head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 18, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: C.line },
  title: { fontSize: 16, fontWeight: "800", color: C.ink },
  cancel: { fontSize: 16, color: C.muted, fontWeight: "600" },
  done: { fontSize: 16, color: C.primary, fontWeight: "800" },
});
