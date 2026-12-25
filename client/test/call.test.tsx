import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ConnectionQuality, ConnectionState, ParticipantEvent, RoomEvent, Track } from "livekit-client";
import { MemoryRouter } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { Call } from "../src/call/Call";
import { api, ApiError, type Role, type Seat } from "../src/lib/api";
import { openBlurredCamera } from "../src/lib/media";
import { details, FakeRoom, FakeTrack, namedError, videoTrack } from "./fakes";
import { screen as size } from "./setup";

vi.mock("../src/lib/media", async (original) => ({
  ...(await original<object>()),
  openBlurredCamera: vi.fn(),
}));

let room: FakeRoom;
beforeEach(() => void (room = new FakeRoom()));

const open = (role: Role = "member", { locked = false, blurred = false } = {}) =>
  render(
    <MemoryRouter>
      <Call
        room={room.asRoom()}
        details={details}
        seat={{ url: "", token: "", role, locked } satisfies Seat}
        blurred={blurred}
        problem=""
      />
    </MemoryRouter>,
  );
const button = (name: string) => screen.getByRole("button", { name });
const click = (name: string) => userEvent.click(button(name));
const tiles = () => screen.getAllByRole("group").map((tile) => tile.getAttribute("aria-label"));
const fill = (count: number) =>
  Array.from({ length: count }, (_, index) => room.join(`p${index + 1}`, `Person ${index + 1}`));

describe("people", () => {
  it("offers the link until somebody arrives", () => {
    open();
    expect(screen.getByText(/Nobody else is here yet/)).toBeVisible();
    act(() => void room.join("ravi", "Ravi"));
    expect(screen.queryByText(/Nobody else/)).not.toBeInTheDocument();
    expect(tiles()).toEqual(["Asha", "Ravi"]);
    expect(screen.getByText("Ravi joined")).toBeVisible();
  });

  it("notices people leaving", () => {
    const ravi = room.join("ravi", "Ravi");
    open();
    act(() => room.leave(ravi));
    expect(tiles()).toEqual(["Asha"]);
    expect(screen.getByText("Ravi left")).toBeVisible();
  });

  it("doesn't announce arrivals in a big call", () => {
    fill(10);
    open();
    act(() => void room.join("ravi", "Ravi"));
    expect(screen.queryByText("Ravi joined")).not.toBeInTheDocument();
  });

  it("shows video, initials, speaking, mute and weak connections", () => {
    const ravi = room.join("ravi", "Ravi Kumar Rao");
    const unnamed = room.join("x", "");
    const track = ravi.set(Track.Source.Camera, true);
    open();
    const tile = screen.getByRole("group", { name: "Ravi Kumar Rao" });
    expect(track.attach).toHaveBeenCalled();
    expect(within(tile).getByLabelText("Microphone off")).toBeInTheDocument();
    expect(screen.getByRole("group", { name: "Guest" })).toHaveTextContent("G");

    act(() => {
      ravi.isSpeaking = true;
      ravi.connectionQuality = ConnectionQuality.Poor;
      unnamed.connectionQuality = ConnectionQuality.Lost;
      ravi.set(Track.Source.Microphone, true);
      unnamed.emit(ParticipantEvent.ConnectionQualityChanged);
    });
    expect(tile).toHaveAttribute("data-speaking", "true");
    expect(within(tile).queryByLabelText("Microphone off")).not.toBeInTheDocument();
    expect(screen.getAllByLabelText("Weak connection")).toHaveLength(2);

    act(() => {
      ravi.publications.get(Track.Source.Camera)!.isMuted = true;
      ravi.emit(ParticipantEvent.TrackMuted);
    });
    expect(track.detach).toHaveBeenCalled();
    expect(tile).toHaveTextContent("RK");
  });

  it("plays everyone's sound, including people on other pages", () => {
    const people = fill(20);
    const track = people[19].set(Track.Source.Microphone, true);
    people[18].publications.set(Track.Source.Microphone, { trackSid: "pending", isMuted: false });
    const { unmount } = open();
    expect(tiles()).not.toContain("Person 20");
    expect(track.attach).toHaveBeenCalled();
    unmount();
    expect(track.detach).toHaveBeenCalled();
  });

  it("splits a big call into pages", async () => {
    const people = fill(20);
    open();
    expect(tiles()).toHaveLength(16);
    await click("More people");
    expect(tiles()).toHaveLength(5);
    await click("Previous people");
    expect(tiles()).toHaveLength(16);
    await click("More people");
    act(() => people.slice(0, 10).forEach((person) => room.leave(person)));
    expect(tiles()).toHaveLength(11);
  });

  it("brings a speaker into view", () => {
    const people = fill(20);
    people[0].lastSpokeAt = new Date();
    open();
    act(() => room.speak(people[19]));
    expect(tiles()).toContain("Person 20");
    expect(tiles()).toContain("Person 1");
    expect(tiles()).toHaveLength(16);
  });

  it("waits until it knows how much space there is", () => {
    size.width = 0;
    open();
    expect(screen.queryByRole("group")).not.toBeInTheDocument();
  });
});

