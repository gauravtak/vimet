import { RoomEvent, type Participant, type Room } from "livekit-client";
import { useCallback, useEffect, useState } from "react";
import { nameOf } from "./people";

export interface Message {
  id: number;
  from: string;
  own: boolean;
  text: string;
}

const TOPIC = "chat";
export const MAX_LENGTH = 1000;
const encoder = new TextEncoder();
const decoder = new TextDecoder();

/** Messages travel over the call's own connection and are never stored. */
export function useChat(room: Room) {
  const [messages, setMessages] = useState<Message[]>([]);
  const add = useCallback(
    (from: string, own: boolean, text: string) =>
      setMessages((current) => [...current, { id: current.length, from, own, text }]),
    [],
  );

  useEffect(() => {
    const receive = (data: Uint8Array, sender?: Participant, _kind?: unknown, topic?: string) => {
      if (topic === TOPIC && sender) add(nameOf(sender), false, decoder.decode(data).slice(0, MAX_LENGTH));
    };
    room.on(RoomEvent.DataReceived, receive);
    return () => void room.off(RoomEvent.DataReceived, receive);
  }, [room, add]);

  const send = async (text: string) => {
    await room.localParticipant.publishData(encoder.encode(text), { reliable: true, topic: TOPIC });
    add("You", true, text);
  };
  return { messages, send };
}
