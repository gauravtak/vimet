import { ParticipantEvent, Track, type Participant } from "livekit-client";
import { useEvents } from "../lib/hooks";
import type { Role } from "../lib/api";

const changes = [
  ParticipantEvent.TrackMuted,
  ParticipantEvent.TrackUnmuted,
  ParticipantEvent.TrackPublished,
  ParticipantEvent.TrackUnpublished,
  ParticipantEvent.TrackSubscribed,
  ParticipantEvent.TrackUnsubscribed,
  ParticipantEvent.LocalTrackPublished,
  ParticipantEvent.LocalTrackUnpublished,
  ParticipantEvent.IsSpeakingChanged,
  ParticipantEvent.ConnectionQualityChanged,
];

/** Follows one person, so a change to them re-renders only their own tile. */
export const useParticipant = (participant: Participant) => useEvents(participant, changes);

export function roleOf(participant: Participant): Role {
  try {
    return JSON.parse(participant.metadata!).role;
  } catch {
    return "guest";
  }
}

export const nameOf = (participant: Participant) => participant.name || "Guest";

export const liveTrack = (participant: Participant, source: Track.Source) => {
  const publication = participant.getTrackPublication(source);
  return publication && !publication.isMuted ? publication.track : undefined;
};
