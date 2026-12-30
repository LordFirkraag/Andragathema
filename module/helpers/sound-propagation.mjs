/**
 * Διάδοση ήχου — ο πυρήνας.
 *
 * Υπολογίζει την Ακουστότητα σε κάθε σημείο της σκηνής, ξεκινώντας από μια πηγή
 * με δεδομένη Ένταση, σεβόμενος τοίχους, πόρτες (ανοιχτές ή κλειστές), γωνίες
 * και κλειστούς διαδρόμους.
 *
 *   Ακουστότητα = Ένταση − Απόσταση + Τροποποιητές
 *
 * Δεν υπάρχει ζαριά πουθενά. Ο υπολογισμός είναι ντετερμινιστικός.
 */

/* -------------------------------------------- */
/*  Η κλίμακα                                    */
/* -------------------------------------------- */

/**
 * Η βαθμονόμηση της κλίμακας σε ντεσιμπέλ. Δεν μπαίνει στους υπολογισμούς -
 * υπάρχει για να μπορεί να βγει η Ένταση οποιουδήποτε νέου ήχου από μέτρηση:
 *
 *   Ένταση = (dB στο 1 m − AMBIENT_DBA) / DB_PER_STEP
 *
 * Τρία σκαλιά ανά δεκάδα απόστασης, 20 dB η δεκάδα, άρα 20/3 το σκαλί.
 */
export const DB_PER_STEP = 20 / 3;      // 6,67 dB
export const AMBIENT_DBA = 28;          // προβιομηχανική ησυχία

/**
 * Ο πίνακας έντασης/απόστασης. Κάθε σκαλί πολλαπλασιάζει την απόσταση επί √5,
 * που είναι ακριβώς η ακολουθία 1-2-5-10-25-50-100… του κανόνα.
 */
/**
 * ΠΡΟΣΟΧΗ στις Εντάσεις 10, 11 και 12.
 *
 * Καμπάνα χωριού, πολιορκητικό πυροβολικό, κεραυνός: ακούγονται ουσιαστικά
 * παντού, και το μοντέλο δεν τους ταιριάζει. Τρεις λόγοι:
 *
 *  - Σε αποστάσεις χιλιομέτρων κουμαντάρουν ο άνεμος, η θερμοκρασιακή διαβάθμιση
 *    και το ανάγλυφο, με διακυμάνσεις ±20 dB - τρία σκαλιά πάνω κάτω. Η γεωμετρική
 *    διάχυση που υπολογίζουμε εδώ είναι ο μικρότερος παράγοντας.
 *  - Η ατμοσφαιρική απορρόφηση τρώει άλλα δύο ως εφτά σκαλιά σε αυτό το εύρος,
 *    και δεν τη μοντελοποιούμε καθόλου.
 *  - Καμία σκηνή του Foundry δεν έχει τέτοιο μέγεθος: ο υπολογισμός θα γεμίσει
 *    ολόκληρο τον καμβά με τη μέγιστη τιμή και δεν θα σου πει τίποτα.
 *
 * Χρησιμοποίησέ τες ως αφήγηση - «το ακούει όλη η κοιλάδα» - όχι ως πεδίο.
 */
export const SOUND_SCALE = [
  { step: 0,  metres: 1 },
  { step: 1,  metres: 2,     label: "ANDRAGATHIMA.SoundWhisper" },
  { step: 2,  metres: 5 },
  { step: 3,  metres: 10 },
  { step: 4,  metres: 25,    label: "ANDRAGATHIMA.SoundTalk" },
  { step: 5,  metres: 50,    label: "ANDRAGATHIMA.SoundRacket" },
  { step: 6,  metres: 100 },
  { step: 7,  metres: 250,   label: "ANDRAGATHIMA.SoundDin" },
  { step: 8,  metres: 500 },
  { step: 9,  metres: 1000,  label: "ANDRAGATHIMA.SoundUproar" },
  { step: 10, metres: 2500 },
  { step: 11, metres: 5000 },
  { step: 12, metres: 10000 }
];

// Παρεμβολή πάνω στον ίδιο τον πίνακα, όχι σε κλειστό τύπο: η ακολουθία
// 1-2-5-10-25 αποκλίνει ελαφρώς από το καθαρό ×√5 και στα 10 km θα έδινε 11
// αντί για 12. Έτσι κάθε σκαλί κουμπώνει ακριβώς στον κανόνα.
const LOG_METRES = SOUND_SCALE.map(e => Math.log(e.metres));
const LAST_STEP = LOG_METRES.length - 1;
const TAIL_RATE = LOG_METRES[LAST_STEP] - LOG_METRES[LAST_STEP - 1];

