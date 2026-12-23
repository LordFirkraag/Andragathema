/**
 * Κάδος ανακύκλωσης αντικειμένων.
 *
 * Το ✕ στο inventory διέγραφε οριστικά: ένα λάθος κλικ και το αντικείμενο
 * χανόταν, με όλα του τα στοιχεία (ποσότητα, περιγραφή, effects, χειροποίητες
 * αλλαγές). Τώρα το ✕ κρατά πρώτα ένα πλήρες αντίγραφο στον κάδο του ίδιου του
 * actor και ο παίκτης μπορεί να το επαναφέρει.
 *
 * Ο κάδος ζει σε flag του actor (`flags.andragathima.recycleBin`) και όχι σε
 * world setting: έτσι τον γράφει ο ίδιος ο ιδιοκτήτης του χαρακτήρα, χωρίς να
 * χρειάζεται δικαιώματα GM, και ακολουθεί τον actor σε εξαγωγή/αντιγραφή.
 */

const SCOPE = "andragathima";
const BIN_FLAG = "recycleBin";

/** Πόσα αντικείμενα κρατάει ο κάδος πριν αρχίσει να ξεχνά τα παλαιότερα. */
export const RECYCLE_BIN_LIMIT = 30;

/* -------------------------------------------- */

/**
 * Τα περιεχόμενα του κάδου ενός actor, από το πιο πρόσφατο προς τα παλιά.
 * @param {Actor} actor
 * @returns {object[]}
 */
export function getRecycleBin(actor) {
  const bin = actor?.getFlag(SCOPE, BIN_FLAG);
  // Το flag μπορεί να έχει γραφτεί ως object από παλιότερη μορφή ή από merge.
  if (Array.isArray(bin)) return bin;
  if (bin && typeof bin === "object") return Object.values(bin);
  return [];
}

/* -------------------------------------------- */

/**
 * Βάλε ένα αντικείμενο στον κάδο. Δεν το διαγράφει — αυτό το κάνει ο καλών.
 * @param {Item} item
 * @returns {Promise<boolean>}   Αν μπήκε όντως στον κάδο.
 */
export async function recycleItem(item) {
  const actor = item?.parent;
  if (!actor?.isOwner) return false;

  const entry = {
    id: foundry.utils.randomID(),
    deletedAt: Date.now(),
    deletedBy: game.user?.name ?? "",
    name: item.name,
    img: item.img,
    type: item.type,
    quantity: item.system?.quantity ?? null,
    data: item.toObject()
  };

  const bin = [entry, ...getRecycleBin(actor)].slice(0, RECYCLE_BIN_LIMIT);
  try {
    await actor.setFlag(SCOPE, BIN_FLAG, bin);
  } catch (err) {
    // Αν ο κάδος δεν γράφεται, η διαγραφή προχωρά κανονικά: δεν κρατάμε όμηρο
    // την ενέργεια του χρήστη για χάρη του δικτύου ασφαλείας.
    console.warn("ANDRAGATHIMA | Ο κάδος ανακύκλωσης δεν γράφτηκε", err);
    return false;
  }
  RecycleBinApplication.refresh(actor);
  return true;
}

/* -------------------------------------------- */

/**
 * Επανάφερε μια εγγραφή του κάδου πάνω στον actor.
 * @param {Actor} actor
 * @param {string} entryId
 * @returns {Promise<Item|null>}
 */
export async function restoreRecycled(actor, entryId) {
  const bin = getRecycleBin(actor);
  const entry = bin.find(e => e.id === entryId);
  if (!entry?.data) return null;

  const data = foundry.utils.deepClone(entry.data);
  let created = null;
  try {
    // keepId: αν το παλιό _id είναι ελεύθερο, το αντικείμενο γυρίζει με την
    // ίδια ταυτότητα και ό,τι το δείχνει (π.χ. quick slots) ξαναβρίσκει τον
    // δρόμο του. Αν είναι πιασμένο, ξαναδοκιμάζουμε χωρίς αυτό.
    created = (await actor.createEmbeddedDocuments("Item", [data], { keepId: true }))?.[0] ?? null;
  } catch (_) {
    delete data._id;
    created = (await actor.createEmbeddedDocuments("Item", [data]))?.[0] ?? null;
  }
  if (!created) return null;

  await actor.setFlag(SCOPE, BIN_FLAG, bin.filter(e => e.id !== entryId));
  RecycleBinApplication.refresh(actor);
  return created;
}

/* -------------------------------------------- */

/**
 * Πέταξε οριστικά μία εγγραφή, ή ολόκληρο τον κάδο.
 * @param {Actor} actor
 * @param {string|null} entryId   null = άδειασμα του κάδου.
 */
export async function purgeRecycled(actor, entryId = null) {
  const bin = getRecycleBin(actor);
  const next = entryId === null ? [] : bin.filter(e => e.id !== entryId);
  await actor.setFlag(SCOPE, BIN_FLAG, next);
  RecycleBinApplication.refresh(actor);
}

