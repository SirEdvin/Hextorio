/* global React, HEX */
// Hextorio — the hex stage and machine config modal.
// NOTE: Babel-standalone shares program scope across <script type="text/babel"> blocks,
// so do NOT use top-level `const`/`let` destructuring of window.HEX — it collides with rails.jsx.
// Read off window.HEX inside each function instead.

// ───────────────── Stage: hex grid + machines ─────────────────

function Stage({ tilt, hexSize, selectedKey, setSelectedKey, slots, variant, onOpenConfig }) {
  const { MAP_TILES, PLACEMENTS, MACHINES, hexToPixel, isoProject, EDGES, HATCH_TYPES, DEPOSIT_PLACEMENTS, DEPOSITS } = window.HEX;
  // Compute pixel positions for every tile
  const placementByKey = {};
  PLACEMENTS.forEach(p => { placementByKey[`${p.q},${p.r}`] = p; });
  const depositByKey = {};
  (DEPOSIT_PLACEMENTS || []).forEach(d => { depositByKey[`${d.q},${d.r}`] = d; });

  // bounds
  const positions = MAP_TILES.map(t => {
    const { x, y } = hexToPixel(t.q, t.r, hexSize);
    const p = isoProject(x, y, tilt);
    return { ...t, ...p };
  });

  const xs = positions.map(p => p.x);
  const ys = positions.map(p => p.y);
  const minX = Math.min(...xs), maxX = Math.max(...xs);
  const minY = Math.min(...ys), maxY = Math.max(...ys);
  const pad = hexSize * 1.5;
  const boardW = (maxX - minX) + pad * 2;
  const boardH = (maxY - minY) + pad * 2;

  // Sort painter's-order: top-to-bottom (smaller y rendered first)
  const sorted = [...positions].sort((a, b) => (a.y + a.r * 0.001) - (b.y + b.r * 0.001));

  return (
    <div className="stage-canvas">
      <div className="hex-board" style={{ width: boardW, height: boardH, transform: `translate(0, -${hexSize * 0.4}px)` }}>
        {/* GROUND TILES — painter's order */}
        {sorted.map((t) => {
          const left = t.x - minX + pad;
          const top  = t.y - minY + pad;
          const tileW = hexSize * 2 + 4;
          const tileH = hexSize * 2 + 4;
          const key = `${t.q},${t.r}`;
          const placement = placementByKey[key];
          const isSelected = key === selectedKey;
          return (
            <React.Fragment key={key}>
              <div className="hex-cell"
                   style={{ left: left - tileW/2, top: top - (tileH * tilt) / 2,
                            width: tileW, height: tileH * tilt }}
                   onClick={() => placement && setSelectedKey(key)}>
                <HexTile size={hexSize} tilt={tilt} terrain={t.terrain || 'baked'} dim={!placement && !depositByKey[key]} />
              </div>
              {isSelected && (
                <div className="selection-ring"
                     style={{ left: left - (tileW + 10)/2, top: top - ((tileH + 10) * tilt) / 2,
                              width: tileW + 10, height: (tileH + 10) * tilt }}>
                  <SelectionRing size={hexSize} tilt={tilt} />
                </div>
              )}
            </React.Fragment>
          );
        })}

        {/* DEPOSITS — between ground and machines, painter's order */}
        {sorted.filter(t => depositByKey[`${t.q},${t.r}`] && !placementByKey[`${t.q},${t.r}`]).map((t) => {
          const left = t.x - minX + pad;
          const top  = t.y - minY + pad;
          const key = `${t.q},${t.r}`;
          const dep = depositByKey[key];
          const D = DEPOSITS[dep.depositId];
          const dw = hexSize * 1.2;
          const dh = hexSize * 1.1;
          return (
            <div key={'d'+key} className="hex-cell"
                 style={{ left: left - dw/2, top: top - dh*0.7,
                          width: dw, height: dh, pointerEvents: 'auto' }}
                 onClick={() => setSelectedKey(key)}
                 title={`${D.name} · richness ${dep.richness}/3`}>
              <Deposit depositId={dep.depositId} richness={dep.richness} size={dw} />
            </div>
          );
        })}

        {/* MACHINES — painter's order */}
        {sorted.filter(t => placementByKey[`${t.q},${t.r}`]).map((t) => {
          const left = t.x - minX + pad;
          const top  = t.y - minY + pad;
          const key = `${t.q},${t.r}`;
          const placement = placementByKey[key];
          const isSelected = key === selectedKey;
          const machine = MACHINES[placement.machineId];
          // Machine size scales with hex
          const mw = hexSize * 2.0;
          const mh = hexSize * 2.6;
          return (
            <div key={'m'+key} className={`machine-mount ${isSelected ? 'selected' : ''}`}
                 style={{ left: left - mw/2, top: top - mh + hexSize * tilt * 1.0,
                          width: mw, height: mh }}
                 onClick={() => { setSelectedKey(key); }}
                 onDoubleClick={() => onOpenConfig(key)}
                 title={`${machine.name} — double-click to configure`}>
              <Machine id={placement.machineId} width={mw} height={mh} tier={window.HEX.resolveTier(slots[key])} />
              {/* hatch ring slots — show only on selected */}
              {isSelected && <RingSlots placementKey={key} slots={slots[key]} hexSize={hexSize} tilt={tilt}
                                        machineHeight={mh} />}
            </div>
          );
        })}

        {/* Selected tile tooltip */}
        {(() => {
          const placement = placementByKey[selectedKey];
          if (!placement) return null;
          const t = positions.find(p => `${p.q},${p.r}` === selectedKey);
          if (!t) return null;
          const machine = MACHINES[placement.machineId];
          const left = t.x - minX + pad;
          const top  = t.y - minY + pad - hexSize * 2.6;
          return (
            <div className="tile-tip" style={{ left, top }}>
              <b>{machine.name}</b> · {machine.tier} · dbl-click to configure
            </div>
          );
        })()}
      </div>
    </div>
  );
}

