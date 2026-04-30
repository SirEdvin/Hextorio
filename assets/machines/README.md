# Machine Asset Pipeline

Machine art starts in `assets/machines/machine-briefs.json` as compact design briefs.

Run:

```sh
npm run assets:machines
```

The script writes reviewable assets to `public/assets/machines/`:

- `svg/*.svg`: one standalone SVG texture per machine
- `machine-assets.json`: manifest for later game integration
- `review-sheet.svg`: contact sheet for quick visual checks
- `review.html`: browser review page served by Vite

This is intentionally SVG-first. PNG/atlas export can be added once the silhouettes are approved.