/* -------------------------------------------- */

/**
 * Το παράθυρο του κάδου.
 *
 * Κρατάμε μόνοι μας ποια παράθυρα είναι ανοιχτά, ώστε μια διαγραφή ή επαναφορά
 * να τα ανανεώνει χωρίς να χρειάζεται hook σε κάθε updateActor.
 */
export class RecycleBinApplication extends Application {

  /** @type {Map<string, RecycleBinApplication>} actorId → ανοιχτό παράθυρο */
  static _open = new Map();

  constructor(actor, options = {}) {
    super(options);
    this.actor = actor;
  }

  /** @override */
  static get defaultOptions() {
    return foundry.utils.mergeObject(super.defaultOptions, {
      classes: ["andragathima", "sheet", "recycle-bin"],
      template: "systems/andragathima/templates/actor/recycle-bin.html",
      width: 420,
      height: 460,
      resizable: true,
      scrollY: [".recycle-bin-list"]
    });
  }

  /** @override */
  get id() {
    return `andragathima-recycle-bin-${this.actor.id}`;
  }

  /** @override */
  get title() {
    return game.i18n.format("ANDRAGATHIMA.RecycleBinTitle", { name: this.actor.name });
  }

  /** Ανανέωσε το ανοιχτό παράθυρο αυτού του actor, αν υπάρχει. */
  static refresh(actor) {
    const app = RecycleBinApplication._open.get(actor?.id);
    if (app?.rendered) app.render(false);
  }

  /** Άνοιξέ το, ή φέρ' το μπροστά αν είναι ήδη ανοιχτό. */
  static open(actor) {
    const existing = RecycleBinApplication._open.get(actor.id);
    if (existing) return existing.render(true, { focus: true });
    return new RecycleBinApplication(actor).render(true);
  }

  /** @override */
  async _render(force, options = {}) {
    RecycleBinApplication._open.set(this.actor.id, this);
    return super._render(force, options);
  }

  /** @override */
  async close(options = {}) {
    RecycleBinApplication._open.delete(this.actor.id);
    return super.close(options);
  }

  /** @override */
  getData(options) {
    const entries = getRecycleBin(this.actor).map(entry => ({
      ...entry,
      when: this._formatWhen(entry.deletedAt),
      showQuantity: Number.isFinite(entry.quantity) && entry.quantity > 1
    }));
    return {
      actor: this.actor,
      entries,
      isEmpty: entries.length === 0,
      limit: RECYCLE_BIN_LIMIT,
      isOwner: this.actor.isOwner
    };
  }

  /** Πότε διαγράφηκε, σε μορφή που διαβάζεται με μια ματιά. */
  _formatWhen(ms) {
    if (!ms) return "";
    const minutes = Math.floor((Date.now() - ms) / 60000);
    if (minutes < 1) return game.i18n.localize("ANDRAGATHIMA.RecycleBinJustNow");
    if (minutes < 60) return game.i18n.format("ANDRAGATHIMA.RecycleBinMinutesAgo", { n: minutes });
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return game.i18n.format("ANDRAGATHIMA.RecycleBinHoursAgo", { n: hours });
    return new Date(ms).toLocaleDateString();
  }

  /** @override */
  activateListeners(html) {
    super.activateListeners(html);

    html.find("[data-action='restore']").click(async (event) => {
      event.preventDefault();
      const entryId = event.currentTarget.closest("[data-entry-id]")?.dataset.entryId;
      const item = await restoreRecycled(this.actor, entryId);
      if (item) ui.notifications.info(game.i18n.format("ANDRAGATHIMA.RecycleBinRestored", { name: item.name }));
    });

    html.find("[data-action='purge']").click(async (event) => {
      event.preventDefault();
      const row = event.currentTarget.closest("[data-entry-id]");
      const entryId = row?.dataset.entryId;
      const name = row?.dataset.entryName ?? "";
      const confirmed = await Dialog.confirm({
        title: game.i18n.localize("ANDRAGATHIMA.RecycleBinPurge"),
        content: `<p>${game.i18n.format("ANDRAGATHIMA.RecycleBinPurgeConfirm", { name })}</p>`,
        yes: () => true,
        no: () => false
      });
      if (confirmed) await purgeRecycled(this.actor, entryId);
    });

    html.find("[data-action='empty']").click(async (event) => {
      event.preventDefault();
      const confirmed = await Dialog.confirm({
        title: game.i18n.localize("ANDRAGATHIMA.RecycleBinEmpty"),
        content: `<p>${game.i18n.localize("ANDRAGATHIMA.RecycleBinEmptyConfirm")}</p>`,
        yes: () => true,
        no: () => false
      });
      if (confirmed) await purgeRecycled(this.actor, null);
    });
  }
}
