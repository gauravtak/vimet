import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../src/App";
import { api, ApiError } from "../src/lib/api";
import { getSession, setSession } from "../src/lib/session";
import { CopyLink } from "../src/ui/kit";
import { details, session, user } from "./fakes";

vi.mock("../src/pages/RoomPage", () => ({ default: () => <h1>The room</h1> }));

const open = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );
const click = (name: string | RegExp) => userEvent.click(screen.getByRole("button", { name }));

describe("home", () => {
  it("opens a room from a pasted link", async () => {
    open("/");
    await userEvent.type(screen.getByLabelText("Got a link?"), `https://vimet.app/room/${details.id}`);
    await click("Join");
    expect(await screen.findByRole("heading", { name: "The room" })).toBeVisible();
  });

  it("explains a link it can't read", async () => {
    open("/");
    await userEvent.type(screen.getByLabelText("Got a link?"), "hello");
    await click("Join");
    expect(screen.getByRole("alert")).toHaveTextContent("Paste the whole link");
  });

  it("points visitors to sign up and members to their rooms", () => {
    open("/");
    expect(screen.getByRole("link", { name: "Create a room" })).toHaveAttribute("href", "/signup");
    act(() => setSession(session));
    expect(screen.getByRole("link", { name: "Create a room" })).toHaveAttribute("href", "/rooms");
    expect(screen.getByRole("link", { name: "Your rooms" })).toBeVisible();
  });

  it("rearranges the demo call", () => {
    open("/");
    fireEvent.change(screen.getByRole("slider"), { target: { value: "24" } });
    expect(screen.getByRole("img", { name: "A call with 24 people" })).toBeVisible();
  });
});

describe("accounts", () => {
  it("logs in and continues to where the person was going", async () => {
    vi.spyOn(api, "login").mockResolvedValue(session);
    open(`/login?next=/room/${details.id}`);
    await userEvent.type(screen.getByLabelText("Email"), "asha@example.com");
    await userEvent.type(screen.getByLabelText("Password"), "correct horse");
    await click("Log in");
    expect(await screen.findByRole("heading", { name: "The room" })).toBeVisible();
    expect(api.login).toHaveBeenCalledWith({ email: "asha@example.com", password: "correct horse" });
  });

  it("signs up", async () => {
    vi.spyOn(api, "register").mockResolvedValue(session);
    vi.spyOn(api, "listRooms").mockResolvedValue([]);
    open("/login");
    await userEvent.click(screen.getByRole("link", { name: "Create an account" }));
    await userEvent.type(screen.getByLabelText("Your name"), "Asha");
    await userEvent.type(screen.getByLabelText("Email"), "asha@example.com");
    await userEvent.type(screen.getByLabelText("Password"), "correct horse");
    await click("Create your account");
    expect(await screen.findByRole("heading", { name: "Your rooms" })).toBeVisible();
    expect(getSession()?.user).toEqual(user);
  });

  it("shows why logging in failed", async () => {
    vi.spyOn(api, "login").mockRejectedValue(new ApiError(401, "Email or password is incorrect."));
    open("/login");
    await userEvent.type(screen.getByLabelText("Email"), "asha@example.com");
    await userEvent.type(screen.getByLabelText("Password"), "wrong");
    await click("Log in");
    expect(await screen.findByRole("alert")).toHaveTextContent("incorrect");
    expect(screen.getByRole("button", { name: "Log in" })).toBeEnabled();
  });
});

