/**
 * Πρόχειρο overlay για τη διάδοση ήχου.
 *
 * Πρώτη φάση: κανένα εργαλείο, καμία διεπαφή. Ζωγραφίζει τις ζώνες ώστε να
 * ελέγξουμε αν οι αριθμοί συμφωνούν με το μάτι, πριν χτιστεί οτιδήποτε από πάνω.
 * Μόνο για Κριτή — οι παίκτες δεν το ζωγραφίζουν ποτέ.
 */

import {
  computeAudibility, zoneIndex, colorForAudibility,
  SOUND_ZONES, SOUND_SCALE,
  WALL_MATERIALS, distanceSteps, stepsToMetres, invalidateSoundWalls
} from "./sound-propagation.mjs";

let _layer = null;
let _last = null;   // το τελευταίο αποτέλεσμα, για το explain()

function destroyLayer() {
  if (_layer) {
    _layer.destroy({ children: true });
    _layer = null;
  }
}

function getLayer() {
  if (_layer && !_layer.destroyed) return _layer;
  const parent = canvas.interface ?? canvas.stage;
  _layer = new PIXI.Container();
  _layer.eventMode = "none";
  _layer.zIndex = 900;
  parent.addChild(_layer);
  if (parent.sortableChildren !== undefined) parent.sortableChildren = true;
  return _layer;
}

/** Σβήνει ό,τι ζωγραφίστηκε. */
export function clear() {
  destroyLayer();
  _last = null;
}

/**
 * Υπολογίζει και ζωγραφίζει.
 *
 * Χωρίς ορίσματα παίρνει τη θέση του επιλεγμένου token.
 *   game.andragathima.sound.show({ intensity: 9 })
 */
export function show(opts = {}) {
  if (!game.user.isGM) return null;
  if (!canvas?.ready) {
    ui.notifications?.warn(game.i18n.localize("ANDRAGATHIMA.SoundCanvasNotReady"));
    return null;
  }

  let { x, y } = opts;
  if (x === undefined || y === undefined) {
    const token = canvas.tokens?.controlled?.[0];
    if (!token) {
      ui.notifications?.warn(game.i18n.localize("ANDRAGATHIMA.SoundPickTokenOrCoords"));
      return null;
    }
    x = token.center.x;
    y = token.center.y;
  }

  const t0 = performance.now();
  const result = computeAudibility({ ...opts, x, y });
  const elapsed = performance.now() - t0;

  draw(result);
  _last = result;

  console.log(
    `ANDRAGATHIMA | ήχος: Ένταση ${result.base} → ${result.cells.size} κελιά `
    + `σε ${elapsed.toFixed(0)} ms${result.truncated ? " (κόπηκε στο όριο)" : ""}`
  );

  return result;
}

function draw(result) {
  destroyLayer();
  const layer = getLayer();
  const { cells, cellSize, origin } = result;
  const half = cellSize / 2;
  const key = (i, j) => (i + 4096) * 8192 + (j + 4096);

  // 1. Γέμισμα: ένα Graphics ανά μονάδα Ακουστότητας, ώστε να φαίνεται και η
  //    παραμικρή πτώση - μια πόρτα −3 αλλάζει τρία χρώματα, όχι καμία ζώνη.
  const byLevel = new Map();
  for (const node of cells.values()) {
    const lvl = Math.round(node.a);
    if (lvl < 1) continue;
    let g = byLevel.get(lvl);
    if (!g) {
      g = new PIXI.Graphics();
      g.beginFill(colorForAudibility(lvl), 0.30);
      byLevel.set(lvl, g);
    }
    g.drawRect(node.px - half, node.py - half, cellSize, cellSize);
  }
  // Από το ασθενέστερο προς το δυνατότερο
  for (const lvl of [...byLevel.keys()].sort((a, b) => a - b)) {
    const g = byLevel.get(lvl);
    g.endFill();
    layer.addChild(g);
  }

  // 2. Περιγράμματα στα τέσσερα όρια του πίνακα «Τι μαθαίνεις». Το γέμισμα
  //    δίνει λεπτομέρεια, η γραμμή δίνει το νόημα.
  const contour = new PIXI.Graphics();
  contour.lineStyle(2, 0x1a1a1a, 0.55);
  for (const node of cells.values()) {
    const z = zoneIndex(node.a);
    if (z < 0) continue;
    const x0 = node.px - half, y0 = node.py - half;
    const neighbours = [
      [node.i, node.j - 1, x0, y0, x0 + cellSize, y0],                       // πάνω
      [node.i, node.j + 1, x0, y0 + cellSize, x0 + cellSize, y0 + cellSize], // κάτω
      [node.i - 1, node.j, x0, y0, x0, y0 + cellSize],                       // αριστερά
      [node.i + 1, node.j, x0 + cellSize, y0, x0 + cellSize, y0 + cellSize]  // δεξιά
    ];
    for (const [ni, nj, ax, ay, bx, by] of neighbours) {
      const other = cells.get(key(ni, nj));
      const oz = other ? zoneIndex(other.a) : -1;
      if (oz === z) continue;
      // Μόνο μία φορά ανά ακμή: τη ζωγραφίζει η δυνατότερη πλευρά
      if (oz > z) continue;
      contour.moveTo(ax, ay).lineTo(bx, by);
    }
  }
  layer.addChild(contour);

  // 3. Η πηγή
  const dot = new PIXI.Graphics();
  dot.lineStyle(3, 0x000000, 0.8).beginFill(0xffffff, 0.9)
    .drawCircle(origin.x, origin.y, Math.max(6, cellSize * 0.12)).endFill();
  layer.addChild(dot);
}

