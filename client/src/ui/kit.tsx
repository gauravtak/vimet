import { useId, useState, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode } from "react";
import { Link } from "react-router";
import { roomLink } from "../lib/links";

const looks = {
  primary: "bg-violet text-white hover:bg-violet-deep",
  quiet: "bg-raised text-mist hover:bg-lifted",
  danger: "bg-leave text-white hover:bg-leave-deep",
};

const buttonShape =
  "inline-flex min-h-12 items-center justify-center gap-2 rounded-xl px-5 font-semibold transition-colors disabled:cursor-default disabled:opacity-60";

type Look = { look?: keyof typeof looks };

export function Button({ look = "primary", className = "", ...props }: ButtonHTMLAttributes<HTMLButtonElement> & Look) {
  return <button type="button" className={`${buttonShape} ${looks[look]} ${className}`} {...props} />;
}

export function ButtonLink({ look = "primary", to, children }: Look & { to: string; children: ReactNode }) {
  return (
    <Link to={to} className={`${buttonShape} ${looks[look]}`}>
      {children}
    </Link>
  );
}

interface FieldProps extends InputHTMLAttributes<HTMLInputElement> {
  label: string;
  hint?: string;
}

export function Field({ label, hint, ...props }: FieldProps) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="font-medium">
        {label}
      </label>
      <input
        id={id}
        aria-describedby={hint && `${id}-hint`}
        className="min-h-12 w-full rounded-xl border border-line bg-raised px-4 text-base text-mist placeholder:text-muted"
        {...props}
      />
      {hint && (
        <p id={`${id}-hint`} className="text-sm text-muted">
          {hint}
        </p>
      )}
    </div>
  );
}

export function Problem({ children }: { children: ReactNode }) {
  if (!children) return null;
  return (
    <p role="alert" className="font-medium text-alert">
      {children}
    </p>
  );
}

export function Logo() {
  return (
    <Link to="/" className="inline-flex items-center gap-2 rounded-lg font-display text-2xl font-bold tracking-tight">
      <img src="/icon.svg" alt="" className="size-8" />
      vimet
    </Link>
  );
}

export function CopyLink({ roomId, look = "quiet" }: { roomId: string } & Look) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(roomLink(roomId));
      setState("copied");
    } catch {
      setState("failed");
    }
  };
  if (state === "failed") {
    return (
      <input
        readOnly
        aria-label="Room link"
        value={roomLink(roomId)}
        onFocus={(event) => event.target.select()}
        className="min-h-12 min-w-0 rounded-xl border border-line bg-raised px-4"
      />
    );
  }
  return (
    <Button look={look} onClick={copy}>
      <span aria-live="polite">{state === "copied" ? "Link copied" : "Copy link"}</span>
    </Button>
  );
}
