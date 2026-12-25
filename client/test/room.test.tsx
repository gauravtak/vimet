import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { DisconnectReason, Room } from "livekit-client";
import { MemoryRouter, Route, Routes } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { api, ApiError, type Seat } from "../src/lib/api";
import * as media from "../src/lib/media";
import { setSession } from "../src/lib/session";
import RoomPage from "../src/pages/RoomPage";
import { audioTrack, details, FakeRoom, namedError, session, videoTrack, type FakeTrack } from "./fakes";

vi.mock("../src/lib/media", async (original) => ({
  ...(await original<typeof media>()),
  createRoom: vi.fn(),
  openPreview: vi.fn(),
  openCamera: vi.fn(),
  openMicrophone: vi.fn(),
  openBlurredCamera: vi.fn(),
  setBlur: vi.fn(),
}));

const seat: Seat = { url: "ws://media.test", token: "seat", role: "guest", locked: false };
let room: FakeRoom;
let video: ReturnType<typeof videoTrack>;
let audio: ReturnType<typeof audioTrack>;

const devices = [
  { deviceId: "one", kind: "videoinput", label: "Built-in" },
  { deviceId: "two", kind: "videoinput", label: "External" },
  { deviceId: "three", kind: "videoinput", label: "" },
] as MediaDeviceInfo[];

beforeEach(() => {
  room = new FakeRoom();
  video = videoTrack();
  audio = audioTrack();
  vi.mocked(media.createRoom).mockImplementation(() => room.asRoom());
  vi.mocked(media.openPreview).mockResolvedValue({ video, audio, problem: null });
  vi.mocked(media.openCamera).mockImplementation(async () => videoTrack());
  vi.mocked(media.openMicrophone).mockImplementation(async () => audioTrack());
  vi.mocked(media.setBlur).mockResolvedValue(undefined);
  vi.spyOn(Room, "getLocalDevices").mockResolvedValue(devices);
  vi.spyOn(api, "getRoom").mockResolvedValue(details);
  vi.spyOn(api, "joinRoom").mockResolvedValue(seat);
});

const open = () =>
  render(
    <MemoryRouter initialEntries={[`/room/${details.id}`]}>
      <Routes>
        <Route path="/room/:roomId" element={<RoomPage />} />
      </Routes>
    </MemoryRouter>,
  );
const button = (name: string) => screen.findByRole("button", { name });
const click = async (name: string) => userEvent.click(await button(name));
const joinAs = async (name: string) => {
  await button("Turn off camera");
  await userEvent.type(screen.getByLabelText("Your name"), name);
  await click("Join call");
};

describe("opening a room", () => {
  it("connects to the media server before anyone clicks join", async () => {
    open();
    expect(await screen.findByRole("heading", { name: details.name })).toBeVisible();
    expect(room.prepareConnection).toHaveBeenCalledWith("ws://media.test");
  });

  it("explains a missing room", async () => {
    vi.mocked(api.getRoom).mockRejectedValue(new ApiError(404, "Check the link."));
    open();
    expect(await screen.findByRole("heading", { name: "This room doesn't exist" })).toBeVisible();
  });

  it("doesn't blame the link when the problem is something else", async () => {
    vi.mocked(api.getRoom).mockRejectedValue(new Error("odd"));
    open();
    expect(await screen.findByRole("heading", { name: "The room didn't open" })).toBeVisible();
  });
});

