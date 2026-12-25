import { ButtonLink, Logo } from "../ui/kit";

interface Props {
  title?: string;
  message?: string;
}

export function MissingPage({
  title = "This page doesn't exist",
  message = "The link may be mistyped or out of date.",
}: Props) {
  return (
    <main className="mx-auto flex min-h-dvh max-w-xl flex-col items-start justify-center gap-5 p-6">
      <Logo />
      <h1 className="text-4xl font-bold">{title}</h1>
      <p className="text-lg text-muted">{message}</p>
      <ButtonLink to="/">Go to the home page</ButtonLink>
    </main>
  );
}
