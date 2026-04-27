/* global React, HEX */
// Hextorio — left/right rails (inventory, machine info, recipe, network).
// NOTE: Babel-standalone shares program scope across <script type="text/babel"> blocks,
// so destructure window.HEX inside each function instead of at top level.

// ─────────── Left rail: build menu ───────────

function LeftRail({ selectedKey, onPickMachine }) {
  const { MACHINES } = window.HEX;
  const machineIds = Object.keys(MACHINES);
  return (
    <div className="rail left">
      <div className="rail-section">
        <h3 className="rail-title">Build <span className="meta">drag to place</span></h3>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 6 }}>
          {machineIds.map(id => {
            const m = MACHINES[id];
            return (
              <div key={id} onClick={() => onPickMachine(id)}
                   style={{ background: 'var(--rail-bg)', border: '1px solid var(--rail-line)',
                            borderRadius: 8, padding: 6, cursor: 'pointer',
                            display: 'flex', flexDirection: 'column', alignItems: 'center',
                            gap: 2 }}>
                <MachineMini id={id} />
                <div style={{ fontSize: 10.5, fontWeight: 600, textAlign: 'center', lineHeight: 1.15 }}>
                  {m.name}
                </div>
                <div style={{ fontSize: 9, fontFamily: 'var(--font-mono)', color: 'var(--ink-3)' }}>{m.tier}</div>
              </div>
            );
          })}
        </div>
      </div>

      <div className="rail-section">
        <h3 className="rail-title">Terrain & deposits <span className="meta">legend</span></h3>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 4, marginBottom: 8 }}>
          {Object.values(window.HEX.TERRAINS).map(T => (
            <div key={T.id} style={{ display:'flex', alignItems:'center', gap:6, fontSize:10.5 }}>
              <span style={{ width:14, height:14, borderRadius:3, background:T.base, border:`1px solid ${T.edge}` }} />
              {T.name}
            </div>
          ))}
        </div>
        <div style={{ fontSize:9.5, fontFamily:'var(--font-mono)', color:'var(--ink-3)', textTransform:'uppercase', letterSpacing:'.05em', marginBottom:4 }}>Ores</div>
        <div style={{ display:'flex', flexWrap:'wrap', gap:4, marginBottom:8 }}>
          {Object.values(window.HEX.DEPOSITS).filter(d => d.kind === 'ore').map(D => (
            <span key={D.id} className="hatch-chip" title={D.name}>
              <span className="dot" style={{ background:D.color, border:`1px solid ${D.vein}` }} />
              {D.name.replace(' Ore','')}
            </span>
          ))}
        </div>
        <div style={{ fontSize:9.5, fontFamily:'var(--font-mono)', color:'var(--ink-3)', textTransform:'uppercase', letterSpacing:'.05em', marginBottom:4 }}>Crystals</div>
        <div style={{ display:'flex', flexWrap:'wrap', gap:4 }}>
          {Object.values(window.HEX.DEPOSITS).filter(d => d.kind === 'crystal').map(D => (
            <span key={D.id} className="hatch-chip" title={D.name}>
              <span className="dot" style={{ background:D.color, border:`1px solid ${D.vein}` }} />
              {D.name}
            </span>
          ))}
        </div>
      </div>

      <div className="rail-section">
        <h3 className="rail-title">Inventory <span className="meta">42 / 96</span></h3>
        <div className="inv-grid">
          {[
            { n: 'Iron', q: 128, c: 'oklch(0.78 0.02 60)' },
            { n: 'Cu',   q: 64,  c: 'oklch(0.66 0.12 50)' },
            { n: 'Coal', q: 256, c: 'oklch(0.30 0.01 60)' },
            { n: 'H₂O',  q: 32,  c: 'oklch(0.66 0.10 215)' },
            { n: 'Oil',  q: 16,  c: 'oklch(0.42 0.04 60)' },
            { n: 'Ti',   q: 4,   c: 'oklch(0.72 0.02 240)' },
            { n: 'Si',   q: 12,  c: 'oklch(0.85 0.01 240)' },
            { n: 'Au',   q: 2,   c: 'oklch(0.84 0.13 80)' },
            null, null,
          ].map((it, i) => it ? (
            <div key={i} className="inv-slot has-item">
              <div style={{ width: 22, height: 22, borderRadius: 5, background: it.c,
                            border: '1px solid rgba(0,0,0,.12)' }} />
              <span className="qty">{it.q}</span>
            </div>
          ) : <div key={i} className="inv-slot" />)}
        </div>
      </div>

      <div className="rail-section">
        <h3 className="rail-title">Network <span className="meta">Mesh α</span></h3>
        <div className="kv-row"><span className="k">Nodes</span><span className="v">8 / 12</span></div>
        <div className="kv-row"><span className="k">Channels</span><span className="v cyan">17 / 32</span></div>
        <div className="kv-row"><span className="k">Patterns</span><span className="v">42</span></div>
        <div className="kv-row"><span className="k">Latency</span><span className="v">2.3 t</span></div>
      </div>
    </div>
  );
}

