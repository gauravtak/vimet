import { Track, type RemoteParticipant } from "livekit-client";
import { useEffect, useRef } from "react";
import { useParticipant } from "./people";

function Speaker({ track }: { track: Track }) {
  const ref = useRef<HTMLAudioElement>(null);
  useEffect(() => {
    const element = ref.current!;
    track.attach(element);
    return () => void track.detach(element);
  }, [track]);
  return <audio ref={ref} autoPlay />;
}

/** Plays one person. Kept apart from tiles, so people on other pages are still heard. */
export function Sound({ participant }: { participant: RemoteParticipant }) {
  useParticipant(participant);
  return [...participant.audioTrackPublications.values()].map(
    ({ track, trackSid }) => track && <Speaker key={trackSid} track={track} />,
  );
}