describe("lobby", () => {
  it("shows the camera, and turns devices off when leaving", async () => {
    const { unmount } = open();
    await button("Turn off camera");
    await waitFor(() => expect(video.attach).toHaveBeenCalled());
    unmount();
    expect(video.stop).toHaveBeenCalled();
    expect(audio.stop).toHaveBeenCalled();
    expect(room.disconnect).toHaveBeenCalled();
  });

  it("turns off devices that finish opening after the person has left", async () => {
    let finish!: (preview: media.Preview) => void;
    vi.mocked(media.openPreview).mockReturnValue(new Promise((resolve) => (finish = resolve)));
    const { unmount } = open();
    expect(await screen.findByText("Starting your camera…")).toBeVisible();
    unmount();
    await act(async () => finish({ video, audio, problem: null }));
    expect(video.stop).toHaveBeenCalled();
    expect(audio.stop).toHaveBeenCalled();
  });

  it("copes with leaving when nothing opened", async () => {
    const nothing = { video: null, audio: null, problem: "No camera was found." };
    let finish!: (preview: media.Preview) => void;
    vi.mocked(media.openPreview)
      .mockResolvedValueOnce(nothing)
      .mockReturnValue(new Promise((resolve) => (finish = resolve)));
    const first = open();
    expect(await screen.findByRole("alert")).toHaveTextContent("No camera was found.");
    expect(screen.getByText("Your camera is off")).toBeVisible();
    first.unmount();
    const second = open();
    await screen.findByText("Starting your camera…");
    second.unmount();
    await act(async () => finish(nothing));
  });

  it("turns devices off and on", async () => {
    open();
    await click("Turn off camera");
    expect(video.stop).toHaveBeenCalled();
    await click("Turn on camera");
    await button("Turn off camera");
    await click("Turn off microphone");
    expect(audio.stop).toHaveBeenCalled();
    await click("Turn on microphone");
    await button("Turn off microphone");
  });

  it("explains a device that won't start", async () => {
    vi.mocked(media.openCamera).mockRejectedValue(namedError("NotReadableError"));
    open();
    await click("Turn off camera");
    await click("Turn on camera");
    expect(await screen.findByRole("alert")).toHaveTextContent("Another app is using your camera");
  });

  it("blurs the background, or says that it can't", async () => {
    open();
    await click("Blur background");
    expect(media.setBlur).toHaveBeenLastCalledWith(video, true);
    await waitFor(async () => expect(await button("Blur background")).toHaveAttribute("aria-pressed", "true"));
    vi.mocked(media.setBlur).mockRejectedValue(new Error("no"));
    await click("Blur background");
    expect(await screen.findByRole("alert")).toHaveTextContent("doesn't work in this browser");
  });

  it("stops a camera that finishes starting after the person has left", async () => {
    let finish!: (track: ReturnType<typeof videoTrack>) => void;
    vi.mocked(media.openCamera).mockReturnValue(new Promise((resolve) => (finish = resolve)));
    const { unmount } = open();
    await click("Turn off camera");
    await click("Turn on camera");
    unmount();
    const late = videoTrack();
    await act(async () => finish(late));
    expect(late.stop).toHaveBeenCalled();
  });

  it("starts one camera however often it is clicked, and waits for it before joining", async () => {
    let finish!: (track: ReturnType<typeof videoTrack>) => void;
    vi.mocked(media.openCamera).mockReturnValue(new Promise((resolve) => (finish = resolve)));
    open();
    await click("Turn off camera");
    const turnOn = await button("Turn on camera");
    act(() => {
      turnOn.click();
      turnOn.click();
    });
    expect(media.openCamera).toHaveBeenCalledTimes(1);
    expect(turnOn).toBeDisabled();
    expect(await button("Join call")).toBeDisabled();
    await act(async () => finish(videoTrack()));
    expect(await button("Join call")).toBeEnabled();
  });

  it("keeps blur when the camera changes or restarts", async () => {
    vi.mocked(media.openBlurredCamera).mockImplementation(async () => videoTrack());
    open();
    await click("Blur background");
    await userEvent.selectOptions(await screen.findByLabelText("Camera"), "External");
    expect(media.openBlurredCamera).toHaveBeenCalledWith("two");
    await waitFor(async () => expect(await button("Blur background")).toHaveAttribute("aria-pressed", "true"));
    await click("Turn off camera");
    await click("Turn on camera");
    await waitFor(async () => expect(await button("Blur background")).toHaveAttribute("aria-pressed", "true"));
    expect(media.openCamera).not.toHaveBeenCalled();
  });

  it("keeps blur when only the microphone fails", async () => {
    vi.mocked(media.openMicrophone).mockRejectedValue(namedError("NotFoundError"));
    open();
    await click("Blur background");
    await click("Turn off microphone");
    await click("Turn on microphone");
    expect(await screen.findByRole("alert")).toHaveTextContent("No microphone was found");
    expect(await button("Blur background")).toHaveAttribute("aria-pressed", "true");
  });

  it("leaves the camera off if blur can't be kept", async () => {
    vi.mocked(media.openBlurredCamera).mockRejectedValue(namedError("BlurFailedError"));
    open();
    await click("Blur background");
    await click("Turn off camera");
    await click("Turn on camera");
    expect(await screen.findByRole("alert")).toHaveTextContent("your camera was left off");
    await click("Turn on camera");
    expect(media.openCamera).toHaveBeenCalled();
  });

  it("switches device, and keeps the list current", async () => {
    open();
    const camera = await screen.findByLabelText("Camera");
    await waitFor(() => expect(camera).toHaveValue("one"));
    await userEvent.selectOptions(camera, "External");
    expect(media.openCamera).toHaveBeenCalledWith("two");
    await userEvent.selectOptions(await screen.findByLabelText("Microphone"), "External");
    expect(media.openMicrophone).toHaveBeenCalledWith("two");

    vi.mocked(Room.getLocalDevices).mockResolvedValue([]);
    await act(async () => void navigator.mediaDevices.dispatchEvent(new Event("devicechange")));
    expect(screen.queryByLabelText("Camera")).not.toBeInTheDocument();
  });

  it("drops a device list that arrives after leaving", async () => {
    let answer!: (list: MediaDeviceInfo[]) => void;
    vi.mocked(Room.getLocalDevices).mockReturnValue(new Promise((resolve) => (answer = resolve)));
    const { unmount } = open();
    await button("Turn off camera");
    unmount();
    await act(async () => answer(devices));
    expect(screen.queryByLabelText("Camera")).not.toBeInTheDocument();
  });

  it("doesn't choose a device it can't identify", async () => {
    video.getDeviceId.mockResolvedValue(undefined);
    open();
    expect(await screen.findByLabelText("Camera")).toBeVisible();
  });
});

