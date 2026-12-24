import { X } from "lucide-react";
import type { ReactNode } from "react";
import { ToggleButton } from "./ToggleButton";

export function Panel({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  return (
    <aside
      aria-label={title}
      onKeyDown={(event) => event.key === "Escape" && onClose()}
      className="fixed inset-0 z-10 flex flex-col gap-4 bg-stage p-4 sm:static sm:w-80 sm:shrink-0 sm:rounded-2xl sm:border sm:border-line"
    >
      <header className="flex items-center justify-between">
        <h2 className="text-2xl font-semibold">{title}</h2>
        <ToggleButton label={`Close ${title.toLowerCase()}`} icon={X} onClick={onClose} />
      </header>
      {children}
    </aside>
  );
}
