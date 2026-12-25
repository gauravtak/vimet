import argon2 from "argon2";
import { Router } from "express";
import { QueryFailedError, Raw, type DataSource } from "typeorm";
import { z } from "zod";
import { User } from "../db/entities/user.entity.js";
import { requireUser, signSession } from "./auth.js";
import { HttpError } from "./errors.js";

const email = z.string("Enter your email.").trim().toLowerCase().pipe(z.email("Enter a valid email."));

const registration = z.object({
  username: z
    .string("Enter a name.")
    .trim()
    .min(3, "Use at least 3 characters for your name.")
    .max(30, "Use 30 characters or fewer for your name."),
  email,
  password: z
    .string("Enter a password.")
    .min(8, "Use at least 8 characters for your password.")
    .max(200, "Use 200 characters or fewer for your password."),
});

const credentials = z.object({ email, password: z.string("Enter your password.").max(200) });

const publicUser = ({ id, username, email }: User) => ({ id, username, email });
const sameEmail = (value: string) => Raw((column) => `LOWER(${column}) = :value`, { value });

export function usersRouter(db: DataSource, secret: string): Router {
  const router = Router();
  const users = db.getRepository(User);
  // Checked when an email is unknown, so both kinds of failed login take equally long.
  const decoyHash = argon2.hash("no such account");

  router.post("/register", async (req, res) => {
    const { username, email, password } = registration.parse(req.body);
    if (await users.existsBy({ email: sameEmail(email) })) {
      throw new HttpError(409, "An account with this email already exists. Log in instead.");
    }
    const user = users.create({ username, email, password: await argon2.hash(password) });
    try {
      await users.save(user);
    } catch (error) {
      if (error instanceof QueryFailedError && error.driverError.code === "23505") {
        throw new HttpError(409, "That name is taken. Try another one.");
      }
      throw error;
    }
    res.status(201).json({ user: publicUser(user), accessToken: signSession(user.id, secret) });
  });

  router.post("/login", async (req, res) => {
    const { email, password } = credentials.parse(req.body);
    const user = await users.findOneBy({ email: sameEmail(email), isActive: true });
    const matches = await argon2.verify(user?.password ?? (await decoyHash), password);
    if (!user || !matches) throw new HttpError(401, "Email or password is incorrect.");
    res.json({ user: publicUser(user), accessToken: signSession(user.id, secret) });
  });

  router.get("/me", requireUser(secret), async (_req, res) => {
    const user = await users.findOneBy({ id: res.locals.userId, isActive: true });
    if (!user) throw new HttpError(401, "This account no longer exists.");
    res.json(publicUser(user));
  });

  return router;
}
