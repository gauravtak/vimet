import { useState, type FormEvent } from "react";
import { Link, Navigate, useSearchParams } from "react-router";
import { api, messageOf } from "../lib/api";
import { safePath } from "../lib/links";
import { setSession, useSession } from "../lib/session";
import { Button, Field, Logo, Problem } from "../ui/kit";

const words = {
  login: { title: "Log in", busy: "Logging in…", switchTo: "/signup", ask: "New to Vimet?", offer: "Create an account" },
  signup: { title: "Create your account", busy: "Creating your account…", switchTo: "/login", ask: "Already have an account?", offer: "Log in" },
};

export function AccountPage({ mode }: { mode: keyof typeof words }) {
  const [params] = useSearchParams();
  const session = useSession();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const { title, busy: busyLabel, switchTo, ask, offer } = words[mode];

  if (session) return <Navigate to={safePath(params.get("next"))} replace />;

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const read = (name: string) => String(form.get(name));
    const credentials = { email: read("email"), password: read("password") };
    setBusy(true);
    setProblem("");
    try {
      setSession(
        mode === "login"
          ? await api.login(credentials)
          : await api.register({ username: read("username"), ...credentials }),
      );
    } catch (error) {
      setProblem(messageOf(error));
      setBusy(false);
    }
  };

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-8 p-6">
      <Logo />
      <h1 className="text-4xl font-bold">{title}</h1>
      <form onSubmit={submit} className="flex flex-col gap-5">
        {mode === "signup" && (
          <Field
            label="Your name"
            name="username"
            autoComplete="nickname"
            hint="People in your calls will see this."
            minLength={3}
            maxLength={30}
            required
          />
        )}
        <Field label="Email" name="email" type="email" autoComplete="email" required />
        <Field
          label="Password"
          name="password"
          type="password"
          autoComplete={mode === "login" ? "current-password" : "new-password"}
          hint={mode === "signup" ? "At least 8 characters." : undefined}
          minLength={mode === "signup" ? 8 : undefined}
          required
        />
        <Problem>{problem}</Problem>
        <Button type="submit" disabled={busy}>
          {busy ? busyLabel : title}
        </Button>
      </form>
      <p className="text-muted">
        {ask}{" "}
        <Link to={{ pathname: switchTo, search: params.toString() }} className="font-semibold text-lilac underline underline-offset-4">
          {offer}
        </Link>
      </p>
    </main>
  );
}
