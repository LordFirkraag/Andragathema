/**
 * Το εργαλείο διάδοσης ήχου: κουμπί στη μπάρα, δίπλα στα Measured Templates.
 *
 * Η πηγή είναι ένα σημείο της σκηνής, όχι token — οι περισσότεροι ήχοι δεν
 * βγαίνουν από μάρκα: πόρτα που σπάει, παγίδα, στοά που καταρρέει. Μένει
 * αποθηκευμένη σε flag της σκηνής, άρα επιβιώνει σε F5 και αλλαγή σκηνής.
 *
 * Μόνο για Κριτή. Οι παίκτες δεν το ζωγραφίζουν ποτέ και δεν βλέπουν το κουμπί.
 */

import { show as drawField, clear as clearField, audibilityAt } from "./sound-overlay.mjs";
import { SOUND_SCALE, colorForAudibility } from "./sound-propagation.mjs";

const SCOPE = "andragathima";
const FLAG = "soundSource";
const TOOL = "andragathima-sound";

// Σημάδι «υπολογίζω τώρα», γραμμένο στον browser πριν ξεκινήσει ο υπολογισμός
// και σβησμένο μόλις τελειώσει. Αν το βρούμε να έχει μείνει, ο προηγούμενος
// υπολογισμός δεν τελείωσε ποτέ - κόλλησε ή κράσαρε η καρτέλα - και τότε δεν
// τον ξαναδοκιμάζουμε αυτόματα. Αλλιώς η σκηνή δεν θα άνοιγε ποτέ ξανά.
const GUARD = "andragathima.soundBusy";

const DEFAULTS = {
  intensity: 9,
  sourceMod: 0,
  envMod: 0,
  vibration: false
};

/** Τα πέντε ονόματα του κανόνα, για το μενού. */
const NAMED_LEVELS = [
  { value: 1, key: "ANDRAGATHIMA.SoundLevelWhisper" },
  { value: 4, key: "ANDRAGATHIMA.SoundLevelTalk" },
  { value: 5, key: "ANDRAGATHIMA.SoundLevelNoise" },
  { value: 7, key: "ANDRAGATHIMA.SoundLevelRacket" },
  { value: 9, key: "ANDRAGATHIMA.SoundLevelUproar" }
];

let _labelLayer = null;
// Το ανοιχτό παράθυρο ρυθμίσεων, ώστε να μην ανοίγει δεύτερο
let _configApp = null;
// Το κουμπί «οπλίζει» το επόμενο αριστερό κλικ. Έτσι δεν γινόμαστε επιλέξιμο
// εργαλείο, άρα δεν παλεύουμε με το layer των templates για το ίδιο κλικ.
let _armed = false;

/* -------------------------------------------- */
/*  Η πηγή                                       */
/* -------------------------------------------- */

function getSource() {
  return canvas.scene?.getFlag(SCOPE, FLAG) ?? null;
}

async function setSource(data) {
  if (!canvas.scene) return;
  await canvas.scene.setFlag(SCOPE, FLAG, data);
}

async function removeSource() {
  if (!canvas.scene) return;
  await canvas.scene.unsetFlag(SCOPE, FLAG);
}

function armPlacement() {
  _armed = true;
  ui.notifications?.info(game.i18n.localize("ANDRAGATHIMA.SoundClickToPlace"));
}

/* -------------------------------------------- */
/*  Σχεδίαση                                     */
/* -------------------------------------------- */

function guardRead() {
  try { return window.localStorage?.getItem(GUARD) ?? null; } catch (_) { return null; }
}
function guardSet(v) {
  try {
    if (v === null) window.localStorage?.removeItem(GUARD);
    else window.localStorage?.setItem(GUARD, v);
  } catch (_) {}
}

/** Ξαναϋπολογίζει και ζωγραφίζει τα πάντα. */
export function refresh() {
  if (!game.user.isGM || !canvas?.ready) return;
  const src = getSource();
  if (!src) {
    clearField();
    clearLabels();
    guardSet(null);
    return;
  }

  guardSet(canvas.scene?.id ?? "?");
  try {
    // Απλώνουμε τον υπολογισμό τόσο κάτω από το ακουστό όσο χρειάζεται για το
    // καλύτερο αυτί της σκηνής. Χωρίς τέτοιο token το κατώφλι μένει στο 1 και
    // δεν πληρώνουμε τίποτα· η βαφή σταματάει ούτως ή άλλως στο 1.
    const bonus = bestListenerBonus();
    const floor = 1 - bonus;
    drawField({ ...src, floor, maxCells: bonus > 0 ? 40000 : 20000 });
    refreshLabels();
  } catch (err) {
    clearField();
    clearLabels();
    console.error("ANDRAGATHIMA | ο υπολογισμός του ήχου απέτυχε", err);
    ui.notifications?.error(game.i18n.localize("ANDRAGATHIMA.SoundComputeFailed"));
  } finally {
    guardSet(null);
  }
}