/**
 * Ζωγραφίζει τη διαδρομή που ακολούθησε ο ήχος ως ένα σημείο: το «τεντωμένο
 * σκοινί», με κόκκινο σε κάθε γωνία και γαλάζιο σε κάθε εμπόδιο που διαπέρασε.
 * Έτσι φαίνεται αν οι γωνίες μετριούνται σωστά.
 *
 * Χωρίς ορίσματα παίρνει το επιλεγμένο token.
 */
export function path(x, y) {
  if (!_last) {
    console.warn("ANDRAGATHIMA | Τρέξε πρώτα show().");
    return null;
  }
  const node = nodeAt(x, y);
  if (!node) {
    console.log("ANDRAGATHIMA | ήχος: τίποτα δεν φτάνει εκεί.");
    return null;
  }

  // Ανακατασκευή: μαζεύουμε τα «καρφιά» του σκοινιού από τον στόχο προς την πηγή
  const pts = [{ x: node.px, y: node.py, via: "target" }];
  let cur = node;
  while (cur) {
    const last = pts[pts.length - 1];
    if (cur.pvx !== last.x || cur.pvy !== last.y) {
      pts.push({ x: cur.pvx, y: cur.pvy, via: cur.via });
    }
    cur = cur.prev;
  }

  const layer = getLayer();
  const g = new PIXI.Graphics();
  g.lineStyle(4, 0xffffff, 0.9);
  g.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) g.lineTo(pts[i].x, pts[i].y);

  const r = Math.max(5, (canvas.grid?.size ?? 100) * 0.1);
  for (const pt of pts) {
    if (pt.via === "corner") g.lineStyle(0).beginFill(0xe02a1a, 1).drawCircle(pt.x, pt.y, r).endFill();
    else if (pt.via === "wall") g.lineStyle(0).beginFill(0x3aa0ff, 1).drawCircle(pt.x, pt.y, r).endFill();
  }
  layer.addChild(g);

  // Πόσα σκαλιά γλίτωσε η διαδρομή επειδή πέρασε μέσα από στοά
  const metres = node.before
    + Math.hypot(node.px - node.pvx, node.py - node.pvy) * _last.metresPerPixel;
  const saved = Math.round(distanceSteps(metres) - node.dist);

  console.log(
    `ANDRAGATHIMA | διαδρομή: ${pts.length - 2} καρφιά, `
    + `${node.corners} γωνίες, εμπόδια ${node.walls}, `
    + `στοά ${saved ? `−${saved} σκαλιά` : "καμία"}`
  );
  return { points: pts, corners: node.corners, walls: node.walls, corridorSaved: saved };
}

/** Υπάρχει υπολογισμένο πεδίο; */
export function hasResult() {
  return !!_last;
}