// ─────────── Right rail: selected machine details ───────────

function RightRail({ selectedKey, slots, onOpenConfig }) {
  const { MACHINES, PLACEMENTS, HATCH_TYPES, EDGES, DEPOSITS, DEPOSIT_PLACEMENTS, TERRAINS, MAP_TILES } = window.HEX;
  const placement = PLACEMENTS.find(p => `${p.q},${p.r}` === selectedKey);
  const deposit = (DEPOSIT_PLACEMENTS || []).find(d => `${d.q},${d.r}` === selectedKey);
  const tile = MAP_TILES.find(t => `${t.q},${t.r}` === selectedKey);
  const terrain = tile ? TERRAINS[tile.terrain] : null;

  if (!placement && deposit) {
    const D = DEPOSITS[deposit.depositId];
    return (
      <div className="rail right">
        <div className="rail-section" style={{ background: 'var(--rail-bg)' }}>
          <div style={{ display:'flex', alignItems:'center', gap:12 }}>
            <div style={{ width:60, height:60, display:'grid', placeItems:'center', background:'var(--paper)', borderRadius:10, border:'1px solid var(--rail-line)' }}>
              <Deposit depositId={D.id} richness={deposit.richness} size={50} />
            </div>
            <div style={{ flex:1 }}>
              <div style={{ fontFamily:'var(--font-display)', fontSize:17, fontWeight:700, lineHeight:1.1 }}>{D.name}</div>
              <div style={{ display:'flex', gap:4, marginTop:4, flexWrap:'wrap' }}>
                <span className="tag">{D.kind}</span>
                <span className="tag cyan">richness {deposit.richness}/3</span>
                {terrain && <span className="tag">{terrain.name}</span>}
              </div>
            </div>
          </div>
          <div style={{ marginTop:10, fontSize:11.5, color:'var(--ink-2)', lineHeight:1.4 }}>
            {D.kind === 'crystal' ? 'Faceted crystal cluster. Mine with a Macerator or Drill.' : 'Surface ore deposit. Mine with a Drill or Hand-Pick.'}
          </div>
        </div>
        <div className="rail-section">
          <h3 className="rail-title">Yield <span className="meta">per tick</span></h3>
          <div className="kv-row"><span className="k">Base</span><span className="v">{deposit.richness * 4}/min</span></div>
          <div className="kv-row"><span className="k">Reserves</span><span className="v cyan">{deposit.richness * 4800} u</span></div>
          <div className="kv-row"><span className="k">Purity</span><span className="v">{60 + deposit.richness*10}%</span></div>
          <button className="btn cyan" style={{ marginTop:10, width:'100%' }}>Place Drill →</button>
        </div>
        <div className="rail-section">
          <h3 className="rail-title">Tile</h3>
          <div className="kv-row"><span className="k">Coords</span><span className="v">{selectedKey}</span></div>
          {terrain && <div className="kv-row"><span className="k">Terrain</span><span className="v">{terrain.name}</span></div>}
        </div>
      </div>
    );
  }

  if (!placement) {
    return (
      <div className="rail right">
        <div className="rail-section">
          <h3 className="rail-title">Selection</h3>
          {tile ? (
            <>
              <div className="kv-row"><span className="k">Coords</span><span className="v">{selectedKey}</span></div>
              <div className="kv-row"><span className="k">Terrain</span><span className="v">{terrain ? terrain.name : '—'}</span></div>
              <div style={{ color: 'var(--ink-3)', fontSize: 11.5, marginTop: 8 }}>Empty tile. Place a machine or click a deposit.</div>
            </>
          ) : (
            <div style={{ color: 'var(--ink-3)', fontSize: 12 }}>Click a tile to inspect.</div>
          )}
        </div>
      </div>
    );
  }
  const m = MACHINES[placement.machineId];
  const machineSlots = slots[selectedKey] || {};
  const flat = EDGES.flatMap(e => (machineSlots[e.id] || []).map(s => s));
  const used = flat.filter(x => x !== 'empty').length;
  const counts = flat.reduce((acc, x) => { acc[x] = (acc[x] || 0) + 1; return acc; }, {});

  // Throughput (faked) per recipe
  const throughput = m.power > 0 ? Math.round(60 * (1 + (counts.parallel || 0)) * 0.85) : 240;

  return (
    <div className="rail right">
      <div className="rail-section" style={{ background: 'var(--rail-bg)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <div style={{ width: 60, height: 60, display: 'grid', placeItems: 'center',
                        background: 'var(--paper)', borderRadius: 10,
                        border: '1px solid var(--rail-line)' }}>
            <Machine id={placement.machineId} width={56} height={50} tier={window.HEX.resolveTier(slots[selectedKey])} />
          </div>
          <div style={{ flex: 1 }}>
            <div style={{ fontFamily: 'var(--font-display)', fontSize: 17, fontWeight: 700,
                          letterSpacing: '-0.01em', lineHeight: 1.1 }}>{m.name}</div>
            <div style={{ display: 'flex', gap: 4, marginTop: 4, flexWrap: 'wrap' }}>
              <span className="tag">{m.tier}</span>
              <span className={`tag ${m.power > 0 ? 'cyan' : 'green'}`}>
                {m.power > 0 ? `${m.power} EU/t` : `${-m.power} EU/t →`}
              </span>
              <span className="tag heat">tile {placement.q},{placement.r}</span>
            </div>
          </div>
        </div>
        <div style={{ marginTop: 10, fontSize: 11.5, color: 'var(--ink-2)', lineHeight: 1.4 }}>
          {m.desc}
        </div>
      </div>

      <div className="rail-section">
        <h3 className="rail-title">Hatches <span className="meta">{used} / 18</span></h3>
        <div className="power-bar"><i style={{ width: `${(used/18)*100}%` }} /></div>
        <div style={{ marginTop: 10, display: 'flex', flexWrap: 'wrap', gap: 4 }}>
          {Object.entries(counts).filter(([k]) => k !== 'empty').map(([k, n]) => {
            const t = HATCH_TYPES[k];
            return (
              <span key={k} className="hatch-chip">
                <span className="dot" style={{ background: t.color }} />
                {t.short} <b style={{ marginLeft: 2 }}>×{n}</b>
              </span>
            );
          })}
        </div>
        <button className="btn cyan" style={{ marginTop: 10, width: '100%' }}
                onClick={() => onOpenConfig(selectedKey)}>
          Configure 18 hatches →
        </button>
      </div>

      {placement.machineId !== 'storage' && placement.machineId !== 'controller' && (
        <div className="rail-section">
          <h3 className="rail-title">Recipe <span className="meta">active</span></h3>
          <div className="recipe active">
            <RecipeIcon name={recipeFor(placement.machineId).in[0]} />
            {recipeFor(placement.machineId).in[1] && <RecipeIcon name={recipeFor(placement.machineId).in[1]} />}
            <span className="arrow">→</span>
            <RecipeIcon name={recipeFor(placement.machineId).out[0]} />
            {recipeFor(placement.machineId).out[1] && <RecipeIcon name={recipeFor(placement.machineId).out[1]} />}
          </div>
          <div className="kv-row"><span className="k">Throughput</span><span className="v cyan">{throughput}/min</span></div>
          <div className="kv-row"><span className="k">Power draw</span><span className="v heat">{m.power} EU/t</span></div>
          <div className="kv-row"><span className="k">Parallel</span><span className="v">×{1 + (counts.parallel || 0)}</span></div>
          <div className="kv-row"><span className="k">Overclock</span><span className="v">×{Math.pow(2, (counts.upgrade || 0))}</span></div>
        </div>
      )}

      <div className="rail-section">
        <h3 className="rail-title">Adjacency</h3>
        <div style={{ fontSize: 10.5, color: 'var(--ink-3)', lineHeight: 1.5 }}>
          Hatches face neighboring tiles.
          <br />Connect outputs to neighbor inputs to build chains.
        </div>
      </div>
    </div>
  );
}