/**
 * Η ανανέωση στο άνοιγμα της σκηνής. Καθυστερημένη, ώστε ο καμβάς να προλάβει να
 * σταθεί στα πόδια του πρώτα, και με έλεγχο του σημαδιού: αν ο προηγούμενος
 * υπολογισμός δεν τελείωσε, η πηγή μένει αζωγράφιστη αντί να πάρει μαζί της και
 * το φόρτωμα της σκηνής.
 */
function refreshOnLoad() {
  if (!game.user.isGM) return;
  if (guardRead() !== null) {
    guardSet(null);
    if (getSource()) {
      ui.notifications?.warn(
        game.i18n.localize("ANDRAGATHIMA.SoundPreviousIncomplete")
      );
    }
    return;
  }
  setTimeout(() => { if (canvas?.ready) refresh(); }, 250);
}

/** Μόνο οι αριθμοί δίπλα στα token. Φθηνό: απλή αναζήτηση ανά token. */
export function refreshLabels() {
  clearLabels();
  if (!game.user.isGM || !canvas?.ready || !getSource()) return;

  const parent = canvas.interface ?? canvas.stage;
  _labelLayer = new PIXI.Container();
  _labelLayer.eventMode = "none";
  _labelLayer.zIndex = 910;
  parent.addChild(_labelLayer);

  for (const token of (canvas.tokens?.placeables ?? [])) {
    const base = audibilityAt(token.center.x, token.center.y);
    const bonus = listenerBonus(token.actor);
    const total = base === null ? null : Math.round(base + bonus);

    const reaches = total !== null && total >= 1;
    const text = reaches ? String(total) : "–";

    const label = new PIXI.Text(text, {
      fontFamily: "Signika, sans-serif",
      fontSize: Math.max(16, (canvas.grid?.size ?? 100) * 0.26),
      fontWeight: "bold",
      fill: reaches ? colorForAudibility(total) : 0x888888,
      stroke: 0x000000,
      strokeThickness: 4
    });
    label.anchor.set(0.5, 1);
    label.x = token.center.x;
    label.y = token.y - 4;
    _labelLayer.addChild(label);
  }
}

function clearLabels() {
  if (_labelLayer) {
    _labelLayer.destroy({ children: true });
    _labelLayer = null;
  }
}

/**
 * Οι τροποποιητές του ακροατή που μπορούμε να διαβάσουμε μόνοι μας από το φύλλο.
 * Τα υπόλοιπα (αυτί στην πόρτα, κοιμάται, τρέχει) τα κρίνεις εσύ στο τραπέζι.
 */
/** Το μεγαλύτερο μπόνους ακρόασης ανάμεσα στα token της σκηνής. */
function bestListenerBonus() {
  let best = 0;
  for (const token of (canvas.tokens?.placeables ?? [])) {
    const b = listenerBonus(token.actor);
    if (b > best) best = b;
  }
  return best;
}

function listenerBonus(actor) {
  if (!actor) return 0;
  let bonus = 0;

  const sof = actor.system?.abilities?.sof?.mod ?? 0;
  if (sof >= 3) bonus += 1;
  else if (sof <= -3) bonus -= 1;

  const skill = actor.system?.skills?.oxeia_akoi;
  if (skill?.hasSkill && (skill.level ?? 0) > 0) bonus += 2;

  return bonus;
}

/* -------------------------------------------- */
/*  Το παράθυρο ρυθμίσεων                        */
/* -------------------------------------------- */

