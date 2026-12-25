import {
  createLocalAudioTrack,
  createLocalTracks,
  createLocalVideoTrack,
  Room,
  VideoPresets,
  type AudioCaptureOptions,
  type LocalAudioTrack,
  type LocalVideoTrack,
  type VideoCaptureOptions,
} from "livekit-client";

const camera: VideoCaptureOptions = { resolution: VideoPresets.h720.resolution };
const microphone: AudioCaptureOptions = {
  echoCancellation: true,
  noiseSuppression: true,
  autoGainControl: true,
};

export const createRoom = () =>
  new Room({
    // Receive each video only at the size it is shown, and pause it when it is off screen.
    adaptiveStream: true,
    // Stop sending sizes that nobody is watching.
    dynacast: true,
    disconnectOnPageLeave: true,
    videoCaptureDefaults: camera,
    audioCaptureDefaults: microphone,
    publishDefaults: {
      simulcast: true,
      videoSimulcastLayers: [VideoPresets.h180, VideoPresets.h360],
      // Hardware support is close to universal, which keeps encoding quick on phones.
      videoCodec: "vp8",
      // On a poor connection, keep movement live and let sharpness drop.
      degradationPreference: "maintain-framerate",
      // Send each audio packet twice, so a lost one doesn't need to be asked for again.
      red: true,
      dtx: true,
    },
  });

export interface Preview {
  video: LocalVideoTrack | null;
  audio: LocalAudioTrack | null;
  /** What to tell the person if a device could not be opened. */
  problem: string | null;
}

const BLUR_FAILED = "BlurFailedError";

export type DeviceKind = "camera" | "microphone";

export function explainDevice(kind: DeviceKind, error: unknown): string {
  switch ((error as Error).name) {
    case "NotAllowedError":
      return `Your browser is blocking the ${kind}. Allow it in the address bar, then turn it on here.`;
    case "NotFoundError":
      return `No ${kind} was found. Plug one in, then turn it on here.`;
    case "NotReadableError":
      return `Another app is using your ${kind}. Close it, then turn it on here.`;
    case BLUR_FAILED:
      return "Background blur didn't start, so your camera was left off. Turning it on again will show your background.";
    default:
      return `Your ${kind} didn't start. Try turning it on again.`;
  }
}

export const openCamera = (deviceId?: string) => createLocalVideoTrack({ ...camera, deviceId });
export const openMicrophone = (deviceId?: string) => createLocalAudioTrack({ ...microphone, deviceId });

/** Opens both devices with one permission prompt, or whichever of them works. */
export async function openPreview(): Promise<Preview> {
  try {
    const tracks = await createLocalTracks({ audio: microphone, video: camera });
    return {
      video: tracks.find((track) => track.kind === "video") as LocalVideoTrack,
      audio: tracks.find((track) => track.kind === "audio") as LocalAudioTrack,
      problem: null,
    };
  } catch {
    const [video, audio] = await Promise.allSettled([openCamera(), openMicrophone()]);
    return {
      video: video.status === "fulfilled" ? video.value : null,
      audio: audio.status === "fulfilled" ? audio.value : null,
      problem:
        video.status === "rejected"
          ? explainDevice("camera", video.reason)
          : audio.status === "rejected"
            ? explainDevice("microphone", audio.reason)
            : null,
    };
  }
}

/** Blur is a large download, so it is fetched only when someone turns it on. */
export async function setBlur(track: LocalVideoTrack, on: boolean): Promise<void> {
  if (!on) return track.stopProcessor();
  const { BackgroundProcessor, supportsBackgroundProcessors } = await import("@livekit/track-processors");
  if (!supportsBackgroundProcessors()) throw new Error("Background blur is not supported");
  await track.setProcessor(BackgroundProcessor({ mode: "background-blur", blurRadius: 12 }));
}

/** Opens a camera whose picture is never shown without blur. If blur fails, the camera is closed. */
export async function openBlurredCamera(deviceId?: string): Promise<LocalVideoTrack> {
  const track = await openCamera(deviceId);
  try {
    await setBlur(track, true);
    return track;
  } catch {
    track.stop();
    throw Object.assign(new Error("Background blur failed"), { name: BLUR_FAILED });
  }
}

export const canShareScreen = () => "getDisplayMedia" in (navigator.mediaDevices ?? {});