describe("rooms", () => {
  beforeEach(() => setSession(session));

  it("needs an account", () => {
    setSession(null);
    open("/rooms");
    expect(screen.getByRole("heading", { name: "Log in" })).toBeVisible();
  });

  it("is still found at its old address", async () => {
    vi.spyOn(api, "listRooms").mockResolvedValue([]);
    open("/dashboard");
    expect(await screen.findByText(/Name your first room/)).toBeVisible();
  });

  it("creates a room", async () => {
    vi.spyOn(api, "listRooms").mockResolvedValue([]);
    vi.spyOn(api, "createRoom").mockResolvedValue(details);
    open("/rooms");
    await userEvent.type(screen.getByLabelText("New room"), "Monday catch-up");
    await click("Create room");
    expect(await screen.findByRole("heading", { name: "Monday catch-up" })).toBeVisible();
    expect(screen.getByRole("link", { name: "Join" })).toHaveAttribute("href", `/room/${details.id}`);
    expect(screen.getByLabelText("New room")).toHaveValue("");
  });

  it("creates a room even if the list never loaded", async () => {
    vi.spyOn(api, "listRooms").mockRejectedValue(new ApiError(0, "Vimet can't be reached."));
    vi.spyOn(api, "createRoom").mockResolvedValue(details);
    open("/rooms");
    expect(await screen.findByRole("alert")).toHaveTextContent("can't be reached");
    await userEvent.type(screen.getByLabelText("New room"), "Monday catch-up");
    await click("Create room");
    expect(await screen.findByRole("heading", { name: "Monday catch-up" })).toBeVisible();
  });

  it("shows why a room wasn't created", async () => {
    vi.spyOn(api, "listRooms").mockResolvedValue([]);
    vi.spyOn(api, "createRoom").mockRejectedValue(new ApiError(400, "Name your room."));
    open("/rooms");
    await userEvent.type(screen.getByLabelText("New room"), "x");
    await click("Create room");
    expect(await screen.findByRole("alert")).toHaveTextContent("Name your room.");
  });

  it("asks before deleting", async () => {
    vi.spyOn(api, "listRooms").mockResolvedValue([details, { ...details, id: "2", name: "Other" }]);
    vi.spyOn(api, "deleteRoom").mockRejectedValueOnce(new ApiError(0, "Offline")).mockResolvedValue(undefined);
    open("/rooms");
    const row = (await screen.findByRole("heading", { name: "Monday catch-up" })).closest("li")!;
    const press = (name: string) => userEvent.click(within(row).getByRole("button", { name }));
    await press("Delete Monday catch-up");
    await press("Keep it");
    expect(api.deleteRoom).not.toHaveBeenCalled();
    await press("Delete Monday catch-up");
    await press("Delete room");
    expect(await screen.findByRole("alert")).toHaveTextContent("Offline");
    await press("Delete room");
    await waitFor(() => expect(row).not.toBeInTheDocument());
    expect(screen.getByRole("heading", { name: "Other" })).toBeVisible();
  });

  it("marks locked rooms", async () => {
    vi.spyOn(api, "listRooms").mockResolvedValue([{ ...details, locked: true }]);
    open("/rooms");
    expect(await screen.findByText("Locked")).toBeVisible();
  });

  it("logs out", async () => {
    vi.spyOn(api, "listRooms").mockResolvedValue([]);
    open("/rooms");
    await click("Log out");
    expect(screen.getByRole("heading", { name: "Log in" })).toBeVisible();
    expect(getSession()).toBeNull();
  });
});

describe("copying a link", () => {
  it("confirms", async () => {
    userEvent.setup();
    render(<CopyLink roomId="abc" />);
    await click("Copy link");
    expect(await screen.findByRole("button", { name: "Link copied" })).toBeVisible();
    expect(await navigator.clipboard.readText()).toBe("http://localhost:3000/room/abc");
  });

  it("shows the link where the browser won't copy it", async () => {
    userEvent.setup();
    vi.spyOn(navigator.clipboard, "writeText").mockRejectedValue(new Error("blocked"));
    render(<CopyLink roomId="abc" />);
    await click("Copy link");
    const field = await screen.findByRole<HTMLInputElement>("textbox", { name: "Room link" });
    fireEvent.focus(field);
    expect(field).toHaveValue("http://localhost:3000/room/abc");
    expect(field.selectionEnd).toBe(field.value.length);
  });
});

it("explains unknown addresses", () => {
  open("/nowhere");
  expect(screen.getByRole("heading", { name: "This page doesn't exist" })).toBeVisible();
});

it("starts the app", async () => {
  document.body.innerHTML = '<div id="root"></div>';
  await act(() => import("../src/main"));
  expect(screen.getByRole("heading", { name: /Room for two/ })).toBeVisible();
});
