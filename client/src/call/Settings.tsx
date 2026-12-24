import { Track, TrackEvent, type LocalTrack, type LocalVideoTrack, type Room } from "livekit-client";
import { useEvents } from "../lib/hooks";
import { setBlur } from "../lib/media";
import { Button } from "../ui/kit";
import { DevicePicker } from "./DevicePicker";
import { useParticipant } from "./people";

interface Props {
  room: Room;
  onProblem: (text: string) => void;
}

const kinds = [
  ["Camera", "videoinput", Track.Source.Camera],
  ["Microphone", "audioinput", Track.Source.Microphone],
  ["Speaker", "audiooutput", null],
] as const;

const blurChanges = [TrackEvent.TrackProcessorUpdate];

function BlurButton({ track, onProblem }: { track: LocalVideoTrack } & Pick<Props, "onProblem">) {
  useEvents(track, blurChanges);
  const blurred = Boolean(track.getProcessor());
  const toggle = async () => {
    try {
      await setBlur(track, !blurred);
    } catch {
      onProblem("Background blur doesn't work in this browser.");
    }
  };
  return (
    <Button look="quiet" onClick={toggle}>
      {blurred ? "Stop blurring background" : "Blur background"}
    </Button>
  );
}

export function Settings({ room, onProblem }: Props) {
  useParticipant(room.localParticipant);
  const trackFor = (source: Track.Source | null) =>
    source && (room.localParticipant.getTrackPublication(source)?.track as LocalTrack | undefined);
  const camera = trackFor(Track.Source.Camera) as LocalVideoTrack | undefined;

  return (
    <div className="flex flex-col gap-5">
      {kinds.map(([label, kind, source]) => (
        <DevicePicker
          key={kind}
          label={label}
          kind={kind}
          track={trackFor(source)}
          onPick={(id) =>
            void room.switchActiveDevice(kind, id).catch(() => onProblem(`Vimet couldn't switch to that ${label.toLowerCase()}.`))
          }
        />
      ))}
      {camera && <BlurButton track={camera} onProblem={onProblem} />}
    </div>
  );
}
