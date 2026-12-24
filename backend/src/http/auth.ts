import type { Request, RequestHandler } from "express";
import jwt from "jsonwebtoken";
import { HttpError } from "./errors.js";

const SESSION_LENGTH = "12h";

export function signSession(userId: number, secret: string): string {
  return jwt.sign({ id: userId }, secret, { expiresIn: SESSION_LENGTH });
}

function readSession(req: Request, secret: string): number | null {
  const header = req.headers.authorization;
  if (!header) return null;
  try {
    const payload = jwt.verify(header.replace(/^Bearer /, ""), secret, { algorithms: ["HS256"] });
    return (payload as { id: number }).id;
  } catch {
    throw new HttpError(401, "Your session has expired. Log in again.");
  }
}

/** Reads the session if there is one. Guests pass through with no user. */
export const allowGuests =
  (secret: string): RequestHandler =>
  (req, res, next) => {
    res.locals.userId = readSession(req, secret);
    next();
  };

export const requireUser =
  (secret: string): RequestHandler =>
  (req, res, next) => {
    res.locals.userId = readSession(req, secret);
    if (res.locals.userId === null) throw new HttpError(401, "Log in to continue.");
    next();
  };
