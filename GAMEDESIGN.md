# Hextorio Game Design

This file is the project memory for game design decisions. Update it whenever a mechanic, progression rule, UX decision, or design constraint changes.

## Current Direction

Hextorio is a hex tile factory automation game inspired by GregTech and AE2. It should combine deep machine processing, voltage/tier constraints, spatial hatch layout, and networked logistics with a readable cozy isometric presentation.

The active engine direction is Phaser 3. The game is fundamentally 2D/isometric with painterly machine silhouettes, hex hit areas, UI-heavy rails, pointer selection, drag/zoom camera controls, and simulation state. Three.js was tested, but Phaser 3 better matches the prototype and production needs.

## 0.1.0 Scope

- 0.1.0 should be an open sandbox rather than a hard-win campaign build.
- Low-Level Circuit remains the first guided automation milestone, but completing it should not end the sandbox.
- The 0.1.0 production loop should be fully automated once the player has built and connected the needed machines; manual crafting is for bootstrap, not final recurring production.
- Storage for crafting/building should be controller-backed rather than a permanent global free workshop cache.
- Every visible/buildable machine in 0.1.0 should have useful recipes or a clear functional role.
- Logistics should be readable and forgiving: clear errors, safe refunds/removals, visible endpoints, and no hidden resource loss.
- 0.1.0 requires save/load persistence, tutorial hints, complete machine recipe pools, a balance pass, QoL polish, and basic audio/visual feedback.
- Architecture cleanup takes priority before large gameplay expansion: recipe selection, simulation IO, data validation, persistence, and UI state should be separated enough to test directly.

## Design Pillars

- Spatial factory planning on a hex grid.
- Machines are configurable through hatches placed on their six edges.
- GregTech-like depth comes from tiers, voltage, recipes, byproducts, and throughput.
- AE2-like depth comes from a mesh network for storage, indexing, channels, patterns, and later autocrafting.
- Physical item and fluid pipes remain important because early mesh networks are intentionally limited.
- The world should remain readable at a glance. Machine silhouette and tile color matter more than visual density.
- UI should be information-rich but compact, using topbar, left build rail, right inspector, and bottom statusbar.

## First Guided Milestone

- The first guided milestone is to automate low-level circuits.
- The milestone is complete when the player has a running machine/logistics setup that produces a Low-Level Circuit or its required automated intermediates without repeating manual material conversions.
- The first objective should teach manual gathering, manual crafting, basic machine crafting, power generation, water/fluid handling, item pipes, fluid pipes, and simple machine-to-machine flow.
- The first objective should not require full mesh autocrafting.
- The first low-level circuit recipe uses 3 bronze plates, polished quartz, and rubber.
- Bronze is a tin-copper alloy.
- Rubber is made from oil collected from an oil deposit.
- The basic miner recipe uses 5 iron plates, 3 copper rods, and quartz.
- Rubber production chain: pump extracts oil, basic distilling machine extracts raw rubber from oil, centrifuge processes raw rubber into rubber, and solidifier turns rubber into rubber sheets.

## Early Game Loop

