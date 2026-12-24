import { AccessToken, RoomServiceClient } from "livekit-server-sdk";
import type { Env } from "../config/env.js";

export interface Seat {
  roomId: string;
  identity: string;
  name: string;
  role: "host" | "member" | "guest";
}

export type RoomClient = Pick<
  RoomServiceClient,
  "createRoom" | "deleteRoom" | "removeParticipant"
>;

type MediaEnv = Pick<
  Env,
  "LIVEKIT_URL" | "LIVEKIT_API_URL" | "LIVEKIT_API_KEY" | "LIVEKIT_API_SECRET" | "MAX_PARTICIPANTS"
>;

const isNotFound = (error: unknown) => (error as { code?: string }).code === "not_found";

/** Everything Vimet asks of the media server that carries the calls. */
export class MediaServer {
  readonly url: string;

  constructor(
    private readonly env: MediaEnv,
    private readonly client: RoomClient = new RoomServiceClient(
      (env.LIVEKIT_API_URL ?? env.LIVEKIT_URL).replace(/^ws/, "http"),
      env.LIVEKIT_API_KEY,
      env.LIVEKIT_API_SECRET,
    ),
  ) {
    this.url = env.LIVEKIT_URL;
  }

  /** Opens the room if needed and reports whether there is space in it. */
  async hasSpace(roomId: string): Promise<boolean> {
    const room = await this.client.createRoom({
      name: roomId,
      maxParticipants: this.env.MAX_PARTICIPANTS,
      emptyTimeout: 300,
    });
    return room.numParticipants < this.env.MAX_PARTICIPANTS;
  }

  createToken({ roomId, identity, name, role }: Seat): Promise<string> {
    const token = new AccessToken(this.env.LIVEKIT_API_KEY, this.env.LIVEKIT_API_SECRET, {
      identity,
      name,
      metadata: JSON.stringify({ role }),
      ttl: "10m",
    });
    token.addGrant({
      room: roomId,
      roomJoin: true,
      canPublish: true,
      canSubscribe: true,
      canPublishData: true,
    });
    return token.toJwt();
  }

  async removeParticipant(roomId: string, identity: string): Promise<void> {
    await this.ignoreMissing(this.client.removeParticipant(roomId, identity));
  }

  async closeRoom(roomId: string): Promise<void> {
    await this.ignoreMissing(this.client.deleteRoom(roomId));
  }

  /** The person or call may already be gone, which is the outcome we wanted. */
  private async ignoreMissing(work: Promise<void>): Promise<void> {
    try {
      await work;
    } catch (error) {
      if (!isNotFound(error)) throw error;
    }
  }
}
