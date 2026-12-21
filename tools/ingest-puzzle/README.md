# ingest-puzzle

Builds an Irodori puzzle file (`apps/api/content/puzzles/<slug>.json`) from an image. Design decisions: ADR 026.

## Use

Run it from the repository root. A relative image path is resolved from `tools/ingest-puzzle`, so give an absolute path.

    just tools-install
    just ingest-puzzle C:/images/renard.png --slug renard-roux --title "Renard roux" --author "Jane Doe" --license CC0-1.0 --source-url https://example.org/renard --width 48 --height 48 --colors 12

Options: `--description`, `--tags a,b`, `--version`, `--kernel lanczos3|nearest` (use `nearest` for pixel art),
`--mask-transparent` (transparent pixels become cells that cannot be painted), `--license-url`, `--attribution`
(required for CC-BY-4.0), `--out`, `--force` (replace an existing file), `--help`.

The report lists the colors, the regions and the share of isolated cells. Above 1 %, try fewer colors, a simpler
image or the `nearest` kernel. Then check the file with `just api-test` and load it with `just api-db-seed`.

Only illustrations with flat colors work well. Avoid photos, faces and gradients. Every image needs a verified
license, recorded in `apps/api/content/puzzles/LICENSES.md`.