- The player starts with a single storage network controller.
- The starting storage network controller can be placed anywhere by the player.
- The player can manually mine raw ore and crystal from selected deposits through an inspector button.
- Clicking a deposit selects it; it should not immediately mine or consume an action.
- Manual mining is intentionally slow: one inspector-button press yields one ore or crystal.
- Manual mining is the bootstrap phase, not the long-term resource solution.
- A separate manual crafting page lets the player convert raw ore into ingots, ingots into plates, and plates into first machines/components.
- Manual crafting is queue-based and takes time.
- Manual crafting supports chain crafting: if the player has enough source materials for a recipe, clicking the target recipe queues prerequisite manual crafts first.
- Manual crafting reserves every queued job input immediately, including future intermediate inputs in chain crafts, so reserved inventory cannot be double-spent by crafting, building placement, or machines.
- Manual crafting jobs can be cancelled; cancelling a job also cancels later dependent jobs in that queue and refunds/release-reserves their inputs.
- Manual crafting recipes should sort currently craftable or chain-craftable recipes above unavailable recipes.
- Manual crafting page should support scrolling large recipe sets plus filtering by recipe name/ingredient text and recipe category.
- All basic material recipes are tier 0 recipes and can be crafted manually, just slowly.
- Tier 0 recipes are the same recipes used by machines; machines only perform them faster and automate them.
- Recipes above tier 0 require a machine of that tier or higher.
- Manual crafting outputs directly into the active storage controller/network.
- The player has no separate personal inventory outside storage controller networks.
- The player can have multiple storage networks and can switch between/explore them effortlessly.
- The player can take machines and items from any known storage network for placement/crafting.
- The build rail only shows placeable buildings that currently exist in storage.
- Buildings are placed by dragging stored building cards from the build rail onto an empty world hex.
- Miners can only be placed on solid ore or crystal deposits. Pumps can only be placed on water tiles or oil deposits.
- Placed buildings can be returned to storage when the active storage network has room for the building item and installed hatches are empty.
- The first crafted machines should include miner, pump, smelter, bending machine, and steam turbine.
- The first miner requires power immediately.
- The early power challenge is to build pump plus steam turbine support before the miner can run.
- A manual generator should exist as an early bridge; the player can click it to generate power for a limited amount of time.
- Each manual generator click produces 1A LV: 32 EU/t for 10 seconds.
- Manual generator crank time buffers up to 60 seconds and additional clicks past that cap do nothing.
- Prototype energy math treats one displayed second as 40 EU ticks, so a 32 EU/t generator produces 1280 EU per simulation second.
- Remaining plates should be enough to craft initial item pipes and fluid pipes.
- The player connects the machines with item/fluid pipes and uses the turbine for early power.
- The player manually retrieves the first objective output from the bending machine UI.

## Visual Direction

- Cozy painterly isometric 2D, based on the existing design prototype.
- Hex tiles are flat-top hexes projected with an isometric vertical squash.
- Machines sit on a shared warm plinth with family-colored trim; avoid visible MK or tier labels on machines.
- Processing, extraction, fluid, network, logistics, and power machines should be visually distinct.
- Network machines use violet trim instead of cyan.
- Power machines use warm red-orange trim.
- Machine rigs should be simple silhouettes: bowl, gear, arm, tank, drill, orb, rack, crate, turbine.
- Storage and recipe UI should use material-colored icons for material items rather than relying on text abbreviations.
- Do not make machines look like generic 3D blocks unless the entire art direction changes.

## Existing Machine Model

- Each machine occupies one hex tile.
- Every machine has 6 edges: N, NE, SE, S, SW, NW.
- Buildings do not have player-installed hatches by default.
- No machine starts with player-installed hatches except special built-in-hatch buildings such as the mesh controller, storage container, storage tank, and battery buffer.
- Player-installable hatches are crafted items with explicit storage and throughput rates.
- Player-installable hatches are installed by dragging hatch items from the left hatch inventory section onto hatch sockets in the selected machine inspector or the selected machine's world hatch wheel.
- Player-installed hatches can be rearranged by dragging them between machine inspector sockets; filters and stored contents move with the hatch.
- Player-installed hatches can be removed from the selected machine inspector when their local buffer is empty; removed hatches return to workshop storage.
- Returning a machine also returns its empty installed hatches to workshop storage.
- Some special buildings have predefined built-in hatches that cannot be changed by the player.
- Built-in hatches are part of the building definition, not inventory items, and are not refunded separately when the building is returned.
- The first and easiest hatch tier is bronze.
- Machines generally do not own item, fluid, or EU storage directly; installed hatches own local machine buffers.
- Bronze item hatches buffer 100 items, and all buffered items must be a single item type.
- Bronze fluid hatches buffer 8000 mB, and all buffered fluid must be a single fluid type.
- LV energy input/output hatches buffer 38400 EU and transfer 32 EU/t.
- Item and fluid hatches can be filtered by the player. Output insertion only succeeds when the output matches the hatch filter, or when the hatch has no filter.
- Machines fill matching hatches in deterministic edge order: N, NE, SE, S, SW, NW, then by slot index on that edge.
- Hatch types include item input, item output, fluid input, fluid output, mesh link, mesh pattern, energy input, energy output, parallel, and upgrade.
- Storage Containers have four fixed item ports: two item inputs and two item outputs. They store items internally and accept at most five distinct stored item types.
- Storage Tanks have four fixed fluid ports: two fluid inputs and two fluid outputs. They store fluids internally and accept at most five distinct stored fluid types.
- Battery Buffers have four fixed energy ports: two energy inputs and two energy outputs. They store EU internally.
- Fixed hatches on Storage Containers, Storage Tanks, and Battery Buffers are connection ports, not buffer storage; their internal machine buffer is the source of truth.
- Machine definitions should not expose MK-style tier labels; recipe access, power limits, and throughput should come from machine behavior and installed hatch/tooling constraints.