/** Πόσα σκαλιά «κοστίζει» μια απόσταση σε μέτρα. Συνεχής, για τον αλγόριθμο. */
export function distanceSteps(metres) {
  if (!(metres > 1)) return 0;
  const lm = Math.log(metres);
  if (lm >= LOG_METRES[LAST_STEP]) {
    return LAST_STEP + (lm - LOG_METRES[LAST_STEP]) / TAIL_RATE;
  }
  let i = 0;
  while (LOG_METRES[i + 1] < lm) i++;
  return i + (lm - LOG_METRES[i]) / (LOG_METRES[i + 1] - LOG_METRES[i]);
}

/**
 * Το κόστος της απόστασης όπως το μετράει ο Κριτής: ακέραια σκαλιά.
 *
 * Το πρώτο σκαλί που σε χωράει, όχι το κοντινότερο. Έτσι ακριβώς διαβάζεται ο
 * πίνακας στο τραπέζι: «είμαι μέσα στα 25; όχι. Μέσα στα 50; ναι — σκαλί 5.»
 * Τα 30 m μετράνε λοιπόν ως σκαλί 5, όχι ως 4.
 *
 * Μαζί με το +1 της Ακουστότητας (βλ. AUDIBLE_EDGE) αυτό κάνει την απόσταση της
 * γραμμής να είναι ακριβώς η απόσταση ακοής: Φασαρία στα 50 m ακούγεται οριακά,
 * στα 51 m όχι.
 *
 * Για διαδρομή με στοές ο ίδιος ο υπολογισμός μαζεύει το κόστος σκέλος-σκέλος
 * και στρογγυλοποιεί στο τέλος· αυτή εδώ είναι η απλή περίπτωση, για το χέρι.
 */
export function distanceCost(metres) {
  return Math.ceil(distanceSteps(metres));
}

/** Το αντίστροφο: σε πόσα μέτρα αντιστοιχεί ένας αριθμός σκαλιών. */
export function stepsToMetres(steps) {
  if (!(steps > 0)) return 1;
  if (steps >= LAST_STEP) {
    return Math.exp(LOG_METRES[LAST_STEP] + (steps - LAST_STEP) * TAIL_RATE);
  }
  const i = Math.floor(steps);
  return Math.exp(LOG_METRES[i] + (steps - i) * (LOG_METRES[i + 1] - LOG_METRES[i]));
}

/* -------------------------------------------- */
/*  Τα υλικά                                     */
/* -------------------------------------------- */

/**
 * Η ποινή κάθε υλικού. Αρνητικοί αριθμοί, όπως στον πίνακα του κανόνα.
 * Το κλειδί μπαίνει σε flag του τοίχου: flags.andragathima.soundMaterial
 */
export const WALL_MATERIALS = {
  open:     0,   // ανοιχτή πόρτα, άνοιγμα — δεν εμποδίζει
  curtain: -1,   // κουρτίνα, παραπέτασμα, δέρμα
  gappy:   -2,   // χαραμάδες: πόρτα που τρίζει, καταπακτή, σανίδωμα
  door:    -4,   // κανονική πόρτα· συμπαγές ξύλινο πάτωμα
  secret:  -5,   // μυστική ή πέτρινη πόρτα: πλάκα που εφαρμόζει γύρω γύρω
  stone:   -6,   // πέτρινος τοίχος, θολωτή οροφή, πάτωμα από πλάκες
  thick:   -9,   // χοντρός τοίχος, συμπαγής βράχος

  sealed:  -4    // συνώνυμο του door, για παραγεμισμένη χαραμάδα
};

/**
 * Ο ήχος της πόρτας λέει από τι είναι φτιαγμένη — το μόνο στοιχείο υλικού που
 * κρατάει ο πυρήνας. Το αξιοποιούμε αντί να ζητάμε χειροκίνητη δήλωση.
 *
 *   woodCreaky  τρίζει, άρα έχει χαραμάδες  → −2
 *   οτιδήποτε stone                         → −5, σαν μυστική πέτρινη πόρτα
 *   όλα τα υπόλοιπα                         → −4
 */
function doorPenalty(doorSound) {
  const ds = String(doorSound ?? "");
  if (/stone/i.test(ds)) return WALL_MATERIALS.secret;
  if (ds === "woodCreaky") return WALL_MATERIALS.gappy;
  return WALL_MATERIALS.door;
}

// Σταθερές του πυρήνα, γραμμένες ρητά ώστε να μη σπάσουν αν λείψει το CONST
const DOOR_NONE = 0, DOOR_DOOR = 1, DOOR_SECRET = 2;
const DS_CLOSED = 0, DS_OPEN = 1;
const SENSE_NONE = 0, SENSE_LIMITED = 10;

/**
 * Πόσο κόβει ένας τοίχος. Πρώτα το χειροκίνητο flag, αλλιώς προεπιλογή από τον
 * τύπο του τοίχου — ώστε να δουλεύει αμέσως σε κάθε υπάρχουσα σκηνή.
 * Επιστρέφει 0 για ό,τι δεν εμποδίζει καθόλου τον ήχο.
 */
