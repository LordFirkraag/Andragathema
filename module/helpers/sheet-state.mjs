/**
 * Διατήρηση της κατάστασης επεξεργασίας ενός φύλλου όταν ξαναζωγραφίζεται.
 *
 * Τα φύλλα του Foundry (ActorSheet, ItemSheet, FormApplication με
 * submitOnChange) υποβάλλουν τη φόρμα σε κάθε συμβάν "change". Ένα πεδίο
 * κειμένου στέλνει "change" τη στιγμή που χάνει το focus, και το χάνει και όταν
 * ολόκληρο το παράθυρο του Foundry πάει στο παρασκήνιο (alt-tab). Έτσι το
 * alt-tab ενώ γράφεις προκαλεί update στο έγγραφο, το update ξαναζωγραφίζει το
 * φύλλο, και το ξαναζωγράφισμα φτιάχνει καινούργιο DOM: η κύλιση πηγαίνει στην
 * κορυφή και ο δρομέας χάνεται.
 *
 * Το scrollY του Foundry επαναφέρει μόνο τη θέση κύλισης των containers που
 * δηλώνονται ρητά, και τίποτε άλλο. Αυτό το mixin συμπληρώνει το υπόλοιπο:
 * θυμάται ποιο πεδίο ήταν υπό επεξεργασία, πού ήταν ο δρομέας και πόσο είχε
 * κυλήσει το ίδιο το πεδίο, και τα αποκαθιστά αφού ολοκληρωθεί το render.
 *
 * @param {typeof Application} Base   Η κλάση φύλλου που επεκτείνεται.
 */
export function SheetStateMixin(Base) {
  return class SheetStateApplication extends Base {

    /**
     * Τι γινόταν στο φύλλο τη στιγμή που ξεκίνησε το τρέχον render.
     * @type {{name: string, start: number|null, end: number|null, scrollTop: number}|null}
     * @protected
     */
    _sheetEditingState = null;

    /* ---------------------------------------- */

    /** @override */
    async _render(force, options = {}) {
      const state = this._captureSheetState();
      await super._render(force, options);
      // Οι υποκλάσεις ρυθμίζουν εδώ θέση/μέγεθος, πριν από την επαναφορά, ώστε
      // μια αλλαγή ύψους να μην ψαλιδίσει τη θέση κύλισης που μόλις γυρίσαμε.
      await this._onAfterRender(force, options);
      // Ξαναπέρασε το scrollY: το _onAfterRender μπορεί να άλλαξε το ύψος του
      // παραθύρου, κι ένα container που μίκρυνε ψαλιδίζει τη θέση κύλισης.
      if ( this.options.scrollY?.length && this.element?.length ) {
        this._restoreScrollPositions(this.element);
      }
      this._restoreSheetState(state);
    }

    /* ---------------------------------------- */

    /**
     * Σημείο επέκτασης για τις υποκλάσεις: τρέχει αφού μπει το νέο DOM στη
     * σελίδα και πριν αποκατασταθεί η κατάσταση επεξεργασίας.
     * @param {boolean} force     Όπως στο _render.
     * @param {object} options    Όπως στο _render.
     * @returns {Promise<void>}
     * @protected
     */
    async _onAfterRender(force, options) {}

    /* ---------------------------------------- */

    /**
     * Κατέγραψε το πεδίο που επεξεργαζόταν ο χρήστης, αν υπάρχει.
     * @returns {object|null}
     * @protected
     */
    _captureSheetState() {
      const root = this.element?.[0];
      const el = document.activeElement;
      if ( !root || !el || !root.contains(el) ) return null;
      if ( !el.name || !["INPUT", "TEXTAREA"].includes(el.tagName) ) return null;

      // Το selectionStart δεν υποστηρίζεται από όλους τους τύπους input
      // (number, email, checkbox...) και σε κάποιους πετά εξαίρεση.
      let start = null;
      let end = null;
      try {
        start = el.selectionStart;
        end = el.selectionEnd;
      } catch(err) { /* ο τύπος του πεδίου δεν έχει δρομέα */ }

      return {name: el.name, start, end, scrollTop: el.scrollTop};
    }

    /* ---------------------------------------- */

    /**
     * Επανάφερε focus, δρομέα και κύλιση στο πεδίο που καταγράφηκε.
     * @param {object|null} state   Το αποτέλεσμα του _captureSheetState.
     * @protected
     */
    _restoreSheetState(state) {
      if ( !state ) return;
      const root = this.element?.[0];
      const el = root?.querySelector(`[name="${CSS.escape(state.name)}"]`);
      if ( !el || el.disabled || el.readOnly ) return;

      // preventScroll: αλλιώς ο browser κυλά τον γονέα για να φέρει το πεδίο
      // στο οπτικό πεδίο και χαλά ό,τι μόλις επανέφερε το scrollY.
      el.focus({preventScroll: true});
      if ( state.start !== null ) {
        try { el.setSelectionRange(state.start, state.end); } catch(err) { /* χωρίς δρομέα */ }
      }
      el.scrollTop = state.scrollTop;
    }
  };
}
