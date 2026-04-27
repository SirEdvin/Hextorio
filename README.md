# Hextorio

Hextorio is now a buildable Phaser 3 + TypeScript project for a hex tile factory automation game inspired by GregTech and AE2.

## Why Phaser 3

Phaser 3 is the better fit for the current design because the game is a 2D hex-grid simulation with camera panning, selection, placement, machine state, and canvas-rendered sprites. Three.js would be useful for a true 3D world, but it would add complexity without helping the core factory gameplay yet.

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
- `src/main.ts` boots Phaser.
- `src/game/data.ts` contains terrain, deposits, machines, hatches, and initial map state.
- `src/game/scenes/GameScene.ts` owns rendering, camera controls, selection, and placement.
- `src/game/systems/factory.ts` runs the first simulation loop.
- `src/game/rendering/worldRenderer.ts` draws hexes, deposits, machine plinths, rigs, and hatch rings.
- `src/ui/hud.ts` renders the HTML HUD overlay.
- `Hextorio.html`, `art.jsx`, `stage.jsx`, `rails.jsx`, `styles.css`, and `MACHINE_GUIDELINES.md` remain as design-source references.

## Current Prototype

- Hex axial map with terrain and deposits.
- Painterly machine rendering based on the original plinth and tier guidelines.
- Build placement flow.
- Selection inspector with hatch slots and machine metadata.
- Simple factory tick loop with power, inventory, and recipes.
- Mesh-style network machines with channel capacity in the HUD.
