# Hextorio

Hextorio is now a buildable Three.js + TypeScript project for a hex tile factory automation game inspired by GregTech and AE2.

## Why Three.js

The current implementation uses Three.js to keep the original cozy hex-factory design while moving it into a real isometric 3D scene. Hex tiles are low-poly prisms, machines are composed from reusable 3D primitives, and the camera uses an orthographic isometric view to preserve the board-game readability from the design files.

## Quick Start

```bash
npm install
npm run dev
```

Build and type-check:

```bash
npm run build
```

## Controls

- Drag the map to pan.
- Scroll to zoom.
- Click a tile or machine to inspect it.
- Pick a machine in the Build panel, then click an empty tile to place it.

## Project Layout

- `index.html` is the Vite app entry.
- `src/main.ts` boots the Three.js runtime.
- `src/game/data.ts` contains terrain, deposits, machines, hatches, and initial map state.
- `src/game/three/ThreeGame.ts` owns rendering, camera controls, selection, placement, lighting, and raycasting.
- `src/game/systems/factory.ts` runs the first simulation loop.
- `src/ui/hud.ts` renders the HTML HUD overlay.
- `Hextorio.html`, `art.jsx`, `stage.jsx`, `rails.jsx`, `styles.css`, and `MACHINE_GUIDELINES.md` remain as design-source references.

## Current Prototype

- Hex axial map with terrain and deposits.
- Painterly machine rendering based on the original plinth and tier guidelines.
- Build placement flow.
- Selection inspector with hatch slots and machine metadata.
- Simple factory tick loop with power, inventory, and recipes.
- Mesh-style network machines with channel capacity in the HUD.
