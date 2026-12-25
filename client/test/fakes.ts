import {
  ConnectionQuality,
  ConnectionState,
  DisconnectReason,
  ParticipantEvent,
  RoomEvent,
  Track,
  type LocalAudioTrack,
  type LocalVideoTrack,
  type Participant,
  type Room,
} from "livekit-client";
import { EventEmitter } from "events";
import { vi } from "vitest";
import type { RoomDetails } from "../src/lib/api";

export const details: RoomDetails = {
  id: "3f0e6c1e-8d2c-4c0b-9d7e-3a3b6f1f0a11",
  name: "Monday catch-up",
  locked: false,
  createdAt: "2026-12-25T00:00:00Z",
  mediaUrl: "ws://media.test",
};

export const user = { id: 1, username: "Asha", email: "asha@example.com" };
export const session = { user, accessToken: "token" };

export class FakeTrack extends EventEmitter {
  processor: unknown;
  attach = vi.fn();
  detach = vi.fn();
  stop = vi.fn();
  getDeviceId = vi.fn().mockResolvedValue("one");
  getProcessor = () => this.processor;
  setProcessor = vi.fn(async (processor: unknown) => {
    this.processor = processor;
    this.emit("trackProcessorUpdate");
  });
  stopProcessor = vi.fn(async () => {
    this.processor = undefined;
    this.emit("trackProcessorUpdate");
  });
}
export const videoTrack = () => new FakeTrack() as FakeTrack & LocalVideoTrack;
export const audioTrack = () => new FakeTrack() as FakeTrack & LocalAudioTrack;

interface FakePublication {
  trackSid: string;
  isMuted: boolean;
  track?: FakeTrack;
}

export class FakeParticipant extends EventEmitter {
  publications = new Map<Track.Source, FakePublication>();
  isSpeaking = false;
  lastSpokeAt?: Date;
  metadata?: string;
  connectionQuality = ConnectionQuality.Excellent;
  identity: string;
  name: string;
  isLocal: boolean;

  constructor(identity: string, name: string, isLocal = false) {
    super();
    this.setMaxListeners(100);
    this.identity = identity;
    this.name = name;
    this.isLocal = isLocal;
  }

  private isOn(source: Track.Source) {
    const publication = this.publications.get(source);
    return Boolean(publication && !publication.isMuted);
  }
  get isMicrophoneEnabled() {
    return this.isOn(Track.Source.Microphone);
  }
  get isCameraEnabled() {
    return this.isOn(Track.Source.Camera);
  }
  get isScreenShareEnabled() {
    return this.isOn(Track.Source.ScreenShare);
  }
  get audioTrackPublications() {
    return new Map(
      [...this.publications]
        .filter(([source]) => source === Track.Source.Microphone || source === Track.Source.ScreenShareAudio)
        .map(([, publication]) => [publication.trackSid, publication]),
    );
  }
  getTrackPublication = (source: Track.Source) => this.publications.get(source);

  set(source: Track.Source, on: boolean, track = new FakeTrack()) {
    if (on) this.publications.set(source, { trackSid: `${this.identity}-${source}`, isMuted: false, track });
    else this.publications.delete(source);
    this.emit(ParticipantEvent.TrackMuted);
    return track;
  }

  setMicrophoneEnabled = vi.fn(async (on: boolean) => void this.set(Track.Source.Microphone, on));
  setCameraEnabled = vi.fn(async (on: boolean) => void this.set(Track.Source.Camera, on));
  setScreenShareEnabled = vi.fn(async (on: boolean) => void this.set(Track.Source.ScreenShare, on));
  publishTrack = vi.fn().mockResolvedValue(undefined);
  publishData = vi.fn().mockResolvedValue(undefined);

  asParticipant = () => this as unknown as Participant;
}

export class FakeRoom extends EventEmitter {
  localParticipant = new FakeParticipant("me", "Asha", true);
  remoteParticipants = new Map<string, FakeParticipant>();
  activeSpeakers: FakeParticipant[] = [];
  state = ConnectionState.Connected;
  canPlaybackAudio = true;
  startAudio = vi.fn();
  switchActiveDevice = vi.fn().mockResolvedValue(true);
  prepareConnection = vi.fn().mockResolvedValue(undefined);
  connect = vi.fn().mockResolvedValue(undefined);
  disconnect = vi.fn(async () => this.end(DisconnectReason.CLIENT_INITIATED));

  constructor() {
    super();
    this.setMaxListeners(100);
  }

  end(reason?: DisconnectReason) {
    this.emit(RoomEvent.Disconnected, reason);
  }
  join(identity: string, name: string) {
    const person = new FakeParticipant(identity, name);
    this.remoteParticipants.set(identity, person);
    this.emit(RoomEvent.ParticipantConnected, person);
    return person;
  }
  leave(person: FakeParticipant) {
    this.remoteParticipants.delete(person.identity);
    this.emit(RoomEvent.ParticipantDisconnected, person);
  }
  speak(...people: FakeParticipant[]) {
    this.activeSpeakers = people;
    this.emit(RoomEvent.ActiveSpeakersChanged, people);
  }
  receive(text: string, sender?: FakeParticipant, topic = "chat") {
    this.emit(RoomEvent.DataReceived, new TextEncoder().encode(text), sender, undefined, topic);
  }
  asRoom = () => this as unknown as Room;
}

export const namedError = (name: string) => Object.assign(new Error(name), { name });
