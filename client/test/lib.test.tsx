import { act, renderHook } from "@testing-library/react";
import { EventEmitter } from "events";
import { afterEach, describe, expect, it, vi } from "vitest";
import { api, ApiError, messageOf } from "../src/lib/api";
import { bestGrid, pageSizeFor, seat, tilePositions } from "../src/lib/grid";
import { useEvents, useNotice, useSize } from "../src/lib/hooks";
import { findRoomId, roomLink, safePath } from "../src/lib/links";
import { getSession, setSession, useSession } from "../src/lib/session";
import { details, session } from "./fakes";

describe("grid", () => {
  it.each([
    [1, 1600, 900, 1],
    [2, 1600, 900, 2],
    [4, 1600, 900, 2],
    [9, 1600, 900, 3],
    [2, 360, 640, 1],
  ])("arranges %i people in %ix%i", (count, width, height, columns) => {
    expect(bestGrid(count, width, height).columns).toBe(columns);
  });

  it("always fits every tile inside the space", () => {
    for (const [width, height] of [[1600, 900], [360, 640], [800, 800], [280, 900]]) {
      for (let count = 1; count <= 50; count++) {
        const grid = bestGrid(count, width, height);
        expect(grid.width).toBeGreaterThan(0);
        for (const { x, y } of tilePositions(count, grid, width, height)) {
          expect(x).toBeGreaterThanOrEqual(0);
          expect(y).toBeGreaterThanOrEqual(0);
          expect(x + grid.width).toBeLessThanOrEqual(width + 0.01);
          expect(y + grid.height).toBeLessThanOrEqual(height + 0.01);
        }
      }
    }
  });

  it("centres a short last row", () => {
    const grid = bestGrid(3, 1000, 600);
    const [first, second, third] = tilePositions(3, grid, 1000, 600);
    expect(third.x).toBeCloseTo((first.x + second.x) / 2);
  });

  it("copes with nobody and no space", () => {
    expect(bestGrid(0, 100, 100)).toMatchObject({ columns: 1, rows: 1 });
    expect(bestGrid(3, 0, 0).width).toBe(0);
  });

  it("shows fewer people on smaller screens", () => {
    expect([360, 900, 1600].map(pageSizeFor)).toEqual([6, 9, 16]);
  });
});

describe("seating", () => {
  const spoke = (times: Record<string, number>) => (id: string) => times[id] ?? 0;

  it("keeps places as people come and go", () => {
    expect(seat(["me", "a", "b"], ["me", "b", "c"], [], spoke({}), 9)).toEqual(["me", "b", "c"]);
  });

  it("swaps a speaker from a later page with the quietest person", () => {
    const people = ["me", "a", "b", "c", "d"];
    expect(seat(people, people, ["d"], spoke({ a: 5, b: 2, c: 9 }), 4)).toEqual(["me", "a", "d", "c", "b"]);
  });

  it("leaves speakers who are already in view alone", () => {
    const people = ["me", "a", "b", "c"];
    expect(seat(people, people, ["a"], spoke({}), 3)).toEqual(people);
  });

  it("never moves someone who is speaking, or you", () => {
    const people = ["me", "a", "b"];
    expect(seat(people, people, ["a", "b"], spoke({}), 2)).toEqual(people);
  });
});

describe("links", () => {
  it("finds the room in a link or a code", () => {
    expect(findRoomId(`Join me: https://vimet.app/room/${details.id}?x=1`)).toBe(details.id);
    expect(findRoomId(details.id)).toBe(details.id);
    expect(findRoomId("hello")).toBeNull();
    expect(roomLink("abc")).toBe("http://localhost:3000/room/abc");
  });

  it("only follows paths inside Vimet", () => {
    expect(safePath("/room/1")).toBe("/room/1");
    for (const unsafe of [null, "https://evil.example", "//evil.example", "/\\evil.example"]) {
      expect(safePath(unsafe)).toBe("/rooms");
    }
  });
});

