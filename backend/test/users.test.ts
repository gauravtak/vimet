import jwt from "jsonwebtoken";
import type { DataSource } from "typeorm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { User } from "../src/db/entities/user.entity.js";
import { openDatabase, settings, setup } from "./helpers.js";

let db: DataSource;
beforeAll(async () => void (db = await openDatabase()));
afterAll(() => db.destroy());
beforeEach(() => db.query(`TRUNCATE "users", "rooms" RESTART IDENTITY`));

const person = { username: "Asha", email: "asha@example.com", password: "correct horse" };

describe("register", () => {
  it("creates the account and starts a session", async () => {
    const { api } = setup(db);
    const res = await api.post("/api/v1/users/register").send({ ...person, email: " Asha@Example.com " });
    expect(res.status).toBe(201);
    expect(res.body.user).toEqual({ id: 1, username: "Asha", email: "asha@example.com" });

    const me = await api.get("/api/v1/users/me").set("Authorization", `Bearer ${res.body.accessToken}`);
    expect(me.body).toEqual(res.body.user);
  });

  it("never stores the password itself", async () => {
    await setup(db).api.post("/api/v1/users/register").send(person);
    const user = await db.getRepository(User).findOneByOrFail({ id: 1 });
    expect(user.password).toMatch(/^\$argon2id\$/);
  });

  it("explains a duplicate email, whatever its capitalisation", async () => {
    const { api } = setup(db);
    await db.getRepository(User).save({ ...person, email: "ASHA@example.com", password: "x" });
    const res = await api.post("/api/v1/users/register").send({ ...person, username: "Other" });
    expect(res.status).toBe(409);
    expect(res.body.message).toMatch(/email already exists/);
  });

  it("explains a duplicate name", async () => {
    const { api } = setup(db);
    await api.post("/api/v1/users/register").send(person);
    const res = await api.post("/api/v1/users/register").send({ ...person, email: "b@example.com" });
    expect(res.status).toBe(409);
    expect(res.body.message).toMatch(/name is taken/);
  });

  it.each([
    [{ ...person, username: "ab" }, /at least 3/],
    [{ ...person, email: "nope" }, /valid email/],
    [{ ...person, password: "short" }, /at least 8/],
  ])("rejects bad input", async (body, message) => {
    const res = await setup(db).api.post("/api/v1/users/register").send(body);
    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(message);
  });

  it("hides unexpected failures", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const save = vi.spyOn(db.getRepository(User), "save").mockRejectedValueOnce(new Error("disk full"));
    const res = await setup(db).api.post("/api/v1/users/register").send(person);
    expect(save).toHaveBeenCalled();
    expect(res.status).toBe(500);
    expect(res.text).not.toContain("disk full");
    log.mockRestore();
  });
});

describe("login", () => {
  it("accepts the right password", async () => {
    const { api, signUp } = setup(db);
    await signUp("asha");
    const res = await api
      .post("/api/v1/users/login")
      .send({ email: "ASHA@example.com", password: "correct horse" });
    expect(res.status).toBe(200);
    expect(res.body.user.username).toBe("asha");
    expect(res.body.accessToken).toBeTruthy();
  });

  it("gives the same answer for a wrong password and an unknown email", async () => {
    const { api, signUp } = setup(db);
    await signUp("asha");
    const wrong = await api.post("/api/v1/users/login").send({ email: "asha@example.com", password: "nope" });
    const unknown = await api.post("/api/v1/users/login").send({ email: "who@example.com", password: "nope" });
    expect([wrong.status, unknown.status]).toEqual([401, 401]);
    expect(wrong.body).toEqual(unknown.body);
  });

  it("limits repeated attempts", async () => {
    const { api } = setup(db, { AUTH_RATE_LIMIT: "1" });
    const attempt = () => api.post("/api/v1/users/login").send({ email: "a@example.com", password: "x" });
    expect((await attempt()).status).toBe(401);
    const blocked = await attempt();
    expect(blocked.status).toBe(429);
    expect(blocked.body.message).toMatch(/Too many attempts/);
  });
});

describe("session", () => {
  it("returns the person who is logged in, not just the first account", async () => {
    const { api, signUp } = setup(db);
    await signUp("first");
    const second = await signUp("second");
    const res = await api.get("/api/v1/users/me").set("Authorization", second.auth);
    expect(res.body.username).toBe("second");
  });

  it("asks visitors to log in", async () => {
    const res = await setup(db).api.get("/api/v1/users/me");
    expect(res.status).toBe(401);
  });

  it("rejects expired and forged sessions", async () => {
    const { api } = setup(db);
    const expired = jwt.sign({ id: 1 }, settings.JWT_SECRET, { expiresIn: -1 });
    const forged = jwt.sign({ id: 1 }, "someone-elses-secret");
    for (const token of [expired, forged]) {
      const res = await api.get("/api/v1/users/me").set("Authorization", `Bearer ${token}`);
      expect(res.status).toBe(401);
    }
  });

  it("ends when the account is deactivated", async () => {
    const { api, signUp } = setup(db);
    const user = await signUp("asha");
    await db.getRepository(User).update(user.id, { isActive: false });
    const res = await api.get("/api/v1/users/me").set("Authorization", user.auth);
    expect(res.status).toBe(401);
  });
});
