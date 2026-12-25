import type { Participant } from "livekit-client";
import { Lock, LockOpen, MicOff, UserX } from "lucide-react";
import { Button, CopyLink } from "../ui/kit";
import { nameOf, roleOf, useParticipant } from "./people";
import { ToggleButton } from "./ToggleButton";

const roleNames = { host: "Host", member: "", guest: "Guest" };

interface Props {
  roomId: string;
  people: Participant[];
  locked: boolean;
  /** These two are present only for the host. */
  onRemove?: (participant: Participant) => void;
  onLock?: (locked: boolean) => void;
}

function Person({ participant, onRemove }: { participant: Participant } & Pick<Props, "onRemove">) {
  useParticipant(participant);
  const name = nameOf(participant);
  return (
    <li className="flex min-h-12 items-center gap-2">
      <span className="min-w-0 truncate font-medium">{participant.isLocal ? `${name} (you)` : name}</span>
      <span className="text-sm text-muted">{roleNames[roleOf(participant)]}</span>
      <span className="ml-auto flex items-center gap-2">
        {!participant.isMicrophoneEnabled && <MicOff aria-label="Microphone off" className="size-5 text-alert" />}
        {onRemove && !participant.isLocal && (
          <ToggleButton label={`Remove ${name}`} icon={UserX} onClick={() => onRemove(participant)} />
        )}
      </span>
    </li>
  );
}

export function PeopleList({ roomId, people, locked, onRemove, onLock }: Props) {
  return (
    <>
      <CopyLink roomId={roomId} look="primary" />
      {onLock && (
        <Button look="quiet" onClick={() => onLock(!locked)}>
          {locked ? <LockOpen className="size-5" aria-hidden /> : <Lock className="size-5" aria-hidden />}
          {locked ? "Unlock room" : "Lock room"}
        </Button>
      )}
      {onLock && locked && <p className="text-muted">Nobody new can join, even with the link.</p>}
      <ul className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto">
        {people.map((participant) => (
          <Person key={participant.identity} participant={participant} onRemove={onRemove} />
        ))}
      </ul>
    </>
  );
}