describe("joining", () => {
  it("brings a guest and their tracks into the call", async () => {
    open();
    await joinAs("Ravi");
    expect(await button("Leave call")).toBeVisible();
    expect(api.joinRoom).toHaveBeenCalledWith(details.id, "Ravi");
    expect(room.connect).toHaveBeenCalledWith("ws://media.test", "seat");
    expect(room.localParticipant.publishTrack.mock.calls).toEqual([[audio], [video]]);
    expect(video.stop).not.toHaveBeenCalled();
  });

  it("uses the account name, and joins with everything off", async () => {
    setSession(session);
    vi.mocked(media.openPreview).mockResolvedValue({ video: null, audio: null, problem: null });
    open();
    expect(await screen.findByText("Joining as Asha")).toBeVisible();
    await waitFor(async () => expect(await button("Join call")).toBeEnabled());
    await click("Join call");
    await button("Leave call");
    expect(room.localParticipant.publishTrack).not.toHaveBeenCalled();
  });

  it("explains why the call didn't open, and allows another try", async () => {
    vi.mocked(api.joinRoom).mockRejectedValueOnce(new ApiError(409, "This call is full."));
    room.connect.mockRejectedValueOnce(new Error("socket"));
    open();
    await joinAs("Ravi");
    expect(await screen.findByText("This call is full.")).toBeVisible();
    await click("Join call");
    expect(await screen.findByText(/The call didn't connect/)).toBeVisible();
    await click("Join call");
    expect(await button("Leave call")).toBeVisible();
  });

  it.each([
    [true, true, "Others can't see or hear you."],
    [true, false, "Others can't hear you."],
    [false, true, "Others can't see you."],
  ])("says when others can't see or hear you (audio %s, video %s)", async (audioFails, videoFails, message) => {
    room.localParticipant.publishTrack.mockImplementation(async (track: unknown) => {
      if (track === audio ? audioFails : videoFails) throw new Error("publish");
    });
    open();
    await joinAs("Ravi");
    expect(await screen.findByText(new RegExp(message))).toBeVisible();
    expect(audio.stop).toHaveBeenCalledTimes(audioFails ? 1 : 0);
    expect(video.stop).toHaveBeenCalledTimes(videoFails ? 1 : 0);
  });

  it("doesn't join after the person has left", async () => {
    let answer!: (value: Seat) => void;
    vi.mocked(api.joinRoom).mockReturnValue(new Promise((resolve) => (answer = resolve)));
    const { unmount } = open();
    await joinAs("Ravi");
    expect(await button("Joining…")).toBeDisabled();
    unmount();
    await act(async () => answer(seat));
    expect(room.connect).not.toHaveBeenCalled();
    expect(video.stop).toHaveBeenCalled();
  });
});

describe("ending", () => {
  it("ignores a disconnection before the call", async () => {
    open();
    await button("Join call");
    act(() => room.end());
    expect(await button("Join call")).toBeVisible();
  });

  it("offers to rejoin after leaving", async () => {
    open();
    await joinAs("Ravi");
    await click("Leave call");
    expect(await screen.findByRole("heading", { name: "You left the call" })).toBeVisible();
    await click("Rejoin");
    expect(await button("Join call")).toBeVisible();
  });

  it.each([
    [DisconnectReason.PARTICIPANT_REMOVED, "The host removed you from the call", true],
    [DisconnectReason.ROOM_DELETED, "The host ended the call", false],
    [undefined, "The connection was lost", true],
  ])("says why (%s)", async (reason, title, canRejoin) => {
    open();
    await joinAs("Ravi");
    await button("Leave call");
    act(() => room.end(reason));
    expect(screen.getByRole("heading", { name: title })).toBeVisible();
    expect(Boolean(screen.queryByRole("button", { name: "Rejoin" }))).toBe(canRejoin);
  });
});

describe("in-call settings", () => {
  const openSettings = async () => {
    open();
    await joinAs("Ravi");
    await click("Settings");
  };

  it("switches devices and explains failures", async () => {
    await openSettings();
    const speaker = await screen.findByLabelText("Speaker");
    await userEvent.selectOptions(speaker, "External");
    expect(room.switchActiveDevice).toHaveBeenCalledWith("audiooutput", "two");
    room.switchActiveDevice.mockRejectedValue(new Error("no"));
    fireEvent.change(speaker, { target: { value: "one" } });
    expect(await screen.findByText("Vimet couldn't switch to that speaker.")).toBeVisible();
  });

  it("blurs only while the camera is on", async () => {
    await openSettings();
    expect(screen.queryByRole("button", { name: "Blur background" })).not.toBeInTheDocument();
    vi.mocked(media.setBlur).mockImplementation((track, on) => (on ? track.setProcessor({} as never) : track.stopProcessor()));
    let track!: FakeTrack;
    act(() => void (track = room.localParticipant.set("camera" as never, true)));
    await click("Blur background");
    await click("Stop blurring background");
    expect(track.stopProcessor).toHaveBeenCalled();
    vi.mocked(media.setBlur).mockRejectedValue(new Error("no"));
    await click("Blur background");
    expect(await screen.findByText(/doesn't work in this browser/)).toBeVisible();
  });
});