export function wallSoundPenalty(doc, { vibration = false } = {}) {
  const flag = doc?.flags?.andragathima?.soundMaterial;
  let penalty;

  const sense = doc.sound ?? 20;

  if (flag && Object.prototype.hasOwnProperty.call(WALL_MATERIALS, flag)) {
    penalty = WALL_MATERIALS[flag];
  } else if (sense === SENSE_NONE) {
    // Ρητή εντολή του Κριτή: ο ήχος περνάει. Ισχύει και για πόρτες.
    penalty = 0;
  } else if (doc.door === DOOR_SECRET || doc.door === DOOR_DOOR) {
    // Η ανοιχτή πόρτα δεν εμποδίζει τίποτα· η κλειδωμένη είναι απλώς κλειστή.
    //
    // Ο έλεγχος για ανοιχτή γινόταν μόνο στην κανονική πόρτα: η μυστική
    // μετρούσε −5 ακόμη κι όταν ήταν ορθάνοιχτη, επειδή ο κλάδος της έμπαινε
    // πρώτος και δεν κοίταζε καθόλου το ds. Μια ανοιχτή μυστική πόρτα όμως
    // είναι μια τρύπα στον τοίχο, όπως κάθε άλλη ανοιχτή πόρτα.
    if (doc.ds === DS_OPEN) penalty = 0;
    else if (doc.door === DOOR_SECRET) penalty = WALL_MATERIALS.secret;
    else penalty = doorPenalty(doc.doorSound);
  } else {
    if (sense === SENSE_LIMITED) penalty = WALL_MATERIALS.curtain;
    else penalty = WALL_MATERIALS.stone;
  }

  // Βαριές δονήσεις μέσα στην πέτρα: ο πέτρινος τοίχος μετράει −4 αντί για −6.
  // Το −8 που έγραφε εδώ ήταν η παλιά τιμή της πέτρας· από τότε κατέβηκε σε −6
  // και το σχόλιο έμεινε πίσω. Η συμπεριφορά ήταν πάντα σωστή: δείχνει στο
  // sealed, όποια κι αν είναι η τιμή του.
  if (vibration && penalty === WALL_MATERIALS.stone) penalty = WALL_MATERIALS.sealed;

  return penalty;
}

/* -------------------------------------------- */
/*  Χωρικό ευρετήριο τοίχων                      */
/* -------------------------------------------- */
// Ίδια λογική με το ευρετήριο κίνησης στο andragathima.mjs: η διάχυση κάνει
// δεκάδες χιλιάδες ελέγχους και χωρίς αυτό θα σάρωνε κάθε φορά όλους τους
// τοίχους της σκηνής.

let _cache = null;
let _queryStamp = 0;
const _queryResult = [];
const _empty = [];

/** Πετάει το ευρετήριο. Κάθε αλλαγή τοίχου ή πόρτας το καλεί. */
export function invalidateSoundWalls() {
  _cache = null;
}

function buildIndex(vibration) {
  const walls = [];
  let i = 0;
  for (const w of (canvas.walls?.placeables ?? [])) {
    const doc = w.document;
    const penalty = wallSoundPenalty(doc, { vibration });
    if (penalty === 0) continue;                 // δεν εμποδίζει — μας είναι αόρατος
    const [x1, y1, x2, y2] = doc.c;
    walls.push({
      x1, y1, x2, y2, penalty, _i: i++,
      minX: Math.min(x1, x2), maxX: Math.max(x1, x2),
      minY: Math.min(y1, y2), maxY: Math.max(y1, y2)
    });
  }

  if (!walls.length) return { walls, buckets: null, vibration };

  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const w of walls) {
    if (w.minX < minX) minX = w.minX;
    if (w.maxX > maxX) maxX = w.maxX;
    if (w.minY < minY) minY = w.minY;
    if (w.maxY > maxY) maxY = w.maxY;
  }

  const cell = Math.max(canvas.grid?.size ?? 100, 50) * 4;
  const cols = Math.floor((maxX - minX) / cell) + 1;
  const rows = Math.floor((maxY - minY) / cell) + 1;
  if (!Number.isFinite(cols * rows) || cols * rows > 500000) {
    return { walls, buckets: null, vibration };
  }

  const buckets = new Array(cols * rows).fill(null);
  for (const w of walls) {
    const c0 = Math.floor((w.minX - minX) / cell), c1 = Math.floor((w.maxX - minX) / cell);
    const r0 = Math.floor((w.minY - minY) / cell), r1 = Math.floor((w.maxY - minY) / cell);
    for (let r = r0; r <= r1; r++) {
      for (let c = c0; c <= c1; c++) {
        const k = r * cols + c;
        if (buckets[k] === null) buckets[k] = [];
        buckets[k].push(w);
      }
    }
  }

  return { walls, buckets, cell, cols, rows, minX, minY, vibration, stamp: new Int32Array(walls.length) };
}

