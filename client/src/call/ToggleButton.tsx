import type { LucideIcon } from "lucide-react";

interface Props {
  label: string;
  icon: LucideIcon;
  onClick: () => void;
  /** Draws attention to something that is off, such as a muted microphone. */
  off?: boolean;
  pressed?: boolean;
  badge?: number;
  disabled?: boolean;
}

export function ToggleButton({ label, icon: Icon, onClick, off, pressed, badge = 0, disabled }: Props) {
  const colour = off ? "bg-alert text-stage" : pressed ? "bg-lilac text-stage" : "bg-raised text-mist hover:bg-lifted";
  return (
    <button
      type="button"
      aria-label={badge > 0 ? `${label} (${badge} new)` : label}
      aria-pressed={pressed}
      title={label}
      onClick={onClick}
      disabled={disabled}
      className={`relative grid size-12 shrink-0 place-items-center rounded-2xl transition-colors disabled:opacity-60 ${colour}`}
    >
      <Icon className="size-5.5" aria-hidden />
      {badge > 0 && (
        <span className="absolute -top-1 -right-1 grid h-5 min-w-5 place-items-center rounded-full bg-voice px-1 text-xs font-bold text-stage">
          {badge > 9 ? "9+" : badge}
        </span>
      )}
    </button>
  );
}
