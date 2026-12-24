import type { ErrorRequestHandler } from "express";
import { ZodError } from "zod";

export class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export const errorHandler: ErrorRequestHandler = (error, _req, res, next) => {
  if (res.headersSent) return next(error);
  if (error instanceof ZodError) {
    return void res.status(400).json({ message: error.issues[0].message });
  }
  if (error instanceof HttpError) {
    return void res.status(error.status).json({ message: error.message });
  }
  // Errors raised by Express itself, such as malformed JSON.
  if (typeof error?.status === "number" && error.status < 500) {
    return void res.status(error.status).json({ message: "The request could not be read." });
  }
  console.error(error);
  res.status(500).json({ message: "Something went wrong on the server. Try again." });
};