function getIndex(vibration) {
  if (!_cache || _cache.vibration !== vibration) _cache = buildIndex(vibration);
  return _cache;
}

/** Υπερσύνολο τοίχων κοντά στο τμήμα. Ο πίνακας επαναχρησιμοποιείται. */
function wallsNear(idx, x1, y1, x2, y2) {
  if (!idx.buckets) return idx.walls;

  const { buckets, cell, cols, rows, minX, minY, stamp } = idx;
  const qMinX = Math.min(x1, x2), qMaxX = Math.max(x1, x2);
  const qMinY = Math.min(y1, y2), qMaxY = Math.max(y1, y2);

  let c0 = Math.floor((qMinX - minX) / cell), c1 = Math.floor((qMaxX - minX) / cell);
  let r0 = Math.floor((qMinY - minY) / cell), r1 = Math.floor((qMaxY - minY) / cell);
  if (c1 < 0 || r1 < 0 || c0 >= cols || r0 >= rows) return _empty;
  if (c0 < 0) c0 = 0;
  if (r0 < 0) r0 = 0;
  if (c1 >= cols) c1 = cols - 1;
  if (r1 >= rows) r1 = rows - 1;

  const out = _queryResult;
  out.length = 0;
  const q = ++_queryStamp;
  for (let r = r0; r <= r1; r++) {
    const row = r * cols;
    for (let c = c0; c <= c1; c++) {
      const bucket = buckets[row + c];
      if (bucket === null) continue;
      for (let i = 0; i < bucket.length; i++) {
        const w = bucket[i];
        if (stamp[w._i] === q) continue;
        stamp[w._i] = q;
        if (w.maxX < qMinX || w.minX > qMaxX || w.maxY < qMinY || w.minY > qMaxY) continue;
        out.push(w);
      }
    }
  }
  return out;
}

/** Τέμνονται τα δύο τμήματα; */
function segmentsIntersect(ax, ay, bx, by, cx, cy, dx, dy) {
  const rx = bx - ax, ry = by - ay;
  const sx = dx - cx, sy = dy - cy;
  const den = rx * sy - ry * sx;
  if (den === 0) return false;
  const qpx = cx - ax, qpy = cy - ay;
  const t = (qpx * sy - qpy * sx) / den;
  if (t < 0 || t > 1) return false;
  const u = (qpx * ry - qpy * rx) / den;
  return u >= 0 && u <= 1;
}

/** Το άθροισμα των ποινών όλων των τοίχων που τέμνει το τμήμα. 0 αν κανένας. */
function crossingPenalty(idx, x1, y1, x2, y2) {
  const near = wallsNear(idx, x1, y1, x2, y2);
  let sum = 0;
  for (let i = 0; i < near.length; i++) {
    const w = near[i];
    if (segmentsIntersect(x1, y1, x2, y2, w.x1, w.y1, w.x2, w.y2)) sum += w.penalty;
  }
  return sum;
}

/** Υπάρχει έστω ένας τοίχος στη μέση; Φθηνότερο, σταματά στον πρώτο. */
function blocked(idx, x1, y1, x2, y2) {
  const near = wallsNear(idx, x1, y1, x2, y2);
  for (let i = 0; i < near.length; i++) {
    const w = near[i];
    if (segmentsIntersect(x1, y1, x2, y2, w.x1, w.y1, w.x2, w.y2)) return true;
  }
  return false;
}

/* -------------------------------------------- */
/*  Σωρός μεγίστου                               */
/* -------------------------------------------- */
// Επεξεργαζόμαστε πρώτα τα δυνατότερα σημεία, ώστε αν χτυπήσουμε το όριο
// κελιών να έχουμε κρατήσει ό,τι ακούγεται περισσότερο.

/**
 * Ποιος κόμβος έχει προτεραιότητα.
 *
 * Πρώτα η μεγαλύτερη Ακουστότητα - αλλά η Ακουστότητα είναι ακέραια, άρα σε μια
 * μεγάλη σκηνή χιλιάδες κελιά μοιράζονται την ίδια τιμή και η σειρά μέσα στην
 * ομάδα βγαίνει τυχαία. Τότε ο αλγόριθμος φτάνει στα ίδια κελιά ξανά και ξανά με
 * ολοένα μικρότερο κόστος, και κάθε βελτίωση ξανανοίγει οχτώ γείτονες: χιονοστιβάδα.
 * Η ισοπαλία σπάει λοιπόν με το μικρότερο συσσωρευμένο κόστος, κι έτσι κάθε κελί
 * βγαίνει από τον σωρό ουσιαστικά μια φορά, με την τελική του τιμή.
 */
