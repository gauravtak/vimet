import { useId, useState } from "react";
import { bestGrid, tilePositions } from "../lib/grid";

const WIDTH = 640;
const HEIGHT = 440;
const GAP = 10;
const purples = ["#7446f2", "#9b7bff", "#5a37ad", "#b79cf5", "#6a4bc0", "#8a5fd6", "#4b2f8c"];

/** The real call layout, with drawn people instead of video. */
export function CrowdDemo() {
  const id = useId();
  const [people, setPeople] = useState(5);
  const grid = bestGrid(people, WIDTH, HEIGHT, GAP);
  const positions = tilePositions(people, grid, WIDTH, HEIGHT, GAP);

  const corner = grid.height / 11;

  return (
    <div className="flex flex-col gap-5">
      <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} className="w-full" role="img" aria-label={`A call with ${people} people`}>
        {positions.map(({ x, y }, index) => (
          <g key={index} className="transition-transform duration-300 ease-out" style={{ transform: `translate(${x}px, ${y}px)` }}>
            <clipPath id={`${id}-${index}`}>
              <rect width={grid.width} height={grid.height} rx={corner} />
            </clipPath>
            <g clipPath={`url(#${id}-${index})`}>
              <rect width={grid.width} height={grid.height} fill={purples[index % purples.length]} />
              <g transform={`translate(${grid.width / 2} ${grid.height}) scale(${grid.height / 90})`} fill="#1f1039">
                <circle cy="-50" r="16" />
                <ellipse cy="-2" rx="30" ry="26" />
              </g>
              {index === 1 && (
                <rect width={grid.width} height={grid.height} rx={corner} fill="none" stroke="#ffd66b" strokeWidth={corner} />
              )}
            </g>
          </g>
        ))}
      </svg>
      <div className="flex items-center gap-4">
        <label htmlFor={id} className="shrink-0 font-medium tabular-nums">
          {people} people
        </label>
        <input
          id={id}
          type="range"
          min={2}
          max={50}
          value={people}
          onChange={(event) => setPeople(Number(event.target.value))}
          className="h-11 w-full"
        />
      </div>
    </div>
  );
}
