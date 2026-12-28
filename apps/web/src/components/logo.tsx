// Same drawing as the application logo (irodori_logo.dart): an "i" in a grid.
const glyph = ['..o..', '.....', '.rr..', '..r..', '.rrr.'];
const gap = 0.12;
const radius = 0.18;
const side = glyph.length + (glyph.length - 1) * gap;

const fills: Record<string, string> = {
  o: 'fill-ochre',
  r: 'fill-accent',
  '.': 'fill-empty-cell',
};

export function Logo({ className }: { className?: string }) {
  return (
    <svg
      viewBox={`0 0 ${side} ${side}`}
      className={className}
      aria-hidden="true"
      focusable="false"
    >
      {glyph.flatMap((line, row) =>
        Array.from(line, (key, column) => (
          <rect
            key={`${row}-${column}`}
            x={column * (1 + gap)}
            y={row * (1 + gap)}
            width={1}
            height={1}
            rx={radius}
            className={fills[key]}
          />
        )),
      )}
    </svg>
  );
}
