import type { LocalVideoTrack, Track } from "livekit-client";
import { useEffect, useRef } from "react";

interface Props {
  track: Track | LocalVideoTrack;
  mirrored?: boolean;
  /** Shared screens are shown whole. Faces fill their tile. */
  whole?: boolean;
}

export function VideoView({ track, mirrored = false, whole = false }: Props) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const element = ref.current!;
    track.attach(element);
    return () => void track.detach(element);
  }, [track]);
  return (
    <video
      ref={ref}
      autoPlay
      playsInline
      muted
      className={`size-full ${whole ? "object-contain" : "object-cover"} ${mirrored ? "-scale-x-100" : ""}`}
    />
  );
}