function higher(x, y) {
  if (x.a !== y.a) return x.a > y.a;
  return x.dist < y.dist;
}

class MaxHeap {
  constructor() { this._d = []; }
  get size() { return this._d.length; }
  push(v) { this._d.push(v); this._up(this._d.length - 1); }
  pop() {
    const top = this._d[0], last = this._d.pop();
    if (this._d.length) { this._d[0] = last; this._down(0); }
    return top;
  }
  _up(i) {
    const d = this._d, v = d[i];
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (!higher(v, d[p])) break;
      d[i] = d[p]; i = p;
    }
    d[i] = v;
  }
  _down(i) {
    const d = this._d, n = d.length, v = d[i];
    for (;;) {
      let c = 2 * i + 1;
      if (c >= n) break;
      if (c + 1 < n && higher(d[c + 1], d[c])) c++;
      if (!higher(d[c], v)) break;
      d[i] = d[c]; i = c;
    }
    d[i] = v;
  }
}

/* -------------------------------------------- */
/*  Ο υπολογισμός                                */
/* -------------------------------------------- */

/**
 * Ο διάδρομος δεν προσθέτει στάθμη, αλλάζει τον ρυθμό απόσβεσης.
 *
 * Στον ανοιχτό χώρο ο ήχος απλώνεται σφαιρικά: −6 dB ανά διπλασιασμό απόστασης.
 * Μέσα σε σκληρό σωλήνα τείνει προς επίπεδο κύμα και μετριέται στα 2-3 dB ανά
 * διπλασιασμό. Άρα τα μέτρα που διανύονται μέσα σε στοά κοστίζουν μισό σκαλί
 * αντί για ένα: σε δέκα μέτρα στοάς το κέρδος είναι αμελητέο, σε εκατό μέτρα
 * τεράστιο, και σταματάει μόλις ο ήχος βγει στο ανοιχτό.
 */
const CORRIDOR_RATE = 0.5;
const CORNER_PENALTY = 1;

/**
 * Πλαφόν στο συνολικό κόστος των στροφών.
 *
 * Ο ήχος ακολουθεί τον αέρα: αν υπάρχει διαδρομή που θα περπατούσε κάποιος, την
 * προτιμά όσες στροφές κι αν έχει. Χωρίς πλαφόν ένας φιδωτός αεραγωγός με οχτώ
 * στροφές έβγαζε −8 και έχανε από τον ίσιο πέτρινο τοίχο, που είναι το αντίθετο
 * απ' ό,τι λέει ο κανόνας.
 *
 * Και η φυσική συμφωνεί: η πρώτη στροφή είναι πραγματική περίθλαση, αλλά μετά
 * από δυο-τρεις κυριαρχεί το αντηχητικό πεδίο του σκληρού αγωγού - ο ήχος φτάνει
 * με ανακλάσεις, και κάθε επιπλέον στροφή κοστίζει ελάχιστα.
 */
const CORNER_CAP = 3;
const MIN_AUDIBLE = 1;

/**
 * Το όριο είναι κλειστό: ακούς τον ήχο *μέχρι και* την απόστασή του.
 *
 * Χωρίς αυτό, ένας ήχος Έντασης 5 έσβηνε στα 50 m - η γραμμή του πίνακα έδειχνε
 * πού πεθαίνει, όχι πού ακούγεται, και ο πραγματικός κύκλος έβγαινε στα 35 m.
 * Με το +1 η Ακουστότητα στην άκρη γίνεται 1, δηλαδή οριακά ακουστή, κι έτσι
 * η απόσταση που γράφει ο πίνακας είναι αυτή που χρειάζεται ο Κριτής.
 */
const AUDIBLE_EDGE = 1;

/**
 * Πόσο καλύτερο πρέπει να είναι το κόστος μιας διαδρομής για να αξίζει να
 * ξαναϋπολογιστεί το κελί. Χωρίς κατώφλι, διαφορές της τάξης του χιλιοστού του
 * σκαλιού - που δεν αλλάζουν ποτέ κανέναν ακέραιο - ξανάνοιγαν ολόκληρα κομμάτια
 * του πεδίου. Το ένα εικοστό του σκαλιού είναι πολύ κάτω από ό,τι φαίνεται.
 */
const DIST_EPSILON = 0.05;

/**
 * Φράχτες ώστε ένα βαρύ πεδίο να μη σέρνει μαζί του όλο τον browser.
 *
 * Μια σκηνή σαν το Σκοταδερό (188x158 m, 1900 τοίχοι) έχει τριάντα χιλιάδες κελιά
 * και ένας Χαλασμός τα γεμίζει όλα. Το όριο κελιών δεν αρκεί: αυτό που κοστίζει
 * είναι τα ανοίγματα, όχι τα κελιά. Αν χτυπήσουμε φράχτη, γυρνάμε ό,τι έχουμε
 * μαζέψει - τα δυνατότερα σημεία, χάρη στη σειρά του σωρού - με truncated.
 */