function recipeFor(id) {
  const map = {
    smelter:    { in: ['Iron Ore', 'Coal'],    out: ['Iron Ingot', 'Slag'] },
    macerator:  { in: ['Iron Ore'],            out: ['Iron Dust'] },
    assembler:  { in: ['Plate', 'Wire'],       out: ['Circuit'] },
    centrifuge: { in: ['Crude Oil'],           out: ['Diesel', 'Tar'] },
    reactor:    { in: ['H₂O', 'Sulfur'],       out: ['H₂SO₄'] },
    turbine:    { in: ['Steam'],               out: ['EU'] },
    storage:    { in: ['—'],                   out: ['—'] },
    controller: { in: ['—'],                   out: ['—'] },
  };
  return map[id] || map.smelter;
}

function RecipeIcon({ name }) {
  const palette = {
    'Iron Ore':   'oklch(0.62 0.04 60)', 'Coal': 'oklch(0.30 0.01 60)',
    'Iron Ingot': 'oklch(0.78 0.02 60)', 'Slag': 'oklch(0.46 0.04 50)',
    'Iron Dust':  'oklch(0.68 0.04 60)',
    'Plate':      'oklch(0.78 0.02 240)', 'Wire': 'oklch(0.66 0.12 50)',
    'Circuit':    'oklch(0.62 0.10 150)',
    'Crude Oil':  'oklch(0.30 0.04 60)', 'Diesel': 'oklch(0.55 0.10 80)', 'Tar': 'oklch(0.18 0.02 50)',
    'H₂O':        'oklch(0.66 0.10 215)', 'Sulfur': 'oklch(0.84 0.13 95)',
    'H₂SO₄':      'oklch(0.78 0.13 100)',
    'Steam':      'oklch(0.92 0.01 240)', 'EU': 'var(--cyan)',
    '—':          'oklch(0.86 0.02 60)',
  };
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
      <span style={{ width: 16, height: 16, borderRadius: 4,
                     background: palette[name] || 'oklch(0.78 0.02 60)',
                     border: '1px solid rgba(0,0,0,.12)' }} />
      <span style={{ fontSize: 10.5 }}>{name}</span>
    </span>
  );
}