## Machine Families

- Extraction: drill, excavator, pump.
- Processing: smelter, macerator, assembler, centrifuge, reactor, bender, rolling mill, ore washer.
- Fluid: pump, ore washer, reactor, centrifuge.
- Network: mesh controller, storage controller, capacity expander.
- Logistics: storage container and future conveyors/pipes/storage parts.
- Power: steam turbine, battery buffer, and future generators.

## Current Prototype Loop

- The player can inspect tiles, deposits, and machines.
- The player drags stored buildings from the build rail and drops them on empty hexes.
- Deposits are selected first, then manually mined from the inspector.
- The simulation ticks every second for all placed machines in the current prototype, independent of camera/render distance.
- The current test scope starts with two manual generators, rotary drill/basic miner, pump, steam turbine, storage container, storage tank, battery buffer, smelter, bending machine, starter hatches, 64 LV energy cables, 64 tin item pipes, and 64 copper fluid pipes so power/logistics overlays can be tested quickly.
- Inventory access is controller-backed: before placing the starter Mesh Controller, only that controller is accessible for deployment; manual crafting, mining into storage, building from storage, hatch installation, connector use, and refunds require an active placed controller.
- Active controller storage has finite item-stack slots: each Mesh Controller provides 32 slots, each Storage Controller provides 64 slots, and each Capacity Expander provides 16 slots. Existing stacks can grow, but creating a new stored item type requires a free slot; output collection and manual crafting must wait rather than overflow or lose items.
- Save/load uses a versioned browser localStorage save that persists placements, slot layouts, direct cable/pipe links, selected tile, camera, QoL settings, simulation inventory/reservations, manual craft queue, and machine runtime buffers.
- The game opens on a main menu instead of starting the world immediately. The menu lets the player enter an engineer name stored in browser localStorage, start a new game, or load an existing save.
- New-game setup lets the player choose a world seed and whether to include the development test loadout. Normal starts use only the Mesh Controller; the test loadout keeps the prototype machines, hatches, cables, and pipes for fast sandbox testing.
- The main menu includes a Development submenu for visual exploration. It currently compares three animated building style studies: Hearthstone Atelier, Porcelain Circuitry, and Folded Brass Diorama.
- Development style studies should preserve machine-specific rig silhouettes instead of palette-swapping one generic body, so the showcase remains comparable to in-game machine readability.
- The in-game Quests page guides the first loop in order: place the controller, manually mine, craft a plate, place and run a miner, connect item logistics, make rubber, and craft the first Low-Level Circuit. Completing each active quest grants item rewards into controller storage.
- The old QoL page is now Game Settings and only exposes player-facing toggles, not candidate/internal roadmap notes.
- Core content data is validated in tests: material names/ids, build item mappings, hatch item mappings, slot layouts, manual recipes, machine recipes, deposit outputs, positive recipe amounts, and recipe-type ownership should stay internally consistent.
- Power is stored in installed energy hatches, not in the air or in machine bodies; there is no global electricity buffer.
- LV energy input/output hatches store 38400 EU and move 32 EU/t.
- LV energy cables create direct virtual links between energy hatches; energy grids are built from hatch endpoint graph nodes and battery-buffer ports, not from occupied world tiles or whole machine keys.
- Energy transfer across direct links is round-robin chunked per output hatch, using that output hatch's start-of-pass EU budget, so one connected input cannot monopolize a shared output port and freshly received EU does not immediately relay through another output in the same pass.
- Energy, item logistics, and fluid logistics connections are created through separate world overlay modes rather than inspector install buttons.
- In an overlay mode, the player selects a cable or matching pipe from the left panel, then drags from one visible hatch endpoint to a compatible hatch endpoint.
- Repeating an already-covered direct hatch link in the matching overlay removes that cable or pipe link and returns the item to workshop storage.
- Returning a machine removes any direct cable or pipe links attached to it and returns those connector items to workshop storage.
- Overlay hotkeys are 1 for Build, 2 for Energy, 3 for Item Logistics, and 4 for Fluid Logistics.
- Energy overlays show energy hatches, item logistics overlays show item hatches, and fluid logistics overlays show fluid hatches.
- The Logistics tab summarizes connector inventory, direct cable/pipe links, linked endpoint counts, and then splits detailed Energy, Item, and Fluid network views into scrollable sub-tabs.
- The QoL tab appears immediately after Logistics and contains optional setup helpers.
- Auto-install sensible hatches is a QoL setting: newly placed non-fixed-hatch machines consume available hatch items to install role-appropriate hatches such as drill EU input plus item output, pump EU input plus fluid output, and turbine item/fluid inputs plus EU output.
- Overlay hatch endpoints are drawn closer to their owning machine than the normal hatch wheel so opposing hatches on neighboring machines do not overlap during selection.
- Machines with sparse fixed hatch layouts use a smaller hatch wheel than full 18-slot machines so four-port buffers do not look like empty large rings.
- Placed cable and pipe visuals anchor to the corresponding side of the machine footprint, not to the temporary hatch wheel or overlay target positions.
- Connections are virtual and do not block world tiles from later machine placement.
- Logistics pipe networks move item/fluid contents between directly linked matching output/input hatches using the selected pipe's medium and rate.
- Pipe drawing includes moving item/fluid pulses only for actual transferred contents, moving from the output machine toward the input machine along that pipe network.
- Active steam turbines show a smokestack/pipe animation so running power generation is visually obvious.
- The power HUD treats disconnected cable groups and uncabled machine hatches as separate endpoint-level local power grids instead of merging all EU hatches on the same machine.
- Machine outputs stay inside installed output hatches unless a logistics route or manual collection moves them.
- The rotary drill requires an energy input hatch and an item output hatch; it drains 8 EU/t from input hatches and stores mined output in item output hatches.
- Pumps require an energy input hatch and fluid output hatch; water-tile pumps produce Water and oil-deposit pumps produce Oil.
- Steam turbines require item input, fluid input, and energy output hatches; one Coal fuels 4 seconds, each second consumes 250 mB Water and produces 32 EU/t.
- Machine inspectors show an active recipe/IO card for implemented producers and buffers, including drill deposit output, pump fluid output, and steam turbine water/coal/EU conversion.
- Machines consume power and simple inventory inputs to produce outputs.
- Parallel hatches increase cycles per tick in the current simplified model.
- Storage Container, Storage Tank, and Battery Buffer are fixed-hatch routing machines for early item, fluid, and EU buffering.
- Current prototype hatches are crafted/installed buffers or fixed connection ports; connector links are virtual and direct.
- Materials are defined in JSON; standard material forms and material-part recipes are generated from material-set metadata.
- Hand-authored recipe JSON should be reserved for special recipes such as alloys, rotors, buildings, logistics kits, objectives, and bespoke machine behavior.
- Machine processing recipes are grouped by `recipeType` pools such as smelter, bender, distiller, centrifuge, solidifier, pump, and steam turbine rather than being hardwired only to individual machine ids.
- Processing machines select recipes from installed hatch contents, cache the last matching recipe per machine, and try that cached recipe first on later ticks because steady single-recipe lines are the common case.
- Generic processing recipes consume EU from energy input hatches, consume item/fluid ingredients from matching input hatches, and write item/fluid outputs to matching output hatches.
- The current oil/rubber chain is Oil -> Raw Rubber in the Basic Distiller, Raw Rubber -> Rubber in the Centrifuge, and Rubber -> Rubber Sheet in the Basic Solidifier.

