import type { Participant, Track } from "livekit-client";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useState } from "react";
import { bestGrid, pageSizeFor, seat, tilePositions } from "../lib/grid";
import { useSize } from "../lib/hooks";
import { nameOf } from "./people";
import { Tile } from "./Tile";
import { ToggleButton } from "./ToggleButton";
import { VideoView } from "./VideoView";

export interface SharedScreen {
  owner: Participant;
  track: Track;
}

interface Props {
  people: Participant[];
  speakers: Participant[];
  screen: SharedScreen | null;
}

const same = (a: string[], b: string[]) => a.length === b.length && a.every((id, index) => id === b[index]);

function Gallery({ people, speakers }: Omit<Props, "screen">) {
  const [ref, { width, height }] = useSize();
  const [order, setOrder] = useState<string[]>([]);
  const [page, setPage] = useState(0);
  const pageSize = pageSizeFor(width);

  const byId = new Map(people.map((person) => [person.identity, person]));
  const next = seat(
    order,
    [...byId.keys()],
    speakers.map((person) => person.identity),
    (id) => byId.get(id)?.lastSpokeAt?.getTime() ?? 0,
    pageSize,
  );
  if (!same(next, order)) setOrder(next);

  const lastPage = Math.ceil(people.length / pageSize) - 1;
  const shownPage = Math.min(page, lastPage);
  const shown = next.slice(shownPage * pageSize, (shownPage + 1) * pageSize);
  const grid = bestGrid(shown.length, width, height);
  const positions = tilePositions(shown.length, grid, width, height);

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-2">
      <div ref={ref} className="relative min-h-0 flex-1">
        {width > 0 &&
          shown.map((id, index) => (
            <div
              key={id}
              className="absolute top-0 left-0 transition-[transform,width,height] duration-200 ease-out"
              style={{
                width: grid.width,
                height: grid.height,
                transform: `translate(${positions[index].x}px, ${positions[index].y}px)`,
              }}
            >
              <Tile participant={byId.get(id)!} />
            </div>
          ))}
      </div>
      {lastPage > 0 && (
        <nav aria-label="Pages of people" className="flex items-center justify-center gap-3">
          <ToggleButton label="Previous people" icon={ChevronLeft} disabled={shownPage === 0} onClick={() => setPage(shownPage - 1)} />
          <p className="tabular-nums">
            {shownPage + 1} of {lastPage + 1}
          </p>
          <ToggleButton label="More people" icon={ChevronRight} disabled={shownPage === lastPage} onClick={() => setPage(shownPage + 1)} />
        </nav>
      )}
    </div>
  );
}

export function Stage({ people, speakers, screen }: Props) {
  if (!screen) return <Gallery people={people} speakers={speakers} />;
  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-2.5 lg:flex-row">
      <figure className="relative grid min-h-0 flex-[3] place-items-center overflow-hidden rounded-2xl bg-raised">
        {screen.owner.isLocal ? (
          // Showing your own screen back to you would repeat it endlessly.
          <p className="p-6 text-center font-display text-2xl font-semibold">Everyone can see your screen</p>
        ) : (
          <>
            <div className="absolute inset-0">
              <VideoView track={screen.track} whole />
            </div>
            <figcaption className="absolute top-2 left-2 rounded-lg bg-stage/85 px-2 py-1 text-sm font-medium">
              {nameOf(screen.owner)} is sharing
            </figcaption>
          </>
        )}
      </figure>
      <div className="flex min-h-0 flex-1 lg:max-w-72">
        <Gallery people={people} speakers={speakers} />
      </div>
    </div>
  );
}
