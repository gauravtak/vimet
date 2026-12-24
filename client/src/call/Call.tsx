import { ConnectionState, RoomEvent, Track, type Participant, type Room } from "livekit-client";
import { Camera, CameraOff, MessageSquare, Mic, MicOff, MonitorUp, PhoneOff, Settings as Gear, Users } from "lucide-react";
import { useEffect, useState } from "react";
import { api, messageOf, type Role, type RoomDetails } from "../lib/api";
import { useEvents, useNotice } from "../lib/hooks";
import { canShareScreen, explainDevice, type DeviceKind } from "../lib/media";
import { Button, CopyLink } from "../ui/kit";
import { Chat } from "./Chat";
import { Panel } from "./Panel";
import { nameOf, useParticipant } from "./people";
import { PeopleList } from "./PeopleList";
import { Settings } from "./Settings";
import { Sound } from "./Sound";
import { Stage, type SharedScreen } from "./Stage";
import { ToggleButton } from "./ToggleButton";
import { useChat } from "./useChat";

const changes = [
  RoomEvent.ParticipantConnected,
  RoomEvent.ParticipantDisconnected,
  RoomEvent.ActiveSpeakersChanged,
  RoomEvent.ConnectionStateChanged,
  RoomEvent.AudioPlaybackStatusChanged,
  RoomEvent.TrackSubscribed,
  RoomEvent.TrackUnsubscribed,
  RoomEvent.LocalTrackPublished,
  RoomEvent.LocalTrackUnpublished,
];

type PanelName = "chat" | "people" | "settings";

function findScreen(people: Participant[]): SharedScreen | null {
  for (const owner of people) {
    const track = owner.getTrackPublication(Track.Source.ScreenShare)?.track;
    if (track) return { owner, track };
  }
  return null;
}

/** Above this many people, arrivals and departures would be constant noise. */
const QUIET_ABOVE = 10;

function useArrivals(room: Room, notify: (text: string) => void) {
  useEffect(() => {
    const announce = (verb: string) => (person: Participant) => {
      if (room.remoteParticipants.size < QUIET_ABOVE) notify(`${nameOf(person)} ${verb}`);
    };
    const joined = announce("joined");
    const left = announce("left");
    room.on(RoomEvent.ParticipantConnected, joined);
    room.on(RoomEvent.ParticipantDisconnected, left);
    return () => {
      room.off(RoomEvent.ParticipantConnected, joined);
      room.off(RoomEvent.ParticipantDisconnected, left);
    };
  }, [room, notify]);
}

