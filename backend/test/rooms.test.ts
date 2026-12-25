import { TokenVerifier } from "livekit-server-sdk";
import type { DataSource } from "typeorm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { User } from "../src/db/entities/user.entity.js";
import { openDatabase, settings, setup } from "./helpers.js";

let db: DataSource;
beforeAll(async () => void (db = await openDatabase()));
afterAll(() => db.destroy());
beforeEach(() => db.query(`TRUNCATE "users", "rooms" RESTART IDENTITY`));

const readToken = (token: string) =>
  new TokenVerifier(settings.LIVEKIT_API_KEY, settings.LIVEKIT_API_SECRET).verify(token);

describe("managing rooms", () => {
  it("lets one person own several rooms, newest first", async () => {
    const { api, signUp, createRoom } = setup(db);
    const asha = await signUp("asha");
    const other = await signUp("other");
    await createRoom(asha.auth, "First");
    await createRoom(asha.auth, "Second");
    await createRoom(other.auth, "Not mine");
    const res = await api.get("/api/v1/rooms").set("Authorization", asha.auth);
    expect(res.body.map((r: { name: string }) => r.name)).toEqual(["Second", "First"]);
  });

  it("needs a name and an account", async () => {
    const { api, signUp } = setup(db);
    const { auth } = await signUp("asha");
    expect((await api.post("/api/v1/rooms").send({ name: "x" })).status).toBe(401);
    expect((await api.post("/api/v1/rooms").set("Authorization", auth).send({ name: " " })).status).toBe(400);
  });

  it("shows a room to anyone with the link", async () => {
    const { api, signUp, createRoom } = setup(db);
    const room = await createRoom((await signUp("asha")).auth);
    const res = await api.get(`/api/v1/rooms/${room.id}`);
    expect(res.body).toMatchObject({ id: room.id, name: "Standup", mediaUrl: "ws://media.test" });
    expect(res.body).not.toHaveProperty("hostId");
  });

  it("reports missing rooms and malformed links the same way", async () => {
    const { api } = setup(db);
    for (const id of ["nonsense", "3f0e6c1e-8d2c-4c0b-9d7e-3a3b6f1f0a11"]) {
      const res = await api.get(`/api/v1/rooms/${id}`);
      expect(res.status).toBe(404);
      expect(res.body.message).toMatch(/doesn't exist/);
    }
  });

  it("lets only the host delete a room, and ends its call", async () => {
    const { api, client, signUp, createRoom } = setup(db);
    const host = await signUp("host");
    const other = await signUp("other");
    const room = await createRoom(host.auth);
    expect((await api.delete(`/api/v1/rooms/${room.id}`).set("Authorization", other.auth)).status).toBe(403);
    expect(client.deleteRoom).not.toHaveBeenCalled();
    expect((await api.delete(`/api/v1/rooms/${room.id}`).set("Authorization", host.auth)).status).toBe(204);
    expect(client.deleteRoom).toHaveBeenCalledWith(room.id);
    expect((await api.get(`/api/v1/rooms/${room.id}`)).status).toBe(404);
  });
});

describe("deleting a room while the media server is down", () => {
  it("still ends the link", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const { api, client, signUp, createRoom } = setup(db);
    const host = await signUp("host");
    const room = await createRoom(host.auth);
    client.deleteRoom.mockRejectedValue(new Error("ECONNREFUSED"));
    expect((await api.delete(`/api/v1/rooms/${room.id}`).set("Authorization", host.auth)).status).toBe(204);
    expect((await api.get(`/api/v1/rooms/${room.id}`)).status).toBe(404);
    expect(log).toHaveBeenCalled();
    log.mockRestore();
  });
});