## Resource And Recipe Direction

- Surface deposits exist for ores and crystals.
- Current deposits include iron, coal, copper, gold, nickel, tin, zinc, aluminum, salt, quartz, diamond, apatite, and oil.
- Deposits are infinite.
- Material/item definitions are loaded from JSON and should be the source of truth for item names, short labels, categories, tiers, and tags.
- Metals and crystals are defined as material sets with generated forms instead of manually listing every ore, dust, ingot, plate, rod, screw, wire, pipe, or polished item.
- Standard material-part recipes are generated automatically from the forms present on each material set.
- Deposit richness can still affect mining speed, yield, purity, or automation throughput, but deposits should not run out.
- Materials should follow a GregTech-like part taxonomy.
- Metals can have part forms such as ingot, plate, rod, long rod, screw, bolt, wire, fine wire, foil, dust, and other later forms as needed.
- Crystals can have raw, polished, wafer, chunk, and dust forms.
- Early manual chains include raw ore to ingot to plate.
- Early automation should lead toward low-level circuit production.
- First objective required resources are iron, copper, tin, quartz, water, and oil.
- Sand is not used for the first objective.
- Early bronze is made from copper and tin. Initial ratio should be 3 copper ingots plus 1 tin ingot to 4 bronze ingots unless later balance requires a different ratio.
- Early copper rods are made from copper ingots or copper plates through manual crafting before bender automation exists.
- Early polished quartz is made from raw quartz through manual crafting at first, then later by a polishing/macerating-style process.
- Basic wire recipes are tier 0, so copper wire can be made manually at the start. Later wire-drawing machines can improve speed or yield, but they should not be required for the first objective.
- Ore washing should improve yield or purity rather than just be another conversion step.
- Fluids should matter early, especially water, steam, and oil.
- Byproducts should matter, but not before the player understands basic automation.

