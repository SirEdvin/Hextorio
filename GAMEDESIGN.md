# Hextorio Game Design

This file is the project memory for game design decisions. Update it whenever a mechanic, progression rule, UX decision, or design constraint changes.

## Current Direction

Hextorio is a hex tile factory automation game inspired by GregTech and AE2. It should combine deep machine processing, voltage/tier constraints, spatial hatch layout, and networked logistics with a readable cozy isometric presentation.

The active engine direction is Phaser 3. The game is fundamentally 2D/isometric with painterly machine silhouettes, hex hit areas, UI-heavy rails, pointer selection, drag/zoom camera controls, and simulation state. Three.js was tested, but Phaser 3 better matches the prototype and production needs.

## Design Pillars

- Spatial factory planning on a hex grid.
- Machines are configurable through hatches placed on their six edges.
- GregTech-like depth comes from tiers, voltage, recipes, byproducts, and throughput.
- AE2-like depth comes from a mesh network for storage, indexing, channels, patterns, and later autocrafting.
- The world should remain readable at a glance. Machine silhouette and tile color matter more than visual density.
- UI should be information-rich but compact, using topbar, left build rail, right inspector, and bottom statusbar.

## Visual Direction

- Cozy painterly isometric 2D, based on the existing design prototype.
- Hex tiles are flat-top hexes projected with an isometric vertical squash.
- Machines sit on a shared warm plinth with colored trim and a tier collar.
- Processing, extraction, fluid, network, logistics, and power machines should be visually distinct.
- Network machines use violet trim instead of cyan.
- Power machines use warm red-orange trim.
- Machine rigs should be simple silhouettes: bowl, gear, arm, tank, drill, orb, rack, crate, turbine.
- Do not make machines look like generic 3D blocks unless the entire art direction changes.

## Existing Machine Model

- Each machine occupies one hex tile.
- Every machine has 6 edges: N, NE, SE, S, SW, NW.
- Every edge currently has 3 hatch slots, for 18 slots total.
- Hatch types include item input, item output, fluid input, fluid output, mesh link, mesh pattern, energy input, energy output, parallel, upgrade, and empty.
- The effective machine tier is derived from installed `energy_in` hatches.
- The shared machine base has tier notches and an LED color based on tier.
- Higher tier should eventually affect power limits, speed, recipe access, and overclock behavior.

## Machine Families

- Extraction: drill, excavator, pump.
- Processing: smelter, macerator, assembler, centrifuge, reactor, bender, rolling mill, ore washer.
- Fluid: pump, ore washer, reactor, centrifuge.
- Network: mesh controller, storage controller, capacity expander.
- Logistics: quantum crate and future conveyors/pipes/storage parts.
- Power: steam turbine and future generators.

## Current Prototype Loop

- The player can inspect tiles, deposits, and machines.
- The player can select a machine from the build rail and place it on an empty hex.
- The simulation ticks every second in the current prototype.
- Power is stored globally for now.
- Turbines generate power from steam or water placeholders.
- Machines consume power and simple inventory inputs to produce outputs.
- Parallel hatches increase cycles per tick in the current simplified model.
- Storage and network machines currently affect HUD stats more than actual routing.

## Resource And Recipe Direction

- Surface deposits exist for ores and crystals.
- Current deposits include iron, copper, gold, nickel, tin, zinc, aluminum, salt, quartz, diamond, and apatite.
- Early chains should likely include ore to dust to ingot to plate to circuit.
- Ore washing should improve yield or purity rather than just be another conversion step.
- Fluids should matter early, especially water and steam.
- Byproducts should matter, but not before the player understands basic automation.

## Network Direction

- Mesh is the AE2-inspired logistics layer.
- Mesh controller is the brain of the network.
- Storage controller indexes and routes storage requests.
- Capacity expander adds channels or storage capacity.
- Mesh link hatches connect machines to the network.
- Mesh pattern hatches should later allow autocrafting requests into machines.
- Channel capacity should create planning pressure, but it should not be the first obstacle for new players.

## UI Direction

- Topbar shows brand, tabs, view/engine label, power, heat, mesh, and current build mode.
- Left rail shows build options and inventory.
- Right rail shows selection details, hatches, recipe data, and adjacency notes.
- Bottom statusbar shows selected tile, running state, tick, and short contextual help.
- Future modal/config UI should edit 18 hatch slots spatially and clearly show edge direction.

## Current Technical State

- Active app is Vite + TypeScript + Phaser 3.
- `src/game/data.ts` contains terrain, deposits, machines, hatches, map, placements, and slot defaults.
- `src/game/scenes/GameScene.ts` owns camera controls, selection, placement, and Phaser scene lifecycle.
- `src/game/rendering/worldRenderer.ts` draws the current 2D/isometric world.
- `src/game/systems/factory.ts` runs the simplified factory simulation.
- `src/ui/hud.ts` renders the HTML HUD overlay.
- Original design source files remain in the repository for visual reference.

## Open Questions

- What is the main player goal: launch a product, build a stable mesh, complete research, automate a mega recipe, or survive escalating constraints?
- Should the game have a player character, or is it purely god-view factory planning?
- Should terrain constrain placement, or can every non-water tile support any machine?
- Should deposits be finite, infinite with richness, or infinite but depleting in quality?
- Should logistics start with physical belts/pipes before mesh, or should mesh appear early?
- How strict should GregTech-style voltage be: soft efficiency penalty, hard explosion/failure, or recipe gating only?
- Should hatches be installed per machine manually, crafted as items, or abstracted as configuration unlocks?
- Should edge direction matter for item/fluid transfer immediately, or after an introductory stage?
- Should recipes be deterministic fixed chains, configurable per machine, or selected through patterns?
- Should heat be a real system, a power efficiency modifier, or only a UI/resource theme?
- Should the map be handcrafted, procedural, or a mix with handcrafted tutorial worlds?
- What should be the first 10 minutes of gameplay?
- What is the desired complexity ceiling compared to GregTech and AE2?
- Should there be enemies, pollution, maintenance, or other external pressure?
- What save/load format should be used once placement and inventory persistence matter?

## Next Design Work

- Define the first playable objective.
- Define the first resource chain and machine unlock order.
- Decide whether physical logistics or mesh logistics comes first.
- Decide how strict voltage and tier rules should be.
- Turn the hatch model into concrete transfer rules.