// Spatial hatch ring — 18 small chips arranged at the actual edge positions.
// They live at the bottom of the machine (where the cyan band sits) so they
// look attached to the machine.
function RingSlots({ placementKey, slots, hexSize, tilt, machineHeight }) {
  const { EDGES, HATCH_TYPES } = window.HEX;
  if (!slots) return null;
  // Center of the machine plinth in machine-local coords:
  const cx = hexSize; // half of mw=hexSize*2
  const cy = machineHeight - hexSize * tilt * 1.0;  // approximate center of plinth top
  const ring = hexSize * 0.95;

  // Each edge has 3 slots at angles edge.angle - 18°, edge.angle, edge.angle + 18°
  // (relative to top of hex; we add 90° because SVG/coords use math convention)
  const items = [];
  EDGES.forEach((edge) => {
    [-1, 0, 1].forEach((off, sIdx) => {
      const ang = (edge.angle + off * 18) * Math.PI / 180;
      const x = cx + Math.sin(ang) * ring;
      const y = cy - Math.cos(ang) * ring * tilt;
      const slotType = slots[edge.id]?.[sIdx] || 'empty';
      const t = HATCH_TYPES[slotType];
      items.push(
        <div key={`${edge.id}-${sIdx}`} className={`ring-slot ${slotType === 'empty' ? 'empty' : ''}`}
             style={{ left: x - 8, top: y - 8, background: t.color }}
             title={`${edge.id}-${sIdx + 1}: ${t.name}`} />
      );
    });
  });
  return <>{items}</>;
}

// ───────────────── Modal: machine config (spatial + exploded) ─────────────────

