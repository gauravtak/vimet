import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router";
import { findRoomId, roomPath } from "../lib/links";
import { useSession } from "../lib/session";
import { Button, ButtonLink, Field, Logo, Problem } from "../ui/kit";
import { CrowdDemo } from "../ui/CrowdDemo";

const abilities = [
  ["Open the link and you're in", "Guests type a name and join. They don't need an account or an app."],
  ["Show your screen", "Your screen takes the stage and everyone's faces stay beside it."],
  ["Hide the mess behind you", "Blur your background before you join, or halfway through."],
  ["Type when you can't talk", "Everyone in the call can chat. Messages are gone when it ends."],
];

export function HomePage() {
  const navigate = useNavigate();
  const session = useSession();
  const [problem, setProblem] = useState("");

  const join = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const id = findRoomId(String(new FormData(event.currentTarget).get("link")));
    if (id) navigate(roomPath(id));
    else setProblem("That doesn't look like a Vimet link. Paste the whole link you were sent.");
  };

  return (
    <div className="mx-auto max-w-7xl px-5 pb-20 sm:px-8">
      <header className="flex h-20 items-center justify-between">
        <Logo />
        <ButtonLink look="quiet" to={session ? "/rooms" : "/login"}>
          {session ? "Your rooms" : "Log in"}
        </ButtonLink>
      </header>

      <main>
        <div className="grid items-center gap-10 pt-6 lg:grid-cols-[5fr_6fr] lg:gap-16 lg:pt-10">
          <div className="flex flex-col gap-8">
            <h1 className="text-5xl leading-[1.02] font-bold sm:text-6xl">
              Room for two, or for the whole team
            </h1>
            <p className="max-w-md text-lg text-muted">
              Video calls that open from a link, right in the browser, for up to 50 people.
            </p>
            <div className="flex">
              <ButtonLink to={session ? "/rooms" : "/signup"}>Create a room</ButtonLink>
            </div>
            <form onSubmit={join} className="flex max-w-md flex-col gap-3" noValidate>
              <div className="flex items-end gap-2">
                <div className="min-w-0 flex-1">
                  <Field label="Got a link?" name="link" placeholder="Paste it here" autoComplete="off" />
                </div>
                <Button type="submit" look="quiet">
                  Join
                </Button>
              </div>
              <Problem>{problem}</Problem>
            </form>
          </div>
          <CrowdDemo />
        </div>

        <dl className="mt-20 grid gap-x-16 gap-y-10 sm:grid-cols-2 lg:mt-28">
          {abilities.map(([title, detail]) => (
            <div key={title}>
              <dt className="font-display text-2xl font-semibold tracking-tight">{title}</dt>
              <dd className="mt-2 max-w-md text-muted">{detail}</dd>
            </div>
          ))}
        </dl>
      </main>
    </div>
  );
}