export function Call({ room, details, role }: { room: Room; details: RoomDetails; role: Role }) {
  useEvents(room, changes);
  useParticipant(room.localParticipant);
  const [panel, setPanel] = useState<PanelName | null>(null);
  const [notice, notify] = useNotice();
  const [read, setRead] = useState(0);
  const { messages, send } = useChat(room);
  useArrivals(room, notify);

  const me = room.localParticipant;
  const remotes = [...room.remoteParticipants.values()];
  const people: Participant[] = [me, ...remotes];
  const unread = panel === "chat" ? 0 : messages.length - read;

  const open = (name: PanelName | null) => {
    if (panel === "chat" || name === "chat") setRead(messages.length);
    setPanel(name === panel ? null : name);
  };

  const setDevice = async (kind: DeviceKind, on: boolean) => {
    try {
      await (kind === "camera" ? me.setCameraEnabled(on) : me.setMicrophoneEnabled(on));
    } catch (error) {
      notify(explainDevice(kind, error));
    }
  };
  const toggleMic = () => setDevice("microphone", !me.isMicrophoneEnabled);
  const toggleCamera = () => setDevice("camera", !me.isCameraEnabled);

  const toggleScreen = async () => {
    try {
      await me.setScreenShareEnabled(!me.isScreenShareEnabled, { audio: true, contentHint: "detail" });
    } catch (error) {
      // Closing the browser's picker is a choice, not a problem.
      if ((error as Error).name !== "NotAllowedError") notify("Your screen wasn't shared. Try again.");
    }
  };

  const remove = async (person: Participant) => {
    try {
      await api.removeParticipant(details.id, person.identity);
    } catch (error) {
      notify(messageOf(error));
    }
  };

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const busy = (event.target as HTMLElement).closest("input, select, textarea");
      if (busy || event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.key === "m") void toggleMic();
      if (event.key === "v") void toggleCamera();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  });

  const reconnecting = room.state !== ConnectionState.Connected;

  return (
    <div className="flex h-dvh flex-col gap-3 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
      <h1 className="sr-only">{details.name}</h1>
      <div className="flex min-h-0 flex-1 gap-3">
        <main className="relative flex min-w-0 flex-1 flex-col gap-3">
          <Stage people={people} speakers={room.activeSpeakers} screen={findScreen([...remotes, me])} />
          {remotes.length === 0 && (
            <div className="flex flex-wrap items-center justify-center gap-3 text-center">
              <p>Nobody else is here yet. Send them the link.</p>
              <CopyLink roomId={details.id} look="primary" />
            </div>
          )}
          <div role="status" className="pointer-events-none absolute inset-x-0 top-3 z-20 flex flex-col items-center gap-2 px-3">
            {reconnecting && <p className="rounded-xl bg-voice px-4 py-2 font-semibold text-stage">Connection lost. Reconnecting…</p>}
            {notice && <p className="rounded-xl bg-mist px-4 py-2 font-medium text-stage">{notice}</p>}
          </div>
        </main>

        {panel === "chat" && (
          <Panel title="Chat" onClose={() => open(null)}>
            <Chat messages={messages} onSend={send} onProblem={notify} />
          </Panel>
        )}
        {panel === "people" && (
          <Panel title="People" onClose={() => open(null)}>
            <PeopleList roomId={details.id} people={people} onRemove={role === "host" ? remove : undefined} />
          </Panel>
        )}
        {panel === "settings" && (
          <Panel title="Settings" onClose={() => open(null)}>
            <Settings room={room} onProblem={notify} />
          </Panel>
        )}
      </div>

      {!room.canPlaybackAudio && (
        <Button className="self-center" onClick={() => void room.startAudio()}>
          Turn on sound
        </Button>
      )}

      <footer className="flex items-center justify-center gap-1.5 sm:gap-2.5" aria-label="Call controls" role="toolbar">
        <ToggleButton
          label={me.isMicrophoneEnabled ? "Turn off microphone" : "Turn on microphone"}
          icon={me.isMicrophoneEnabled ? Mic : MicOff}
          off={!me.isMicrophoneEnabled}
          onClick={toggleMic}
        />
        <ToggleButton
          label={me.isCameraEnabled ? "Turn off camera" : "Turn on camera"}
          icon={me.isCameraEnabled ? Camera : CameraOff}
          off={!me.isCameraEnabled}
          onClick={toggleCamera}
        />
        {canShareScreen() && (
          <ToggleButton
            label={me.isScreenShareEnabled ? "Stop sharing screen" : "Share screen"}
            icon={MonitorUp}
            pressed={me.isScreenShareEnabled}
            onClick={toggleScreen}
          />
        )}
        <ToggleButton label="Chat" icon={MessageSquare} pressed={panel === "chat"} badge={unread} onClick={() => open("chat")} />
        <ToggleButton label="People" icon={Users} pressed={panel === "people"} onClick={() => open("people")} />
        <ToggleButton label="Settings" icon={Gear} pressed={panel === "settings"} onClick={() => open("settings")} />
        <button
          type="button"
          aria-label="Leave call"
          title="Leave call"
          onClick={() => void room.disconnect()}
          className="grid h-12 w-14 shrink-0 place-items-center rounded-2xl bg-leave text-white transition-colors hover:bg-leave-deep sm:w-20"
        >
          <PhoneOff className="size-5.5" aria-hidden />
        </button>
      </footer>

      {remotes.map((person) => (
        <Sound key={person.identity} participant={person} />
      ))}
    </div>
  );
}