export function openConfig() {
  const src = getSource();
  if (!src) {
    ui.notifications?.warn(game.i18n.localize("ANDRAGATHIMA.SoundPlaceSourceFirst"));
    return;
  }

  // Ένα παράθυρο τη φορά
  if (_configApp?.rendered) {
    _configApp.bringToTop();
    return;
  }

  const scaleRows = SOUND_SCALE.map(e => {
    const named = NAMED_LEVELS.find(n => n.value === e.step);
    const metres = e.metres >= 1000 ? `${e.metres / 1000} km` : `${e.metres} m`;
    const sel = e.step === src.intensity ? " selected" : "";
    return `<option value="${e.step}"${sel}>${e.step} — ${metres}${named ? ` (${game.i18n.localize(named.key)})` : ""}</option>`;
  }).join("");

  const content = `
    <form class="andragathima-sound-config">
      <div class="form-group">
        <label>${game.i18n.localize("ANDRAGATHIMA.SoundIntensity")}</label>
        <select name="intensity">${scaleRows}</select>
      </div>
      <p class="notes andragathima-sound-wide" style="${(src.intensity ?? 0) >= 10 ? "" : "display:none"}">
        <i class="fas fa-triangle-exclamation"></i>
        ${game.i18n.localize("ANDRAGATHIMA.SoundIntensityWarning")}
      </p>
      <div class="form-group">
        <label>${game.i18n.localize("ANDRAGATHIMA.SoundSourceMods")}</label>
        <input type="number" name="sourceMod" value="${src.sourceMod ?? 0}" step="1"/>
      </div>
      <p class="notes">${game.i18n.localize("ANDRAGATHIMA.SoundSourceModsNote")}</p>
      <div class="form-group">
        <label>${game.i18n.localize("ANDRAGATHIMA.SoundEnvironment")}</label>
        <select name="envMod">
          <option value="1"${src.envMod === 1 ? " selected" : ""}>${game.i18n.localize("ANDRAGATHIMA.SoundEnvPlus1")}</option>
          <option value="0"${(src.envMod ?? 0) === 0 ? " selected" : ""}>${game.i18n.localize("ANDRAGATHIMA.SoundEnvZero")}</option>
          <option value="-1"${src.envMod === -1 ? " selected" : ""}>${game.i18n.localize("ANDRAGATHIMA.SoundEnvMinus1")}</option>
          <option value="-2"${src.envMod === -2 ? " selected" : ""}>${game.i18n.localize("ANDRAGATHIMA.SoundEnvMinus2")}</option>
          <option value="-3"${src.envMod === -3 ? " selected" : ""}>${game.i18n.localize("ANDRAGATHIMA.SoundEnvMinus3")}</option>
          <option value="-5"${src.envMod === -5 ? " selected" : ""}>${game.i18n.localize("ANDRAGATHIMA.SoundEnvMinus5")}</option>
        </select>
      </div>
      <div class="form-group">
        <label>${game.i18n.localize("ANDRAGATHIMA.SoundVibration")}</label>
        <input type="checkbox" name="vibration" ${src.vibration ? "checked" : ""}/>
      </div>
      <p class="notes">${game.i18n.localize("ANDRAGATHIMA.SoundVibrationNote")}</p>
      <button type="button" class="andragathima-sound-apply">
        <i class="fas fa-check"></i> ${game.i18n.localize("ANDRAGATHIMA.SoundApply")}
      </button>
    </form>`;

  _configApp = new Dialog({
    title: game.i18n.localize("ANDRAGATHIMA.SoundSourceTitle"),
    content,
    buttons: {
      remove: {
        icon: '<i class="fas fa-trash"></i>',
        label: game.i18n.localize("ANDRAGATHIMA.SoundSourceRemove"),
        callback: async () => {
          await removeSource();
          refresh();
        }
      },
      close: {
        icon: '<i class="fas fa-xmark"></i>',
        label: game.i18n.localize("ANDRAGATHIMA.SoundSourceClose")
      }
    },
    default: "close",
    // Η Εφαρμογή είναι κουμπί μέσα στη φόρμα, όχι κουμπί του Dialog: τα κουμπιά
    // του Dialog κλείνουν πάντα το παράθυρο μόλις τρέξει το callback τους.
    render: (html) => {
      const root = html[0] ?? html;
      const form = root.querySelector("form");
      root.querySelector(".andragathima-sound-apply")
        ?.addEventListener("click", () => applyForm(form));

      // Η προειδοποίηση για τις Εντάσεις 10-12 εμφανίζεται με την επιλογή, χωρίς
      // να χρειάζεται Εφαρμογή — αλλιώς δεν θα τη δει ποτέ όποιος τις διαλέξει.
      const warn = root.querySelector(".andragathima-sound-wide");
      form?.intensity?.addEventListener("change", (ev) => {
        if (warn) warn.style.display = Number(ev.target.value) >= 10 ? "" : "none";
      });
    },
    close: () => { _configApp = null; }
  }).render(true);
}

/** Διαβάζει τη φόρμα και ξαναζωγραφίζει, χωρίς να κλείσει το παράθυρο. */
async function applyForm(form) {
  if (!form) return;
  const src = getSource();
  if (!src) return;
  await setSource({
    ...src,
    intensity: Number(form.intensity.value),
    sourceMod: Number(form.sourceMod.value) || 0,
    envMod: Number(form.envMod.value) || 0,
    vibration: form.vibration.checked
  });
  refresh();
}

/* -------------------------------------------- */
/*  Τοποθέτηση                                   */
/* -------------------------------------------- */

