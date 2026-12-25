import { useEffect, useState, type FormEvent } from "react";
import { Navigate } from "react-router";
import { api, messageOf, type Room } from "../lib/api";
import { roomPath } from "../lib/links";
import { setSession, useSession } from "../lib/session";
import { Button, ButtonLink, CopyLink, Field, Logo, Problem } from "../ui/kit";

function RoomRow({ room, onDelete }: { room: Room; onDelete: (room: Room) => Promise<void> }) {
  const [asking, setAsking] = useState(false);
  return (
    <li className="flex flex-col gap-4 border-t border-line py-5 sm:flex-row sm:items-center sm:justify-between">
      <h2 className="min-w-0 text-2xl font-semibold break-words">
        {room.name}
        {room.locked && <span className="ml-3 font-sans text-base font-normal text-muted">Locked</span>}
      </h2>
      {asking ? (
        <div className="flex flex-wrap items-center gap-2">
          <p className="mr-2">Delete this room? Its link will stop working.</p>
          <Button look="danger" onClick={() => onDelete(room)}>
            Delete room
          </Button>
          <Button look="quiet" autoFocus onClick={() => setAsking(false)}>
            Keep it
          </Button>
        </div>
      ) : (
        <div className="flex shrink-0 flex-wrap gap-2">
          <ButtonLink to={roomPath(room.id)}>Join</ButtonLink>
          <CopyLink roomId={room.id} />
          <Button look="quiet" aria-label={`Delete ${room.name}`} onClick={() => setAsking(true)}>
            Delete
          </Button>
        </div>
      )}
    </li>
  );
}

export function RoomsPage() {
  const session = useSession();
  const [rooms, setRooms] = useState<Room[] | null>(null);
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);
  const userId = session?.user.id;

  useEffect(() => {
    if (!userId) return;
    api.listRooms().then(setRooms, (error) => setProblem(messageOf(error)));
  }, [userId]);

  if (!session) return <Navigate to="/login?next=/rooms" replace />;

  const create = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    setBusy(true);
    setProblem("");
    try {
      const room = await api.createRoom(String(new FormData(form).get("name")));
      setRooms((current) => [room, ...(current ?? [])]);
      form.reset();
    } catch (error) {
      setProblem(messageOf(error));
    }
    setBusy(false);
  };

  const remove = async (room: Room) => {
    try {
      await api.deleteRoom(room.id);
      setRooms((current) => current!.filter(({ id }) => id !== room.id));
    } catch (error) {
      setProblem(messageOf(error));
    }
  };

  return (
    <div className="mx-auto max-w-4xl px-5 pb-20 sm:px-8">
      <header className="flex h-20 items-center justify-between">
        <Logo />
        <Button look="quiet" onClick={() => setSession(null)}>
          Log out
        </Button>
      </header>
      <main className="flex flex-col gap-10 pt-8">
        <h1 className="text-4xl font-bold sm:text-5xl">Your rooms</h1>
        <form onSubmit={create} className="flex max-w-xl flex-col gap-3">
          <div className="flex items-end gap-2">
            <div className="min-w-0 flex-1">
              <Field label="New room" name="name" placeholder="Monday catch-up" maxLength={60} autoComplete="off" required />
            </div>
            <Button type="submit" disabled={busy}>
              {busy ? "Creating…" : "Create room"}
            </Button>
          </div>
          <Problem>{problem}</Problem>
        </form>
        {rooms?.length === 0 && (
          <p className="max-w-md text-lg text-muted">
            Name your first room above, then send its link to the people you want to talk to.
          </p>
        )}
        <ul>
          {rooms?.map((room) => (
            <RoomRow key={room.id} room={room} onDelete={remove} />
          ))}
        </ul>
      </main>
    </div>
  );
}
