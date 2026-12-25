import { DisconnectReason, RoomEvent, type LocalTrack, type Room } from "livekit-client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useParams } from "react-router";
import { Call } from "../call/Call";
import { Lobby, type Choices } from "../call/Lobby";
import { api, ApiError, messageOf, type RoomDetails, type Seat } from "../lib/api";
import { createRoom } from "../lib/media";
import { Button, ButtonLink, Logo } from "../ui/kit";
import { MissingPage } from "./MissingPage";

const endings: Partial<Record<DisconnectReason, string>> = {
  [DisconnectReason.CLIENT_INITIATED]: "You left the call",
  [DisconnectReason.PARTICIPANT_REMOVED]: "The host removed you from the call",
  [DisconnectReason.ROOM_DELETED]: "The host ended the call",
};

type Stage = { name: "lobby" } | { name: "call"; seat: Seat; blurred: boolean } | { name: "ended"; reason?: DisconnectReason };

function Meeting({ details, onRestart }: { details: RoomDetails; onRestart: () => void }) {
  const [room] = useState<Room>(createRoom);
  const [stage, setStage] = useState<Stage>({ name: "lobby" });

  const [problem, setProblem] = useState("");
  const gone = useRef(false);

  useEffect(() => {
    gone.current = false;
    // Opens the network connection while the person is still checking their camera.
    void room.prepareConnection(details.mediaUrl);
    const onEnd = (reason?: DisconnectReason) =>
      setStage((current) =>
        current.name === "call"
          ? { name: "ended", reason }
          : current,
      );
    room.on(RoomEvent.Disconnected, onEnd);
    return () => {
      gone.current = true;
      room.off(RoomEvent.Disconnected, onEnd);
      void room.disconnect();
    };
  }, [room, details.mediaUrl]);

  const join = useCallback(
    async (displayName: string, { video, audio, blurred }: Choices, handOver: () => void) => {
      const seat = await api.joinRoom(details.id, displayName);
      if (gone.current) return;
      await room.connect(seat.url, seat.token);
      handOver();
      setStage({ name: "call", seat, blurred });

      const publish = async (track: LocalTrack | null) => {
        try {
          if (track) await room.localParticipant.publishTrack(track);
          return true;
        } catch {
          track!.stop();
          return false;
        }
      };
      const [heard, seen] = await Promise.all([publish(audio), publish(video)]);
      if (!heard && !seen) setProblem("Others can't see or hear you. Turn on your camera and microphone again.");
      else if (!heard) setProblem("Others can't hear you. Turn on your microphone again.");
      else if (!seen) setProblem("Others can't see you. Turn on your camera again.");
    },
    [room, details.id],
  );

  if (stage.name === "lobby") return <Lobby details={details} onJoin={join} />;
  if (stage.name === "call") return <Call room={room} details={details} seat={stage.seat} blurred={stage.blurred} problem={problem} />;
  return (
    <main className="mx-auto flex min-h-dvh max-w-xl flex-col items-start justify-center gap-6 p-6">
      <Logo />
      <h1 className="text-4xl font-bold">{endings[stage.reason!] ?? "The connection was lost"}</h1>
      <div className="flex flex-wrap gap-2">
        {stage.reason !== DisconnectReason.ROOM_DELETED && <Button onClick={onRestart}>Rejoin</Button>}
        <ButtonLink look="quiet" to="/">
          Go to the home page
        </ButtonLink>
      </div>
    </main>
  );
}

function RoomLoader({ roomId }: { roomId: string }) {
  const [details, setDetails] = useState<RoomDetails | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [visit, setVisit] = useState(0);

  useEffect(() => {
    api.getRoom(roomId).then(setDetails, setError);
  }, [roomId]);

  if (error) {
    const missing = error instanceof ApiError && error.status === 404;
    return (
      <MissingPage
        title={missing ? "This room doesn't exist" : "The room didn't open"}
        message={messageOf(error)}
      />
    );
  }
  if (!details) return <p className="p-8 text-muted">Opening the room…</p>;
  return <Meeting key={visit} details={details} onRestart={() => setVisit(visit + 1)} />;
}

export default function RoomPage() {
  const { roomId } = useParams();
  return <RoomLoader key={roomId} roomId={roomId!} />;
}
