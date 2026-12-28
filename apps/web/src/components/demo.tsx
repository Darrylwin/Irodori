'use client';

import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
} from 'react';
import {
  botStep,
  initialGrid,
  isLocked,
  paint,
  progress,
  type Board,
} from '@/demo/board';
import type { Dictionary } from '@/i18n/dictionaries';

type Props = { board: Board; text: Dictionary['demo'] };

const botCellsPerSecond = 6;
const hatch =
  'repeating-linear-gradient(45deg, transparent 0 4px, rgb(31 27 22 / 0.55) 4px 6px)';
const buttonClass =
  'min-h-11 rounded-control border border-field-border px-4 font-semibold';

export function Demo({ board, text }: Props) {
  const [grid, setGrid] = useState(() => initialGrid(board));
  const [color, setColor] = useState(2);
  const [botOn, setBotOn] = useState(false);
  const [focused, setFocused] = useState(() =>
    board.target.findIndex((_, i) => !isLocked(board, i)),
  );
  const container = useRef<HTMLDivElement>(null);
  const { correct, total, complete } = progress(board, grid);
  const botRunning = botOn && !complete;
  const swatches = board.palette.filter(
    (entry) => entry.number !== board.background,
  );
  const rows = Array.from(
    { length: board.target.length / board.width },
    (_, row) => row,
  );

  useEffect(() => {
    if (!botRunning) return undefined;
    const timer = setInterval(
      () => setGrid((current) => botStep(board, current)),
      1000 / botCellsPerSecond,
    );
    return () => clearInterval(timer);
  }, [board, botRunning]);

  function paintCell(index: number) {
    setGrid((current) => paint(board, current, index, color));
  }

  function paintUnderPointer(event: PointerEvent) {
    if (event.buttons !== 1) return;
    const element = document
      .elementFromPoint(event.clientX, event.clientY)
      ?.closest<HTMLElement>('[data-index]');
    if (element) paintCell(Number(element.dataset.index));
  }

  function onKeyDown(event: KeyboardEvent) {
    const steps: Record<string, number> = {
      ArrowLeft: -1,
      ArrowRight: 1,
      ArrowUp: -board.width,
      ArrowDown: board.width,
    };
    const step = steps[event.key];
    if (step !== undefined) {
      event.preventDefault();
      const next = focused + step;
      if (next >= 0 && next < grid.length) {
        setFocused(next);
        container.current
          ?.querySelector<HTMLElement>(`[data-index="${next}"]`)
          ?.focus();
      }
      return;
    }
    const number = Number(event.key);
    if (number === 0 && event.key === '0') setColor(0);
    else if (swatches.some((entry) => entry.number === number)) {
      setColor(number);
    }
  }

  function toggleBot() {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setGrid([...board.target]);
    } else {
      setBotOn(!botRunning);
    }
  }

  function cellLabel(index: number): string {
    const value = grid[index] ?? 0;
    const target = board.target[index] ?? 0;
    const state =
      value === 0 ? text.empty : value === target ? text.right : text.wrong;
    return text.cell
      .replace('{row}', String(Math.floor(index / board.width) + 1))
      .replace('{column}', String((index % board.width) + 1))
      .replace('{number}', String(target))
      .replace('{state}', state);
  }

  return (
    <div className="w-full max-w-md rounded-sheet border border-border bg-surface p-3">
      <p id="demo-help" className="mb-3 text-sm text-muted">
        {text.help}
      </p>
      <div
        ref={container}
        role="grid"
        aria-label={text.title}
        aria-describedby="demo-help"
        className={`flex touch-none select-none flex-col ${complete ? '' : 'gap-px'}`}
        onKeyDown={onKeyDown}
        onPointerDown={(event) => {
          event.preventDefault();
          paintUnderPointer(event);
        }}
        onPointerMove={paintUnderPointer}
      >
        {rows.map((row) => (
          <div
            key={row}
            role="row"
            className={`grid ${complete ? '' : 'gap-px'}`}
            style={{
              gridTemplateColumns: `repeat(${board.width}, minmax(0, 1fr))`,
            }}
          >
            {Array.from({ length: board.width }, (_, column) => {
              const index = row * board.width + column;
              const value = grid[index] ?? 0;
              const target = board.target[index] ?? 0;
              const wrong = value !== 0 && value !== target;
              const fill = board.palette.find(
                (entry) => entry.number === value,
              );
              return (
                <div key={column} role="gridcell">
                  <button
                    type="button"
                    data-index={index}
                    tabIndex={index === focused ? 0 : -1}
                    aria-label={cellLabel(index)}
                    aria-disabled={isLocked(board, index)}
                    onFocus={() => setFocused(index)}
                    onClick={() => paintCell(index)}
                    className={`grid aspect-square w-full place-items-center text-xs font-bold ${fill ? 'text-[#1f1b16]' : 'bg-empty-cell text-ink'} ${wrong ? 'outline-2 -outline-offset-2 outline-dashed outline-[#1f1b16]' : ''}`}
                    style={{
                      backgroundColor: fill?.hex,
                      backgroundImage: wrong ? hatch : undefined,
                    }}
                  >
                    {value === target ? null : (
                      <span className={wrong ? 'rounded-sm bg-white px-1' : ''}>
                        {target}
                      </span>
                    )}
                  </button>
                </div>
              );
            })}
          </div>
        ))}
      </div>

      <div className="mt-3 flex flex-wrap gap-2">
        {swatches.map((entry) => (
          <button
            key={entry.number}
            type="button"
            aria-pressed={color === entry.number}
            onClick={() => setColor(entry.number)}
            className={`${buttonClass} flex items-center gap-2 aria-pressed:border-2 aria-pressed:border-ink aria-pressed:underline`}
          >
            <span
              className="grid size-6 place-items-center rounded-sm text-sm text-[#1f1b16]"
              style={{ backgroundColor: entry.hex }}
            >
              {entry.number}
            </span>
            {text.colors[entry.number]}
          </button>
        ))}
        <button
          type="button"
          aria-pressed={color === 0}
          onClick={() => setColor(0)}
          className={`${buttonClass} aria-pressed:border-2 aria-pressed:border-ink aria-pressed:underline`}
        >
          {text.eraser}
        </button>
      </div>

      <div className="mt-2 flex flex-wrap gap-2">
        {complete ? null : (
          <button type="button" onClick={toggleBot} className={buttonClass}>
            {botRunning ? text.stopBot : text.startBot}
          </button>
        )}
        <button
          type="button"
          onClick={() => {
            setBotOn(false);
            setGrid(initialGrid(board));
          }}
          className={buttonClass}
        >
          {text.reset}
        </button>
      </div>

      <p aria-live="polite" className="mt-3 font-semibold">
        {complete
          ? text.done
          : text.progress
              .replace('{correct}', String(correct))
              .replace('{total}', String(total))}
      </p>
    </div>
  );
}