describe("controls", () => {
  it("toggles the microphone and camera", async () => {
    open();
    await click("Turn on microphone");
    await click("Turn on camera");
    expect(button("Turn off microphone")).toBeVisible();
    expect(button("Turn off camera")).toBeVisible();
  });

  it("explains a blocked device", async () => {
    room.localParticipant.setCameraEnabled.mockRejectedValue(namedError("NotAllowedError"));
    open();
    await click("Turn on camera");
    expect(await screen.findByText(/blocking the camera/)).toBeVisible();
  });

  it("has keyboard shortcuts that stay out of the way", async () => {
    open();
    fireEvent.keyDown(document.body, { key: "m" });
    fireEvent.keyDown(document.body, { key: "v" });
    fireEvent.keyDown(document.body, { key: "x" });
    await waitFor(() => expect(button("Turn off camera")).toBeVisible());
    expect(room.localParticipant.setMicrophoneEnabled).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(document.body, { key: "m", ctrlKey: true });
    await click("Chat");
    await userEvent.type(screen.getByLabelText("Message"), "mmm");
    expect(room.localParticipant.setMicrophoneEnabled).toHaveBeenCalledTimes(1);
  });

  it("leaves", async () => {
    open();
    await click("Leave call");
    expect(room.disconnect).toHaveBeenCalled();
  });

  it("asks for a click when the browser holds back sound", async () => {
    room.canPlaybackAudio = false;
    open();
    await click("Turn on sound");
    expect(room.startAudio).toHaveBeenCalled();
    act(() => {
      room.canPlaybackAudio = true;
      room.emit(RoomEvent.AudioPlaybackStatusChanged);
    });
    expect(screen.queryByRole("button", { name: "Turn on sound" })).not.toBeInTheDocument();
  });

  it("says when it is reconnecting", () => {
    open();
    act(() => {
      room.state = ConnectionState.Reconnecting;
      room.emit(RoomEvent.ConnectionStateChanged);
    });
    expect(screen.getByRole("status")).toHaveTextContent("Reconnecting");
  });
});

describe("locking the room", () => {
  it("is offered only to the host", async () => {
    open();
    await click("People");
    expect(screen.queryByRole("button", { name: "Lock room" })).not.toBeInTheDocument();
  });

  it("locks and unlocks", async () => {
    const setLocked = vi.spyOn(api, "setLocked").mockResolvedValue(details);
    vi.spyOn(api, "removeParticipant").mockResolvedValue(undefined);
    room.join("ravi", "Ravi");
    open("host");
    await click("People");
    await click("Lock room");
    expect(setLocked).toHaveBeenLastCalledWith(details.id, true);
    expect(await screen.findByText(/Nobody new can join/)).toBeVisible();
    await click("Remove Ravi");
    expect(screen.queryByText(/Lock the room to stop/)).not.toBeInTheDocument();
    await click("Unlock room");
    expect(setLocked).toHaveBeenLastCalledWith(details.id, false);
    expect(await screen.findByRole("button", { name: "Lock room" })).toBeVisible();
  });

  it("stays as it was when the change fails", async () => {
    vi.spyOn(api, "setLocked").mockRejectedValue(new ApiError(0, "Offline"));
    open("host");
    await click("People");
    await click("Lock room");
    expect(await screen.findByText("Offline")).toBeVisible();
    expect(button("Lock room")).toBeVisible();
  });

  it("reminds a host who is waiting alone", async () => {
    vi.spyOn(api, "setLocked").mockResolvedValue(details);
    open("host", { locked: true });
    expect(screen.getByText("This room is locked, so nobody can join.")).toBeVisible();
    await click("Unlock room");
    expect(await screen.findByText(/Send them the link/)).toBeVisible();
  });
});