function ConfigModal({ openKey, slots, onClose, onChangeSlot, hexSize: _hex, tilt }) {
  const { EDGES, HATCH_TYPES, HATCH_LIB, MACHINES, PLACEMENTS, DEFAULT_SLOTS } = window.HEX;
  const [selectedSlot, setSelectedSlot] = React.useState({ edge: 'N', idx: 0 });
  const [filter, setFilter] = React.useState('All');

  if (!openKey) return null;
  const placement = PLACEMENTS.find(p => `${p.q},${p.r}` === openKey);
  if (!placement) return null;
  const machine = MACHINES[placement.machineId];
  const machineSlots = slots[openKey] || DEFAULT_SLOTS[placement.machineId] || {};

  const allGroups = ['All', ...Array.from(new Set(HATCH_LIB.map(h => HATCH_TYPES[h.typeId].group)))];

  // Stats
  const flatSlots = EDGES.flatMap(e => (machineSlots[e.id] || []).map((s, i) => ({ edge: e.id, idx: i, type: s })));
  const used = flatSlots.filter(s => s.type !== 'empty').length;
  const counts = flatSlots.reduce((acc, s) => { acc[s.type] = (acc[s.type] || 0) + 1; return acc; }, {});

  return (
    <div className="modal-shroud" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-hd">
          <div style={{ width: 44, height: 44, display: 'grid', placeItems: 'center',
                        background: 'var(--rail-bg)', borderRadius: 8 }}>
            <Machine id={placement.machineId} width={44} height={40} tier={window.HEX.resolveTier && window.HEX.resolveTier(window.HEX.DEFAULT_SLOTS[placement.machineId])} />
          </div>
          <div>
            <div className="title">{machine.name}</div>
            <div className="sub">{machine.tier} · tile {placement.q},{placement.r} · {used}/18 hatches</div>
          </div>
          <button className="x" onClick={onClose}>✕</button>
        </div>

        <div className="modal-body">
          {/* LEFT: spatial blueprint with ring slots */}
          <div className="modal-pane left">
            <div className="rail-title" style={{ marginTop: 0 }}>
              Hex blueprint
              <span className="meta">spatial · top-down</span>
            </div>
            <ExplodedHex
              machineId={placement.machineId}
              slots={machineSlots}
              selectedSlot={selectedSlot}
              setSelectedSlot={setSelectedSlot}
            />
            <div className="hatch-legend" style={{ marginTop: 14 }}>
              {Object.values(HATCH_TYPES).filter(t => t.id !== 'empty').map(t => (
                <span className="hatch-chip" key={t.id}>
                  <span className="dot" style={{ background: t.color }} />
                  {t.name} {counts[t.id] ? <b style={{ color: 'var(--ink)', marginLeft: 4 }}>{counts[t.id]}</b> : null}
                </span>
              ))}
            </div>
          </div>

          {/* RIGHT: edge-grouped list + hatch palette */}
          <div className="modal-pane">
            <div className="rail-title" style={{ marginTop: 0 }}>
              Edges
              <span className="meta">3 slots × 6 edges</span>
            </div>
            {EDGES.map((edge) => (
              <div className="edge-group" key={edge.id}>
                <div className="edge-label">
                  <EdgeArrow angle={edge.angle} />
                  {edge.label} <span style={{ color: 'var(--ink)', fontWeight: 600 }}>{edge.id}</span>
                </div>
                <div className="edge-slots">
                  {[0,1,2].map((idx) => {
                    const typeId = machineSlots[edge.id]?.[idx] || 'empty';
                    const t = HATCH_TYPES[typeId];
                    const isSel = selectedSlot.edge === edge.id && selectedSlot.idx === idx;
                    return (
                      <button key={idx}
                        className={`slot-btn ${typeId === 'empty' ? 'empty' : ''} ${isSel ? 'selected' : ''}`}
                        onClick={() => setSelectedSlot({ edge: edge.id, idx })}>
                        <span className="dot" style={{ background: t.color }} />
                        <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {typeId === 'empty' ? `slot ${idx + 1}` : t.short}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}

            <div className="rail-title" style={{ marginTop: 18 }}>
              Hatch palette
              <span className="meta">click to install</span>
            </div>
            <div style={{ display: 'flex', gap: 4, marginBottom: 8, flexWrap: 'wrap' }}>
              {allGroups.map(g => (
                <button key={g} className="btn"
                        style={{ background: filter === g ? 'var(--slate-2)' : 'var(--paper)',
                                 color: filter === g ? 'white' : 'var(--ink)',
                                 borderColor: filter === g ? 'var(--slate-edge)' : 'var(--rail-line)',
                                 fontSize: 10.5, padding: '3px 8px' }}
                        onClick={() => setFilter(g)}>{g}</button>
              ))}
            </div>
            <div className="palette-grid">
              {HATCH_LIB.filter(h => filter === 'All' || HATCH_TYPES[h.typeId].group === filter).map((h, i) => {
                const t = HATCH_TYPES[h.typeId];
                return (
                  <div key={i} className="palette-item"
                       onClick={() => onChangeSlot(openKey, selectedSlot.edge, selectedSlot.idx, h.typeId)}>
                    <div className="name">
                      <span style={{ width: 9, height: 9, borderRadius: 3, background: t.color, display: 'inline-block' }} />
                      {t.name}
                    </div>
                    <div className="desc">{t.desc}</div>
                    <div className="stat">{h.tier} · {h.rate}</div>
                  </div>
                );
              })}
              <div className="palette-item" style={{ borderStyle: 'dashed', color: 'var(--ink-3)' }}
                   onClick={() => onChangeSlot(openKey, selectedSlot.edge, selectedSlot.idx, 'empty')}>
                <div className="name">— Remove hatch —</div>
                <div className="desc">Free this slot.</div>
              </div>
            </div>
          </div>
        </div>

        <div className="modal-ft">
          <span className="tag cyan">Selected: {selectedSlot.edge}-{selectedSlot.idx + 1}</span>
          <span className="tag">{HATCH_TYPES[machineSlots[selectedSlot.edge]?.[selectedSlot.idx] || 'empty'].name}</span>
          <div className="spacer" />
          <button className="btn" onClick={onClose}>Close</button>
          <button className="btn primary" onClick={onClose}>Apply</button>
        </div>
      </div>
    </div>
  );
}

// Big hex with 18 slots arranged at edges (the spatial blueprint inside modal)
function ExplodedHex({ machineId, slots, selectedSlot, setSelectedSlot }) {
  const { EDGES, HATCH_TYPES } = window.HEX;
  const size = 230;
  const cx = size / 2, cy = size / 2;
  const R = size * 0.42;
  // flat hex corners
  const corners = [];
  for (let i = 0; i < 6; i++) {
    const a = (Math.PI / 180) * (60 * i);
    corners.push([cx + R * Math.cos(a), cy + R * Math.sin(a)]);
  }
  const path = 'M' + corners.map(p => p.join(',')).join('L') + 'Z';

  // For each edge, place 3 slots evenly along the edge, slightly offset outward
  return (
    <div className="blueprint-stage">
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} style={{ overflow: 'visible' }}>
        {/* hex face */}
        <path d={path} fill="oklch(0.92 0.025 65)" stroke="oklch(0.78 0.04 60)" strokeWidth="1.5" />
        {/* inner ring */}
        <path d={`M${cx + R*0.62},${cy} A${R*0.62},${R*0.62} 0 1 1 ${cx + R*0.62 - 0.001},${cy}`}
              fill="none" stroke="oklch(0.84 0.03 60)" strokeWidth="0.8" strokeDasharray="2 3" />
        {/* edge labels at midpoint */}
        {EDGES.map((edge, i) => {
          // mid of corner i and i+1 — but our EDGES start at N (top), so map angles
          const a = (edge.angle - 90) * Math.PI / 180;  // -90 because we want N at top
          const lx = cx + Math.cos(a) * R * 0.72;
          const ly = cy + Math.sin(a) * R * 0.72;
          return (
            <text key={edge.id} x={lx} y={ly + 3}
                  fontSize="9" fontFamily="JetBrains Mono, monospace"
                  fontWeight="600" fill="var(--ink-3)" textAnchor="middle">{edge.id}</text>
          );
        })}
        {/* central machine glyph */}
        <foreignObject x={cx-50} y={cy-44} width="100" height="88">
          <div style={{ width: 100, height: 88, display: 'grid', placeItems: 'center' }}>
            <Machine id={machineId} width={90} height={80} tier={window.HEX.resolveTier(slots)} />
          </div>
        </foreignObject>
      </svg>

      {/* slot chips positioned around the hex via absolute positioning (CSS coords) */}
      <div style={{ position: 'absolute', inset: 0 }}>
        {EDGES.map((edge) => {
          // Edge midpoint angle, then place 3 chips along the edge tangent
          return [0,1,2].map((sIdx) => {
            const off = sIdx - 1;  // -1, 0, 1
            const a = (edge.angle - 90 + off * 14) * Math.PI / 180;
            const Rout = R * 1.15;
            const x = cx + Math.cos(a) * Rout;
            const y = cy + Math.sin(a) * Rout;
            const typeId = slots[edge.id]?.[sIdx] || 'empty';
            const t = HATCH_TYPES[typeId];
            const isSel = selectedSlot.edge === edge.id && selectedSlot.idx === sIdx;
            return (
              <button key={`${edge.id}-${sIdx}`}
                onClick={() => setSelectedSlot({ edge: edge.id, idx: sIdx })}
                style={{
                  position: 'absolute',
                  left: `calc(50% + ${x - cx}px - 11px)`,
                  top: `calc(50% + ${y - cy}px - 11px)`,
                  width: 22, height: 22, padding: 0,
                  borderRadius: 7,
                  background: typeId === 'empty' ? 'oklch(0.86 0.02 60)' : t.color,
                  border: isSel ? '2px solid var(--cyan-deep)' : (typeId === 'empty' ? '1px dashed oklch(0.65 0.02 60)' : '1.5px solid rgba(255,255,255,.55)'),
                  boxShadow: isSel ? '0 0 0 3px oklch(0.86 0.10 210 / 0.45)' : '0 2px 4px rgba(40,28,18,.18)',
                  cursor: 'pointer',
                  transform: isSel ? 'scale(1.15)' : 'none',
                  transition: 'transform .12s',
                }}
                title={`${edge.id}-${sIdx + 1} · ${t.name}`} />
            );
          });
        })}
      </div>
    </div>
  );
}

function EdgeArrow({ angle }) {
  return (
    <svg width="10" height="10" viewBox="0 0 10 10" className="arrow">
      <g transform={`translate(5 5) rotate(${angle - 90})`}>
        <path d="M -3 0 L 3 0 M 1.5 -2 L 3 0 L 1.5 2" stroke="var(--ink-2)" strokeWidth="1.2" fill="none" strokeLinecap="round" strokeLinejoin="round"/>
      </g>
    </svg>
  );
}

Object.assign(window, { Stage, ConfigModal });
