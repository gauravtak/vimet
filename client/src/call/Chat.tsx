import { useEffect, useRef, type FormEvent } from "react";
import { Button } from "../ui/kit";
import { MAX_LENGTH, type Message } from "./useChat";

interface Props {
  messages: Message[];
  onSend: (text: string) => Promise<void>;
  onProblem: (text: string) => void;
}

export function Chat({ messages, onSend, onProblem }: Props) {
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    end.current!.scrollIntoView({ block: "end" });
  }, [messages.length]);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const text = String(new FormData(form).get("message")).trim();
    if (!text) return;
    try {
      await onSend(text);
      form.reset();
    } catch {
      onProblem("Your message wasn't sent. Try again.");
    }
  };

  return (
    <>
      <div role="log" aria-label="Messages" className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto">
        {messages.length === 0 && <p className="text-muted">Everyone in the call sees what you write. Messages disappear when it ends.</p>}
        {messages.map(({ id, from, own, text }) => (
          <div key={id} className={`max-w-[85%] rounded-xl px-3 py-2 ${own ? "self-end bg-violet-deep" : "self-start bg-raised"}`}>
            {!own && <p className="text-sm font-semibold text-lilac">{from}</p>}
            <p className="break-words whitespace-pre-wrap">{text}</p>
          </div>
        ))}
        <div ref={end} />
      </div>
      <form onSubmit={submit} className="flex gap-2">
        <input
          name="message"
          aria-label="Message"
          placeholder="Write a message"
          autoComplete="off"
          autoFocus
          maxLength={MAX_LENGTH}
          className="min-h-12 min-w-0 flex-1 rounded-xl border border-line bg-raised px-4 text-base placeholder:text-muted"
        />
        <Button type="submit">Send</Button>
      </form>
    </>
  );
}
