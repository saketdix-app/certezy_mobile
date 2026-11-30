import { DeviceEventEmitter, Platform } from "react-native";
import { DateTimePickerAndroid } from "@react-native-community/datetimepicker";

export const PICK_EVENT = "certezy.pickDateTime";
export type PickRequest = { initial: Date; dateOnly: boolean; resolve: (d: Date | null) => void };

/**
 * Pick a date (and time). Resolves null if cancelled.
 *  • Android: the system date dialog, then the time dialog.
 *  • iPhone / iPad / Mac: a sheet with a calendar and time (DateTimeHost, in the root layout).
 */
export function pickDateTime(initial = new Date(), { dateOnly = false } = {}): Promise<Date | null> {
  if (Platform.OS !== "android") {
    return new Promise((resolve) => DeviceEventEmitter.emit(PICK_EVENT, { initial, dateOnly, resolve } as PickRequest));
  }
  return new Promise((resolve) => {
    DateTimePickerAndroid.open({
      value: initial,
      mode: "date",
      onChange: (e, date) => {
        if (e.type !== "set" || !date) return resolve(null);
        if (dateOnly) return resolve(date);
        DateTimePickerAndroid.open({
          value: date,
          mode: "time",
          onChange: (e2, time) => {
            if (e2.type !== "set" || !time) return resolve(null);
            const d = new Date(date);
            d.setHours(time.getHours(), time.getMinutes(), 0, 0);
            resolve(d);
          },
        });
      },
    });
  });
}
