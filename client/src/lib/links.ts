const ROOM_ID = /[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}/i;

/** Finds the room in whatever was pasted: a full link, or only the code. */
export const findRoomId = (text: string): string | null => text.match(ROOM_ID)?.[0] ?? null;

export const roomPath = (id: string) => `/room/${id}`;
export const roomLink = (id: string) => window.location.origin + roomPath(id);

/** Only paths inside Vimet are followed after logging in. */
export const safePath = (next: string | null) => (next && /^\/(?![/\\])/.test(next) ? next : "/rooms");
