import type { LocalAudioTrack, LocalVideoTrack } from "livekit-client";
import { Camera, CameraOff, Mic, MicOff, ScanFace } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link } from "react-router";
import { ApiError, messageOf, type RoomDetails } from "../lib/api";
import { roomPath } from "../lib/links";
import { explainDevice, openCamera, openMicrophone, openPreview, setBlur, type DeviceKind, type Preview } from "../lib/media";
import { useSession } from "../lib/session";
import { Button, Field, Logo, Problem } from "../ui/kit";
import { DevicePicker } from "./DevicePicker";
import { ToggleButton } from "./ToggleButton";
import { VideoView } from "./VideoView";

interface Props {
  details: RoomDetails;
  /** Call `handOver` once the call owns the tracks, so closing the lobby leaves them on. */
  onJoin: (displayName: string, preview: Preview, handOver: () => void) => Promise<void>;
}

const nothing: Preview = { video: null, audio: null, problem: null };

export function Lobby({ details, onJoin }: Props) {
  const session = useSession();
  const [preview, setPreview] = useState<Preview | null>(null);
  const [blurred, setBlurred] = useState(false);
  const [joining, setJoining] = useState(false);
  const [problem, setProblem] = useState("");
  // Tracks are handed to the call on joining. Until then, leaving this page turns them off.
  const held = useRef<Preview>(nothing);

  const hold = (next: Preview) => {
    held.current = next;
    setPreview(next);
  };

  useEffect(() => {
    let live = true;
    void openPreview().then((opened) => {
      if (live) return hold(opened);
      opened.video?.stop();
      opened.audio?.stop();
    });
    return () => {
      live = false;
      held.current.video?.stop();
      held.current.audio?.stop();
    };
  }, []);

  const swap = async (kind: DeviceKind, open: null | (() => Promise<LocalVideoTrack | LocalAudioTrack>)) => {
    const slot = kind === "camera" ? "video" : "audio";
    held.current[slot]?.stop();
    if (slot === "video") setBlurred(false);
    try {
      hold({ ...held.current, [slot]: open && (await open()), problem: null });
    } catch (error) {
      hold({ ...held.current, [slot]: null, problem: explainDevice(kind, error) });
    }
  };

  const toggleBlur = async (track: LocalVideoTrack) => {
    try {
      await setBlur(track, !blurred);
      setBlurred(!blurred);
    } catch {
      hold({ ...held.current, problem: "Background blur doesn't work in this browser." });
    }
  };

  const join = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const name = String(new FormData(event.currentTarget).get("name") ?? "");
    setJoining(true);
    setProblem("");
    try {
      await onJoin(name, held.current, () => (held.current = nothing));
    } catch (error) {
      setProblem(error instanceof ApiError ? messageOf(error) : "The call didn't connect. Check your connection and try again.");
      setJoining(false);
    }
  };

  const { video, audio, problem: deviceProblem } = preview ?? nothing;

  return (
    <div className="mx-auto min-h-dvh max-w-6xl px-5 pb-10 sm:px-8">
      <header className="flex h-20 items-center">
        <Logo />
      </header>
      <main className="grid items-center gap-8 lg:min-h-[calc(100dvh-10rem)] lg:grid-cols-[3fr_2fr] lg:gap-14">
        <div className="flex flex-col gap-3">
          <div className="relative grid aspect-video place-items-center overflow-hidden rounded-2xl bg-raised">
            {video ? (
              <VideoView track={video} mirrored />
            ) : (
              <p className="text-lg text-muted">{preview ? "Your camera is off" : "Starting your camera…"}</p>
            )}
            <div className="absolute inset-x-0 bottom-4 flex justify-center gap-2">
              <ToggleButton
                label={audio ? "Turn off microphone" : "Turn on microphone"}
                icon={audio ? Mic : MicOff}
                off={!audio}
                disabled={!preview}
                onClick={() => swap("microphone", audio ? null : openMicrophone)}
              />
              <ToggleButton
                label={video ? "Turn off camera" : "Turn on camera"}
                icon={video ? Camera : CameraOff}
                off={!video}
                disabled={!preview}
                onClick={() => swap("camera", video ? null : openCamera)}
              />
              {video && (
                <ToggleButton label="Blur background" icon={ScanFace} pressed={blurred} onClick={() => toggleBlur(video)} />
              )}
            </div>
          </div>
          <Problem>{deviceProblem}</Problem>
        </div>

        <form onSubmit={join} className="flex flex-col gap-5">
          <h1 className="text-4xl font-bold break-words">{details.name}</h1>
          {session ? (
            <p className="text-lg text-muted">Joining as {session.user.username}</p>
          ) : (
            <Field label="Your name" name="name" autoComplete="nickname" maxLength={30} required />
          )}
          {video && <DevicePicker label="Camera" kind="videoinput" track={video} onPick={(id) => swap("camera", () => openCamera(id))} />}
          {audio && (
            <DevicePicker label="Microphone" kind="audioinput" track={audio} onPick={(id) => swap("microphone", () => openMicrophone(id))} />
          )}
          <Problem>{problem}</Problem>
          <Button type="submit" disabled={joining || !preview}>
            {joining ? "Joining…" : "Join call"}
          </Button>
          {!session && (
            <p className="text-muted">
              Have an account?{" "}
              <Link
                to={`/login?next=${encodeURIComponent(roomPath(details.id))}`}
                className="font-semibold text-lilac underline underline-offset-4"
              >
                Log in
              </Link>
            </p>
          )}
        </form>
      </main>
    </div>
  );
}