describe("session", () => {
  it("is remembered and shared", () => {
    const { result } = renderHook(useSession);
    act(() => setSession(session));
    expect(result.current).toEqual(session);
    expect(JSON.parse(localStorage.getItem("vimet.session")!)).toEqual(session);
  });

  it("follows other tabs", () => {
    const { result } = renderHook(useSession);
    localStorage.setItem("vimet.session", JSON.stringify(session));
    act(() => void window.dispatchEvent(new StorageEvent("storage", { key: "other" })));
    expect(result.current).toBeNull();
    act(() => void window.dispatchEvent(new StorageEvent("storage", { key: "vimet.session" })));
    expect(result.current).toEqual(session);
  });

  it("ignores damaged storage", () => {
    localStorage.setItem("vimet.session", "{oops");
    window.dispatchEvent(new StorageEvent("storage", { key: "vimet.session" }));
    expect(getSession()).toBeNull();
  });
});

describe("api", () => {
  const reply = (status: number, body?: unknown) => {
    const fetch = vi.fn().mockResolvedValue(new Response(body === undefined ? null : JSON.stringify(body), { status }));
    vi.stubGlobal("fetch", fetch);
    return fetch;
  };
  afterEach(() => vi.unstubAllEnvs());

  it("sends the session and the body", async () => {
    setSession(session);
    const fetch = reply(201, details);
    expect(await api.createRoom("Standup")).toEqual(details);
    expect(fetch).toHaveBeenCalledWith("http://localhost:4000/api/v1/rooms", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer token" },
      body: '{"name":"Standup"}',
    });
  });

  it("covers every address", async () => {
    const calls: [() => Promise<unknown>, string, string][] = [
      [() => api.register({ username: "a", email: "b", password: "c" }), "POST", "/users/register"],
      [() => api.login({ email: "b", password: "c" }), "POST", "/users/login"],
      [() => api.listRooms(), "GET", "/rooms"],
      [() => api.getRoom("a/b"), "GET", "/rooms/a%2Fb"],
      [() => api.deleteRoom("1"), "DELETE", "/rooms/1"],
      [() => api.setLocked("1", true), "PATCH", "/rooms/1"],
      [() => api.joinRoom("1", "Ravi"), "POST", "/rooms/1/join"],
      [() => api.removeParticipant("1", "guest 2"), "DELETE", "/rooms/1/participants/guest%202"],
    ];
    for (const [call, method, path] of calls) {
      const fetch = reply(204);
      await call();
      expect(fetch).toHaveBeenCalledWith(`http://localhost:4000/api/v1${path}`, expect.objectContaining({ method }));
    }
  });

  it("passes on the server's explanation, or a general one", async () => {
    reply(409, { message: "This call is full." });
    await expect(api.listRooms()).rejects.toMatchObject({ status: 409, message: "This call is full." });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("<html>", { status: 502 })));
    await expect(api.listRooms()).rejects.toThrow("Something went wrong");
  });

  it("explains being offline", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("failed")));
    await expect(api.listRooms()).rejects.toMatchObject({ status: 0 });
  });

  it("ends the session when the server no longer accepts it", async () => {
    setSession(session);
    reply(401, { message: "Expired" });
    await expect(api.listRooms()).rejects.toThrow("Expired");
    expect(getSession()).toBeNull();
    reply(401, { message: "Wrong password" });
    await expect(api.login({ email: "", password: "" })).rejects.toThrow("Wrong password");
  });

  it("turns any error into a message", () => {
    expect(messageOf(new ApiError(400, "Name your room."))).toBe("Name your room.");
    expect(messageOf(new Error("internal"))).toMatch(/Something went wrong/);
  });
});

describe("hooks", () => {
  it("counts events, and stops listening afterwards", () => {
    const source = new EventEmitter();
    const events = ["a", "b"];
    const { result, unmount } = renderHook(() => useEvents(source, events));
    act(() => void source.emit("a"));
    act(() => void source.emit("b"));
    expect(result.current).toBe(2);
    unmount();
    expect(source.listenerCount("a")).toBe(0);
  });

  it("measures an element", () => {
    const { result } = renderHook(useSize);
    let stop: unknown;
    act(() => void (stop = result.current[0](document.createElement("div"))));
    expect(result.current[1]).toEqual({ width: 1200, height: 700 });
    expect(result.current[0](null)).toBeUndefined();
    (stop as () => void)();
  });

  it("clears a notice after a while", () => {
    vi.useFakeTimers();
    const { result } = renderHook(useNotice);
    act(() => result.current[1]("Ravi joined"));
    expect(result.current[0]).toBe("Ravi joined");
    act(() => vi.advanceTimersByTime(6000));
    expect(result.current[0]).toBeNull();
  });
});