// ─────────── Topbar & statusbar ───────────

function Topbar({ variant, setVariant, onResetSlots }) {
  return (
    <div className="topbar">
      <div className="brand">
        <BrandMark size={22} />
        Hextorio
        <span className="brand-sub">α 0.1.4</span>
      </div>
      <div className="tabs">
        <div className="tab active">World</div>
        <div className="tab">Logistics</div>
        <div className="tab">Research</div>
        <div className="tab">Mesh</div>
      </div>
      <div className="topbar-spacer" />
      <div className="variant-switch">
        <button className={variant === 'cozy' ? 'active' : ''} onClick={() => setVariant('cozy')}>Cozy</button>
        <button className={variant === 'schematic' ? 'active' : ''} onClick={() => setVariant('schematic')}>Schematic</button>
      </div>
      <div className="resource-strip" style={{ marginLeft: 16 }}>
        <span className="resource"><span className="resource-dot" style={{ background: 'var(--cyan)' }} /> Power <b>+1.2k</b></span>
        <span className="resource"><span className="resource-dot" style={{ background: 'var(--heat)' }} /> Heat <b>62%</b></span>
        <span className="resource"><span className="resource-dot" style={{ background: 'var(--t-me)' }} /> Mesh <b>17/32</b></span>
      </div>
    </div>
  );
}

function Statusbar({ selectedKey }) {
  const { MACHINES, PLACEMENTS } = window.HEX;
  const placement = PLACEMENTS.find(p => `${p.q},${p.r}` === selectedKey);
  return (
    <div className="statusbar">
      <span>tile <b style={{ color: 'var(--ink)' }}>{selectedKey || '—'}</b></span>
      <span>·</span>
      <span>{placement ? MACHINES[placement.machineId].name : 'no machine'}</span>
      <span>·</span>
      <span>tick <b style={{ color: 'var(--ink)' }}>0x4A2F</b></span>
      <span>·</span>
      <span>20 t/s</span>
      <div style={{ flex: 1 }} />
      <span>drag map · scroll to zoom · dbl-click machine to configure</span>
    </div>
  );
}

Object.assign(window, { LeftRail, RightRail, Topbar, Statusbar });