const EXPANSIONS_PER_CELL = 3;
const TIME_LIMIT_MS = 4000;

/** Είναι το κελί μέσα σε κλειστό διάδρομο; Τοίχοι και στις δύο μεριές. */
function isCorridorCell(idx, x, y, reach) {
  const upDown = blocked(idx, x, y, x, y - reach) && blocked(idx, x, y, x, y + reach);
  if (upDown) return true;
  return blocked(idx, x, y, x - reach, y) && blocked(idx, x, y, x + reach, y);
}

/**
 * Υπολογίζει την Ακουστότητα γύρω από μια πηγή.
 *
 * @param {object} opts
 * @param {number} opts.x,y          Η πηγή, σε pixel της σκηνής
 * @param {number} opts.intensity    Η Ένταση (1-12)
 * @param {number} [opts.sourceMod]  Τροποποιητές πηγής (μέγεθος, θωράκιση, προσοχή)
 * @param {number} [opts.envMod]     Τροποποιητής περιβάλλοντος (−3 ως +1)
 * @param {boolean} [opts.vibration] Βαριές δονήσεις: η πέτρα μετράει −3
 * @param {number} [opts.floor]      Κατώτατη Ακουστότητα που υπολογίζεται.
 *   Προεπιλογή 1, το όριο ακρόασης. Χαμηλότερη τιμή απλώνει το πεδίο πέρα από
 *   το ακουστό, για ακροατές με μπόνους (οξεία ακοή, υψηλή Σοφία): το −3 δίνει
 *   ακτίνα τριών βημάτων παραπάνω, δηλαδή περίπου ενδεκαπλάσια επιφάνεια.
 * @param {number} [opts.maxCells]   Ανώτατο όριο κελιών
 * @param {number} [opts.timeLimit]  Ανώτατος χρόνος σε ms
 * @returns {object} { cells, cellSize, origin, base, truncated }
 */
