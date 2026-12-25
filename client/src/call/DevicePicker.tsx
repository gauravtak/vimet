import { Room, type LocalTrack } from "livekit-client";
import { useEffect, useId, useState } from "react";

interface Props {
  label: string;
  kind: MediaDeviceKind;
  track?: LocalTrack | null;
  onPick: (deviceId: string) => void;
  disabled?: boolean;
}

export function DevicePicker({ label, kind, track, onPick, disabled }: Props) {
  const id = useId();
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [current, setCurrent] = useState("");

  useEffect(() => {
    // Browsers hide devices on pages that aren't served over HTTPS.
    if (!navigator.mediaDevices) return;
    let live = true;
    const refresh = async () => {
      // Device names are only available once permission has been given.
      const found = (await Room.getLocalDevices(kind, false)).filter((device) => device.label);
      const active = await track?.getDeviceId();
      if (!live) return;
      setDevices(found);
      if (active) setCurrent(active);
    };
    void refresh();
    navigator.mediaDevices.addEventListener("devicechange", refresh);
    return () => {
      live = false;
      navigator.mediaDevices.removeEventListener("devicechange", refresh);
    };
  }, [kind, track]);

  if (devices.length === 0) return null;
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="font-medium">
        {label}
      </label>
      <select
        id={id}
        value={current}
        disabled={disabled}
        onChange={(event) => {
          setCurrent(event.target.value);
          onPick(event.target.value);
        }}
        className="min-h-12 w-full rounded-xl border border-line bg-raised px-3 text-base text-mist"
      >
        {devices.map((device) => (
          <option key={device.deviceId} value={device.deviceId}>
            {device.label}
          </option>
        ))}
      </select>
    </div>
  );
}