/**
 * Η Ακουστότητα σε ένα σημείο, χωρίς τροποποιητές ακροατή.
 * null αν δεν φτάνει τίποτα ή δεν έχει υπολογιστεί πεδίο.
 */
export function audibilityAt(x, y) {
  if (!_last) return null;
  const node = nodeAt(x, y);
  return node ? node.a : null;
}

/** Ο κόμβος στο σημείο, ή στο επιλεγμένο token αν δεν δοθεί σημείο. */
function nodeAt(x, y) {
  if (x === undefined || y === undefined) {
    const token = canvas.tokens?.controlled?.[0];
    if (!token) return null;
    x = token.center.x;
    y = token.center.y;
  }
  const { cells, cellSize, origin } = _last;
  const i = Math.round((x - origin.x) / cellSize);
  const j = Math.round((y - origin.y) / cellSize);
  return cells.get((i + 4096) * 8192 + (j + 4096)) ?? null;
}

/**
 * Η ανάλυση ενός σημείου: από τι προέκυψε ο αριθμός.
 * Χωρίς ορίσματα χρησιμοποιεί τη θέση του επιλεγμένου token.
 */
export function explain(x, y) {
  if (!_last) {
    console.warn("ANDRAGATHIMA | Δεν έχει υπολογιστεί τίποτα ακόμη. Τρέξε show() πρώτα.");
    return null;
  }
  const base = _last.base;
  const node = nodeAt(x, y);

  if (!node) {
    console.log("ANDRAGATHIMA | ήχος: τίποτα δεν φτάνει εδώ.");
    return { audibility: 0, reaches: false };
  }

  const metres = node.before
    + Math.hypot(node.px - node.pvx, node.py - node.pvy) * _last.metresPerPixel;
  // Το κόστος απόστασης είναι μαζεμένο κατά μήκος της διαδρομής, με τα σκέλη
  // μέσα σε στοά χρεωμένα στο μισό. Δείχνουμε και πόσο χάρισε η στοά.
  const steps = Math.ceil(node.dist);
  const saved = Math.round(distanceSteps(metres) - node.dist);
  const breakdown = {
    base,
    distanceSteps: -steps,
    metres: Math.round(metres),
    walls: node.walls,
    corners: -node.corners,
    corridorSaved: saved,
    inCorridor: !!node.corridor,
    audibility: Math.round(node.a)
  };

  console.log(
    `ANDRAGATHIMA | ήχος: ${base} + 1 (ένταση)`
    + ` − ${steps} (σκαλιά, ${breakdown.metres} m`
    + `${saved ? `, −${saved} χάρη στη στοά` : ""})`
    + `${node.walls ? ` ${node.walls} (εμπόδια)` : ""}`
    + `${node.corners ? ` − ${node.corners} (γωνίες)` : ""}`
    + ` = ${breakdown.audibility}`
  );

  return breakdown;
}

/** Το δημόσιο API, κρεμασμένο στο game.andragathima.sound */
export const soundApi = {
  show, clear, explain, path,
  compute: computeAudibility,
  invalidate: invalidateSoundWalls,
  MATERIALS: WALL_MATERIALS,
  SCALE: SOUND_SCALE,
  ZONES: SOUND_ZONES,
  stepsToMetres,

  /** Βάφει έναν τοίχο με υλικό: setMaterial(wall, "iron") */
  async setMaterial(wall, material) {
    if (!(material in WALL_MATERIALS)) {
      ui.notifications?.error(game.i18n.format("ANDRAGATHIMA.SoundUnknownMaterial", { material }));
      return;
    }
    const doc = wall.document ?? wall;
    await doc.setFlag("andragathima", "soundMaterial", material);
    invalidateSoundWalls();
  },

  /** Βάφει όλους τους επιλεγμένους τοίχους μαζί. */
  async setMaterialOnSelected(material) {
    const walls = canvas.walls?.controlled ?? [];
    if (!walls.length) {
      ui.notifications?.warn(game.i18n.localize("ANDRAGATHIMA.SoundNoWallsSelected"));
      return;
    }
    for (const w of walls) await this.setMaterial(w, material);
    ui.notifications?.info(game.i18n.format("ANDRAGATHIMA.SoundWallsSet",
      { count: walls.length, material }));
  }
};