export function computeAudibility(opts = {}) {
  const {
    x, y,
    intensity = 5,
    sourceMod = 0,
    envMod = 0,
    vibration = false,
    floor = MIN_AUDIBLE,
    maxCells = 20000,
    timeLimit = TIME_LIMIT_MS
  } = opts;

  const base = intensity + sourceMod + envMod;
  const cellSize = canvas.grid?.size ?? 100;
  const gridDistance = canvas.scene?.grid?.distance ?? 1;
  const metresPerPixel = gridDistance / cellSize;
  const reach = cellSize * 0.7;   // για την ανίχνευση διαδρόμου

  const idx = getIndex(vibration);

  // Όριο ακτίνας: πέρα από εκεί τίποτα δεν φτάνει στο 1, ακόμη και με στοά.
  // Διαίρεση με τον ρυθμό της στοάς για τη χειρότερη περίπτωση: διάδρομος σε όλο
  // το μήκος της διαδρομής. Είναι μόνο φράχτης· το πραγματικό κλάδεμα το κάνει
  // το κατώφλι παρακάτω. Δεν χρειάζεται περιθώριο στρογγυλοποίησης πλέον: το
  // Math.ceil χρεώνει πάντα προς τα πάνω, άρα δεν χαρίζει ποτέ απόσταση.
  const maxMetres = stepsToMetres((base + AUDIBLE_EDGE - floor) / CORRIDOR_RATE);
  const maxCellRadius = Math.ceil(maxMetres / metresPerPixel / cellSize);

  const rect = canvas.dimensions?.rect;
  const cells = new Map();
  const heap = new MaxHeap();

  const key = (i, j) => (i + 4096) * 8192 + (j + 4096);

  // Ο έλεγχος διαδρόμου είναι τέσσερις ακτίνες και εξαρτάται μόνο από το κελί:
  // χωρίς μνήμη ξαναγινόταν σε κάθε επίσκεψη.
  const corridorCache = new Map();
  function corridorAt(k, cx, cy) {
    let c = corridorCache.get(k);
    if (c === undefined) {
      c = isCorridorCell(idx, cx, cy, reach);
      corridorCache.set(k, c);
    }
    return c;
  }

  const start = {
    i: 0, j: 0,
    px: x, py: y,              // κέντρο του κελιού
    pvx: x, pvy: y,            // το «καρφί» του τεντωμένου σκοινιού
    before: 0,                 // μέτρα ως το καρφί
    metres: 0,                 // συνολικό μήκος διαδρομής
    dist: 0,                   // κόστος απόστασης σε σκαλιά, συνεχές
    walls: 0, corners: 0, corridor: false,
    prev: null, via: "source",
    a: base + AUDIBLE_EDGE
  };
  cells.set(key(0, 0), start);
  heap.push(start);

  let truncated = false;
  let expansions = 0;
  const maxExpansions = maxCells * EXPANSIONS_PER_CELL;
  const startedAt = (globalThis.performance ?? Date).now();

  while (heap.size) {
    const n = heap.pop();
    if (cells.size > maxCells) { truncated = true; break; }

    // Ξεπερασμένη εγγραφή: βρέθηκε καλύτερη διαδρομή στο ίδιο κελί
    const cur = cells.get(key(n.i, n.j));
    if (cur !== n) continue;

    if (++expansions > maxExpansions) { truncated = true; break; }
    if ((expansions & 255) === 0
        && (globalThis.performance ?? Date).now() - startedAt > timeLimit) {
      truncated = true;
      break;
    }

    for (let di = -1; di <= 1; di++) {
      for (let dj = -1; dj <= 1; dj++) {
        if (di === 0 && dj === 0) continue;

        const ci = n.i + di, cj = n.j + dj;
        if (Math.abs(ci) > maxCellRadius || Math.abs(cj) > maxCellRadius) continue;

        const cx = x + ci * cellSize, cy = y + cj * cellSize;
        if (rect && (cx < rect.x || cy < rect.y || cx > rect.right || cy > rect.bottom)) continue;

        // 1. Περνάμε μέσα από τοίχο;
        const cross = crossingPenalty(idx, n.px, n.py, cx, cy);

        let pvx, pvy, before, corners, walls, via;
        if (cross !== 0) {
          // Ναι: χρεώνουμε το υλικό και καρφώνουμε το σκοινί εδώ.
          walls = n.walls + cross;
          corners = n.corners;
          before = n.before
            + Math.hypot(n.px - n.pvx, n.py - n.pvy) * metresPerPixel
            + Math.hypot(cx - n.px, cy - n.py) * metresPerPixel;
          pvx = cx; pvy = cy;
          via = "wall";
        } else if (!blocked(idx, n.pvx, n.pvy, cx, cy)) {
          // Όχι, και το σκοινί βλέπει ακόμη το καρφί: ευθεία, καμία γωνία.
          walls = n.walls;
          corners = n.corners;
          before = n.before;
          pvx = n.pvx; pvy = n.pvy;
          via = "straight";
        } else {
          // Το σκοινί έσπασε σε πέτρα: πραγματική γωνία.
          walls = n.walls;
          corners = n.corners + 1;
          before = n.before + Math.hypot(n.px - n.pvx, n.py - n.pvy) * metresPerPixel;
          pvx = n.px; pvy = n.py;
          via = "corner";
        }

        const metres = before + Math.hypot(cx - pvx, cy - pvy) * metresPerPixel;

        // Το κόστος της απόστασης μαζεύεται βήμα-βήμα, ώστε κάθε σκέλος να
        // χρεώνεται με τον δικό του ρυθμό. Έτσι η στοά μετράει μόνο όσο ο ήχος
        // βρίσκεται μέσα της, κι όχι αφού βγει.
        const k = key(ci, cj);
        const corridor = corridorAt(k, cx, cy);
        // Ποτέ αρνητικό σκέλος. Τα μέτρα μετριούνται από το «καρφί» του σκοινιού,
        // κι ένα γειτονικό κελί μπορεί κάλλιστα να πέφτει πιο κοντά στο καρφί απ'
        // ό,τι το τωρινό - ιδίως αμέσως μετά από γωνία. Τότε το σκέλος έβγαινε
        // αρνητικό, το κόστος μειωνόταν και ο ήχος ΔΥΝΑΜΩΝΕ προχωρώντας. Χειρότερα:
        // μια κλειστή διαδρομή με αρνητικό άθροισμα γινόταν βρόχος που κέρδιζε
        // σκαλιά σε κάθε γύρο, ώσπου να τον κόψει ο φράχτης - εξ ου και οι κόκκινες
        // κηλίδες μακριά από την πηγή, σε δωμάτια που δεν την ακούν καν.
        const leg = Math.max(0, distanceSteps(metres) - distanceSteps(n.metres));
        const dist = n.dist + leg * (corridor ? CORRIDOR_RATE : 1);

        // Το Math.min είναι η ίδια αρχή γραμμένη ρητά: ο ήχος δεν γίνεται ποτέ
        // δυνατότερος όσο απομακρύνεται. Ό,τι κι αν ξεφύγει στη λογιστική των
        // μέτρων, η Ακουστότητα δεν μπορεί να ανέβει κατά μήκος μιας διαδρομής.
        const a = Math.min(n.a, base + AUDIBLE_EDGE
          - Math.ceil(dist)
          + walls                                   // ήδη αρνητικό
          - Math.min(corners * CORNER_PENALTY, CORNER_CAP));

        // Κλάδεμα. Η Ακουστότητα δεν ανεβαίνει ποτέ κατά μήκος μιας διαδρομής -
        // η στοά μόνο επιβραδύνει την πτώση - άρα δεν χρειάζεται πρόβλεψη.
        if (a < floor) continue;

        const prev = cells.get(k);
        // Η Ακουστότητα είναι ακέραια, το κόστος απόστασης όχι. Σε ισοπαλία
        // κρατάμε τη διαδρομή με το μικρότερο συσσωρευμένο κόστος: έχει
        // περιθώριο να προχωρήσει πιο πέρα πριν πέσει σκαλί. Χωρίς αυτό νικούσε
        // όποια έτυχε να φτάσει πρώτη, και το πεδίο κοβόταν άδικα παρακάτω.
        if (prev && (prev.a > a
          || (prev.a === a && prev.dist <= dist + DIST_EPSILON))) continue;

        const node = {
          i: ci, j: cj, px: cx, py: cy, pvx, pvy,
          before, metres, dist, walls, corners, corridor, a,
          prev: n, via
        };
        cells.set(k, node);
        heap.push(node);
      }
    }
  }

  return { cells, cellSize, origin: { x, y }, base, metresPerPixel, truncated };
}

