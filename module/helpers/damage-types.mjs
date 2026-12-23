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
