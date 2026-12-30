/**
 * Τα είδη ζημιάς, σε ένα σημείο.
 *
 * Ο πίνακας ήταν αντιγραμμένος σε τέσσερα αρχεία (config, andragathima,
 * actor-sheet, item) και κάθε νέο είδος ξεχνιόταν σε κάποιο από αυτά.
 */

/** Είδη με αντίστοιχη αντίσταση — τροφοδοτούν πανοπλίες και αντιστάσεις ηθοποιού. */
export const RESISTED_DAMAGE_TYPES = {
  "diatrisi": "ANDRAGATHIMA.DamageDiatrisi",
  "kroysi": "ANDRAGATHIMA.DamageKroysi",
  "tomi": "ANDRAGATHIMA.DamageTomi",
  "diatrisi_kroysi": "ANDRAGATHIMA.DamageDiatrisiKroysi",
  "diatrisi_tomi": "ANDRAGATHIMA.DamageDiatrisiTomi",
  "kroysi_tomi": "ANDRAGATHIMA.DamageKroysiTomi",
  "diatrisi_kroysi_tomi": "ANDRAGATHIMA.DamageDiatrisiKroysiTomi",
  "keravnos": "ANDRAGATHIMA.DamageKeravnos",
  "oxy": "ANDRAGATHIMA.DamageOxy",
  "fotia": "ANDRAGATHIMA.DamageFotia",
  "psyxos": "ANDRAGATHIMA.DamagePsyxos",
  "magiki": "ANDRAGATHIMA.DamageMagiki",
  "synthlipsi": "ANDRAGATHIMA.DamageSynthlipsi"
};

/** Είδη χωρίς αντίσταση, που δίνονται μόνο μέσω effects. */
export const UNRESISTED_DAMAGE_TYPES = {
  "mental": "ANDRAGATHIMA.DamageMental",
  "desecration": "ANDRAGATHIMA.DamageDesecration"
};

/** Όλα όσα μπορεί να χρειαστεί να μεταφραστούν. */
export const DAMAGE_TYPE_LABELS = {
  ...RESISTED_DAMAGE_TYPES,
  ...UNRESISTED_DAMAGE_TYPES
};

/** Η σειρά εμφάνισης στο dropdown «είδος ζημιάς» του όπλου. */
export const WEAPON_DAMAGE_TYPES = {
  "diatrisi": "ANDRAGATHIMA.DamageDiatrisi",
  "kroysi": "ANDRAGATHIMA.DamageKroysi",
  "tomi": "ANDRAGATHIMA.DamageTomi",
  "diatrisi_kroysi": "ANDRAGATHIMA.DamageDiatrisiKroysi",
  "diatrisi_tomi": "ANDRAGATHIMA.DamageDiatrisiTomi",
  "kroysi_tomi": "ANDRAGATHIMA.DamageKroysiTomi",
  "diatrisi_kroysi_tomi": "ANDRAGATHIMA.DamageDiatrisiKroysiTomi",
  "keravnos": "ANDRAGATHIMA.DamageKeravnos",
  "oxy": "ANDRAGATHIMA.DamageOxy",
  "fotia": "ANDRAGATHIMA.DamageFotia",
  "psyxos": "ANDRAGATHIMA.DamagePsyxos",
  "magiki": "ANDRAGATHIMA.DamageMagiki",
  "mental": "ANDRAGATHIMA.DamageMental",
  "desecration": "ANDRAGATHIMA.DamageDesecration"
};

/**
 * Μεταφράζει ένα είδος ζημιάς. Αν δεν το ξέρει, επιστρέφει το ίδιο το κλειδί,
 * όπως έκαναν και οι παλιοί πίνακες.
 */
export function localizeDamageType(damageType) {
  const key = DAMAGE_TYPE_LABELS[damageType];
  return key ? game.i18n.localize(key) : (damageType || '');
}

/**
 * Οι απλές - μη σύνθετες - μορφές, για τη γενική πτώση. Τα σύνθετα
 * («Διάτρηση/Κρούση») δεν χρειάζονται δική τους εγγραφή: μεταφράζονται κομμάτι
 * κομμάτι από τα μέρη τους.
 * @type {string[]}
 */
const SIMPLE_DAMAGE_TYPES = [
  "diatrisi", "kroysi", "tomi", "keravnos", "oxy", "fotia",
  "psyxos", "magiki", "synthlipsi", "mental", "desecration"
];

/** Ο χάρτης ονομαστική → γενική, χτισμένος από τα αρχεία γλώσσας. */
let _genitiveCache = null;

function genitiveMap() {
  // Ο χάρτης φτιάχνεται μία φορά ανά φόρτωση. Η γλώσσα δεν αλλάζει χωρίς
  // επαναφόρτωση της σελίδας, οπότε δεν χρειάζεται ακύρωση.
  if (_genitiveCache) return _genitiveCache;

  const pairs = {};
  for (const type of SIMPLE_DAMAGE_TYPES) {
    const key = DAMAGE_TYPE_LABELS[type];
    if (!key) continue;
    const nominative = game.i18n.localize(key);
    const genitive = game.i18n.localize(`${key}Genitive`);
    // Αν λείπει η γενική, το localize γυρνάει το ίδιο το κλειδί· τότε την
    // προσπερνάμε αντί να τυπώσουμε σκουπίδια στην οθόνη.
    if (!nominative || genitive.startsWith("ANDRAGATHIMA.")) continue;
    pairs[nominative] = genitive;
  }

  _genitiveCache = pairs;
  return pairs;
}

/**
 * Γυρίζει στη γενική πτώση ένα κείμενο που περιέχει ονόματα ειδών ζημιάς.
 *
 * Χρειάζεται για φράσεις όπως «Ζημιά Διάτρησης» ή «Άμυνα Φωτιάς». Παλιότερα
 * γινόταν με μια σειρά από χειρόγραφα `replace` μέσα στα φύλλα - ελληνικά
 * καρφωμένα στον κώδικα, σε δύο αντίγραφα, με δύο από τις λέξεις
 * («Κρύο», «Ηλεκτρισμός») να μην εμφανίζονται πουθενά πια.
 *
 * Η αντικατάσταση γίνεται σε ΜΙΑ σάρωση: αλλιώς η «Διάτρησης» που μόλις
 * προέκυψε θα ξανάπιανε τον κανόνα «Διάτρηση» και θα γινόταν «Διάτρησηςς».
 * Στα αγγλικά η γενική ταυτίζεται με την ονομαστική, άρα δεν αλλάζει τίποτα.
 *
 * @param {string} label
 * @returns {string}
 */
export function toGenitive(label) {
  if (!label || typeof label !== "string") return label ?? "";

  const pairs = genitiveMap();
  const keys = Object.keys(pairs);
  if (!keys.length) return label;

  // Τα μεγαλύτερα πρώτα, ώστε μια σύνθετη λέξη να μην κοπεί από μια μικρότερη.
  const escaped = keys
    .sort((a, b) => b.length - a.length)
    .map(k => k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));

  return label.replace(new RegExp(escaped.join("|"), "g"), m => pairs[m] ?? m);
}
