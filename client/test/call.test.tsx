import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ConnectionQuality, ConnectionState, ParticipantEvent, RoomEvent, Track } from "livekit-client";
import { MemoryRouter } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { Call } from "../src/call/Call";
import { api, ApiError, type Role } from "../src/lib/api";
import { details, FakeRoom, FakeTrack, namedError } from "./fakes";
import { screen as size } from "./setup";

let room: FakeRoom;
beforeEach(() => void (room = new FakeRoom()));

const open = (role: Role = "member") =>
  render(
    <MemoryRouter>
      <Call room={room.asRoom()} details={details} role={role} />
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
    await click("Remove Ravi");
    expect(await screen.findByText("Offline")).toBeVisible();
  });
});
