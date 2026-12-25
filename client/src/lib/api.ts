import { getSession, setSession, type Session } from "./session";

export interface Room {
  id: string;
  name: string;
  /** While locked, only the host can join. */
  locked: boolean;
  createdAt: string;
}

export interface RoomDetails extends Room {
  /** Where the call itself is hosted, so the browser can connect early. */
  mediaUrl: string;
}

export type Role = "host" | "member" | "guest";

export interface Seat {
  url: string;
  token: string;
  role: Role;
  locked: boolean;
}

export class ApiError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

const BASE_URL = import.meta.env.VITE_API_BASE_URL || "http://localhost:4000/api/v1";

async function request<T>(method: string, path: string, body?: object): Promise<T> {
  const session = getSession();
  let response: Response;
  try {
    response = await fetch(BASE_URL + path, {
      method,
      headers: {
        ...(body && { "Content-Type": "application/json" }),
        ...(session && { Authorization: `Bearer ${session.accessToken}` }),
      },
      body: body && JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, "Vimet can't be reached. Check your connection and try again.");
  }
  if (response.status === 204) return undefined as T;

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    if (response.status === 401 && session) setSession(null);
    throw new ApiError(response.status, data.message ?? "Something went wrong. Try again.");
  }
  return data;
}

export const api = {
  register: (details: { username: string; email: string; password: string }) =>
    request<Session>("POST", "/users/register", details),
  login: (details: { email: string; password: string }) =>
    request<Session>("POST", "/users/login", details),
  listRooms: () => request<Room[]>("GET", "/rooms"),
  createRoom: (name: string) => request<Room>("POST", "/rooms", { name }),
  getRoom: (id: string) => request<RoomDetails>("GET", `/rooms/${encodeURIComponent(id)}`),
  deleteRoom: (id: string) => request<void>("DELETE", `/rooms/${id}`),
  setLocked: (id: string, locked: boolean) => request<Room>("PATCH", `/rooms/${id}`, { locked }),
  joinRoom: (id: string, displayName: string) =>
    request<Seat>("POST", `/rooms/${id}/join`, { displayName }),
  removeParticipant: (id: string, identity: string) =>
    request<void>("DELETE", `/rooms/${id}/participants/${encodeURIComponent(identity)}`),
};

/** The message to show for anything that was thrown. */
export const messageOf = (error: unknown) =>
  error instanceof ApiError ? error.message : "Something went wrong. Try again.";
