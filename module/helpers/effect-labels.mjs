/**
 * Ετικέτες για τα change keys των effects.
 *
 * Μία και μόνο πηγή αλήθειας, ώστε τα tooltips στο φύλλο χαρακτήρα και στο
 * φύλλο αντικειμένου να λένε πάντα ό,τι λέει και το dropdown του effect sheet.
 * Πριν υπήρχαν δύο ξεχωριστοί hardcoded χάρτες και είχαν ξεφύγει ο ένας από
 * τον άλλο (πχ «Επίθεση σώμα με σώμα» ενώ το effect sheet έλεγε «Μάχη»).
 */

const L = (key) => game.i18n.localize(`ANDRAGATHIMA.${key}`);

/** Ετικέτα με το «(τροποποιητής)» στο τέλος */
const asModifier = (key) => `${L(key)} (${L('Modifier').toLowerCase()})`;

/**
 * Τα τέσσερα στοιχεία, με τη σειρά που τα ξέρει και το φύλλο του ξορκιού.
 * @type {Object<string, string>}
 */
const ELEMENT_KEYS = {
  air: 'ElementAir',
  earth: 'ElementEarth',
  water: 'ElementWater',
  fire: 'ElementFire'
};

/**
 * Οι ειδικεύσεις του Βαθμού μαγείας, ως εγγραφές του χάρτη.
 *
 * Φτιάχνονται με βρόχο αντί να γραφτούν στο χέρι: είναι δώδεκα, και κάθε νέο
 * στοιχείο ή σχολή θα έπρεπε αλλιώς να θυμηθεί κανείς να το προσθέσει και εδώ.
 * Η σχολή τη διαβάζουμε κατευθείαν από το CONFIG, που είναι ήδη η πηγή της
 * αλήθειας για το dropdown του ξορκιού.
 */
function magicDegreeSpecialisations() {
  const out = {};
  const degree = L('EffectSheetMagicDegree');

  for (const [key, labelKey] of Object.entries(ELEMENT_KEYS)) {
    out[`system.magic.degree.elements.${key}`] = `${degree} (${L(labelKey)})`;
  }

  const schools = CONFIG?.ANDRAGATHIMA?.spellSchools ?? {};
  for (const [key, labelKey] of Object.entries(schools)) {
    const name = game.i18n.localize(labelKey);
    out[`system.magic.degree.schools.${key}`] = `${degree} (${name})`;
  }

  return out;
}

/**
 * Ο χάρτης είναι η ένωση όσων χρειάζονται και τα δύο φύλλα. Κλειδιά που δεν
 * ισχύουν για ένα φύλλο απλώς δεν εμφανίζονται ποτέ εκεί.
 * @returns {Object<string, string>}
 */
function buildLabelMap() {
  return {
    // Ικανότητες
    'system.abilities.dyn.value': L('AbilityDyn'),
    'system.abilities.epi.value': L('AbilityEpi'),
    'system.abilities.kra.value': L('AbilityKra'),
    'system.abilities.eyf.value': L('AbilityEyf'),
    'system.abilities.sof.value': L('AbilitySof'),
    'system.abilities.xar.value': L('AbilityXar'),
    'system.abilities.dyn.modifier': asModifier('AbilityDyn'),
    'system.abilities.epi.modifier': asModifier('AbilityEpi'),
    'system.abilities.kra.modifier': asModifier('AbilityKra'),
    'system.abilities.xar.modifier': asModifier('AbilityXar'),

    // Ζαριές αποφυγής
    'system.saves.ant.base': L('SaveAnt'),
    'system.saves.mya.base': L('SaveMya'),
    'system.saves.som.base': L('SaveSom'),
    'system.saves.ant.modifier': asModifier('SaveAnt'),

    // Ικανότητες μάχης
    'system.combat.melee.value': L('WeaponMelee'),
    'system.combat.ranged.value': L('WeaponRanged'),
    'system.combat.meleeAttack.value': L('EffectSheetMeleeAttack'),
    'system.combat.rangedAttack.value': L('EffectSheetRangedAttack'),
    'system.combat.meleeAttack.modifier': asModifier('EffectSheetMeleeAttack'),
    'system.combat.rangedAttack.modifier': asModifier('EffectSheetRangedAttack'),
    'system.combat.initiative.value': L('EffectSheetInitiative'),
    'system.combat.globalBonus': L('EffectSheetGlobalBonus'),
    'system.combat.luckBonus': L('EffectSheetLuckBonus'),
    'system.other.initiative': asModifier('EffectSheetInitiative'),

    // Άμυνα
    'system.resistances.base': L('EffectSheetResistanceBase'),
    'system.resistances.diatrisi': L('EffectSheetResistancePiercing'),
    'system.resistances.kroysi': L('EffectSheetResistanceBludgeoning'),
    'system.resistances.tomi': L('EffectSheetResistanceSlashing'),
    'system.resistances.keravnos': L('EffectSheetResistanceLightning'),
    'system.resistances.oxy': L('EffectSheetResistanceAcid'),
    'system.resistances.fotia': L('EffectSheetResistanceFire'),
    'system.resistances.psyxos': L('EffectSheetResistanceCold'),
    'system.resistances.magiki': L('EffectSheetResistanceMagic'),

    // Ζημιά
    'system.damage.base': L('EffectSheetDamageBase'),
    'system.damage.diatrisi': L('EffectSheetDamagePiercing'),
    'system.damage.kroysi': L('EffectSheetDamageBludgeoning'),
    'system.damage.tomi': L('EffectSheetDamageSlashing'),
    'system.damage.keravnos': L('EffectSheetDamageLightning'),
    'system.damage.oxy': L('EffectSheetDamageAcid'),
    'system.damage.fotia': L('EffectSheetDamageFire'),
    'system.damage.psyxos': L('EffectSheetDamageCold'),
    'system.damage.magiki': L('EffectSheetDamageMagic'),
    'system.damage.mental': L('EffectSheetDamageMental'),
    'system.damage.desecration': L('EffectSheetDamageDesecration'),

    // Άλλες ικανότητες
    'system.other.pali.value': L('EffectSheetGrapple'),
    'system.other.eystatheia.value': L('EffectSheetStability'),
    'system.other.speed.value': L('EffectSheetSpeed'),
    'system.movement.speed': L('EffectLabelMovementSpeed'),
    'system.other.canRun': L('EffectLabelCanRun'),
    'system.other.speedMultiplier': L('EffectLabelSpeedMultiplier'),
    'system.magic.level.value': L('EffectSheetMageLevel'),
    'system.magic.degree.value': L('EffectSheetMagicDegree'),

    // Ειδικεύσεις: βαθμός μόνο για ένα στοιχείο ή μία σχολή.
    ...magicDegreeSpecialisations()
  };
}

/**
 * Αναγνώσιμη ετικέτα για ένα change key effect.
 * @param {string} key   Το system path του change
 * @returns {string}     Η ετικέτα, ή το ίδιο το key αν δεν είναι γνωστό
 */
export function getEffectChangeLabel(key) {
  return buildLabelMap()[key] || key;
}
