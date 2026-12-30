/**
 * Ειδικεύσεις του Βαθμού μαγείας: ξεχωριστός βαθμός για ένα στοιχείο ή για μια
 * σχολή.
 *
 * Ο Βαθμός μαγείας ήταν ως τώρα ένας και μοναδικός αριθμός. Υπάρχουν όμως εφέ
 * - δαχτυλίδια, ευλογίες, κατάρες, πλάσματα με έμφυτη κλίση - που δυναμώνουν
 * τον μάγο μόνο σε ένα κομμάτι της τέχνης του: «+2 Βαθμός μαγείας στη φωτιά»,
 * «+1 Βαθμός μαγείας στην Κλήτευση». Αυτό το αρχείο κρατάει τον έναν και
 * μοναδικό κανόνα με τον οποίο μεταφράζονται σε νούμερο, ώστε να μη
 * διαφωνήσουν ποτέ μεταξύ τους τα τέσσερα σημεία που υπολογίζουν βαθμό
 * (εμβέλεια, περιοχή, διάρκεια, έλεγχος προϋποθέσεων).
 *
 * Οι τιμές ζουν στο `system.magic.degree.elements.<στοιχείο>` και
 * `system.magic.degree.schools.<σχολή>`, οπότε γράφονται με απλά Active
 * Effects, ακριβώς όπως και ο γενικός βαθμός.
 */

/**
 * Το πρόσθετο του ξορκιού πάνω από τον γενικό Βαθμό μαγείας.
 *
 * Δύο αποφάσεις που αξίζει να ειπωθούν ρητά:
 *
 *   1. **Στα στοιχεία παίρνουμε το μεγαλύτερο, δεν αθροίζουμε.** Ένα ξόρκι
 *      μπορεί να έχει δύο και τρία στοιχεία· αν προσθέταμε, ο ειδικός στη
 *      φωτιά και στον αέρα θα έπαιρνε διπλό μπόνους σε κάθε ξόρκι φωτιάς-αέρα,
 *      κι έτσι ένα μέτριο εφέ θα γινόταν τεράστιο σε συνδυασμούς.
 *   2. **Το στοιχείο και η σχολή αθροίζονται μεταξύ τους.** Είναι δύο
 *      ανεξάρτητες ειδικεύσεις: ποιος ειδικεύεται στη φωτιά κι ποιος στην
 *      Επίκληση. Όποιος έχει και τα δύο και ρίχνει Επίκληση φωτιάς, δίκαια τα
 *      χαίρεται και τα δύο.
 *
 * @param {Actor} actor       Ο μάγος.
 * @param {object} spellData  Το `system` του ξορκιού (στοιχεία και σχολή).
 * @returns {number}          Το πρόσθετο, 0 αν δεν υπάρχει ειδίκευση.
 */
export function spellDegreeBonus(actor, spellData) {
  const degree = actor?.system?.magic?.degree;
  if (!degree || !spellData) return 0;

  // Στοιχείο: το μεγαλύτερο ανάμεσα στα στοιχεία του ξορκιού.
  let elementBonus = 0;
  const elementSpecs = degree.elements;
  if (elementSpecs && spellData.elements) {
    for (const element of Object.keys(spellData.elements)) {
      if (spellData.elements[element] !== true) continue;
      const v = Number(elementSpecs[element]) || 0;
      if (v > elementBonus) elementBonus = v;
    }
  }

  // Σχολή: μία μόνο ανά ξόρκι, οπότε απλή ανάγνωση.
  let schoolBonus = 0;
  const schoolSpecs = degree.schools;
  if (schoolSpecs && spellData.school) {
    schoolBonus = Number(schoolSpecs[spellData.school]) || 0;
  }

  return elementBonus + schoolBonus;
}

/**
 * Ο Βαθμός μαγείας που ισχύει για το συγκεκριμένο ξόρκι, πριν μπει στη μέση η
 * ποινή −2 για στοιχείο που δεν κατέχει ο μάγος.
 *
 * Η ποινή μένει έξω επίτηδες: τα σημεία που καλούν εδώ την εφαρμόζουν αλλιώς
 * το καθένα (άλλα κόβουν στο 1, άλλα βγάζουν μήνυμα ότι το ξόρκι δεν ρίχνεται),
 * και δεν θέλουμε να αλλάξει αυτή η συμπεριφορά.
 *
 * @param {Actor} actor
 * @param {object} spellData
 * @param {number} [baseDegree]  Ο γενικός βαθμός, αν τον έχει ήδη υπολογίσει ο
 *                               καλών (π.χ. με τα status modifiers μέσα).
 * @returns {number}
 */
export function spellBaseDegree(actor, spellData, baseDegree = null) {
  const base = baseDegree !== null && baseDegree !== undefined
    ? baseDegree
    : (actor?.system?.magic?.degree?.value || 0);
  return base + spellDegreeBonus(actor, spellData);
}