/* -------------------------------------------- */
/*  Οι ζώνες                                     */
/* -------------------------------------------- */

/**
 * Οι τέσσερις βαθμίδες του πίνακα «Τι μαθαίνεις».
 * Από τη δυνατότερη στην ασθενέστερη, ώστε να βρίσκεται η πρώτη που ταιριάζει.
 *
 *   1  Κάτι ακούγεται· σε ομιλία, τόνος και ρυθμός, κάνα μισόλογο
 *   2  Τι είναι και πόσοι· σε ομιλία, το νόημα της κουβέντας
 *   3  Καθαρές λέξεις· κατεύθυνση και απόσταση
 *   4+ Γλώσσα, προφορά, ποιος μιλάει, οπλισμός, κούτσαμα
 *
 * Οι λέξεις κάθονται στο 3. Το κατώφλι κατανόησης ομιλίας (SRT50) είναι περίπου
 * −2 dB SNR και η απόδοση γίνεται σχεδόν τέλεια στα +5 ως +10 — δηλαδή το χάσμα
 * ανάμεσα στο «ακούω κάτι» και στο «καταλαβαίνω λέξεις» είναι ένα σκαλί, όχι τρία.
 */
export const SOUND_ZONES = [
  { min: 4, color: 0xe02a1a, alpha: 0.34, label: "ANDRAGATHIMA.SoundZoneDetail" },
  { min: 3, color: 0xf07818, alpha: 0.30, label: "ANDRAGATHIMA.SoundZoneWords" },
  { min: 2, color: 0xe8c33a, alpha: 0.26, label: "ANDRAGATHIMA.SoundZoneMeaning" },
  { min: 1, color: 0x8fb4c4, alpha: 0.22, label: "ANDRAGATHIMA.SoundZonePresence" }
];

export function zoneFor(audibility) {
  const a = Math.round(audibility);
  for (const z of SOUND_ZONES) if (a >= z.min) return z;
  return null;
}

/** Ο δείκτης ζώνης, για τα περιγράμματα. −1 αν δεν ακούγεται. */
export function zoneIndex(audibility) {
  const a = Math.round(audibility);
  for (let i = 0; i < SOUND_ZONES.length; i++) if (a >= SOUND_ZONES[i].min) return i;
  return -1;
}

/**
 * Χρώμα ανά μονάδα Ακουστότητας, όχι ανά ζώνη: μια πόρτα −3 που ρίχνει το 9
 * στο 6 άλλαζε μόνο σκιά μέσα στην ίδια ζώνη και δεν φαινόταν.
 * Μπλε στο 1, κόκκινο στο 12.
 */
export function colorForAudibility(audibility) {
  const lvl = Math.max(1, Math.min(12, Math.round(audibility)));
  const hue = 210 * (1 - (lvl - 1) / 11);   // 210° μπλε → 0° κόκκινο
  return hslToHex(hue, 0.85, 0.5);
}

function hslToHex(h, sat, light) {
  const c = (1 - Math.abs(2 * light - 1)) * sat;
  const hp = h / 60;
  const x = c * (1 - Math.abs((hp % 2) - 1));
  let r = 0, g = 0, b = 0;
  if (hp < 1)      { r = c; g = x; }
  else if (hp < 2) { r = x; g = c; }
  else if (hp < 3) { g = c; b = x; }
  else if (hp < 4) { g = x; b = c; }
  else if (hp < 5) { r = x; b = c; }
  else             { r = c; b = x; }
  const m = light - c / 2;
  const to = (v) => Math.round((v + m) * 255);
  return (to(r) << 16) | (to(g) << 8) | to(b);
}