## Starter Recipes

These are initial working recipes for the first objective. They can be rebalanced, but they define the intended component vocabulary.

- Manual generator: 4 iron plates, 2 copper rods, 1 copper wire, 1 polished quartz.
- Basic pump: 4 iron plates, 2 copper rods, 1 tin rotor, 1 copper pipe.
- Steam turbine: 6 iron plates, 2 copper rods, 1 tin rotor, 2 copper wires.
- Basic smelter: 8 iron plates, 1 copper wire, 1 polished quartz.
- Bending machine: 6 iron plates, 2 copper rods, 2 iron screws, 1 polished quartz.
- Basic distilling machine: 6 iron plates, 2 copper pipes, 1 polished quartz.
- Basic centrifuge: 6 iron plates, 2 copper rods, 1 tin rotor, 1 polished quartz.
- Basic solidifier: 5 iron plates, 2 tin plates, 1 copper pipe, 1 polished quartz.
- Basic miner: 5 iron plates, 3 copper rods, 1 quartz.
- Storage container: 4 iron plates, 2 tin item pipes, 2 bronze screws.
- Storage tank: 4 iron plates, 2 copper fluid pipes, 2 bronze screws.
- Battery buffer: 4 bronze plates, 4 copper wires, 1 polished quartz.
- Item pipe kit: 2 tin plates, 1 tin rod. Adds starter direct item-pipe link capacity.
- Fluid pipe kit: 2 copper plates, 1 copper pipe. Adds starter direct fluid-pipe link capacity.
- LV energy cable: 2 copper wires, 1 tin plate. Carries 32 EU/t in the starter prototype.
- Bronze item hatches use bronze plates, bronze screws, and tin item pipes.
- Bronze fluid hatches use bronze plates, bronze screws, and copper fluid pipes.
- LV energy hatches use bronze plates, copper wires, and polished quartz.
- Low-level circuit: 3 bronze plates, 1 polished quartz, 1 rubber sheet.
- Tin rotor: 2 tin plates, 1 tin rod, 1 tin screw.
- Copper pipe: 2 copper plates.
- Copper wire: 1 copper rod or 1 copper plate, depending on final crafting balance.
- Iron screw: 1 iron rod to multiple iron screws.