describe("locking a room", () => {
  it("keeps out everyone but the host until it is unlocked", async () => {
    const { api, signUp, createRoom } = setup(db);
    const host = await signUp("host");
    const member = await signUp("member");
    const room = await createRoom(host.auth);
    const path = `/api/v1/rooms/${room.id}`;
    const setLock = (auth: string, locked: unknown) => api.patch(path).set("Authorization", auth).send({ locked });

    expect((await setLock(member.auth, true)).status).toBe(403);
    expect((await setLock(host.auth, "yes")).status).toBe(400);
    expect((await setLock(host.auth, true)).body).toMatchObject({ id: room.id, locked: true });

    const guest = await api.post(`${path}/join`).send({ displayName: "Ravi" });
    expect(guest.status).toBe(403);
    expect(guest.body.message).toMatch(/locked this room/);
    expect((await api.post(`${path}/join`).set("Authorization", member.auth)).status).toBe(403);
    expect((await api.post(`${path}/join`).set("Authorization", host.auth)).body).toMatchObject({ role: "host", locked: true });

    await setLock(host.auth, false);
    expect((await api.post(`${path}/join`).send({ displayName: "Ravi" })).body.locked).toBe(false);
  });
});

describe("joining", () => {
  it("gives guests a seat under the name they typed", async () => {
    const { api, client, signUp, createRoom } = setup(db);
    const room = await createRoom((await signUp("asha")).auth);
    const res = await api.post(`/api/v1/rooms/${room.id}/join`).send({ displayName: " Ravi " });
    expect(res.body).toMatchObject({ url: "ws://media.test", role: "guest" });
    const claims = await readToken(res.body.token);
    expect(claims).toMatchObject({ name: "Ravi", metadata: '{"role":"guest"}' });
    expect(claims.sub).toMatch(/^guest-/);
    expect(claims.video).toMatchObject({ room: room.id, roomJoin: true });
    expect(claims.video).not.toHaveProperty("roomAdmin");
    expect(client.createRoom).toHaveBeenCalledWith(expect.objectContaining({ maxParticipants: 50 }));
  });

  it("asks guests for a name", async () => {
    const { api, signUp, createRoom } = setup(db);
    const room = await createRoom((await signUp("asha")).auth);
    const res = await api.post(`/api/v1/rooms/${room.id}/join`).send({});
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/Enter your name/);
  });

  it("recognises the host and other members, and allows rejoining", async () => {
    const { api, signUp, createRoom } = setup(db);
    const host = await signUp("host");
    const member = await signUp("member");
    const room = await createRoom(host.auth);
    const join = (auth: string) => api.post(`/api/v1/rooms/${room.id}/join`).set("Authorization", auth);
    expect((await join(host.auth)).body.role).toBe("host");
    const first = await join(member.auth);
    const again = await join(member.auth);
    expect([first.body.role, again.body.role]).toEqual(["member", "member"]);
    expect((await readToken(first.body.token)).sub).not.toBe((await readToken(again.body.token)).sub);
  });

  it("refuses accounts that were deactivated", async () => {
    const { api, signUp, createRoom } = setup(db);
    const host = await signUp("host");
    const room = await createRoom(host.auth);
    await db.getRepository(User).update(host.id, { isActive: false });
    const res = await api.post(`/api/v1/rooms/${room.id}/join`).set("Authorization", host.auth);
    expect(res.status).toBe(401);
  });

  it("says when the call is full", async () => {
    const { api, client, signUp, createRoom } = setup(db);
    const room = await createRoom((await signUp("asha")).auth);
    client.createRoom.mockResolvedValue({ numParticipants: 50 });
    const res = await api.post(`/api/v1/rooms/${room.id}/join`).send({ displayName: "Ravi" });
    expect(res.status).toBe(409);
    expect(res.body.message).toMatch(/full/);
  });

  it("says when the media server is down", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const { api, client, signUp, createRoom } = setup(db);
    const room = await createRoom((await signUp("asha")).auth);
    client.createRoom.mockRejectedValue(new Error("ECONNREFUSED"));
    const res = await api.post(`/api/v1/rooms/${room.id}/join`).send({ displayName: "Ravi" });
    expect(res.status).toBe(503);
    log.mockRestore();
  });
});

describe("removing someone from a call", () => {
  it("is for the host only", async () => {
    const { api, client, signUp, createRoom } = setup(db);
    const host = await signUp("host");
    const other = await signUp("other");
    const room = await createRoom(host.auth);
    const remove = (auth: string) =>
      api.delete(`/api/v1/rooms/${room.id}/participants/guest-1`).set("Authorization", auth);
    expect((await remove(other.auth)).status).toBe(403);
    expect((await remove(host.auth)).status).toBe(204);
    expect(client.removeParticipant).toHaveBeenCalledExactlyOnceWith(room.id, "guest-1");
  });
});