describe("turning on the camera after choosing blur", () => {
  const camera = () => room.localParticipant;

  it("publishes it already blurred, once", async () => {
    const track = videoTrack();
    let finish!: (value: typeof track) => void;
    vi.mocked(openBlurredCamera).mockReset().mockReturnValue(new Promise((resolve) => (finish = resolve)));
    open("member", { blurred: true });
    await click("Turn on camera");
    await click("Turn on camera");
    expect(openBlurredCamera).toHaveBeenCalledTimes(1);
    camera().publishTrack.mockImplementation(async () => void camera().set(Track.Source.Camera, true));
    await act(async () => finish(track));
    expect(camera().publishTrack).toHaveBeenCalledWith(track);
    await click("Turn off camera");
    expect(camera().setCameraEnabled).toHaveBeenCalledWith(false);
  });

  it("shows the background only after saying that blur failed", async () => {
    vi.mocked(openBlurredCamera).mockReset().mockRejectedValue(namedError("BlurFailedError"));
    open("member", { blurred: true });
    await click("Turn on camera");
    expect(await screen.findByText(/your camera was left off/)).toBeVisible();
    expect(camera().setCameraEnabled).not.toHaveBeenCalled();
    await click("Turn on camera");
    expect(camera().setCameraEnabled).toHaveBeenCalledWith(true);
  });

  it("closes the camera if it can't be sent, or the call has ended", async () => {
    const track = videoTrack();
    vi.mocked(openBlurredCamera).mockReset().mockResolvedValue(track);
    camera().publishTrack.mockRejectedValue(new Error("publish"));
    open("member", { blurred: true });
    await click("Turn on camera");
    expect(await screen.findByText(/didn't start/)).toBeVisible();
    expect(track.stop).toHaveBeenCalledTimes(1);
    room.state = ConnectionState.Disconnected;
    await click("Turn on camera");
    await waitFor(() => expect(track.stop).toHaveBeenCalledTimes(2));
    expect(camera().publishTrack).toHaveBeenCalledTimes(1);
  });
});

describe("screen sharing", () => {
  it("shows someone's screen whole, beside everyone", () => {
    const ravi = room.join("ravi", "Ravi");
    const track = ravi.set(Track.Source.ScreenShare, true);
    open();
    expect(screen.getByText("Ravi is sharing")).toBeVisible();
    expect(track.attach.mock.calls[0][0]).toHaveClass("object-contain");
    expect(tiles()).toEqual(["Asha", "Ravi"]);
  });

  it("starts and stops your own", async () => {
    open();
    await click("Share screen");
    expect(screen.getByText("Everyone can see your screen")).toBeVisible();
    await click("Stop sharing screen");
    expect(screen.queryByText("Everyone can see your screen")).not.toBeInTheDocument();
  });

  it("treats closing the picker as a choice", async () => {
    room.localParticipant.setScreenShareEnabled
      .mockRejectedValueOnce(namedError("NotAllowedError"))
      .mockRejectedValueOnce(new Error("odd"));
    open();
    await click("Share screen");
    expect(screen.getByRole("status")).toBeEmptyDOMElement();
    await click("Share screen");
    expect(await screen.findByText(/Your screen wasn't shared/)).toBeVisible();
  });

  it("is hidden where the browser can't do it", () => {
    Object.defineProperty(navigator, "mediaDevices", { value: new EventTarget(), configurable: true });
    open();
    expect(screen.queryByRole("button", { name: "Share screen" })).not.toBeInTheDocument();
  });
});

describe("chat", () => {
  it("sends and receives", async () => {
    const ravi = room.join("ravi", "Ravi");
    open();
    await click("Chat");
    await userEvent.type(screen.getByLabelText("Message"), "  Hello  {Enter}");
    act(() => room.receive("Hi Asha", ravi));
    const log = screen.getByRole("log");
    expect(await within(log).findByText("Hello")).toBeVisible();
    expect(within(log).getByText("Hi Asha")).toBeVisible();
    const [data, options] = room.localParticipant.publishData.mock.calls[0];
    expect(new TextDecoder().decode(data)).toBe("Hello");
    expect(options).toMatchObject({ reliable: true });
  });

  it("ignores blank messages, other data and unknown senders", async () => {
    const ravi = room.join("ravi", "Ravi");
    open();
    await click("Chat");
    await userEvent.type(screen.getByLabelText("Message"), "   {Enter}");
    act(() => {
      room.receive("not chat", ravi, "other");
      room.receive("from nobody");
    });
    expect(room.localParticipant.publishData).not.toHaveBeenCalled();
    expect(screen.getByRole("log")).toHaveTextContent(/^Everyone in the call sees/);
  });

  it("keeps the text when sending fails", async () => {
    room.localParticipant.publishData.mockRejectedValue(new Error("no"));
    open();
    await click("Chat");
    await userEvent.type(screen.getByLabelText("Message"), "Hello{Enter}");
    expect(await screen.findByText(/wasn't sent/)).toBeVisible();
    expect(screen.getByLabelText("Message")).toHaveValue("Hello");
  });

  it("counts unread messages until the chat is opened", async () => {
    const ravi = room.join("ravi", "Ravi");
    open();
    act(() => room.receive("one", ravi));
    await click("People");
    expect(button("Chat (1 new)")).toBeVisible();
    act(() => Array.from({ length: 9 }, () => room.receive("more", ravi)));
    expect(button("Chat (10 new)")).toHaveTextContent("9+");
    await click("Chat (10 new)");
    await click("Close chat");
    expect(button("Chat")).toBeVisible();
  });
});

describe("panels", () => {
  it("close with Escape, or with their own button", async () => {
    open();
    await click("Chat");
    await userEvent.keyboard("a{Escape}");
    expect(screen.queryByRole("complementary")).not.toBeInTheDocument();
    await click("Chat");
    await click("Chat");
    expect(screen.queryByRole("complementary")).not.toBeInTheDocument();
    for (const name of ["People", "Settings"]) {
      await click(name);
      await click(`Close ${name.toLowerCase()}`);
      expect(screen.queryByRole("complementary")).not.toBeInTheDocument();
    }
  });

  it("survive a page where the browser hides devices", async () => {
    Object.defineProperty(navigator, "mediaDevices", { value: undefined, configurable: true });
    open();
    await click("Settings");
    expect(screen.getByRole("complementary")).toBeVisible();
    expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
  });

  it("lists people and their roles", async () => {
    room.localParticipant.metadata = '{"role":"member"}';
    room.join("ravi", "Ravi").metadata = '{"role":"host"}';
    room.join("mia", "Mia").set(Track.Source.Microphone, true, new FakeTrack());
    open();
    await click("People");
    const rows = within(screen.getByRole("list")).getAllByRole("listitem");
    expect(rows.map((row) => row.textContent)).toEqual(["Asha (you)", "RaviHost", "MiaGuest"]);
    expect(within(rows[2]).queryByLabelText("Microphone off")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Remove/ })).not.toBeInTheDocument();
  });

  it("lets the host remove others", async () => {
    vi.spyOn(api, "removeParticipant").mockResolvedValueOnce(undefined).mockRejectedValueOnce(new ApiError(0, "Offline"));
    room.join("ravi", "Ravi");
    open("host");
    await click("People");
    expect(screen.queryByRole("button", { name: "Remove Asha" })).not.toBeInTheDocument();
    await click("Remove Ravi");
    expect(api.removeParticipant).toHaveBeenCalledWith(details.id, "ravi");
    expect(await screen.findByText(/Lock the room to stop them coming back/)).toBeVisible();
    await click("Remove Ravi");
    expect(await screen.findByText("Offline")).toBeVisible();
  });
});
