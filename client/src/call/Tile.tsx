import { ConnectionQuality, Track, type Participant } from "livekit-client";
import { MicOff, TriangleAlert } from "lucide-react";
import { nameOf, liveTrack, useParticipant } from "./people";
import { VideoView } from "./VideoView";

const backdrops = ["#5a37ad", "#6d3fa8", "#4a3aa8", "#7b3f97", "#473083"];

const initials = (name: string) =>
  name
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => [...word][0])
    .join("")
    .toUpperCase();

const backdropFor = (identity: string) =>
  backdrops[[...identity].reduce((sum, letter) => sum + letter.codePointAt(0)!, 0) % backdrops.length];

export function Tile({ participant }: { participant: Participant }) {
  useParticipant(participant);
  const name = nameOf(participant);
  const video = liveTrack(participant, Track.Source.Camera);
  const muted = !participant.isMicrophoneEnabled;
  const weak = [ConnectionQuality.Poor, ConnectionQuality.Lost].includes(participant.connectionQuality);

  return (
    <div
      role="group"
      aria-label={name}
      data-speaking={participant.isSpeaking}
      className="group relative size-full overflow-hidden rounded-2xl bg-raised"
    >
      {video ? (
        <VideoView track={video} mirrored={participant.isLocal} />
      ) : (
        <div className="@container grid size-full place-items-center" style={{ background: backdropFor(participant.identity) }}>
          <span aria-hidden className="font-display text-[clamp(1.25rem,18cqw,6rem)] font-semibold">
            {initials(name)}
          </span>
        </div>
      )}
      <div className="absolute bottom-2 left-2 flex max-w-[calc(100%-1rem)] items-center gap-1.5 rounded-lg bg-stage/85 px-2 py-1 text-sm font-medium">
        {muted && <MicOff aria-label="Microphone off" className="size-4 shrink-0 text-alert" />}
        {weak && <TriangleAlert aria-label="Weak connection" className="size-4 shrink-0 text-voice" />}
        <span className="truncate">{participant.isLocal ? "You" : name}</span>
      </div>
      <div className="pointer-events-none absolute inset-0 rounded-2xl border-4 border-transparent transition-colors duration-150 group-data-[speaking=true]:border-voice" />
    </div>
  );
}
