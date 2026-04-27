# Hextorio — Machine Design Guidelines

A practical guide for designing new machines that fit Hextorio's painterly isometric world.

---

## 1. The anatomy of a machine

Every machine is a **stacked SVG** with three vertical zones, drawn back-to-front:

```
┌─────────────────────┐
│      TOP RIG        │  ← the "personality" — drum, arm, orb, drill, pipe
├─────────────────────┤
│      COLLAR         │  ← tier ring + cyan accent + control panel
├─────────────────────┤
│      PLINTH         │  ← cozy hex prism base (the new MachineBase)
└─────────────────────┘
       SHADOW           ← soft ellipse on the ground
```

Total canvas: **130 × 110** (machine SVG viewBox). The plinth occupies the lower
~65 px; the rig stretches up another ~50 px above it. Anchor every rig at
`translate(65, 30)` so it sits on the plinth's top hex.

---

## 2. The cozy plinth (`MachineBase`)

The base is **shared across every machine** — do not redraw it. It renders:

- A squashed hex top (lit, `--slate-1`) — same hex shape as the ground tile but
  scaled to ~72% so it floats inside the tile.
- Three visible side faces (left/right darker, center lighter) for a chunky
  3/4 view.
- A **wraparound cyan trim band** around the front, with a soft glow halo.
- A **tier collar ring** (new) — a stack of 1–5 small notches around the upper
  rim that reads the machine's tier from its installed Energy hatch.
- A **control panel** (new) — a tiny rounded square on the front-center face
  with a single LED.
- A drop shadow ellipse beneath.

### Tier-driven look

The plinth changes subtly as the tier rises. Tier comes from the highest
`energy_in` hatch installed on the machine.

| Tier | Name | Voltage | Notch count | LED color | Trim weight |
|------|------|---------|-------------|-----------|-------------|
| 0 | Unpowered | — | 0 | grey | hairline |
| 1 | LV | 32 EU/t | 1 | green | 1px cyan |
| 2 | MV | 128 EU/t | 2 | cyan | 2px cyan |
| 3 | HV | 512 EU/t | 3 | magenta | 2px cyan + glow |
| 4 | EV | 2048 EU/t | 4 | gold | 3px cyan + glow |
| 5 | IV | 8192 EU/t | 5 | white | 3px gradient |

Read the tier off `slots[key]` — count `energy_in` hatches and look at their
`tier` field. Pass `tier` as a prop into `<Machine>`; `MachineBase` consumes it.

### Don't draw your own base

If your machine needs to look "different" (e.g. an excavator on tracks), still
use `MachineBase` for the plinth and put your custom rig on top — it preserves
visual rhythm across the map.

---

## 3. Rig design rules

1. **Silhouette first.** A player should be able to identify the machine from a
   thumbnail. Pick one strong silhouette: drum, arm, drill, orb, fan.
2. **One accent color.** The cyan trim is owned by the plinth. Each machine may
   add **one** secondary color to its rig (heat orange for smelter; teal for
   reactor; violet for controller). Do not introduce gradients-on-gradients.
3. **Three light values per rig.** Use `--slate-1` (lit), `--slate-2`
   (mid), `--slate-3` (shadow) as the metal palette. Layer them deliberately —
   never random.
4. **Read in 3 seconds.** Outline the silhouette, fill, then add **one**
   detail (a glow, a gauge, a stripe). Stop. Density kills painterly charm.
5. **Anchor at `translate(65, 30)`** so all rigs share the same root.
6. **Never exceed `y = -42`** in rig local coords — the right rail tooltip
   docks above and we don't want overlap.
7. **Back-to-front draw order** inside the rig: armatures → drum/body →
   front detail → glow → highlight.

---

## 4. Network machines (Mesh family)

Network parts (controller, capacity expander, etc) replace the cyan trim with
**violet**. They share a single `MachineBase variant="mesh"` — the plinth still
shows the tier collar, but the LED and trim shift hue. This makes the network
visually legible across the map at a glance.

---

## 5. The naming + file pattern

Every machine renderer is a function in `art.jsx`:

```jsx
function MachineDrill({ width = 130, height = 110, tier = 1 }) {
  return (
    <svg width={width} height={height} viewBox="0 0 130 110"
         style={{ display: 'block', overflow: 'visible' }}>
      <MachineBase width={130} height={70} tier={tier} />
      <g transform="translate(65 30)">
        {/* rig goes here */}
      </g>
    </svg>
  );
}
```

Then register it in `MACHINE_RENDERERS` and add a data entry to `MACHINES` in
`data.js`:

```js
drill: {
  id: 'drill',
  name: 'Rotary Drill',
  tier: 'Mk I',          // display label (overridden live by tier prop)
  power: 48,             // EU/t consumed (negative = generator)
  family: 'extraction',  // extraction | processing | fluid | network | logistics | power
  cyan: true,            // false for network → violet
  desc: 'One-line in-game tooltip.',
},
```

---

## 6. The 6 machine families

Use the family field to drive map sorting + left-rail grouping.

| Family | Trim | Examples |
|--------|------|----------|
| **extraction** | cyan | Drill, Excavator, Pump |
| **processing** | cyan | Macerator, Bender, Rolling, Ore washer, Smelter, Centrifuge, Reactor, Assembler |
| **fluid** | cyan | Pump, Ore washer (overlap allowed) |
| **network** | violet | Mesh Controller, Capacity Expander |
| **logistics** | warm | Quantum Crate, conveyors |
| **power** | red-orange | Turbine |

---

## 7. Quick visual checklist (before committing)

- [ ] Rig has a clear silhouette at 64 px thumbnail
- [ ] Plinth comes from `MachineBase` (no custom plinth)
- [ ] Tier collar visible — render at every supported tier 0–5 and verify
- [ ] One accent color beyond slate + cyan
- [ ] Anchored at `translate(65, 30)`
- [ ] Drawn back-to-front
- [ ] No element below the plinth or above `y = -42` local
- [ ] Exists in `MACHINE_RENDERERS` AND `MACHINES` data
- [ ] Tooltip copy is one sentence, fewer than 10 words