## Oil And Rubber Balance

- Initial balance target: 1000 mB oil distills into 250 mB raw rubber.
- 250 mB raw rubber centrifuges into 1 rubber.
- 1 rubber solidifies into 1 rubber sheet.
- Therefore the first balancing pass is 1000 mB oil per rubber sheet.
- Rubber chain machines and quantities can be rebalanced later if first-objective pacing is too slow or too fast.

## World Generation Direction

- The game should include tutorial guidance, but the map itself should be procedurally generated.
- The prototype world is currently a deterministic 500x500 generated hex map.
- Rendering uses viewport culling so the full world can be large without drawing every tile at once.
- Static terrain renders through cached chunk textures, not individual tile sprites or live vector `Graphics` batches.
- Dynamic overlays such as deposits, machines, and selected-tile outlines stay separate from terrain chunks.
- World tile clicks are resolved from pointer coordinates instead of per-tile interactive hit zones for performance.
- The immediate starting biome around the origin should be grass.
- Generated biomes should form medium/small natural patches rather than continent-sized bands.
- Stone terrain should be common enough to visibly support ore-rich mining areas.
- Deposits should be frequent enough that scanning nearby terrain reveals options without flooding every tile.
- Procedural generation must guarantee the starting area contains water, iron, copper, tin, quartz, and oil.
- Sand does not need to be guaranteed for the first objective.
- Starting resources should be close enough to bootstrap manually without excessive walking/camera movement.
- The generator can still vary exact layout, terrain shape, and deposit richness.

## Network Direction

- Mesh is the AE2-inspired logistics layer.
- Mesh controller is the brain of the network.
- Mesh controllers have six built-in Q-Net link hatches, one on every side, so cables can connect from any adjacent hex edge.
- Mesh controller Q-Net link hatches are fixed and cannot be removed or replaced by the player.
- Mesh controllers do not require power to function.
- Storage controller indexes and routes storage requests.
- Capacity expander adds channels or storage capacity.
- Mesh link hatches connect machines to the network.
- Mesh pattern hatches should later allow autocrafting requests into machines.
- Mesh is available from the start, but in a limited form.
- The player starts with a single controller with a 32 connected machine limit.
- The player can later craft controller extensions and new controllers to create more networks.
- Controller extensions and multiple networks belong to the middle stages of the first phase, not the opening minutes.
- Network limits should force continued use of item and fluid pipes to work around mesh capacity.
- Channel/machine limits should create planning pressure without preventing the first tutorial objective.
- Storage networks are named automatically by number.
- The player can rename storage networks.
- The player chooses the active storage network through a menu.
- Switching between discovered storage networks should be effortless.

## Voltage Direction

- Voltage and explicit machine/hatch requirements are for recipe and machine gating.
- Voltage should not cause explosions or hard destructive failures.
- Gating should communicate clearly why a recipe or machine cannot run.
- Advanced hatches or explicit upgrades may later increase throughput or improve efficiency without adding MK-style machine labels.