async function onCanvasPointerDown(event) {
  if (!_armed || !game.user.isGM) return;
  if ((event.button ?? event.data?.button) !== 0) return;

  let pos;
  try { pos = event.getLocalPosition(canvas.stage); } catch (_) { return; }

  _armed = false;
  try { event.stopPropagation(); } catch (_) {}

  const src = getSource();
  await setSource({ ...DEFAULTS, ...(src ?? {}), x: pos.x, y: pos.y });
  refresh();
  openConfig();
}

function attachCanvasListener() {
  if (!canvas?.stage) return;
  canvas.stage.off("pointerdown", onCanvasPointerDown);
  canvas.stage.on("pointerdown", onCanvasPointerDown);
}

/* -------------------------------------------- */
/*  Καταχώριση                                   */
/* -------------------------------------------- */

/** Προσθέτει τα εργαλεία στην ομάδα των Measured Templates. */
function addTools(controls) {
  if (!game.user.isGM) return;

  // Το v13 δίνει αντικείμενο με κλειδιά, παλιότερες εκδόσεις πίνακα
  const group = Array.isArray(controls)
    ? controls.find(c => c.name === "measure" || c.name === "templates")
    : (controls.templates ?? controls.measure);
  if (!group) return;

  // Το v13 ταξινομεί τα εργαλεία με το order· χωρίς αυτό δεν εμφανίζονται σωστά.
  // Μόνο onChange, ποτέ και onClick μαζί: το v13 καλεί και τα δύο, κι έτσι κάθε
  // πάτημα έτρεχε δύο φορές - δύο παράθυρα ρυθμίσεων από το ίδιο κλικ.
  let order = 900;
  const tools = [
    {
      name: TOOL,
      title: game.i18n.localize("ANDRAGATHIMA.SoundToolPlace"),
      icon: "fas fa-volume-high",
      button: true,
      visible: true,
      order: order++,
      onChange: () => armPlacement()
    },
    {
      name: `${TOOL}-config`,
      title: game.i18n.localize("ANDRAGATHIMA.SoundToolSettings"),
      icon: "fas fa-sliders",
      button: true,
      visible: true,
      order: order++,
      onChange: () => openConfig()
    },
    {
      name: `${TOOL}-clear`,
      title: game.i18n.localize("ANDRAGATHIMA.SoundToolClear"),
      icon: "fas fa-eraser",
      button: true,
      visible: true,
      order: order++,
      onChange: async () => { await removeSource(); refresh(); }
    }
  ];

  if (Array.isArray(group.tools)) {
    for (const t of tools) if (!group.tools.some(x => x.name === t.name)) group.tools.push(t);
  } else if (group.tools && typeof group.tools === "object") {
    for (const t of tools) if (!(t.name in group.tools)) group.tools[t.name] = t;
  }
}

/** Καλείται μία φορά κατά την εκκίνηση. */
export function registerSoundTool() {
  Hooks.on("getSceneControlButtons", addTools);

  Hooks.on("canvasReady", () => {
    attachCanvasListener();
    refreshOnLoad();
  });

  // Αν η μπάρα έχει ήδη στηθεί όταν φτάνουμε εδώ, τα κουμπιά μας λείπουν από
  // αυτήν. Το v13 τρέχει το hook μόνο στο initialize(), όχι σε κάθε render.
  if (ui.controls) {
    if (typeof ui.controls.initialize === "function") ui.controls.initialize();
    else if (ui.controls.rendered) ui.controls.render(true);
  }
  if (canvas?.ready) { attachCanvasListener(); refreshOnLoad(); }

  // Οι τοίχοι και οι πόρτες αλλάζουν το ίδιο το πεδίο: πλήρης υπολογισμός.
  const onWalls = () => { if (getSource()) refresh(); };
  Hooks.on("createWall", onWalls);
  Hooks.on("updateWall", onWalls);
  Hooks.on("deleteWall", onWalls);

  // Η μετακίνηση token δεν αλλάζει το πεδίο, μόνο ποιος στέκεται πού:
  // ξαναγράφουμε μόνο τους αριθμούς, στο τέλος της κίνησης.
  Hooks.on("updateToken", (doc, changed) => {
    if (!getSource()) return;
    if (changed.x === undefined && changed.y === undefined) return;
    refreshLabels();
  });
  // Νέο ή χαμένο token μπορεί να αλλάξει το καλύτερο αυτί της σκηνής, άρα και
  // το κατώφλι του υπολογισμού: εδώ χρειάζεται πλήρης ανανέωση.
  Hooks.on("createToken", () => { if (getSource()) refresh(); });
  Hooks.on("deleteToken", () => { if (getSource()) refresh(); });
}

export const soundToolApi = { refresh, refreshLabels, openConfig, getSource, setSource, removeSource };
