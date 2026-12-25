import * as livekit from "livekit-client";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as processors from "@livekit/track-processors";
import { canShareScreen, createRoom, explainDevice, openBlurredCamera, openPreview, setBlur } from "../src/lib/media";
import { audioTrack, namedError, videoTrack } from "./fakes";

vi.mock("livekit-client", async (original) => ({
  ...(await original<typeof livekit>()),
  createLocalTracks: vi.fn(),
  createLocalVideoTrack: vi.fn(),
  createLocalAudioTrack: vi.fn(),
}));
vi.mock("@livekit/track-processors", () => ({
  BackgroundProcessor: vi.fn(),
  supportsBackgroundProcessors: vi.fn(),
}));

const video = Object.assign(videoTrack(), { kind: "video" });
const audio = Object.assign(audioTrack(), { kind: "audio" });

describe("room settings", () => {
  it("receives and sends only what is needed", () => {
    const { options } = createRoom();
    expect(options).toMatchObject({ adaptiveStream: true, dynacast: true });
    expect(options.publishDefaults).toMatchObject({ simulcast: true, red: true });
  });
});

describe("opening devices", () => {
  beforeEach(() => {
    vi.mocked(livekit.createLocalTracks).mockRejectedValue(namedError("NotFoundError"));
    vi.mocked(livekit.createLocalVideoTrack).mockResolvedValue(video);
    vi.mocked(livekit.createLocalAudioTrack).mockResolvedValue(audio);
  });

  it("asks once for both", async () => {
    vi.mocked(livekit.createLocalTracks).mockResolvedValue([audio, video] as never);
    expect(await openPreview()).toEqual({ video, audio, problem: null });
    expect(livekit.createLocalVideoTrack).not.toHaveBeenCalled();
  });

  it("recovers if a second try works", async () => {
    expect(await openPreview()).toEqual({ video, audio, problem: null });
  });

  it("continues with the microphone when there is no camera", async () => {
    vi.mocked(livekit.createLocalVideoTrack).mockRejectedValue(namedError("NotFoundError"));
    expect(await openPreview()).toEqual({ video: null, audio, problem: expect.stringMatching(/No camera/) });
  });

  it("continues with the camera when the microphone is blocked", async () => {
    vi.mocked(livekit.createLocalAudioTrack).mockRejectedValue(namedError("NotAllowedError"));
    expect(await openPreview()).toEqual({ video, audio: null, problem: expect.stringMatching(/blocking the microphone/) });
  });

  it("explains each kind of failure", () => {
    expect(explainDevice("camera", namedError("NotReadableError"))).toMatch(/Another app/);
    expect(explainDevice("camera", namedError("Odd"))).toMatch(/didn't start/);
  });
});

describe("blur", () => {
  it("turns on and off", async () => {
    vi.mocked(processors.supportsBackgroundProcessors).mockReturnValue(true);
    const track = videoTrack();
    await setBlur(track, true);
    expect(processors.BackgroundProcessor).toHaveBeenCalledWith(expect.objectContaining({ mode: "background-blur" }));
    expect(track.setProcessor).toHaveBeenCalled();
    await setBlur(track, false);
    expect(track.stopProcessor).toHaveBeenCalled();
  });

  it("fails clearly where it isn't supported", async () => {
    vi.mocked(processors.supportsBackgroundProcessors).mockReturnValue(false);
    await expect(setBlur(videoTrack(), true)).rejects.toThrow("not supported");
  });
});

describe("opening a blurred camera", () => {
  beforeEach(() => void vi.mocked(processors.supportsBackgroundProcessors).mockReturnValue(true));

  it("returns it only once it is blurred", async () => {
    const track = videoTrack();
    vi.mocked(livekit.createLocalVideoTrack).mockResolvedValue(track);
    expect(await openBlurredCamera("two")).toBe(track);
    expect(livekit.createLocalVideoTrack).toHaveBeenLastCalledWith(expect.objectContaining({ deviceId: "two" }));
    expect(track.setProcessor).toHaveBeenCalled();
  });

  it("closes the camera if blur fails", async () => {
    const track = videoTrack();
    track.setProcessor.mockRejectedValue(new Error("no model"));
    vi.mocked(livekit.createLocalVideoTrack).mockResolvedValue(track);
    const error = await openBlurredCamera().catch((reason) => reason);
    expect(track.stop).toHaveBeenCalled();
    expect(explainDevice("camera", error)).toMatch(/your camera was left off/);
  });
});

describe("screen sharing", () => {
  it("is offered only where the browser has it", () => {
    expect(canShareScreen()).toBe(true);
    Object.defineProperty(navigator, "mediaDevices", { value: undefined, configurable: true });
    expect(canShareScreen()).toBe(false);
  });
});