## Pipe And Hatch Logistics Direction

- Pipes are configured through machine hatches.
- There are no placeable pipe-tile buildings; cables and pipes are virtual links between hatch endpoints.
- Direct cable/pipe links create networks from exact input/output hatch endpoints rather than whole machines or simple one-tile conveyors.
- Each item/fluid hatch can configure filters.
- Each hatch can configure distribution behavior, such as round-robin, closest target, or other routing modes.
- Each hatch can configure item or fluid range.
- Round-robin and closest-target routing modes are both available at game start.
- Different item pipes have different item transfer-per-second rates.
- Different fluid pipes have different fluid transfer-per-second rates.
- Item pipes and fluid pipes are metal-specific items; iron, copper, tin, bronze, gold, nickel, zinc, and aluminum each define item and fluid pipe forms.
- Pipes connect only to pipes with the same metal and same medium, so copper item pipes do not connect to tin item pipes or copper fluid pipes.
- Fluid logistics follow the same general network/filter/range/rate model as item logistics.

## UI Direction

- Topbar shows brand, tabs, real power state, storage capacity, mesh channel state, and current placement action.
- Left rail shows build options and inventory.
- The left rail separates tools from general inventory: hatches live in a hatch section, cables/pipes live in connection tools, and those items are hidden from the general inventory list.
- Right rail shows selection details, hatches, recipe data, and adjacency notes.
- Topbar overlay toggles are modes on the world view, not separate pages; active overlays highlight connectable machines and current connection source, and 1/2/3 switch Build/Energy/Logistics.
- Right rail machine hatch sockets and the selected machine's world hatch wheel are direct drag/drop targets. Dragging over either target previews that hatch on the selected machine's world hatch wheel. Clicking a non-empty player-installed hatch removes it if the buffer is empty.
- Bottom statusbar shows objective progress, storage availability, and short contextual help.
- Future modal/config UI should edit installed edge hatches spatially and clearly show edge direction.
- Non-world HUD pages disable Phaser world input so UI clicks cannot select world tiles underneath.

## Current Technical State

- Active app is Vite + TypeScript + Phaser 3.
- `src/game/data.ts` contains terrain, deposits, machines, prototype hatches, content imports, placements, and current placeholder slot defaults.
- `src/game/content/*.json` contains data-driven material and recipe definitions.
- `src/game/worldGenerator.ts` builds the deterministic 500x500 generated world.
- `src/game/scenes/GameScene.ts` owns camera controls, selection, placement, viewport culling, and Phaser scene lifecycle.
- `src/game/rendering/worldRenderer.ts` draws the current 2D/isometric world.
- `src/game/systems/factory.ts` runs the simplified factory simulation.
- `src/ui/hud.ts` renders the HTML HUD overlay.
- Original design source files remain in the repository for visual reference.

## Open Questions

- Should the game have a player character, or is it purely god-view factory planning?
- Should terrain constrain placement, or can every non-water tile support any machine?
- Should recipes be deterministic fixed chains, configurable per machine, or selected through patterns?
- What is the desired complexity ceiling compared to GregTech and AE2?
- Should there be enemies, pollution, maintenance, or other external pressure?
- What save/load format should be used once placement and inventory persistence matter?
- What are the major phase 1 milestones after the first low-level circuit objective?
- How much friction should logistics tile configuration have before it becomes too tedious?

## Next Design Work

- Define the first resource chain and machine unlock order.
- Define manual mining and manual crafting UX.
- Define starter storage controller behavior and 32-machine limit rules.
- Define item pipe and fluid pipe transfer rules.
- Define procedural starting-area guarantees.
- Extend concrete hatch transfer rules to item pipes, fluid pipes, and multi-machine routing.
- Define the first machine and pipe recipes around the confirmed circuit/miner recipes.
- Balance starter recipe quantities and craft times.
- Define the active storage-network menu UX.
- Prototype logistics tiles as containers for item pipes, fluid pipes, and mesh links.
