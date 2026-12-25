import { randomUUID } from "node:crypto";
import { Router, type RequestHandler } from "express";
import type { DataSource } from "typeorm";
import { z } from "zod";
import { Room } from "../db/entities/room.entity.js";
import { User } from "../db/entities/user.entity.js";
import type { MediaServer, Seat } from "../services/media.js";
import { allowGuests, requireUser } from "./auth.js";
import { HttpError } from "./errors.js";

const newRoom = z.object({
  name: z
    .string("Name your room.")
    .trim()
    .min(1, "Name your room.")
    .max(60, "Use 60 characters or fewer for the room name."),
});

const guest = z.object({
  displayName: z
    .string("Enter your name so people know who you are.")
    .trim()
    .min(1, "Enter your name so people know who you are.")
    .max(30, "Use 30 characters or fewer for your name."),
});

const lock = z.object({ locked: z.boolean("Say whether to lock the room.") });

const publicRoom = ({ id, name, locked, createdAt }: Room) => ({ id, name, locked, createdAt });

export function roomsRouter(
  db: DataSource,
  media: MediaServer,
  secret: string,
  joinLimit: RequestHandler,
): Router {
  const router = Router();
  const rooms = db.getRepository(Room);
  const users = db.getRepository(User);

  const findRoom = async (id: unknown): Promise<Room> => {
    const valid = z.uuid().safeParse(id);
    const room = valid.success ? await rooms.findOneBy({ id: valid.data }) : null;
    if (!room) throw new HttpError(404, "This room doesn't exist. Check the link and try again.");
    return room;
  };

  const findOwnRoom = async (id: unknown, userId: number): Promise<Room> => {
    const room = await findRoom(id);
    if (room.hostId !== userId) throw new HttpError(403, "Only the host can do that.");
    return room;
  };

  router.get("/", requireUser(secret), async (_req, res) => {
    const own = await rooms.find({
      where: { hostId: res.locals.userId },
      order: { createdAt: "DESC" },
    });
    res.json(own.map(publicRoom));
  });

  router.post("/", requireUser(secret), async (req, res) => {
    const { name } = newRoom.parse(req.body);
    const room = await rooms.save(rooms.create({ name, hostId: res.locals.userId }));
    res.status(201).json(publicRoom(room));
  });

  router.get("/:id", async (req, res) => {
    const room = await findRoom(req.params.id);
    // The media address lets the browser open its connection before the person clicks join.
    res.json({ ...publicRoom(room), mediaUrl: media.url });
  });

  router.delete("/:id", requireUser(secret), async (req, res) => {
    const room = await findOwnRoom(req.params.id, res.locals.userId);
    // Deleted first, so nobody can join while the call is being closed.
    await rooms.delete(room.id);
    try {
      await media.closeRoom(room.id);
    } catch (error) {
      // The link is already dead. A call that can't be reached closes once everyone leaves.
      console.error(error);
    }
    res.status(204).end();
  });

  router.patch("/:id", requireUser(secret), async (req, res) => {
    const room = await findOwnRoom(req.params.id, res.locals.userId);
    const { locked } = lock.parse(req.body);
    await rooms.update(room.id, { locked });
    res.json(publicRoom({ ...room, locked }));
  });

  router.post("/:id/join", joinLimit, allowGuests(secret), async (req, res) => {
    const room = await findRoom(req.params.id);
    const userId: number | null = res.locals.userId;

    let person: Pick<Seat, "identity" | "name" | "role">;
    if (userId === null) {
      const { displayName } = guest.parse(req.body);
      person = { identity: `guest-${randomUUID()}`, name: displayName, role: "guest" };
    } else {
      const user = await users.findOneBy({ id: userId, isActive: true });
      if (!user) throw new HttpError(401, "This account no longer exists.");
      person = {
        // The suffix lets one person join from two devices.
        identity: `user-${user.id}-${randomUUID()}`,
        name: user.username,
        role: room.hostId === user.id ? "host" : "member",
      };
    }

    if (room.locked && person.role !== "host") {
      throw new HttpError(403, "The host has locked this room, so nobody new can join.");
    }

    let hasSpace: boolean;
    try {
      hasSpace = await media.hasSpace(room.id);
    } catch (error) {
      console.error(error);
      throw new HttpError(503, "Calls are unavailable right now. Try again in a minute.");
    }
    if (!hasSpace) throw new HttpError(409, "This call is full.");

    res.json({
      url: media.url,
      token: await media.createToken({ roomId: room.id, ...person }),
      role: person.role,
      locked: room.locked,
    });
  });

  router.delete("/:id/participants/:identity", requireUser(secret), async (req, res) => {
    const room = await findOwnRoom(req.params.id, res.locals.userId);
    await media.removeParticipant(room.id, String(req.params.identity));
    res.status(204).end();
  });

  return router;
}
