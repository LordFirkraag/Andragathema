/**
 * ΑΝΔΡΑΓΑΘΗΜΑ Game System for Foundry VTT
 * Greek Fantasy RPG System
 */


// Import document classes
import { AndragathimaActor } from "./documents/actor.mjs";
import { AndragathimaItem } from "./documents/item.mjs";
// Import sheet classes
import { AndragathimaActorSheet } from "./sheets/actor-sheet.mjs";
import { AndragathimaItemSheet } from "./sheets/item-sheet.mjs";
import { AndragathimaActiveEffectSheet } from "./sheets/effect-sheet.mjs";
// Import helper/utility classes and constants
import { ANDRAGATHIMA } from "./helpers/config.mjs";
import { combineEffectBonus, getWeaponEffectBonuses } from "./helpers/stacking.mjs";
import { localizeDamageType } from "./helpers/damage-types.mjs";
import { soundApi } from "./helpers/sound-overlay.mjs";
import { registerSoundTool, soundToolApi } from "./helpers/sound-tool.mjs";
import { invalidateSoundWalls } from "./helpers/sound-propagation.mjs";

/* -------------------------------------------- */
/*  Init Hook                                   */
/* -------------------------------------------- */

Hooks.once('init', async function() {
  console.log(`Initializing ΑΝΔΡΑΓΑΘΗΜΑ Game System`);

  // Το εργαλείο ήχου: κουμπιά στη μπάρα, ακρόαση καμβά, αυτόματη ανανέωση.
  // Στο init, γιατί το v13 στήνει τη μπάρα πριν από το ready.
  registerSoundTool();

  // Add utility classes to the global game object so they're more easily
  // accessible in global contexts.
  game.andragathima = {
    AndragathimaActor,
    AndragathimaItem,
    rollItemMacro,
    updateTokenStatusEffects,
    // Το δίνουμε προς τα έξω ώστε το border-width να ζωγραφίζει τον κύκλο του
    // πάνω στην ίδια γεωμετρία με τα δικά μας overlays, αντί να την ξαναμαντεύει.
    tokenDrawnBox: _tokenDrawnBox,
    // Για τα macro του Sequencer: ακτίνα σε pixel και μετατόπιση ως προς το
    // κέντρο του αποτυπώματος, ώστε οι κύκλοι των εφέ να πέφτουν πάνω στο ίδιο
    // δαχτυλίδι με τα overlays. Βλ. _tokenRing.
    tokenRing: _tokenRing,
    // Διάδοση ήχου: εργαλείο στη μπάρα των templates, βλ. sound-tool.mjs
    sound: { ...soundApi, ...soundToolApi },
    config: ANDRAGATHIMA
  };

  // Add custom constants for configuration.
  CONFIG.ANDRAGATHIMA = ANDRAGATHIMA;
  
  // Replace Foundry's default status effects with our custom ones
  CONFIG.statusEffects = ANDRAGATHIMA.statusEffects;
  

  /**
   * Set an initiative formula for the system
   * @type {String}
   */
  CONFIG.Combat.initiative = {
    formula: "1d20 + @combat.initiative.value",
    decimals: 2
  };

  // Define custom Document classes
  CONFIG.Actor.documentClass = AndragathimaActor;
  CONFIG.Item.documentClass = AndragathimaItem;


  // Active Effects are never copied to the Actor,
  // but will still apply to the Actor from within the Item
  // if the active effect transfer property is true.
  CONFIG.ActiveEffect.legacyTransferral = false;

  // Set default token movement speed based on ΑΝΔΡΑΓΑΘΗΜΑ system
  // Default actor speed 9 μέτρα/3δευτ = 3 grid spaces/δευτ, minimum 0.5 grid spaces/δευτ
  if (!CONFIG.Token.movement) CONFIG.Token.movement = {};
  CONFIG.Token.movement.defaultSpeed = 3;

  // Register sheet application classes with backward/forward compatibility
  const ActorSheetClass = globalThis.ActorSheet || foundry?.applications?.sheets?.ActorSheetV1 || foundry?.appv1?.sheets?.ActorSheet;
  const ItemSheetClass = globalThis.ItemSheet || foundry?.applications?.sheets?.ItemSheetV1 || foundry?.appv1?.sheets?.ItemSheet;
  const ActorsCollection = globalThis.Actors || foundry?.documents?.collections?.Actors;
  const ItemsCollection = globalThis.Items || foundry?.documents?.collections?.Items;

  ActorsCollection.unregisterSheet("core", ActorSheetClass);
  ActorsCollection.registerSheet("andragathima", AndragathimaActorSheet, {
    makeDefault: true,
    types: ["character", "npc", "container", "note"],
    label: "ANDRAGATHIMA.SheetClassCharacter"
  });

  ItemsCollection.unregisterSheet("core", ItemSheetClass);
  ItemsCollection.registerSheet("andragathima", AndragathimaItemSheet, {
    makeDefault: true,
    types: ["weapon", "armor", "equipment", "ammunition", "miscellaneous", "skill", "spell"],
    label: "ANDRAGATHIMA.SheetClassItem"
  });

  // Register Active Effect sheet using multiple methods to ensure it works
  CONFIG.ActiveEffect.sheetClass = AndragathimaActiveEffectSheet;

  // Also register via DocumentSheetConfig as fallback with compatibility
  const DocumentSheetConfigClass = globalThis.DocumentSheetConfig || foundry?.applications?.apps?.DocumentSheetConfig;
  const ActiveEffectClass = globalThis.ActiveEffect || foundry?.documents?.ActiveEffect;
  const ActiveEffectConfigClass = globalThis.ActiveEffectConfig || foundry?.applications?.sheets?.ActiveEffectConfig;

  if (DocumentSheetConfigClass && ActiveEffectClass && ActiveEffectConfigClass) {
    DocumentSheetConfigClass.unregisterSheet(ActiveEffectClass, "core", ActiveEffectConfigClass);
    DocumentSheetConfigClass.registerSheet(ActiveEffectClass, "andragathima", AndragathimaActiveEffectSheet, {
      makeDefault: true,
      label: "ANDRAGATHIMA.SheetClassActiveEffect"
    });
  }


  // Preload Handlebars templates.
  return preloadHandlebarsTemplates();
});

/* -------------------------------------------- */
/*  Token Context Menu Hook                     */
/* -------------------------------------------- */

/**
 * Add token lock/unlock context menu option for GMs
 * Try multiple hook approaches to find the correct one
 */

// Debug - enable hook debugging temporarily
Hooks.once("ready", () => {
  console.log("ANDRAGATHIMA: Token lock feature loaded. Try right-clicking a token to see if hooks fire.");
});

// Try different possible hooks for token context menu
const tokenHooks = [
  "getTokenContextOptions",
  "getTokenHudContextOptions", 
  "getTokenDirectoryEntryContext",
  "getPlaceableObjectContextOptions",
  "getTokenControlContextOptions"
];

tokenHooks.forEach(hookName => {
  Hooks.on(hookName, (html, contextOptions, ...args) => {
    console.log(`ANDRAGATHIMA: ${hookName} hook fired!`, {html, contextOptions, args});
    
    // Only show for GMs and GM assistants
    if (!game.user.isGM && !game.user.hasRole("ASSISTANT")) return;
    
    // Try to get the token from different sources
    let token = canvas.tokens.controlled[0];
    if (!token && args[0] && args[0].document) {
      token = args[0]; // Token might be in args
    }
    
    if (!token) {
      console.log(`ANDRAGATHIMA: No token found for ${hookName}`);
      return;
    }
    
    const isLocked = token.document.locked;
    
    const lockOption = {
      name: isLocked ? "ANDRAGATHIMA.TokenUnlock" : "ANDRAGATHIMA.TokenLock", 
      icon: isLocked ? '<i class="fas fa-unlock"></i>' : '<i class="fas fa-lock"></i>',
      callback: async () => {
        await token.document.update({ locked: !isLocked });
        ui.notifications.info(
          isLocked 
            ? game.i18n.localize("ANDRAGATHIMA.TokenUnlocked")
            : game.i18n.localize("ANDRAGATHIMA.TokenLocked")
        );
      },
      condition: () => game.user.isGM || game.user.hasRole("ASSISTANT")
    };
    
    if (Array.isArray(contextOptions)) {
      contextOptions.push(lockOption);
      console.log(`ANDRAGATHIMA: Added lock option via ${hookName}`);
    }
  });
});

// Try alternative approach: manually add to token HUD
Hooks.on("renderTokenHUD", (hud, html, token) => {
  // Only show for GMs and GM assistants
  if (!game.user.isGM && !game.user.hasRole("ASSISTANT")) return;
  
  console.log("ANDRAGATHIMA: TokenHUD rendered, trying to add lock button", {hud, html, token});
  
  // Convert html to jQuery if needed
  const $html = html instanceof jQuery ? html : $(html);
  
  // Get the actual token object from the HUD
  const actualToken = hud.object;
  const tokenDoc = actualToken.document;
  const isLocked = tokenDoc.locked;
  
  console.log("ANDRAGATHIMA: Token lock status:", isLocked, "TokenDoc:", tokenDoc);
  
  // Add lock button to the HUD
  const lockButton = `
    <div class="control-icon" data-action="toggle-lock" title="${isLocked ? game.i18n.localize('ANDRAGATHIMA.TokenUnlock') : game.i18n.localize('ANDRAGATHIMA.TokenLock')}">
      <i class="fas ${isLocked ? 'fa-lock' : 'fa-unlock'}"></i>
    </div>
  `;
  
  // Try to find the left section, if not found try other selectors
  let leftSection = $html.find('.left');
  if (leftSection.length === 0) {
    leftSection = $html.find('.col.left');
  }
  if (leftSection.length === 0) {
    leftSection = $html.find('.token-hud').first();
  }
  
  console.log("ANDRAGATHIMA: Found left section elements:", leftSection.length);
  
  if (leftSection.length > 0) {
    // Insert before the last control icon (config button) instead of appending
    const lastIcon = leftSection.find('.control-icon').last();
    if (lastIcon.length > 0) {
      lastIcon.before(lockButton);
    } else {
      leftSection.append(lockButton);
    }
    console.log("ANDRAGATHIMA: Lock button added to HUD");
    
    // Add click handler — applies to all controlled tokens
    $html.find('[data-action="toggle-lock"]').click(async (event) => {
      event.preventDefault();
      const newLocked = !isLocked;
      const targets = canvas.tokens.controlled.length > 0
        ? canvas.tokens.controlled
        : [actualToken];
      try {
        await Promise.all(targets.map(t => t.document.update({ locked: newLocked })));
        ui.notifications.info(
          newLocked
            ? game.i18n.localize("ANDRAGATHIMA.TokenLocked")
            : game.i18n.localize("ANDRAGATHIMA.TokenUnlocked")
        );
        if (hud?.render) hud.render();
      } catch (error) {
        console.error("ANDRAGATHIMA: Error updating token lock status:", error);
        ui.notifications.error("Failed to update token lock status");
      }
    });
  } else {
    console.warn("ANDRAGATHIMA: Could not find suitable container for lock button");
    console.log("ANDRAGATHIMA: Available HTML structure:", $html[0]);
  }
});

/* -------------------------------------------- */
/*  Handlebars Helpers                          */
/* -------------------------------------------- */

// Register custom Handlebars helpers (removed core duplicates: concat, eq, ne, lt, gt, lte, gte, and, or, not)

Handlebars.registerHelper('toLowerCase', function(str) {
  return str.toLowerCase();
});

Handlebars.registerHelper('calculateMod', function(value) {
  return Math.floor((value - 10) / 2);
});

Handlebars.registerHelper('formatBonus', function(value) {
  const num = parseInt(value) || 0;
  if (num >= 0) {
    return `+${num}`;
  } else {
    return num.toString().replace(/^-/, '−');
  }
});

Handlebars.registerHelper('formatNumber', function(value, options) {
  if (value === null || value === undefined) return '';

  // Handle invulnerable (*) values
  if (value === '*') {
    return '*';
  }

  let formatted = value.toString();

  // Add sign if requested and number is positive or zero
  if (options?.hash?.sign && parseFloat(value) >= 0) {
    formatted = '+' + formatted;
  }

  // Replace minus sign
  formatted = formatted.replace(/^-/, '−');

  return formatted;
});

Handlebars.registerHelper('sum', function(a, b) {
  return (parseInt(a) || 0) + (parseInt(b) || 0);
});

Handlebars.registerHelper('range', function(n) {
  const result = [];
  for (let i = 0; i < n; i++) {
    result.push(i);
  }
  return result;
});

Handlebars.registerHelper('default', function(value, defaultValue) {
  return value != null ? value : defaultValue;
});

Handlebars.registerHelper('statusModifierClass', function(value) {
  if (value > 0) return 'status-modifier-positive';
  if (value < 0) return 'status-modifier-negative';
  return '';
});

Handlebars.registerHelper('hasStatusModifier', function(value) {
  return value && value !== 0;
});

Handlebars.registerHelper('includes', function(array, value) {
  if (!Array.isArray(array)) return false;
  return array.includes(value);
});

Handlebars.registerHelper('formatStatNumber', function(value, actorFlags, options) {
  const useTargetNumbers = actorFlags?.andragathima?.useTargetNumbers ?? false; // Default false

  // Handle invulnerable (*) values
  if (value === '*') {
    return '*';
  }

  const numValue = parseInt(value) || 0;

  if (useTargetNumbers) {
    // Target number = coefficient + 11, with "+" suffix
    const targetNumber = numValue + 11;
    return targetNumber + "+";
  } else {
    // Original coefficient format with sign, using Unicode minus for negative
    return (numValue >= 0 ? "+" : "−") + Math.abs(numValue);
  }
});


/* -------------------------------------------- */
/*  Ready Hook                                  */
/* -------------------------------------------- */

Hooks.once("ready", async function() {
  // Wait to register hotbar drop hook on ready so that modules could register earlier if they want to
  Hooks.on("hotbarDrop", (bar, data, slot) => createItemMacro(data, slot));
  
  // Register hooks for token status effects
  Hooks.on("updateActiveEffect", onUpdateActiveEffect);
  Hooks.on("deleteActiveEffect", onDeleteActiveEffect);
  Hooks.on("createActiveEffect", onCreateActiveEffect);
  
  // Register hooks for item effects on actor changes
  Hooks.on("updateItem", onUpdateItem);
  Hooks.on("deleteItem", onDeleteItem);
  Hooks.on("createItem", onCreateItem);
  
  // Register hook for world time changes to check torch duration
  Hooks.on("updateWorldTime", onUpdateWorldTime);
  
  // Start periodic torch duration checks (every 30 seconds)
  if (game.user.isGM) {
    setInterval(checkAllTorchDurations, 30000); // 30 seconds

    // One-time migration: ensure all existing NPC actors show effects to all players
    const displayAlways = CONST.TOKEN_DISPLAY_MODES?.ALWAYS ?? 50;
    for (const actor of game.actors) {
      if (actor.type === "npc" && actor.prototypeToken.displayEffects !== displayAlways) {
        await actor.update({ "prototypeToken.displayEffects": displayAlways });
      }
    }

    // Set leftClickRelease default if not already enabled
    if (!game.settings.get("core", "leftClickRelease")) {
      await game.settings.set("core", "leftClickRelease", true);
    }

    // Auto-unpause on load
    if (game.paused) game.togglePause(false, { broadcast: true });
  }

  // Language default για όλους τους χρήστες — μόνο την πρώτη φορά
  if (!game.user.getFlag("andragathima", "languageDefaultApplied")) {
    await game.user.setFlag("andragathima", "languageDefaultApplied", true);
    if (game.i18n.lang !== "el") {
      await game.settings.set("core", "language", "el");
      window.location.reload();
    }
  }

  // Η Υπέρυθρη και η Θερμική όραση δίνουν darkvision στο token του NPC
  Hooks.on("updateActor", (actor, changed) => {
    if (actor.type !== "npc") return;
    const touched = Object.keys(VISION_SKILLS).some(key =>
      foundry.utils.getProperty(changed, `system.skills.${key}`) !== undefined);
    if (!touched) return;
    // Μία φορά μόνο, από τον ενεργό GM, αλλιώς γράφουν όλοι οι clients το ίδιο
    if (!game.users?.activeGM?.isSelf) return;
    _syncSpecialVision(actor);
  });

  // Ensure new NPC actors always show condition icons to all players
  Hooks.on("preCreateActor", (actor, data) => {
    if (data.type === "npc") {
      const displayAlways = CONST.TOKEN_DISPLAY_MODES?.ALWAYS ?? 50;
      actor.updateSource({ "prototypeToken.displayEffects": displayAlways });
    }
  });
  
  // Register hook for when tokens are created or rendered
  Hooks.on("createToken", onCreateToken);
  Hooks.on("renderToken", onRenderToken);
  Hooks.on("refreshToken", onRefreshToken);
  Hooks.on("drawToken", (token) => {
    if (!token.actor) return;
    setTimeout(() => updateTokenStatusEffects(token.actor), 200);
  });
  Hooks.on("canvasReady", onCanvasReady);
  // Invalidate wall cache when walls change at runtime
  Hooks.on("createWall",  () => { _invalidateWallCaches(); });
  Hooks.on("updateWall",  () => { _invalidateWallCaches(); });
  Hooks.on("deleteWall",  () => { _invalidateWallCaches(); });
  
  // Register token tooltip hooks
  Hooks.on("hoverToken", onTokenHover);
  Hooks.on("canvasReady", setupTokenTooltips);
  
  // Also register for canvas pan/zoom events to hide tooltips  
  Hooks.on("canvasPan", hideTokenTooltip);

  // Το zoom αλλάζει το πάχος του περιγράμματος· τα δικά μας πρέπει να το
  // ακολουθήσουν, αλλιώς ξεπροβάλλει από κάτω τους.
  Hooks.on("canvasPan", _refreshStrokesForBorderBand);
  Hooks.on("canvasZoom", hideTokenTooltip);
  
  // Override Token hover methods for direct integration
  setupTokenHoverOverride();

  // In v13, canvasReady may fire before the ready hook runs.
  // If the canvas is already initialized, apply overlays now.
  if (canvas?.ready) {
    onCanvasReady();
    setupTokenTooltips();
  }

  // Spacebar: show range circles on hovered token (capture phase to avoid FoundryVTT pause toggle)
  document.addEventListener("keydown", (e) => {
    if (e.code !== "Space" || e.repeat || _spaceHeld) return;
    if (["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement?.tagName)) return;
    e.stopImmediatePropagation();
    e.preventDefault();
    _spaceHeld = true;
    for (const t of (canvas.tokens?.controlled ?? [])) showRangeCircles(t);
    if (_hoveredToken && !_hoveredToken.controlled) showRangeCircles(_hoveredToken);
  }, true);
  document.addEventListener("keyup", (e) => {
    if (e.code !== "Space" || !_spaceHeld) return;
    e.stopImmediatePropagation();
    e.preventDefault();
    _spaceHeld = false;
    hideRangeCircles();
  }, true);
  window.addEventListener("blur", () => { _spaceHeld = false; hideRangeCircles(); });
  Hooks.on("canvasReady", () => { _spaceHeld = false; hideRangeCircles(); });

  // Right-click to move selected token to visible point
  document.addEventListener("pointerdown", (e) => {
    if (e.button !== 2) return;
    const view = canvas?.app?.view;
    const pivot = canvas?.stage?.pivot;
    _rightPress = {
      x: e.clientX, y: e.clientY,
      lastX: e.clientX, lastY: e.clientY,
      t: performance.now(),
      pathLen: 0,
      pivotX: pivot?.x ?? 0,
      pivotY: pivot?.y ?? 0,
      scale: canvas?.stage?.scale?.x ?? 1,
      altKey: e.altKey,
      // Ξεκίνησε το πάτημα πάνω στον καμβά ή πάνω σε παράθυρο/UI;
      onCanvas: !!view && (e.target === view || !e.target?.closest?.('#interface, .app'))
    };
  }, true);
  // Συνολική διαδρομή του δείκτη όσο κρατιέται το δεξί κουμπί. Η καθαρή
  // μετατόπιση δεν αρκεί: πανάρισμα που γυρίζει κοντά στην αφετηρία έβγαινε
  // μηδενική και περνούσε ως κλικ.
  document.addEventListener("pointermove", (e) => {
    const p = _rightPress;
    if (p === null) return;
    p.pathLen += Math.hypot(e.clientX - p.lastX, e.clientY - p.lastY);
    p.lastX = e.clientX;
    p.lastY = e.clientY;
  }, true);
  window.addEventListener("blur", () => { _rightPress = null; });
  Hooks.on("canvasReady", () => { _rightPress = null; _moveUndo = null; });

  // Ctrl+Z αναιρεί την τελευταία μετακίνηση με δεξί-κλικ. Αν δεν έχουμε κάτι
  // δικό μας να αναιρέσουμε, αφήνουμε το πλήκτρο να πάει στο FoundryVTT, που
  // το χρησιμοποιεί για το δικό του undo σε τοίχους/σχέδια.
  document.addEventListener("keydown", (e) => {
    if (e.code !== "KeyZ" || !(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey) return;
    if (["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement?.tagName)) return;
    if (document.activeElement?.isContentEditable) return;
    if (!canvas?.ready || !_hasMoveUndo()) return;
    e.stopImmediatePropagation();
    e.preventDefault();
    _undoLastMove().catch(console.error);
  }, true);
  document.addEventListener("contextmenu", onCanvasRightClick, true);
  _setupCanvasMouseTracking();
  Hooks.on("canvasReady", _setupCanvasMouseTracking);
  
  // Re-setup tooltips when actor sheets are closed
  Hooks.on("closeActorSheet", () => {
    console.log("Actor sheet closed, re-setting up tooltips");
    setTimeout(() => {
      setupTokenHoverOverride();
      if (!tokenTooltip || !document.body.contains(tokenTooltip)) {
        createTooltipElement();
      }
    }, 100);
  });
  
  // More comprehensive approach - listen for any app close
  Hooks.on("closeApplication", (app) => {
    if (app instanceof (globalThis.ActorSheet || foundry?.appv1?.sheets?.ActorSheet || Object)) {
      console.log("ActorSheet application closed, ensuring tooltips work");
      setTimeout(() => {
        if (!tokenTooltip || !document.body.contains(tokenTooltip)) {
          createTooltipElement();
        }
      }, 100);
    }
  });
  
  // Also re-setup when returning focus to canvas
  Hooks.on("canvasPan", () => {
    if (!tokenTooltip) {
      createTooltipElement();
    }
  });

  /* ------------------------------------------ */
  /*  Ομαδική μετακίνηση → ατομικές μετακινήσεις */
  /* ------------------------------------------ */
  // Κάθε token κινείται με τη δική του ταχύτητα. Το Foundry όμως στέλνει μια
  // ομαδική μετακίνηση σαν μία παρτίδα με κοινή animation, οπότε την ακυρώνουμε
  // και την ξαναεκδίδουμε σπασμένη σε μία ενημέρωση ανά token.

  const pendingIndividualMoves = new Map();   // tokenId → { tokenDoc, change, movementSpeed }
  let pendingMoveFlush = null;                // id του timer που θα τις εκδώσει
  const recentReissues = new Map();           // tokenId → { t, x, y } της τελευταίας έκδοσης
  const REISSUE_GRACE_MS = 1000;

  /** Η ταχύτητα κίνησης σε τετράγωνα/δευτερόλεπτο για έναν actor. */
  function _actorMovementSpeed(actor) {
    // Οι σημειώσεις και τα κιβώτια δεν «περπατούν»: πάντα στο ελάχιστο.
    if (actor.type === 'note' || actor.type === 'container') return 0.5;
    const actorSpeed = actor?.system?.combat?.speed?.value;
    const actorSpeedValue = actorSpeed !== undefined ? actorSpeed : 9;
    return Math.max(0.5, actorSpeedValue / 3);
  }

  /**
   * Μπες στην ουρά των ατομικών μετακινήσεων.
   *
   * Όλα τα preUpdateToken μιας ομαδικής μετακίνησης φτάνουν στο ίδιο tick, άρα
   * ένα timer που ξεκινά από το πρώτο τα μαζεύει όλα. Παλιότερα η ουρά άδειαζε
   * μόνο όταν `pendingIndividualMoves.size === canvas.tokens.controlled.length`,
   * και αυτό ήταν το bug: αν έστω ένα από τα επιλεγμένα tokens δεν έστελνε
   * ενημέρωση (τοίχος, κλείδωμα, token χωρίς actor), το πλήθος δεν συνέπιπτε
   * ποτέ, οι εγγραφές έμεναν για πάντα στον χάρτη και κάθε επόμενη ομαδική
   * μετακίνηση ακυρωνόταν (`return false`) χωρίς να ξαναεκδοθεί — μέχρι το
   * επόμενο F5 τα tokens μετακινούνταν μόνο ένα-ένα.
   */
  function queueIndividualMove(tokenDoc, change, movementSpeed) {
    pendingIndividualMoves.set(tokenDoc.id, {
      tokenDoc,
      change: foundry.utils.deepClone(change),
      movementSpeed
    });
    if (pendingMoveFlush === null) pendingMoveFlush = setTimeout(flushIndividualMoves, 0);
  }

  /**
   * Μόλις ξαναστείλαμε μετακίνηση γι' αυτό το token;
   *
   * Δικλείδα: αν για οποιονδήποτε λόγο δεν φτάσει πίσω η σημαία
   * andragathimaIndividualMove (άλλο module που ξαναγράφει τα options, αλλαγή
   * του πυρήνα), η ενημέρωση που εκδώσαμε εμείς θα ξαναμπεί στην ουρά και θα
   * ακυρωθεί ξανά, για πάντα. Εδώ την αφήνουμε να περάσει.
   */
  function wasJustReissued(tokenId, change) {
    const now = performance.now();
    for (const [id, rec] of recentReissues) {
      if (now - rec.t > REISSUE_GRACE_MS) recentReissues.delete(id);
    }
    const rec = recentReissues.get(tokenId);
    // Ίδιος προορισμός σημαίνει «αυτή είναι η δική μας ενημέρωση που γύρισε».
    // Διαφορετικός σημαίνει νέα εντολή του χρήστη, που πρέπει να σπάσει
    // κανονικά — αλλιώς δύο γρήγορα διαδοχικά σύρσιμα θα έχαναν τις ταχύτητες.
    return !!rec && rec.x === change.x && rec.y === change.y;
  }

  /** Έκδωσε ό,τι έχει μαζευτεί. Αδειάζει πάντα την ουρά, ό,τι κι αν γίνει. */
  function flushIndividualMoves() {
    pendingMoveFlush = null;
    const moves = [...pendingIndividualMoves.values()];
    pendingIndividualMoves.clear();

    for (const { tokenDoc, change, movementSpeed } of moves) {
      // Το token μπορεί να διαγράφηκε ή να άλλαξε σκηνή όσο περιμέναμε.
      if (!tokenDoc.parent || tokenDoc.parent !== canvas.scene) continue;
      recentReissues.set(tokenDoc.id, { t: performance.now(), x: change.x, y: change.y });
      tokenDoc.update(change, {
        animate: true,
        animation: { movementSpeed },
        andragathimaIndividualMove: true
      }).catch(err => console.warn("ANDRAGATHIMA | Αποτυχία ατομικής μετακίνησης", err));
    }
  }

  Hooks.on("preUpdateToken", (tokenDoc, change, options) => {
    if ((change.x === undefined && change.y === undefined) || !tokenDoc.actor) return;

    const movementSpeed = _actorMovementSpeed(tokenDoc.actor);
    const applySpeed = () => {
      if (options.animate === false) return;
      options.animate = true;
      if (!options.animation) options.animation = {};
      if (options.animation.movementSpeed === undefined) {
        options.animation.movementSpeed = movementSpeed;
      }
    };

    // Ενημερώσεις ήδη ατομικές: αυτές που ξαναεκδίδουμε εδώ, και όσες στέλνει
    // ανά token η μετακίνηση με δεξί κλικ. Θέλουν μόνο την ταχύτητά τους.
    if (options.andragathimaIndividualMove) return applySpeed();

    // Χωρίς animation (αναίρεση, ξεκόλλημα από τοίχο) δεν υπάρχει λόγος να
    // σπάσει η παρτίδα· και το σπάσιμο θα έχανε το animate: false.
    if (options.animate === false) return;

    // Ομαδική μετακίνηση μόνο όταν κινείται όντως ένα από τα επιλεγμένα tokens:
    // αλλιώς η ενημέρωση ενός άσχετου token (macro, άλλος παίκτης) έμπαινε κι
    // αυτή στην ουρά.
    const isControlled = !!canvas.tokens?.get(tokenDoc.id)?.controlled;
    if (isControlled && canvas.tokens.controlled.length > 1 && !wasJustReissued(tokenDoc.id, change)) {
      queueIndividualMove(tokenDoc, change, movementSpeed);
      return false;   // ακύρωση της ομαδικής — την ξαναστέλνουμε σπασμένη
    }

    applySpeed();
  });

  // Insomnia fatigue tracking: fires whenever the GM advances world time
  Hooks.on("updateWorldTime", async (worldTime) => {
    if (!game.user.isGM) return;

    const fatigueLevels = ["fatigued", "exhausted", "depleted"];

    for (const actor of game.actors) {
      const lastRestTime = actor.getFlag("andragathima", "lastRestTime");
      if (lastRestTime == null) continue;

      const kra = actor.system?.abilities?.kra?.displayValue;
      if (!kra || kra === '*' || kra <= 0) continue;

      const hoursAwake = (worldTime - lastRestTime) / 3600;

      // Insomnia thresholds: first fatigue at (14+kra)h, then every kra hours
      let targetLevel = 0;
      if (hoursAwake >= 14 + kra)     targetLevel = 1;
      if (hoursAwake >= 14 + 2 * kra) targetLevel = 2;
      if (hoursAwake >= 14 + 3 * kra) targetLevel = 3;
      targetLevel = Math.min(targetLevel, fatigueLevels.length);

      // Find current fatigue level (0 = none)
      let currentLevel = 0;
      for (let i = 0; i < fatigueLevels.length; i++) {
        if (actor.effects.some(e => !e.disabled && e.statuses?.has(fatigueLevels[i]))) {
          currentLevel = i + 1;
          break;
        }
      }

      // Η αγρύπνια μόνο επιδεινώνει. Δεν μειώνει ποτέ: την κόπωση την καθαρίζει
      // το macro ξεκούρασης, και μια μείωση εδώ θα έσβηνε κόπωση που έβαλε
      // χειροκίνητα ο GM με την πρώτη προώθηση του χρόνου.
      if (targetLevel <= currentLevel) continue;

      // Εφαρμόζουμε το νέο επίπεδο· το προηγούμενο το διώχνει μόνο του ο
      // αμοιβαίος αποκλεισμός στο onCreateActiveEffect.
      await actor.toggleStatusEffect(fatigueLevels[targetLevel - 1]);

      // Ενημέρωση GM
      const conditionName = game.i18n.localize(`ANDRAGATHIMA.Status${fatigueLevels[targetLevel - 1].charAt(0).toUpperCase() + fatigueLevels[targetLevel - 1].slice(1)}`);
      ChatMessage.create({
        content: `<b>${actor.name}</b>: ${conditionName}`,
        whisper: ChatMessage.getWhisperRecipients("GM")
      });
    }
  });
});

/* -------------------------------------------- */
/*  Active Effect Token Integration             */
/* -------------------------------------------- */

/**
 * Update token status effects when an active effect changes
 */
async function onUpdateActiveEffect(activeEffect, changes, options, userId) {
  if (!activeEffect.parent || activeEffect.parent.documentName !== "Actor") return;
  
  const actor = activeEffect.parent;
  updateTokenStatusEffects(actor);
}

/**
 * Update token status effects when an active effect is deleted
 */
async function onDeleteActiveEffect(activeEffect, options, userId) {
  if (!activeEffect.parent || activeEffect.parent.documentName !== "Actor") return;
  
  const actor = activeEffect.parent;
  
  // If helpless is removed, also remove unconscious and dying
  if (activeEffect.statuses.has("helpless")) {
    const unconsciousEffect = actor.effects.find(e => e.statuses.has("unconscious"));
    if (unconsciousEffect && !unconsciousEffect.disabled) {
      await unconsciousEffect.delete();
    }
    
    const dyingEffect = actor.effects.find(e => e.statuses.has("dying"));
    if (dyingEffect && !dyingEffect.disabled) {
      await dyingEffect.delete();
    }
  }
  
  updateTokenStatusEffects(actor);
}

/**
 * Update token status effects when an active effect is created
 */
async function onCreateActiveEffect(activeEffect, options, userId) {
  if (!activeEffect.parent || activeEffect.parent.documentName !== "Actor") return;
  
  const actor = activeEffect.parent;
  
  // If dying is enabled, automatically enable unconscious and helpless
  if (activeEffect.statuses.has("dying")) {
    // Enable unconscious
    const unconsciousEffect = actor.effects.find(e => e.statuses.has("unconscious"));
    if (!unconsciousEffect || unconsciousEffect.disabled) {
      const unconsciousStatusEffect = CONFIG.statusEffects.find(s => s.id === "unconscious");
      if (unconsciousStatusEffect) {
        await actor.createEmbeddedDocuments("ActiveEffect", [{
          name: game.i18n.localize(unconsciousStatusEffect.name),
          img: unconsciousStatusEffect.icon,
          statuses: ["unconscious"],
          changes: unconsciousStatusEffect.changes || []
        }]);
      }
    }
  }
  
  // If unconscious is enabled, automatically enable helpless (but don't disable it when unconscious is removed)
  if (activeEffect.statuses.has("unconscious")) {
    // Add small delay to avoid conflicts with dying status
    setTimeout(async () => {
      const helplessEffect = actor.effects.find(e => e.statuses.has("helpless"));
      if (!helplessEffect || helplessEffect.disabled) {
        // Find the helpless status effect definition
        const helplessStatusEffect = CONFIG.statusEffects.find(s => s.id === "helpless");
        if (helplessStatusEffect) {
          await actor.createEmbeddedDocuments("ActiveEffect", [{
            name: game.i18n.localize(helplessStatusEffect.name),
            img: helplessStatusEffect.icon,
            statuses: ["helpless"],
            changes: helplessStatusEffect.changes || []
          }]);
        }
      }
    }, 10); // 10ms delay
  }
  
  // Τα τρία επίπεδα κόπωσης είναι αμοιβαία αποκλειόμενα: όποιο εφαρμοστεί
  // κερδίζει και διώχνει τα άλλα δύο, είτε ανεβαίνει είτε κατεβαίνει επίπεδο.
  // Μετράμε και τα απενεργοποιημένα, γιατί ένα υπόλειμμα θα μπλόκαρε για πάντα
  // την εφαρμογή νέας κόπωσης.
  const exhaustionStatuses = ["fatigued", "exhausted", "depleted"];

  if (exhaustionStatuses.some(status => activeEffect.statuses?.has(status))) {
    const effectsToRemove = [];
    for (const effect of actor.effects) {
      if (effect.id === activeEffect.id) continue;
      if (exhaustionStatuses.some(status => effect.statuses?.has(status))) {
        effectsToRemove.push(effect.id);
      }
    }

    if (effectsToRemove.length > 0) {
      await actor.deleteEmbeddedDocuments("ActiveEffect", effectsToRemove);
    }
  }
  
  updateTokenStatusEffects(actor);
}

/**
 * Check if an item is equipped on an actor (in equipment slots or quick items)
 */
function isItemEquippedOnActor(item, actor) {
  const equipment = actor.system.equipment;
  if (!equipment) return false;
  
  // Check equipment slots
  if (equipment.slots) {
    for (const slot of Object.values(equipment.slots)) {
      if (slot.id === item.id) return true;
    }
  }
  
  // Check quick items
  if (equipment.quickItems) {
    for (const quickItem of equipment.quickItems) {
      if (quickItem.id === item.id) return true;
    }
  }
  
  return false;
}

/**
 * Update token status effects when an item changes
 */
async function onUpdateItem(item, changes, options, userId) {
  if (!item.parent || item.parent.documentName !== "Actor") return;
  
  const actor = item.parent;
  updateTokenStatusEffects(actor);
  
  // Re-render actor sheet if item image changed and item is in equipment slots or quick items
  if (changes.img) {
    const isEquipped = isItemEquippedOnActor(item, actor);
    
    if (isEquipped) {
      // Find any open actor sheets for this actor and re-render them
      const sheets = Object.values(ui.windows).filter(app => 
        app.constructor.name === "AndragathimaActorSheet" && 
        app.actor?.id === actor.id
      );
      
      for (const sheet of sheets) {
        sheet.render(false); // Refresh without forcing position change
      }
    }
  }
}

/**
 * Update token status effects when an item is deleted
 */
async function onDeleteItem(item, options, userId) {
  if (!item.parent || item.parent.documentName !== "Actor") return;
  
  const actor = item.parent;
  updateTokenStatusEffects(actor);
}

/**
 * Update token status effects when an item is created
 */
async function onCreateItem(item, options, userId) {
  if (!item.parent || item.parent.documentName !== "Actor") return;
  
  const actor = item.parent;
  updateTokenStatusEffects(actor);
}

/**
 * Update custom token effect overlays
 */
async function updateTokenStatusEffects(actor) {
  // Collect all effects that should show on tokens
  const effectsToShow = [];
  
  const canSeeGmOnly = game.user.isGM;

  // Check all actor effects
  for (const effect of actor.effects) {
    if (!effect.disabled && effect.flags?.andragathima?.showOnToken) {
      if (effect.flags.andragathima.gmOnlyToken && !canSeeGmOnly) continue;
      effectsToShow.push({
        name: effect.name,
        icon: effect.icon,
        id: effect.id
      });
    }
  }

  // Check item effects from equipped items
  for (const item of actor.items) {
    if (isItemEquipped(item)) {
      for (const effect of item.effects) {
        if (!effect.disabled && effect.flags?.andragathima?.showOnToken) {
          if (effect.flags.andragathima.gmOnlyToken && !canSeeGmOnly) continue;
          effectsToShow.push({
            name: effect.name,
            icon: effect.icon,
            id: effect.id
          });
        }
      }
    }
  }
  
  // Check encumbrance status and add indicator if not light
  const encumbranceStatus = actor.system.equipment?.encumbranceStatus;
  const encumbranceData = {
    heavy:     { key: 'EncumbranceHeavy',    icon: 'systems/andragathima/assets/conditions/weight1.png' },
    maximum:   { key: 'EncumbranceMaximum',  icon: 'systems/andragathima/assets/conditions/weight2.png' },
    overloaded:{ key: 'EncumbranceExcessive',icon: 'systems/andragathima/assets/conditions/weight3.png' }
  };
  if (encumbranceStatus && encumbranceData[encumbranceStatus]) {
    const enc = encumbranceData[encumbranceStatus];
    effectsToShow.push({
      name: game.i18n.localize(`ANDRAGATHIMA.${enc.key}`),
      icon: enc.icon,
      id: 'encumbered'
    });
  }

  // Collect weapons and ammunition that should show on tokens
  const itemsToShow = getWeaponsForDisplay(actor);

  // Check if actor is dead for greyscale effect
  const isDead = actor.effects.some(effect => !effect.disabled && effect.statuses?.has("dead"));
  
  // Check if actor is dying for red overlay effect
  const isDying = actor.effects.some(effect => !effect.disabled && effect.statuses?.has("dying"));
  
  // Check for wound conditions to determine overlay coverage
  const woundStatuses = ["wounded", "wounded2", "wounded3", "wounded4", "wounded5"];
  const activeWounds = actor.effects.filter(effect => 
    !effect.disabled && woundStatuses.some(status => effect.statuses?.has(status))
  ).length;
  
  // Check if actor is frightened for yellow stroke effect
  const isFrightened = actor.effects.some(effect => !effect.disabled && effect.statuses?.has("frightened"));
  
  // Don't show dying/wound overlays if actor is dead
  const showDyingOverlays = !isDead && (isDying || activeWounds > 0);
  
  // Update all tokens for this actor
  const tokens = actor.getActiveTokens();
  for (const token of tokens) {
    await updateTokenDyingEffect(token, showDyingOverlays ? isDying : false, showDyingOverlays ? activeWounds : 0);
    await updateTokenFearEffect(token, isFrightened);
    await updateTokenDeadStroke(token, isDead);
    await updateTokenCustomOverlay(token, effectsToShow);
    await updateTokenWeaponOverlay(token, itemsToShow);
    await updateTokenDeadEffect(token, isDead);
  }
  
  // Debug: console.log(`Token custom overlays updated for ${actor.name} - Effects: ${effectsToShow.length}, Items: ${itemsToShow.length}`);
}

/**
 * Πόσο πλατιά είναι η ζώνη που πιάνει το περίγραμμα του token έξω από την άκρη του.
 *
 * Τα περιγράμματα του φόβου και του θανάτου υπάρχουν για να **σκεπάζουν** το
 * περίγραμμα επιλογής. Όταν τα πάχη τους έγιναν αναλογικά με το token, σε μικρό
 * πλέγμα κατέληξαν λεπτότερα από αυτό που έπρεπε να κρύψουν, και το περίγραμμα
 * ξεπρόβαλλε από κάτω: το πάχος του είναι ρύθμιση σε απόλυτα pixel και δεν
 * μικραίνει μαζί τους. Άρα το αναλογικό πάχος είναι ο **στόχος**, κι αυτή η ζώνη
 * το **δάπεδο**.
 *
 * Το border-width ζωγραφίζει `lineStyle({width: thickness / 2, alignment: 1})`,
 * δηλαδή όλη τη γραμμή απ' έξω: η ζώνη είναι thickness / 2. Με ενεργό το
 * zoomScaling το πάχος μεγαλώνει όσο απομακρύνεσαι, ώστε να φαίνεται σταθερό
 * στην οθόνη — οπότε και η ζώνη εξαρτάται από το zoom.
 *
 * Όταν το module ζωγραφίζει σχήμα κελιού αντί για κύκλο (ή λείπει εντελώς), το
 * περίγραμμα δεν βρίσκεται στην ίδια ακτίνα με τα δικά μας και δεν γίνεται να
 * σκεπαστεί· κρατάμε τότε το πάχος του πυρήνα ως λογικό δάπεδο.
 *
 * @returns {number}  Ζώνη σε pixel κόσμου.
 */
function _tokenBorderBand() {
  const coreThickness = CONFIG?.Canvas?.objectBorderThickness ?? 4;
  try {
    if (!game.modules?.get("border-width")?.active) return coreThickness;
    if (!game.settings.get("border-width", "circleBorders")) return coreThickness;
    let thickness = game.settings.get("border-width", "width");
    if (game.settings.get("border-width", "zoomScaling")) {
      thickness /= Math.min(1, canvas?.stage?.scale?.x || 1);
    }
    return thickness / 2;
  } catch (_) {
    return coreThickness;
  }
}

/**
 * Βγάζει το border-width στρογγυλά περιγράμματα; Αν ναι, τα δικά μας δαχτυλίδια
 * πρέπει να είναι κι αυτά κύκλοι με την ίδια ακτίνα (μικρότερη πλευρά / 2),
 * αλλιώς σε μη τετράγωνη εικόνα εμείς βγάζαμε έλλειψη κι εκείνο κύκλο.
 */
function _borderIsCircle() {
  try {
    return !!(game.modules?.get("border-width")?.active
      && game.settings.get("border-width", "circleBorders"));
  } catch (_) {
    return false;
  }
}

/* -------------------------------------------- */

/**
 * Η ζώνη αλλάζει μόνο με το zoom, όχι με τη μετακίνηση του καμβά. Κρατάμε την
 * τελευταία τιμή ώστε ένα σκέτο πανάρισμα να μην ξαναζωγραφίζει τίποτα: σε αυτόν
 * τον χάρτη κάθε περιττό πέρασμα στα placeables κοστίζει.
 */
let _lastBorderBand = null;

/**
 * Ξαναζωγράφισε τα περιγράμματα φόβου/θανάτου όταν άλλαξε το πάχος του
 * περιγράμματος λόγω zoom. Πιάνει μόνο τα tokens που όντως έχουν τέτοιο
 * περίγραμμα αυτή τη στιγμή.
 */
function _refreshStrokesForBorderBand() {
  const band = _tokenBorderBand();
  if (_lastBorderBand !== null && Math.abs(band - _lastBorderBand) < 0.5) return;
  _lastBorderBand = band;
  if (!canvas?.ready) return;

  for (const token of canvas.tokens?.placeables ?? []) {
    const children = token.children ?? [];
    if (children.some(c => c.andragathimaFearStroke)) updateTokenFearEffect(token, true);
    if (children.some(c => c.andragathimaDeadStroke)) updateTokenDeadStroke(token, true);
  }
}

/**
 * Apply or remove yellow stroke effect on token when frightened
 */
async function updateTokenFearEffect(token, isFrightened) {
  if (!token.document || !token.mesh) return;
  
  // Get stroke shape setting
  const strokeShape = game.settings.get("andragathima", "frightenedStrokeShape");
  
  // Remove existing fear stroke
  const existingFearStroke = token.children.find(child => child.andragathimaFearStroke);
  if (existingFearStroke) {
    token.removeChild(existingFearStroke);
  }
  
  // Show stroke if frightened and setting is not "off"
  if (isFrightened && strokeShape !== "off") {
    // Create fear stroke container
    const fearStroke = new PIXI.Container();
    fearStroke.andragathimaFearStroke = true;
    
    // Το κουτί της ζωγραφισμένης εικόνας, όχι το υποτιθέμενο τετράγωνο κελί:
    // έτσι ο κύκλος κάθεται πάνω στην εικόνα και σε hex και σε μεγεθυσμένα token.
    const box = _tokenDrawnBox(token);
    const tokenWidth = box.width;
    const tokenHeight = box.height;
    const centerX = box.centerX;
    const centerY = box.centerY;
    // Πάχος αναλογικό με το ΠΛΕΓΜΑ (ήταν σταθερά 8 px, φτιαγμένα για πλέγμα 100 px·
    // σε token 20 px κατάπιναν την εικόνα) — αλλά ποτέ λεπτότερο από το περίγραμμα
    // που έχει δουλειά να σκεπάσει. Με gap = lineWidth / 2 και κεντραρισμένη
    // γραμμή, το δαχτυλίδι πιάνει ακριβώς από την άκρη της εικόνας έως +lineWidth,
    // δηλαδή ίδια γεωμετρία με πριν σε σκηνή 100 px.
    //
    // Μέτρο το πλέγμα και όχι το box.scale του πλάσματος: το περίγραμμα επιλογής
    // που σκεπάζουμε έχει σταθερό πάχος, οπότε σε πλάσμα δύο εξαγώνων το παλιό
    // box.scale έβγαζε διπλάσια γραμμή και ξεχείλιζε έξω από τον κύκλο.
    const lineWidth = Math.max(1, 8 * _gridScale(), _tokenBorderBand());
    const gap = lineWidth / 2;

    // Create yellow stroke graphic
    const stroke = new PIXI.Graphics();
    stroke.lineStyle(lineWidth, 0xFFFF00, 1.0);

    // Get stroke shape from settings
    const strokeShape = game.settings.get("andragathima", "frightenedStrokeShape");
    const aspectRatio = tokenWidth / tokenHeight;
    // Κύκλος όποτε βγάζει κύκλο και το περίγραμμα επιλογής - αλλιώς δεν θα
    // συνέπιπταν ποτέ σε εικόνα που δεν είναι τετράγωνη.
    const isRoughlySquare = _borderIsCircle()
      || (aspectRatio > 0.8 && aspectRatio < 1.2);

    if (strokeShape === "rectangle") {
      stroke.drawRect(box.x - gap, box.y - gap, tokenWidth + gap * 2, tokenHeight + gap * 2);
    } else if (strokeShape === "ellipse") {
      if (isRoughlySquare) {
        stroke.drawCircle(centerX, centerY, Math.min(tokenWidth, tokenHeight) / 2 + gap);
      } else {
        stroke.drawEllipse(centerX, centerY, tokenWidth / 2 + gap, tokenHeight / 2 + gap);
      }
    }
    
    fearStroke.addChild(stroke);
    
    // Add stroke to token container at the correct z-index
    // Position it one level above dying overlay but below effects
    let insertIndex = token.children.length;
    
    for (let i = 0; i < token.children.length; i++) {
      // Insert after mesh and dying overlay but before effects and other overlays
      if (token.children[i] === token.mesh || 
          token.children[i].andragathimaDyingOverlay) {
        insertIndex = i + 1;
        continue;
      }
      // Stop before effects container and other overlays (except dying overlay)
      if (token.children[i] === token.effects ||
          token.children[i].andragathimaCustomOverlay || 
          token.children[i].andragathimaWeaponOverlay ||
          token.children[i].andragathimaDeadOverlay) {
        insertIndex = i;
        break;
      }
    }
    
    token.addChildAt(fearStroke, insertIndex);
    console.log(`Frightened stroke applied to token ${token.name || token.id}`);
  }
}

/**
 * Apply or remove black stroke effect on token when dead
 */
async function updateTokenDeadStroke(token, isDead) {
  if (!token.document || !token.mesh) return;

  // Get stroke shape setting
  const strokeShape = game.settings.get("andragathima", "deadStrokeShape");

  // Remove existing dead stroke
  const existingDeadStroke = token.children.find(child => child.andragathimaDeadStroke);
  if (existingDeadStroke) {
    token.removeChild(existingDeadStroke);
  }

  // Show stroke if dead and setting is not "off"
  if (isDead && strokeShape !== "off") {
    // Create dead stroke container
    const deadStroke = new PIXI.Container();
    deadStroke.andragathimaDeadStroke = true;

    // Ίδια λογική με τον κύκλο του φόβου: ακολουθούμε την εικόνα, όχι το κελί.
    const box = _tokenDrawnBox(token);
    const tokenWidth = box.width;
    const tokenHeight = box.height;
    const lineWidth = Math.max(1, 8 * _gridScale(), _tokenBorderBand());
    const gap = lineWidth / 2;

    // Create black stroke graphic
    const stroke = new PIXI.Graphics();
    stroke.lineStyle(lineWidth, 0x000000, 1.0);

    // Get stroke shape from settings
    const aspectRatio = tokenWidth / tokenHeight;
    // Ίδιος κανόνας με τον κύκλο του φόβου: βλ. _borderIsCircle.
    const isRoughlySquare = _borderIsCircle()
      || (aspectRatio > 0.8 && aspectRatio < 1.2);

    if (strokeShape === "rectangle") {
      stroke.drawRect(box.x - gap, box.y - gap, tokenWidth + gap * 2, tokenHeight + gap * 2);
    } else if (strokeShape === "ellipse") {
      if (isRoughlySquare) {
        stroke.drawCircle(box.centerX, box.centerY, Math.min(tokenWidth, tokenHeight) / 2 + gap);
      } else {
        stroke.drawEllipse(box.centerX, box.centerY, tokenWidth / 2 + gap, tokenHeight / 2 + gap);
      }
    }

    deadStroke.addChild(stroke);

    // Add stroke to token container at the correct z-index
    // Position it one level above dying overlay but below effects
    let insertIndex = token.children.length;

    for (let i = 0; i < token.children.length; i++) {
      // Insert after mesh and dying overlay but before effects and other overlays
      if (token.children[i] === token.mesh ||
          token.children[i].andragathimaDyingOverlay) {
        insertIndex = i + 1;
        continue;
      }
      // Stop before effects container and other overlays (except dying overlay)
      if (token.children[i] === token.effects ||
          token.children[i].andragathimaCustomOverlay ||
          token.children[i].andragathimaWeaponOverlay ||
          token.children[i].andragathimaFearStroke) {
        insertIndex = i;
        break;
      }
    }

    token.addChildAt(deadStroke, insertIndex);
    console.log(`Dead stroke applied to token ${token.name || token.id}`);
  }
}

/**
 * Apply or remove red overlay effect on token when dying or wounded
 */
async function updateTokenDyingEffect(token, isDying, activeWounds = 0) {
  if (!token.document || !token.mesh) return;
  
  // Remove existing dying overlay
  const existingDyingOverlay = token.children.find(child => child.andragathimaDyingOverlay);
  if (existingDyingOverlay) {
    token.removeChild(existingDyingOverlay);
  }
  
  // Show overlay if dying or has wounds
  if (isDying || activeWounds > 0) {
    // Create red overlay container
    const dyingOverlay = new PIXI.Container();
    dyingOverlay.andragathimaDyingOverlay = true;
    
    // Create red overlay graphic covering the entire token
    const overlay = new PIXI.Graphics();
    overlay.beginFill(0x880808, 1.0); // #880808 with full opacity, blendmode will handle the effect
    
    // Το κόκκινο πέπλο πρέπει να πέσει πάνω στην εικόνα: με το τετράγωνο κελί
    // έπεφτε δίπλα της σε hex, και έμενε μικρό σε μεγεθυσμένα token.
    const box = _tokenDrawnBox(token);
    const tokenWidth = box.width;
    const tokenHeight = box.height;

    // Determine overlay coverage based on condition priority
    let overlayY = box.y;
    let overlayHeight = tokenHeight;
    let coverageDescription = "full";
    
    if (isDying) {
      // Dying: full token coverage (default values above)
      coverageDescription = "full (dying)";
    } else if (activeWounds >= 2) {
      // 2+ wounds: bottom 2/3 of token
      overlayY = box.y + tokenHeight / 3;
      overlayHeight = (tokenHeight * 2) / 3;
      coverageDescription = "2/3 (2+ wounds)";
    } else if (activeWounds === 1) {
      // 1 wound: bottom 1/3 of token
      overlayY = box.y + (tokenHeight * 2) / 3;
      overlayHeight = tokenHeight / 3;
      coverageDescription = "1/3 (1 wound)";
    }
    
    overlay.drawRect(box.x, overlayY, tokenWidth, overlayHeight);
    overlay.endFill();
    
    // Set blend mode to overlay
    overlay.blendMode = PIXI.BLEND_MODES.OVERLAY;
    
    // Create contrast-enhanced token sprite for the covered area
    if (token.mesh && token.mesh.texture) {
      // Create a sprite with the token texture
      const contrastSprite = new PIXI.Sprite(token.mesh.texture);
      contrastSprite.width = tokenWidth;
      contrastSprite.height = tokenHeight;
      contrastSprite.position.set(box.x, box.y);
      
      // Apply contrast filter to this sprite
      const contrastFilter = new PIXI.ColorMatrixFilter();
      contrastFilter.contrast(1.1); // 10% increase in contrast
      contrastSprite.filters = [contrastFilter];
      
      // Create a mask for the contrast sprite to match the overlay area
      const contrastMask = new PIXI.Graphics();
      contrastMask.beginFill(0xFFFFFF);
      contrastMask.drawRect(box.x, overlayY, tokenWidth, overlayHeight);
      contrastMask.endFill();
      
      // Apply the mask to the contrast sprite
      contrastSprite.mask = contrastMask;
      
      // Add both to the container
      dyingOverlay.addChild(contrastMask);
      dyingOverlay.addChild(contrastSprite);
      
      // Create mask for the red overlay to respect token transparency
      const overlayMask = new PIXI.Sprite(token.mesh.texture);
      overlayMask.width = tokenWidth;
      overlayMask.height = tokenHeight;
      overlayMask.position.set(box.x, box.y);
      
      // Add mask to the overlay container
      dyingOverlay.addChild(overlayMask);
      
      // Apply the mask to the overlay
      overlay.mask = overlayMask;
    }
    
    // Debug: console.log(`Creating ${coverageDescription} overlay with mask`, `Size: ${tokenWidth}x${overlayHeight}, Wounds: ${activeWounds}, Dying: ${isDying}`);
    
    dyingOverlay.addChild(overlay);
    
    // Add overlay to token container but position it to appear on top of token image
    // but under status effects and other UI elements
    let insertIndex = token.children.length;
    
    for (let i = 0; i < token.children.length; i++) {
      // Insert after mesh but before effects container and other overlays
      if (token.children[i] === token.mesh) {
        insertIndex = i + 1;
        continue;
      }
      // Stop before effects container or existing overlays
      if (token.children[i] === token.effects ||
          token.children[i].andragathimaCustomOverlay || 
          token.children[i].andragathimaWeaponOverlay ||
          token.children[i].andragathimaDeadOverlay) {
        insertIndex = i;
        break;
      }
    }
    
    token.addChildAt(dyingOverlay, insertIndex);
  }
}

/**
 * Apply or remove greyscale effect on token when dead
 */
async function updateTokenDeadEffect(token, isDead) {
  if (!token.document || !token.mesh) return;
  
  if (isDead) {
    // Apply greyscale and contrast filters
    token.mesh.filters = token.mesh.filters || [];
    
    // Check if greyscale filter already exists
    const hasGreyscale = token.mesh.filters.some(filter => filter.andragathimaDeadFilter);
    
    if (!hasGreyscale) {
      const greyscaleFilter = new PIXI.ColorMatrixFilter();
      greyscaleFilter.desaturate();
      greyscaleFilter.andragathimaDeadFilter = true;
      token.mesh.filters.push(greyscaleFilter);
    }
    
    // Check if contrast filter already exists
    const hasContrast = token.mesh.filters.some(filter => filter.andragathimaDeadContrastFilter);
    
    if (!hasContrast) {
      const contrastFilter = new PIXI.ColorMatrixFilter();
      contrastFilter.contrast(1.05); // 5% increase in contrast
      contrastFilter.andragathimaDeadContrastFilter = true;
      token.mesh.filters.push(contrastFilter);
    }
  } else {
    // Remove greyscale and contrast filters
    if (token.mesh.filters) {
      token.mesh.filters = token.mesh.filters.filter(filter => 
        !filter.andragathimaDeadFilter && !filter.andragathimaDeadContrastFilter
      );
      if (token.mesh.filters.length === 0) {
        token.mesh.filters = null;
      }
    }
  }
}

/* -------------------------------------------- */
/*  Το ζωγραφισμένο κουτί ενός token            */
/* -------------------------------------------- */

/**
 * Το μέγεθος token για το οποίο σχεδιάστηκαν τα σταθερά μεγέθη των overlays.
 * Όλα τα «50 px εικονίδιο όπλου», «20 px εικονίδιο effect», «8 px περίγραμμα»
 * ήταν γραμμένα για σκηνή με πλέγμα 100 px. Τώρα είναι αναλογίες πάνω σε αυτό.
 */
const TOKEN_REFERENCE_SIZE = 100;

/**
 * Το πλάτος ενός κελιού του πλέγματος, σε pixel - η μικρότερη από τις δύο
 * διαστάσεις, γιατί σε εξαγωνικό πλέγμα δεν είναι ίσες.
 *
 * Αυτό, κι όχι το μέγεθος του πλάσματος, είναι το σωστό μέτρο για τα πάχη των
 * περιγραμμάτων: το περίγραμμα επιλογής που πρέπει να σκεπάσουν έχει σταθερό
 * πάχος σε pixel, ίδιο για ποντίκι και για δράκο. Όσο δουλεύαμε μόνο με πλάσματα
 * ενός εξαγώνου τα δύο μέτρα ταυτίζονταν, κι έτσι το λάθος δεν φαινόταν.
 */
function _gridUnit() {
  const gx = canvas?.grid?.sizeX ?? canvas?.grid?.size ?? TOKEN_REFERENCE_SIZE;
  const gy = canvas?.grid?.sizeY ?? canvas?.grid?.size ?? TOKEN_REFERENCE_SIZE;
  const unit = Math.min(gx || TOKEN_REFERENCE_SIZE, gy || TOKEN_REFERENCE_SIZE);
  return unit > 0 ? unit : TOKEN_REFERENCE_SIZE;
}

/** Η κλίμακα του χάρτη σε σχέση με το πλέγμα των 100 px για το οποίο γράφτηκαν τα πάχη. */
function _gridScale() {
  return _gridUnit() / TOKEN_REFERENCE_SIZE;
}

/**
 * Η ακτίνα του δαχτυλιδιού γύρω από το token - ίδιος τύπος με το border-width,
 * ώστε τα overlays να κάθονται πάνω στο ίδιο ακριβώς περίγραμμα που βλέπει ο
 * παίκτης.
 *
 * Τα overlays αγκυρώνονταν στη γωνία του ορθογωνίου του αποτυπώματος. Σε
 * τετράγωνο κελί η γωνία πέφτει ακριβώς πάνω στο τετράγωνο που περιγράφει τον
 * κύκλο, άρα δεν φαινόταν τίποτα. Σε εξάγωνο όμως το αποτύπωμα δεν είναι
 * τετράγωνο, και όσο μεγαλώνει το πλάσμα τόσο πιο μακριά διαγώνια ξεφεύγει η
 * γωνία από τον κύκλο - με τα εικονίδια να κρέμονται στο κενό.
 */
function _tokenRingRadius(box) {
  return Math.min(box.width, box.height) / 2;
}

/**
 * Το κουτί που ζωγραφίζει στ' αλήθεια ο πυρήνας για την εικόνα του token, όπως
 * το ξέρει το ίδιο το mesh - σε τοπικές συντεταγμένες του token.
 *
 * Μέχρι τώρα το υπολογίζαμε μόνοι μας από το αποτύπωμα, κι αυτό αγνοούσε το
 * `texture.fit`. Με την προεπιλογή «contain» ο πυρήνας χωράει την εικόνα ΜΕΣΑ
 * στο αποτύπωμα κρατώντας τις αναλογίες της: σε τετράγωνο κελί το αποτύπωμα
 * είναι ήδη τετράγωνο όπως και η εικόνα, άρα δεν φαινόταν τίποτα. Σε εξάγωνο
 * όμως - και ιδίως σε πλάσμα πάνω από ένα εξάγωνο - το αποτύπωμα ΔΕΝ είναι
 * τετράγωνο, οπότε η εικόνα μπαίνει μικρότερη και κεντραρισμένη, με κενό γύρω.
 *
 * Εμείς ζωγραφίζαμε πάνω στο αποτύπωμα: το κόκκινο πέπλο των τραυμάτων έβγαινε
 * τεντωμένο και μετατοπισμένο ως προς την εικόνα (το αντίγραφο στο κάτω μισό
 * δεν κούμπωνε με το πάνω), και ο περιφερικός κύκλος έπεφτε σε έλλειψη επειδή
 * το αποτύπωμα δεν ήταν τετράγωνο, ενώ το περίγραμμα επιλογής έμενε κύκλος.
 *
 * Ρωτάμε λοιπόν κατευθείαν το mesh. Ζει στο primary group, σε συντεταγμένες
 * κόσμου, γι' αυτό αφαιρούμε τη θέση του εγγράφου· και λαμβάνουμε υπόψη το
 * anchor, που δεν είναι υποχρεωτικά στο κέντρο.
 *
 * @returns {{width: number, height: number, centerX: number, centerY: number}|null}
 *          null αν το mesh δεν είναι ακόμη έτοιμο - τότε γυρνάμε στον παλιό,
 *          αναλυτικό υπολογισμό.
 */
function _tokenMeshBox(token) {
  const mesh = token?.mesh;
  const doc = token?.document;
  if (!mesh || !doc || !mesh.texture?.valid) return null;

  const width = Math.abs(mesh.width);
  const height = Math.abs(mesh.height);
  if (!(width > 0) || !(height > 0)) return null;

  const ax = Number.isFinite(mesh.anchor?.x) ? mesh.anchor.x : 0.5;
  const ay = Number.isFinite(mesh.anchor?.y) ? mesh.anchor.y : 0.5;
  const centerX = mesh.x - doc.x + (0.5 - ax) * width;
  const centerY = mesh.y - doc.y + (0.5 - ay) * height;
  if (!Number.isFinite(centerX) || !Number.isFinite(centerY)) return null;

  return { width, height, centerX, centerY };
}

/**
 * Πού ακριβώς είναι ζωγραφισμένη η εικόνα ενός token, σε τοπικές συντεταγμένες.
 *
 * Όλα τα overlays του συστήματος υπέθεταν κουτί `document.width * grid.size`
 * με αρχή το (0,0), και αυτό είναι λάθος σε δύο περιπτώσεις:
 *
 *   1. **Hex grid.** Εκεί το εξάγωνο δεν είναι τετράγωνο: το Foundry έχει
 *      ξεχωριστά `grid.sizeX` και `grid.sizeY`, και το κουτί ενός 1×1 token
 *      είναι `sizeX × sizeY`. Με το σκέτο `size` και στις δύο διαστάσεις ο
 *      κύκλος έβγαινε με λάθος κέντρο και λάθος ακτίνα — αυτό ήταν το
 *      «ξεκόλλημα» του κύκλου από την εικόνα.
 *   2. **texture.scaleX/scaleY ≠ 1.** Η εικόνα μεγεθύνεται γύρω από το κέντρο
 *      του αποτυπώματος, ενώ τα overlays έμεναν στο αρχικό κουτί. Σε χάρτη με
 *      μικρά hexes, όπου το μεγάλωμα της εικόνας είναι ο μόνος τρόπος να
 *      φαίνεται ο χαρακτήρας, η απόκλιση γινόταν τεράστια.
 *
 * @param {Token} token
 * @returns {{x: number, y: number, width: number, height: number,
 *            centerX: number, centerY: number, size: number, scale: number}}
 *          Το κουτί της εικόνας, το κέντρο του αποτυπώματος, η μικρότερη
 *          διάσταση της εικόνας (`size`) και ο συντελεστής κλίμακας ως προς το
 *          μέγεθος αναφοράς (`scale`), για όποιον θέλει αναλογικά πάχη.
 */
function _tokenDrawnBox(token) {
  const doc = token?.document;
  if (!doc) {
    const s = canvas?.grid?.size ?? TOKEN_REFERENCE_SIZE;
    return { x: 0, y: 0, width: s, height: s, centerX: s / 2, centerY: s / 2,
             size: s, scale: s / TOKEN_REFERENCE_SIZE };
  }

  // Το αποτύπωμα σε pixels. Το getSize() του πυρήνα ξέρει μόνο του τα hex·
  // αν λείπει, πέφτουμε στα sizeX/sizeY και τελευταία στο σκέτο size.
  let footW;
  let footH;
  const coreSize = doc.getSize?.();
  if (Number.isFinite(coreSize?.width) && Number.isFinite(coreSize?.height)) {
    footW = coreSize.width;
    footH = coreSize.height;
  } else {
    const gx = canvas?.grid?.sizeX ?? canvas?.grid?.size ?? TOKEN_REFERENCE_SIZE;
    const gy = canvas?.grid?.sizeY ?? canvas?.grid?.size ?? TOKEN_REFERENCE_SIZE;
    footW = (doc.width ?? 1) * gx;
    footH = (doc.height ?? 1) * gy;
  }

  const centerX = footW / 2;
  const centerY = footH / 2;

  // Ο δρόμος που μετράει: ό,τι λέει το ίδιο το mesh. Ο υπολογισμός από εδώ και
  // κάτω είναι το δίχτυ ασφαλείας, για όσο η εικόνα δεν έχει φορτώσει ακόμη.
  const drawn = _tokenMeshBox(token);
  if (drawn) {
    const minSide = Math.min(drawn.width, drawn.height);
    return {
      x: drawn.centerX - drawn.width / 2,
      y: drawn.centerY - drawn.height / 2,
      width: drawn.width,
      height: drawn.height,
      centerX: drawn.centerX,
      centerY: drawn.centerY,
      size: minSide,
      scale: minSide / TOKEN_REFERENCE_SIZE
    };
  }

  // Η κλίμακα της εικόνας. Το πρόσημο δηλώνει καθρέφτισμα, όχι μέγεθος.
  const sx = Math.abs(doc.texture?.scaleX ?? 1) || 1;
  const sy = Math.abs(doc.texture?.scaleY ?? 1) || 1;
  const width = footW * sx;
  const height = footH * sy;

  // Μετατόπιση της εικόνας μέσα στο αποτύπωμα, αν έχει οριστεί.
  const offX = Number.isFinite(doc.texture?.offsetX) ? doc.texture.offsetX : 0;
  const offY = Number.isFinite(doc.texture?.offsetY) ? doc.texture.offsetY : 0;

  const size = Math.min(width, height);
  return {
    x: centerX - width / 2 + offX,
    y: centerY - height / 2 + offY,
    width,
    height,
    centerX: centerX + offX,
    centerY: centerY + offY,
    size,
    scale: size / TOKEN_REFERENCE_SIZE
  };
}

/**
 * Το δαχτυλίδι του token, έτοιμο για macro του Sequencer.
 *
 * Τα macro έγραφαν `radius: token.document.width / 2` με `gridUnits: true`.
 * Δύο λάθη μαζί: το `document.width` είναι το ΑΠΟΤΥΠΩΜΑ σε κελιά, όχι η εικόνα,
 * και το `gridUnits` μετατρέπεται με ένα μόνο μέγεθος κελιού - σε εξαγωνικό
 * πλέγμα όμως `sizeX ≠ sizeY`. Έτσι ο κύκλος του εφέ έβγαινε αλλού από τον
 * κύκλο που βλέπει ο παίκτης, και η απόκλιση μεγάλωνε όσο μεγάλωνε το πλάσμα.
 *
 * Εδώ γυρνάμε καθαρά pixel. Το `offset` είναι ως προς το κέντρο του
 * αποτυπώματος, γιατί εκεί κουμπώνει το `attachTo` του Sequencer, ενώ η εικόνα
 * μπορεί να κάθεται αλλού μέσα στο αποτύπωμα (βλ. _tokenMeshBox).
 *
 * @returns {{radius: number, diameter: number, offset: {x: number, y: number}}}
 */
function _tokenRing(token) {
  const box = _tokenDrawnBox(token);
  const radius = _tokenRingRadius(box);
  const footW = Number.isFinite(token?.w) && token.w > 0 ? token.w : box.width;
  const footH = Number.isFinite(token?.h) && token.h > 0 ? token.h : box.height;
  return {
    radius,
    diameter: radius * 2,
    offset: { x: box.centerX - footW / 2, y: box.centerY - footH / 2 }
  };
}

/**
 * Update custom overlay on a token with a 5x5 grid of effect icons
 */
async function updateTokenCustomOverlay(token, effectsToShow) {
  // Remove existing custom overlay
  const existingOverlay = token.children.find(child => child.andragathimaEffectOverlay);
  if (existingOverlay) {
    token.removeChild(existingOverlay);
  }
  
  // If no effects to show, we're done
  if (effectsToShow.length === 0) {
    return;
  }
  
  // Create overlay container
  const overlay = new PIXI.Container();
  overlay.andragathimaEffectOverlay = true;
  
  // Τα εικονίδια ήταν σταθερά 20 px: σωστά για πλέγμα 100, αλλά σε token 20 px
  // το ένα effect κάλυπτε ολόκληρη την εικόνα. Τώρα είναι το 20% του token, όπως
  // και τα δικά του Foundry, και κολλάνε στην κάτω δεξιά γωνία της εικόνας.
  const box = _tokenDrawnBox(token);
  const gridSize = Math.max(4, 0.2 * box.size);

  // Position overlay so the first effect icon touches the bottom-right edge of token.
  // Κάτω δεξιά γωνία του ΤΕΤΡΑΓΩΝΟΥ ΤΟΥ ΚΥΚΛΟΥ, όχι του ορθογωνίου: βλ. _tokenRingRadius.
  const ringR = _tokenRingRadius(box);
  overlay.position.set(box.centerX + ringR, box.centerY + ringR);
  
  // Create up to 25 slots in a 5x5 grid, filling bottom-to-top first, then right-to-left
  for (let i = 0; i < Math.min(effectsToShow.length, 25); i++) {
    const effect = effectsToShow[i];
    // Changed logic: fill columns first (bottom to top), then move to next column (right to left)
    const col = Math.floor(i / 5); // Col 0 is rightmost, col 4 is leftmost
    const row = i % 5; // Row 0 is bottom, row 4 is top
    
    // Create effect icon sprite
    if (!effect.icon) continue; // Skip effects without image
    const iconTexture = await loadTexture(effect.icon);
    if (iconTexture) {
      const sprite = new PIXI.Sprite(iconTexture);
      
      // Scale down to fit within gridSize while maintaining aspect ratio
      const aspectRatio = iconTexture.width / iconTexture.height;
      if (iconTexture.width > iconTexture.height) {
        sprite.width = Math.min(gridSize, iconTexture.width);
        sprite.height = sprite.width / aspectRatio;
      } else {
        sprite.height = Math.min(gridSize, iconTexture.height);
        sprite.width = sprite.height * aspectRatio;
      }
      
      // Position from bottom-right edge: right-to-left columns, bottom-to-top rows
      // Since overlay starts at (tokenSize, tokenSize), we need negative offsets
      const xPos = -((col + 1) * gridSize);
      const yPos = -((row + 1) * gridSize);
      sprite.position.set(xPos, yPos);
      
      overlay.addChild(sprite);
    }
  }
  
  // Add overlay to token
  token.addChild(overlay);
}

/**
 * Load texture helper function
 */
async function loadTexture(src) {
  try {
    return await PIXI.Texture.fromURL(src);
  } catch (error) {
    console.warn(`Failed to load texture: ${src}`, error);
    return null;
  }
}

/**
 * Get weapons and ammunition that should be displayed on token
 */
function getWeaponsForDisplay(actor) {
  const itemsToShow = [];
  
  // Get quick items (positions 1-8)
  const quickItems = actor.system.equipment?.quickItems || [];
  
  for (let i = 0; i < quickItems.length && i < 8; i++) {
    const quickItem = quickItems[i];
    
    if (quickItem && quickItem.id) {
      const item = actor.items.get(quickItem.id);
      
      if (item && (item.type === 'weapon' || item.type === 'ammunition') && item.system.showOnToken) {
        itemsToShow.push({
          name: item.name,
          icon: item.img,
          id: item.id,
          position: i + 1, // 1-8 for quick items
          isQuickWeapon: true,
          type: item.type
        });
      }
    }
  }
  
  // Check shield slot
  const shieldSlot = actor.system.equipment?.slots?.shield;
  
  if (shieldSlot && shieldSlot.id) {
    const item = actor.items.get(shieldSlot.id);
    
    if (item && (item.type === 'weapon' || item.type === 'ammunition') && item.system.showOnToken) {
      itemsToShow.push({
        name: item.name,
        icon: item.img,
        id: item.id,
        position: 9, // Shield slot is position 9 (last)
        isQuickWeapon: false,
        type: item.type
      });
    }
  }
  
  // Filter out any invalid items before sorting
  const validItems = itemsToShow.filter(item => item && item.id && item.name && item.position);
  
  // Sort by position - shield slot (9) should be drawn last (in back)
  // Quick items 8, 7, 6... 1 should be drawn in that order (1 on top)
  validItems.sort((a, b) => b.position - a.position);
  
  return validItems;
}

/**
 * Update weapon/ammunition overlay on token (bottom-left, stacked)
 */
async function updateTokenWeaponOverlay(token, itemsToShow) {
  // Remove existing weapon overlay
  const existingWeaponOverlay = token.children.find(child => child.andragathimaWeaponOverlay);
  if (existingWeaponOverlay) {
    token.removeChild(existingWeaponOverlay);
  }
  
  // Check if any visible weapon is a torch (Δαυλός or Πυρσός) and manage lighting
  const hasTorchVisible = itemsToShow.some(item => {
    if (!item || !item.name) return false;
    const name = item.name.toLowerCase();
    return name.includes('δαυλός') || name.includes('πυρσός') || name.includes('δαυλος') || name.includes('πυρσος');
  });
  
  await updateTokenTorchLighting(token, hasTorchVisible);
  
  // Filter out any undefined/null items that might have been destroyed
  const validItems = itemsToShow.filter(item => item && item.name && item.icon);
  
  // If no valid items to show, we're done
  if (validItems.length === 0) {
    return;
  }
  
  // Create weapon overlay container
  const weaponOverlay = new PIXI.Container();
  weaponOverlay.andragathimaWeaponOverlay = true;
  
  // Το 50άρι ήταν φτιαγμένο για token 100 px. Στον χάρτη πορείας, με πλέγμα
  // 20 px, το εικονίδιο του όπλου έβγαινε 2,5 φορές μεγαλύτερο από τον ίδιο τον
  // χαρακτήρα και τον έκρυβε ολόκληρο. Τώρα είναι το μισό του token και κρέμεται
  // έξω από την κάτω αριστερή γωνία της εικόνας, αναλογικά κι αυτό.
  const box = _tokenDrawnBox(token);
  const itemSize = Math.max(8, 0.5 * box.size);
  const outside = 0.1 * box.size;

  // Position overlay at bottom-left of token, just outside the image edge.
  // Κάτω αριστερά γωνία του τετραγώνου του κύκλου: βλ. _tokenRingRadius.
  const ringR = _tokenRingRadius(box);
  weaponOverlay.position.set(box.centerX - ringR - outside,
                             box.centerY + ringR + outside - itemSize);
  
  // Create item icons stacked on top of each other
  for (let i = 0; i < validItems.length; i++) {
    const item = validItems[i];
    
    // Double-check item validity before proceeding
    if (!item || !item.id || !item.name || !item.icon) {
      continue;
    }
    
    try {
      // Create item icon sprite
      const iconTexture = await loadTexture(item.icon);
      if (iconTexture) {
        const sprite = new PIXI.Sprite(iconTexture);
        
        // Scale down to fit within 50x50 while maintaining aspect ratio
        const aspectRatio = iconTexture.width / iconTexture.height;
        if (iconTexture.width > iconTexture.height) {
          sprite.width = Math.min(itemSize, iconTexture.width);
          sprite.height = sprite.width / aspectRatio;
        } else {
          sprite.height = Math.min(itemSize, iconTexture.height);
          sprite.width = sprite.height * aspectRatio;
        }
        
        // Center the sprite within the 50x50 square
        const offsetX = (itemSize - sprite.width) / 2;
        const offsetY = (itemSize - sprite.height) / 2;
        sprite.position.set(offsetX, offsetY);
        
        weaponOverlay.addChild(sprite);
      }
    } catch (error) {
      console.error(`Error creating sprite for item:`, error);
    }
  }
  
  // Add overlay to token
  token.addChild(weaponOverlay);
}

/**
 * Update token lighting based on torch visibility
 */
async function updateTokenTorchLighting(token, hasTorchVisible) {
  if (!token.document) return;
  
  const currentLightConfig = token.document.light;
  
  if (hasTorchVisible) {
    // Torch lighting settings as specified
    const torchColor = game.settings.get("andragathima", "torchColor");
    const torchDimRadius = game.settings.get("andragathima", "torchDimRadius");
    const torchBrightRadius = torchDimRadius / 2;
    const torchConfig = {
      bright: torchBrightRadius,
      dim: torchDimRadius,
      color: torchColor,   // Light color
      alpha: 0.5,          // Color intensity
      animation: {
        type: "flame",     // Flame animation (torch effect)
        speed: 5,          // Animation speed
        intensity: 1       // Animation intensity
      },
      coloration: 10,      // Natural light technique (based on order in list)
      luminosity: 0.5,     // Luminosity
      attenuation: 1,      // Attenuation
      shadows: 0.5         // Shadows
    };
    
    // Check if torch is already lit to avoid resetting start time
    const currentFlags = token.document.flags?.andragathima || {};
    const isAlreadyLit = currentFlags.torchLight && currentFlags.activeTorchId;
    
    // Get the currently equipped torch item and calculate its total usage
    const currentGameTime = game.time.worldTime;
    const torchItem = findTorchItem(token.actor);
    const totalTorchUsage = calculateTorchTotalUsage(token, torchItem, currentGameTime);
    
    // Check if torch is worn out (>80% used) and adjust brightness
    const torchDurationMinutes = game.settings.get("andragathima", "torchDurationMinutes");
    const TORCH_DURATION = torchDurationMinutes * 60;
    const usagePercentage = totalTorchUsage / TORCH_DURATION;
    
    if (usagePercentage > 0.8) {
      // Worn torch: reduce to 80% of normal radii
      torchConfig.bright = torchBrightRadius * 0.8;
      torchConfig.dim = torchDimRadius * 0.8;
      console.log(`Torch is worn out (${Math.round(usagePercentage * 100)}% used) - reduced brightness applied`);
    }
    
    // Only update flags if torch wasn't already lit, or if we're changing torch items
    const needsFlagUpdate = !isAlreadyLit || currentFlags.activeTorchId !== torchItem?.id;
    const updateData = { light: torchConfig };
    
    if (needsFlagUpdate) {
      updateData.flags = { 
        andragathima: { 
          torchLight: true,
          torchStartTime: isAlreadyLit ? currentFlags.torchStartTime : currentGameTime,
          activeTorchId: torchItem?.id,
          torchDimmed: currentFlags.torchDimmed || false
        } 
      };
    }
    
    await token.document.update(updateData);
    console.log(`Torch lighting applied to token ${token.name || token.id} at game time ${currentGameTime}. Torch total usage: ${totalTorchUsage}s`);
  } else {
    // Only remove lighting if it was created by our torch system
    const isTorchLight = token.document.flags?.andragathima?.torchLight;
    if (isTorchLight && (currentLightConfig.bright > 0 || currentLightConfig.dim > 0)) {
      // Calculate time spent with torch on and save to the torch item
      const torchStartTime = token.document.flags?.andragathima?.torchStartTime;
      const activeTorchId = token.document.flags?.andragathima?.activeTorchId;
      const currentGameTime = game.time.worldTime;
      
      if (torchStartTime && activeTorchId) {
        const torchItem = token.actor.items.get(activeTorchId);
        if (torchItem) {
          const existingAccumulated = torchItem.flags?.andragathima?.accumulatedTime || 0;
          const sessionTime = currentGameTime - torchStartTime;
          const newAccumulatedTime = existingAccumulated + sessionTime;
          
          // Only save if session time > 0 (prevent duplicate saves)
          if (sessionTime > 0) {
            // Save accumulated time to the torch item
            await torchItem.update({
              flags: {
                andragathima: {
                  accumulatedTime: newAccumulatedTime
                }
              }
            });
            console.log(`Torch usage time updated for item ${torchItem.name}: ${newAccumulatedTime}s total`);
          }
        }
      }
      
      // Remove torch lighting (set radii to 0)
      await token.document.update({ 
        light: {
          bright: 0,
          dim: 0
        },
        flags: { 
          andragathima: { 
            torchLight: false,
            torchStartTime: null,
            activeTorchId: null,
            torchDimmed: false
          } 
        }
      });
      console.log(`Torch lighting removed from token ${token.name || token.id}`);
    }
  }
}


/**
 * Update token status effects when a token is created
 */
async function onCreateToken(token, options, userId) {
  const actor = token.actor;
  if (!actor) return;
  
  updateTokenStatusEffects(actor);
  
  // Setup tooltip events for the new token
  setTimeout(() => {
    setupTokenTooltipEvents(token);
  }, 100);
}

/**
 * Update token status effects when a token is rendered
 */
async function onRenderToken(token, html, data) {
  const actor = token.actor;
  if (!actor) return;
  
  // Add a small delay to ensure the token is fully rendered
  setTimeout(() => {
    updateTokenStatusEffects(actor);
    setupTokenTooltipEvents(token);
  }, 100);
}

/**
 * Update token status effects when a token is refreshed
 */
async function onRefreshToken(token, flags) {
  const actor = token.actor;
  if (!actor) return;
  
  updateTokenStatusEffects(actor);
}

/**
 * Update all tokens when canvas is ready
 */
function onCanvasReady() {
  _invalidateWallCaches();   // invalidate wall caches on scene change

  // Setup tooltips first
  setTimeout(() => {
    setupTokenTooltips();
  }, 100);

  // Apply status effects overlays — two passes to handle slow-loading scenes
  const applyAllOverlays = () => {
    for (const token of canvas.tokens.placeables) {
      if (token.actor) {
        updateTokenStatusEffects(token.actor);
      }
    }
  };
  setTimeout(applyAllOverlays, 800);
  setTimeout(applyAllOverlays, 2500);
}

/**
 * Check if an item is equipped/worn by the actor
 */
function isItemEquipped(item) {
  // For equipment items, check if they're in an equipment slot
  if (item.type === "armor" || item.type === "equipment") {
    const actor = item.parent;
    const equipmentSlots = actor.system.equipment?.slots || {};
    
    // Check all equipment slots
    for (const [slotName, slotData] of Object.entries(equipmentSlots)) {
      if (slotData.id === item.id) {
        return true;
      }
    }
  }
  
  // For weapons, check if they're in quick items
  if (item.type === "weapon") {
    const actor = item.parent;
    const quickItems = actor.system.equipment?.quickItems || [];
    
    for (const quickItem of quickItems) {
      if (quickItem.id === item.id) {
        return true;
      }
    }
  }
  
  return false;
}

/* -------------------------------------------- */
/*  Hotbar Macros                              */
/* -------------------------------------------- */

/**
 * Create a Macro from an Item drop.
 * Get an existing item macro if one exists, otherwise create a new one.
 * @param {Object} data     The dropped data
 * @param {number} slot     The hotbar slot to use
 * @returns {Promise}
 */
async function createItemMacro(data, slot) {
  // First, determine if this is a valid owned item.
  if (data.type !== "Item") return;
  if (!data.uuid.includes('Actor.') && !data.uuid.includes('Token.')) {
    return ui.notifications.warn("You can only create macro buttons for owned Items");
  }
  // If it is, retrieve it based on the uuid.
  const item = await Item.implementation.fromDropData(data);

  // Create the macro command using the uuid.
  const command = `game.andragathima.rollItemMacro("${data.uuid}");`;
  let macro = game.macros.find(m => (m.name === item.name) && (m.command === command));
  if (!macro) {
    macro = await Macro.create({
      name: item.name,
      type: "script",
      img: item.img,
      command: command,
      flags: { "andragathima.itemMacro": true }
    });
  }
  game.user.assignHotbarMacro(macro, slot);
  return false;
}

/**
 * Create a Macro from an Item drop.
 * Get an existing item macro if one exists, otherwise create a new one.
 * @param {string} itemUuid
 */
function rollItemMacro(itemUuid) {
  // Reconstruct the drop data so that we can load the item.
  const dropData = {
    type: 'Item',
    uuid: itemUuid
  };
  // Load the item from the uuid.
  Item.implementation.fromDropData(dropData).then(item => {
    // Determine if the item loaded and if it's an owned item.
    if (!item || !item.parent) {
      const itemName = item?.name ?? itemUuid;
      return ui.notifications.warn(`Could not find item ${itemName}. You may need to delete and recreate this macro.`);
    }

    // Trigger the item roll
    item.roll();
  });
}

/* -------------------------------------------- */
/*  Token Tooltips System                       */
/* -------------------------------------------- */

/**
 * Global tooltip element
 */
let tokenTooltip = null;

/* -------------------------------------------- */
/*  Right-click Move                            */
/* -------------------------------------------- */

let _canvasMousePos = { x: 0, y: 0 };

// ── Αναγνώριση «ήταν αληθινό κλικ ή χειρονομία;» ────────────────────────────
// Στα Windows το contextmenu έρχεται ΜΕΤΑ το pointerup, οπότε εδώ ξέρουμε
// ολόκληρη τη χειρονομία. (Σε Linux/macOS πυροδοτείται στο pointerdown, όπου
// διαδρομή και διάρκεια είναι ακόμη μηδέν και κρίνει μόνο το pivot.)
let _rightPress = null;
let _lastRightMoveAt = 0;

const _RC_MAX_NET_PX = 5;      // καθαρή μετατόπιση αρχή → τέλος
const _RC_MAX_PATH_PX = 12;    // συνολική διαδρομή του δείκτη
const _RC_MAX_MS = 700;        // πιο αργό κράτημα δεν είναι κλικ
const _RC_STALE_MS = 2000;     // πάτημα που ξεχάστηκε
// Μικρό, ώστε να μην εμποδίζει τη σκόπιμη ανακατεύθυνση κίνησης. Με το Alt
// ενεργό τα αθέλητα διπλά κλικ είναι ήδη απίθανα.
const _RC_DEBOUNCE_MS = 150;

function _onCanvasPointerMove(e) {
  try { _canvasMousePos = e.getLocalPosition(canvas.stage); } catch (_) {}
}

function _setupCanvasMouseTracking() {
  if (!canvas?.stage) return;
  canvas.stage.off("pointermove", _onCanvasPointerMove);
  canvas.stage.on("pointermove", _onCanvasPointerMove);
}

function onCanvasRightClick(e) {
  if (!canvas?.ready) return;
  const view = canvas.app?.view;
  if (!view) return;
  // Skip clicks that landed on any UI element (floating windows, hotbar, sidebar, controls, etc.)
  if (e.target !== view && e.target?.closest?.('#interface, .app')) return;
  const rect = view.getBoundingClientRect();
  if (e.clientX < rect.left || e.clientX > rect.right || e.clientY < rect.top || e.clientY > rect.bottom) return;
  const controlled = canvas.tokens?.controlled ?? [];
  if (controlled.length === 0) return;

  const press = _rightPress;
  _rightPress = null;   // κάθε πάτημα κρίνεται μία φορά, ποτέ δεύτερη
  if (!_isDeliberateRightClick(press, e)) return;

  const canvasX = _canvasMousePos.x;
  const canvasY = _canvasMousePos.y;
  // Don't intercept clicks on tokens (let normal context menu show)
  const gs = canvas.grid.size;
  const onToken = canvas.tokens.placeables.some(t =>
    canvasX >= t.document.x && canvasX <= t.document.x + t.document.width * gs &&
    canvasY >= t.document.y && canvasY <= t.document.y + t.document.height * gs
  );
  if (onToken) return;
  e.preventDefault();
  e.stopImmediatePropagation();
  _rightClickMoveMultipleTokens([...controlled], canvasX, canvasY).catch(console.error);
}

function _requireAltForMove() {
  try { return game.settings.get("andragathima", "requireAltForMove"); }
  catch (_) { return false; }
}

/**
 * Ήταν αυτό σκόπιμο δεξί κλικ για μετακίνηση, ή κάτι άλλο;
 *
 * Ο παλιός έλεγχος κοίταζε μόνο την καθαρή μετατόπιση δείκτη από το πάτημα
 * στο contextmenu, και είχε πέντε τρύπες:
 *   1. το _rightDownPos δεν καθαριζόταν ποτέ, οπότε ένα contextmenu χωρίς
 *      πάτημα (πλήκτρο μενού, πάτημα που ξεκίνησε πάνω σε παράθυρο) έκρινε
 *      με παλιά συντεταγμένη και περνούσε κατά τύχη,
 *   2. πανάρισμα που γύριζε κοντά στην αφετηρία έβγαζε μετατόπιση ~0,
 *   3. δεν κοίταζε καθόλου αν ο καμβάς όντως μετακινήθηκε,
 *   4. κράτημα του κουμπιού χωρίς κίνηση περνούσε ως κλικ,
 *   5. διπλό δεξί κλικ έστελνε δύο μετακινήσεις.
 */
function _isDeliberateRightClick(press, e) {
  // Χωρίς πάτημα δεν υπάρχει χειρονομία να κριθεί
  if (!press) return false;
  if (!press.onCanvas) return false;

  // Το Alt μετράει αν κρατήθηκε είτε στο πάτημα είτε στο contextmenu: δεν
  // θέλουμε να χαθεί η κίνηση μόνο επειδή το άφησε λίγο πριν το κουμπί.
  if (_requireAltForMove() && !press.altKey && !e.altKey) return false;

  const now = performance.now();
  const held = now - press.t;
  if (held > _RC_STALE_MS) return false;
  if (held > _RC_MAX_MS) return false;

  // Αν ο καμβάς μετακινήθηκε ή άλλαξε zoom, ήταν χειρονομία χάρτη
  const pivot = canvas?.stage?.pivot;
  if (pivot && (Math.abs(pivot.x - press.pivotX) > 0.5 ||
                Math.abs(pivot.y - press.pivotY) > 0.5)) return false;
  const scale = canvas?.stage?.scale?.x ?? press.scale;
  if (Math.abs(scale - press.scale) > 1e-6) return false;

  const dx = e.clientX - press.x, dy = e.clientY - press.y;
  if (dx * dx + dy * dy > _RC_MAX_NET_PX * _RC_MAX_NET_PX) return false;
  if (press.pathLen > _RC_MAX_PATH_PX) return false;

  // Δεύτερη μετακίνηση αμέσως μετά την προηγούμενη
  if (now - _lastRightMoveAt < _RC_DEBOUNCE_MS) return false;
  _lastRightMoveAt = now;

  return true;
}

function _isSightBlocked(x1, y1, x2, y2) {
  try {
    const b = CONFIG.Canvas.polygonBackends?.sight;
    if (b?.testCollision) return b.testCollision({ x: x1, y: y1 }, { x: x2, y: y2 }, { type: "sight", mode: "any" });
  } catch (_) {}
  return _isMovementBlocked(x1, y1, x2, y2);
}

class _MinHeap {
  constructor() { this._d = []; }
  push(v) { this._d.push(v); this._up(this._d.length - 1); }
  pop() {
    const t = this._d[0], last = this._d.pop();
    if (this._d.length) { this._d[0] = last; this._dn(0); }
    return t;
  }
  get size() { return this._d.length; }
  _up(i) {
    for (let p; i > 0 && this._d[p = (i-1)>>1].f > this._d[i].f; i = p)
      [this._d[p], this._d[i]] = [this._d[i], this._d[p]];
  }
  _dn(i) {
    for (;;) {
      let m = i, l = 2*i+1, r = l+1;
      if (l < this._d.length && this._d[l].f < this._d[m].f) m = l;
      if (r < this._d.length && this._d[r].f < this._d[m].f) m = r;
      if (m === i) break;
      [this._d[m], this._d[i]] = [this._d[i], this._d[m]]; i = m;
    }
  }
}

function _findMovePath(token, targetDocX, targetDocY, startX, startY) {
  const isGridless = (canvas.grid.type ?? 0) === 0;
  const gs = canvas.grid.size;
  const stepPx = isGridless ? Math.max(Math.round(gs / 4), 10) : gs;
  // Use a radius small enough to navigate narrow corridors / corners without excessive lag,
  // but large enough that the capsule check catches walls the token's edge would hit.
  const halfW = Math.min(_tokenRadius(token) * 0.6, stepPx * 0.45);
  const mps = (stepPx / gs) * (canvas.scene.grid.distance || 1);
  const sGX = Math.round((startX ?? token.document.x) / stepPx);
  const sGY = Math.round((startY ?? token.document.y) / stepPx);
  const eGX = Math.round(targetDocX / stepPx);
  const eGY = Math.round(targetDocY / stepPx);
  if (sGX === eGX && sGY === eGY) return [{ x: targetDocX, y: targetDocY }];
  const heur = (gx, gy) => Math.sqrt((gx - eGX) ** 2 + (gy - eGY) ** 2) * mps;
  // 8 directions only for pathfinding — wide (2,1) moves skipped to avoid wall clipping
  const dirs = [
    {dx:1,dy:0},{dx:-1,dy:0},{dx:0,dy:1},{dx:0,dy:-1},
    {dx:1,dy:1},{dx:-1,dy:1},{dx:1,dy:-1},{dx:-1,dy:-1}
  ];
  const sk = `${sGX},${sGY}`;
  const heap = new _MinHeap();
  const gScore = new Map([[sk, 0]]);
  const prev = new Map([[sk, null]]);
  heap.push({ gx: sGX, gy: sGY, g: 0, f: heur(sGX, sGY) });
  let found = false, iters = 0;
  const _t0 = performance.now();
  while (heap.size && iters++ < 25000) {
    if ((iters & 127) === 0 && performance.now() - _t0 > 50) break;
    const { gx, gy, g } = heap.pop();
    const k = `${gx},${gy}`;
    if (g > (gScore.get(k) ?? Infinity) + 0.001) continue;
    if (gx === eGX && gy === eGY) { found = true; break; }
    const fx = (gx + .5) * stepPx, fy = (gy + .5) * stepPx;
    // Theta*: cache grandparent position for LOS shortcut
    const parentKey = prev.get(k);
    let pfx = fx, pfy = fy, pgScore = g;
    if (parentKey !== null) {
      const pc = parentKey.indexOf(",");
      pfx = (parseInt(parentKey.slice(0, pc)) + .5) * stepPx;
      pfy = (parseInt(parentKey.slice(pc + 1)) + .5) * stepPx;
      pgScore = gScore.get(parentKey) ?? 0;
    }
    for (const { dx, dy } of dirs) {
      const ngx = gx + dx, ngy = gy + dy;
      const nk = `${ngx},${ngy}`;
      const tx = (ngx + .5) * stepPx, ty = (ngy + .5) * stepPx;
      let bestG = gScore.get(nk) ?? Infinity, bestParent = null;
      // Theta*: direct grandparent→neighbor shortcut if LOS is clear
      if (parentKey !== null && !_isPathBlocked(pfx, pfy, tx, ty, halfW)) {
        const pg = pgScore + (Math.sqrt((tx - pfx) ** 2 + (ty - pfy) ** 2) / stepPx) * mps;
        if (pg < bestG) { bestG = pg; bestParent = parentKey; }
      }
      // Standard A*: through current node (with corner-clipping guard for diagonals)
      const blocked = _isPathBlocked(fx, fy, tx, ty, halfW) ||
        (dx !== 0 && dy !== 0 && (
          _isPathBlocked(fx, fy, fx + dx * stepPx, fy, halfW) ||
          _isPathBlocked(fx, fy, fx, fy + dy * stepPx, halfW)
        ));
      if (!blocked) {
        const ng = g + Math.sqrt(dx * dx + dy * dy) * mps;
        if (ng < bestG) { bestG = ng; bestParent = k; }
      }
      if (bestParent === null) continue;
      gScore.set(nk, bestG);
      prev.set(nk, bestParent);
      heap.push({ gx: ngx, gy: ngy, g: bestG, f: bestG + heur(ngx, ngy) });
    }
  }
  if (!found) return null;
  // Reconstruct raw path
  const raw = [];
  let k = `${eGX},${eGY}`;
  while (k !== null) {
    const c = k.indexOf(",");
    const gx = parseInt(k.slice(0, c)), gy = parseInt(k.slice(c + 1));
    raw.unshift({ x: gx * stepPx, y: gy * stepPx, cx: (gx + .5) * stepPx, cy: (gy + .5) * stepPx });
    k = prev.get(k);
  }
  // Greedy simplification: skip waypoints where direct path is unobstructed
  const simp = [raw[0]];
  let i = 0;
  while (i < raw.length - 1) {
    let j = raw.length - 1;
    while (j > i + 1 && _isPathBlocked(raw[i].cx, raw[i].cy, raw[j].cx, raw[j].cy, halfW)) j--;
    simp.push(raw[j]);
    i = j;
  }
  simp[simp.length - 1] = { x: targetDocX, y: targetDocY };
  return simp;
}

async function _showTargetMarker(cx, cy, w, h) {
  try {
    const texture = await loadTexture("systems/andragathima/assets/target.png");
    const sprite = new PIXI.Sprite(texture);
    sprite.anchor.set(0.5);
    sprite.width = w;
    sprite.height = h;
    sprite.x = cx;
    sprite.y = cy;
    (canvas.interface ?? canvas.stage).addChild(sprite);
    return sprite;
  } catch (_) { return null; }
}

function _hideTargetMarker(sprite) {
  if (sprite) {
    sprite.parent?.removeChild(sprite);
    sprite.destroy({ texture: false });
  }
}

async function _showBlockedMarker(cx, cy, size) {
  try {
    const texture = await loadTexture("systems/andragathima/assets/blocked.png");
    const sprite = new PIXI.Sprite(texture);
    sprite.anchor.set(0.5);
    sprite.width = size;
    sprite.height = size;
    sprite.x = cx;
    sprite.y = cy;
    (canvas.interface ?? canvas.stage).addChild(sprite);
    return sprite;
  } catch (_) { return null; }
}

function _findNearestFreePosition(targetDocX, targetDocY, tw, th, occupied, stepPx) {
  const tgx = Math.round(targetDocX / stepPx);
  const tgy = Math.round(targetDocY / stepPx);
  const dirs = [{dx:1,dy:0},{dx:-1,dy:0},{dx:0,dy:1},{dx:0,dy:-1},{dx:1,dy:1},{dx:-1,dy:1},{dx:1,dy:-1},{dx:-1,dy:-1}];
  const checked = new Set();
  const cands = [{ gx: tgx, gy: tgy, d: 0 }];
  while (cands.length > 0 && checked.size < 600) {
    cands.sort((a, b) => a.d - b.d);
    const { gx, gy } = cands.shift();
    const k = `${gx},${gy}`;
    if (checked.has(k)) continue;
    checked.add(k);
    let free = true;
    for (let tx = 0; tx < tw && free; tx++)
      for (let ty = 0; ty < th && free; ty++)
        if (occupied.has(`${gx + tx},${gy + ty}`)) free = false;
    if (free) return { x: gx * stepPx, y: gy * stepPx };
    for (const { dx, dy } of dirs) {
      const ngx = gx + dx, ngy = gy + dy;
      if (!checked.has(`${ngx},${ngy}`))
        cands.push({ gx: ngx, gy: ngy, d: Math.sqrt((ngx - tgx) ** 2 + (ngy - tgy) ** 2) });
    }
  }
  return null;
}

const _moveCancelMap = new Map();  // tokenId → { cancelled: boolean }

/* -------------------------------------------- */
/*  Αναίρεση τελευταίας μετακίνησης             */
/* -------------------------------------------- */
// Ένα επίπεδο αναίρεσης: κρατάμε τις θέσεις πριν την τελευταία μετακίνηση με
// δεξί-κλικ. Πιάνει και τα λάθη που ξεφεύγουν από τους ελέγχους χειρονομίας.

let _moveUndo = null;   // { sceneId, entries: [{ id, x, y }] }

function _recordMoveUndo(tokens) {
  if (!tokens.length) return;
  _moveUndo = {
    sceneId: canvas.scene?.id ?? null,
    entries: tokens.map(tk => ({ id: tk.id, x: tk.document.x, y: tk.document.y }))
  };
}

function _hasMoveUndo() {
  return !!_moveUndo && _moveUndo.sceneId === (canvas.scene?.id ?? null);
}

async function _undoLastMove() {
  const undo = _moveUndo;
  _moveUndo = null;                    // ένα επίπεδο, καταναλώνεται
  if (!undo) return;

  const updates = [];
  for (const entry of undo.entries) {
    const token = canvas.tokens?.get(entry.id);
    if (!token) continue;
    if (!token.document.canUserModify(game.user, "update")) continue;
    // Σταματάμε τυχόν κίνηση που τρέχει ακόμη, αλλιώς θα συνεχίσει πάνω μας
    const cancel = _moveCancelMap.get(token.id);
    if (cancel) cancel.cancelled = true;
    await _haltTokenMovement(token);
    if (token.document.x !== entry.x || token.document.y !== entry.y)
      updates.push({ _id: entry.id, x: entry.x, y: entry.y });
  }

  if (updates.length === 0) return;
  try {
    await canvas.scene.updateEmbeddedDocuments("Token", updates, { animate: false });
    ui.notifications.info(game.i18n.localize("ANDRAGATHIMA.MoveUndone"));
  } catch (err) {
    // Το στιγμιότυπο επιστρέφει, ώστε να υπάρχει δεύτερη ευκαιρία
    _moveUndo = undo;
    console.error("ANDRAGATHIMA | Αποτυχία αναίρεσης μετακίνησης", err);
  }
}

function _cancelableWait(promise, cancelToken) {
  return new Promise(resolve => {
    const id = setInterval(() => {
      if (cancelToken.cancelled) { clearInterval(id); resolve(); }
    }, 20);
    Promise.resolve(promise ?? Promise.resolve())
      .then(() => { clearInterval(id); resolve(); })
      .catch(() => { clearInterval(id); resolve(); });
  });
}

function _isPointVisibleToTokens(tokens, x, y) {
  if (!canvas.scene?.tokenVision) return true;
  try {
    const vis = canvas.effects?.visibility;
    if (vis?.testVisibility) return vis.testVisibility({ x, y }, { tolerance: 2 });
  } catch (_) {}
  // Fallback: check each token's LOS polygon directly
  try {
    for (const t of tokens) {
      if (t.vision?.los?.contains(x, y)) return true;
    }
    return false;
  } catch (_) {}
  return true; // fail open
}

async function _rightClickMoveMultipleTokens(tokens, canvasX, canvasY) {
  const gs = canvas.grid.size;
  const isGridless = (canvas.grid.type ?? 0) === 0;
  const stepPx = isGridless ? Math.max(Math.round(gs / 4), 10) : gs;

  // Filter dead or locked tokens (locked tokens remain as obstacles)
  tokens = tokens.filter(t =>
    !t.document.locked &&
    !t.actor?.effects.some(e => !e.disabled && e.statuses?.has("dead"))
  );
  if (tokens.length === 0) return;

  // Block movement to points outside the tokens' visible area
  if (!_isPointVisibleToTokens(tokens, canvasX, canvasY)) {
    const size = (tokens[0]?.document.width ?? 1) * gs * 0.85;
    const marker = await _showBlockedMarker(canvasX, canvasY, size);
    setTimeout(() => _hideTargetMarker(marker), 100);
    return;
  }

  // Θέσεις πριν την κίνηση, για την αναίρεση
  _recordMoveUndo(tokens);

  // Build occupied set from all tokens NOT in the moving set
  const movingIds = new Set(tokens.map(t => t.id));
  const occupied = new Set();
  for (const t of canvas.tokens.placeables) {
    if (movingIds.has(t.id)) continue;
    const tw = Math.max(1, Math.round((t.document.width * gs) / stepPx));
    const th = Math.max(1, Math.round((t.document.height * gs) / stepPx));
    const tgx = Math.round(t.document.x / stepPx);
    const tgy = Math.round(t.document.y / stepPx);
    for (let x = 0; x < tw; x++) for (let y = 0; y < th; y++) occupied.add(`${tgx + x},${tgy + y}`);
  }

  // Sort tokens by distance to click (closest gets priority position)
  tokens.sort((a, b) => {
    const ax = a.document.x + (a.document.width * gs) / 2 - canvasX;
    const ay = a.document.y + (a.document.height * gs) / 2 - canvasY;
    const bx = b.document.x + (b.document.width * gs) / 2 - canvasX;
    const by = b.document.y + (b.document.height * gs) / 2 - canvasY;
    return (ax * ax + ay * ay) - (bx * bx + by * by);
  });

  // Assign a free destination to each token and start movement in parallel
  const moves = [];
  for (const token of tokens) {
    const tw = Math.max(1, Math.round((token.document.width * gs) / stepPx));
    const th = Math.max(1, Math.round((token.document.height * gs) / stepPx));
    const initX = canvasX - (token.document.width * gs) / 2;
    const initY = canvasY - (token.document.height * gs) / 2;
    const pos = _findNearestFreePosition(initX, initY, tw, th, occupied, stepPx);
    if (!pos) continue;
    // Snap to grid for grid scenes
    let targetX = pos.x, targetY = pos.y;
    if (!isGridless) {
      const snap = canvas.grid.getSnappedPosition?.(targetX, targetY)
                ?? { x: Math.round(targetX / gs) * gs, y: Math.round(targetY / gs) * gs };
      targetX = snap.x; targetY = snap.y;
    }
    // Mark cells as occupied for the next token
    const pgx = Math.round(targetX / stepPx), pgy = Math.round(targetY / stepPx);
    for (let x = 0; x < tw; x++) for (let y = 0; y < th; y++) occupied.add(`${pgx + x},${pgy + y}`);
    moves.push(_moveOneToken(token, targetX, targetY, gs));
  }
  await Promise.allSettled(moves);
}

async function _tryUnstickToken(token, gs) {
  const isGridless = (canvas.grid.type ?? 0) === 0;
  const stepPx = isGridless ? Math.max(Math.round(gs / 4), 10) : gs;
  const halfW = Math.min(_tokenRadius(token) * 0.6, stepPx * 0.45);
  const docX = token.document.x, docY = token.document.y;
  const cx = docX + (token.document.width * gs) / 2;
  const cy = docY + (token.document.height * gs) / 2;
  const dirs8 = [
    {dx:1,dy:0},{dx:-1,dy:0},{dx:0,dy:1},{dx:0,dy:-1},
    {dx:1,dy:1},{dx:-1,dy:1},{dx:1,dy:-1},{dx:-1,dy:-1}
  ];
  const isStuck = (ncx, ncy) => dirs8.every(({dx, dy}) =>
    _isPathBlocked(ncx, ncy, ncx + dx * stepPx, ncy + dy * stepPx, halfW)
  );
  if (!isStuck(cx, cy)) return;
  // BFS outward (no wall filter) to find nearest non-stuck cell
  const sGX = Math.round(docX / stepPx), sGY = Math.round(docY / stepPx);
  const visited = new Set([`${sGX},${sGY}`]);
  const queue = [{gx: sGX, gy: sGY}];
  for (let head = 0; head < queue.length && head < 400; head++) {
    const {gx, gy} = queue[head];
    if (gx !== sGX || gy !== sGY) {
      const ncx = (gx + .5) * stepPx, ncy = (gy + .5) * stepPx;
      if (!isStuck(ncx, ncy)) {
        await token.document.update({ x: gx * stepPx, y: gy * stepPx }, { animate: false });
        return;
      }
    }
    for (const {dx, dy} of dirs8) {
      const nk = `${gx + dx},${gy + dy}`;
      if (!visited.has(nk)) { visited.add(nk); queue.push({gx: gx + dx, gy: gy + dy}); }
    }
  }
}

/**
 * Σταματά όντως την κίνηση που τρέχει πάνω σε ένα token.
 *
 * Στο FoundryVTT 13 η κίνηση των tokens είναι διαχειριζόμενη από τον πυρήνα
 * (TokenDocument#stopMovement / #move, από το build 13.332). Το παλιό
 * CanvasAnimation.terminateAnimation είναι API της v12 και δεν την αγγίζει
 * καθόλου: γι' αυτό μια δεύτερη εντολή περίμενε να τελειώσει η πρώτη.
 *
 * Προσοχή: ο πυρήνας επιτρέπει να σταματήσει μια κίνηση μόνο ο χρήστης που
 * την ξεκίνησε. Αν την ξεκίνησε άλλος, το stopMovement επιστρέφει false και
 * η παλιά κίνηση συνεχίζει.
 */
async function _haltTokenMovement(token) {
  const doc = token.document;
  try {
    if (typeof doc.stopMovement === "function") doc.stopMovement();
    else CanvasAnimation.terminateAnimation(token.animationName ?? `Token.${token.id}`);
  } catch (_) {}
  // Περιμένουμε να κατακάτσει, ώστε η νέα διαδρομή να ξεκινήσει από το σημείο
  // όπου όντως στάθηκε. Με φράγμα χρόνου, να μην κολλήσουμε ποτέ εδώ.
  try {
    await Promise.race([
      Promise.resolve(token.movementAnimationPromise).catch(() => {}),
      new Promise(r => setTimeout(r, 250))
    ]);
  } catch (_) {}
}

async function _moveOneToken(token, targetX, targetY, gs) {
  const cancelToken = { cancelled: false };
  const prevCancel = _moveCancelMap.get(token.id);
  // Γραφόμαστε στον χάρτη ΠΡΙΝ το await: αλλιώς μια τρίτη εντολή που φτάνει
  // όσο σταματάμε την πρώτη δεν θα μας έβρισκε, δεν θα μας ακύρωνε, και δύο
  // κινήσεις θα έτρεχαν μαζί πάνω στο ίδιο token.
  _moveCancelMap.set(token.id, cancelToken);
  if (prevCancel) {
    prevCancel.cancelled = true;
    await _haltTokenMovement(token);
  }
  // Η αφετηρία διαβάζεται ΜΕΤΑ το σταμάτημα, γιατί εκεί βρίσκεται πλέον όντως
  // το token. Πριν, διαβαζόταν πριν την ακύρωση και έπιανε τον προορισμό της
  // κίνησης που έτρεχε — ο χρήστης έβλεπε την παλιά κίνηση να ολοκληρώνεται.
  // Κρατάμε τη θέση του document, όχι την οπτική: η οπτική μπορεί να είναι
  // μέσα σε τοίχο σε ενδιάμεσο καρέ και θα ξαναπαγίδευε το token.
  const startX = token.document.x;
  const startY = token.document.y;

  // Declare here so finally can always access them regardless of early returns
  let marker = null;
  let markerDone = null;

  try {
    if (cancelToken.cancelled) return;

    // Pathfind synchronously (50ms limit — guaranteed fast)
    let path = _findMovePath(token, targetX, targetY, startX, startY);

    // Only unstick if pathfinding failed (avoids delay in common case)
    if (!path) {
      await _tryUnstickToken(token, gs);
      if (cancelToken.cancelled) return;
      path = _findMovePath(token, targetX, targetY);
    }

    if (cancelToken.cancelled) return;

    // Show marker in background so movement starts without delay
    const markerCX = targetX + (token.document.width * gs) / 2;
    const markerCY = targetY + (token.document.height * gs) / 2;
    markerDone = _showTargetMarker(markerCX, markerCY, token.document.width * gs * 0.85, token.document.height * gs * 0.85)
      .then(m => { marker = m; if (cancelToken.cancelled) { _hideTargetMarker(m); marker = null; } });

    // A* waypoints are already wall-safe; for the direct fallback clip to the nearest wall.
    let waypoints;
    if (path) {
      waypoints = path.slice(1);
    } else {
      const radius  = _tokenRadius(token);
      const startCX = startX + (token.document.width  * gs) / 2;
      const startCY = startY + (token.document.height * gs) / 2;
      const targCX  = targetX + (token.document.width  * gs) / 2;
      const targCY  = targetY + (token.document.height * gs) / 2;
      const { x: safeCX, y: safeCY } = _moveUntilWall(startCX, startCY, targCX, targCY, radius);
      waypoints = [{
        x: safeCX - (token.document.width  * gs) / 2,
        y: safeCY - (token.document.height * gs) / 2,
      }];
    }

    for (const wp of waypoints) {
      if (!token.controlled || cancelToken.cancelled) break;
      // Το update ήταν ακάλυπτο: στη v13 περιμένει την διαχειριζόμενη κίνηση,
      // οπότε ο βρόχος κολλούσε εδώ μέχρι να τελειώσει το σκέλος, όση ώρα και
      // να είχε ακυρωθεί. Τώρα η ακύρωση μας βγάζει αμέσως.
      // andragathimaIndividualMove: η διαδρομή είναι ήδη υπολογισμένη ανά token.
      // Χωρίς τη σημαία, ο διαχωριστής ομαδικών μετακινήσεων ακύρωνε κάθε σκέλος
      // και το ξανάστελνε μόνος του: το update εδώ γύριζε αμέσως χωρίς να έχει
      // κινηθεί τίποτα, οι αναμονές του βρόχου έχαναν το νόημά τους και τα
      // σκέλη έτρεχαν ανακατεμένα.
      await _cancelableWait(
        token.document.update({ x: wp.x, y: wp.y }, { andragathimaIndividualMove: true }),
        cancelToken
      );
      if (cancelToken.cancelled) break;
      await _cancelableWait(new Promise(r => setTimeout(r, 60)), cancelToken);
      // movementAnimationPromise αντί του _animation της v12, που ήταν πλέον
      // undefined και έκανε αυτή την αναμονή σιωπηλά άκυρη.
      await _cancelableWait(token.movementAnimationPromise, cancelToken);
      if (cancelToken.cancelled) break;
      await _cancelableWait(new Promise(r => setTimeout(r, 80)), cancelToken);
    }
  } finally {
    if (markerDone) await markerDone.catch(() => {});
    _hideTargetMarker(marker);
    if (_moveCancelMap.get(token.id) === cancelToken) _moveCancelMap.delete(token.id);
  }
}

/* -------------------------------------------- */
/*  Spacebar Range Circles                      */
/* -------------------------------------------- */

let _rangeCirclesMap = new Map(); // tokenId → PIXI.Container
let _spaceHeld = false;
let _hoveredToken = null;

function showRangeCircles(token) {
  if (!canvas?.ready || !token?.actor) return;
  if (token.actor.effects.some(e => !e.disabled && e.statuses?.has("dead"))) return;
  // Destroy existing container for this token before redrawing
  _hideRangeCirclesForToken(token);

  const container = new PIXI.Container();
  _rangeCirclesMap.set(token.id, container);
  (canvas.interface ?? canvas.stage).addChild(container);
  const _rangeCirclesContainer = container;

  const gridSize = canvas.grid.size;
  // Το κέντρο από το πραγματικό αποτύπωμα: σε hex το κελί δεν είναι τετράγωνο
  // και οι κύκλοι εμβέλειας έβγαιναν μετατοπισμένοι ως προς το token.
  const footprint = token.document.getSize?.();
  const footW = Number.isFinite(footprint?.width)
    ? footprint.width : token.document.width * (canvas.grid.sizeX ?? gridSize);
  const footH = Number.isFinite(footprint?.height)
    ? footprint.height : token.document.height * (canvas.grid.sizeY ?? gridSize);
  const cx = token.document.x + footW / 2;
  const cy = token.document.y + footH / 2;

  // Movement range color matches token disposition border
  const moveColor = _dispositionColor(token);
  const speed = token.actor.system?.combat?.speed?.value ?? 0;
  if (speed > 0) {
    const stepPx = _rangeStepPx(speed);
    const reachable = _computeReachableCells(token, speed, stepPx);
    if (reachable.size > 0) _drawReachable(_rangeCirclesContainer, reachable, stepPx, moveColor);
  }

  // Red circle: attack radius, derived from token size alone
  const tokenSize = token.document.width;
  const rr = tokenSize * 1.5 * gridSize;
  const gRed = new PIXI.Graphics();
  gRed.lineStyle(2, 0xFF4444, 0.9);
  gRed.beginFill(0xFF4444, 0.20);
  gRed.drawCircle(cx, cy, rr);
  gRed.endFill();
  _rangeCirclesContainer.addChild(gRed);
}

/**
 * Ανάλυση του πλέγματος εμβέλειας σε pixel.
 *
 * Σε gridless σκηνή δουλεύαμε πάντα σε βήμα gridSize/4, δηλαδή 16× περισσότερα
 * κελιά από ό,τι σε grid. Με μεγάλη ταχύτητα αυτό ξεπερνούσε τις 40.000 κελιά
 * και πάγωνε ο browser. Τώρα το βήμα χοντραίνει όσο χρειάζεται για να μείνει ο
 * αριθμός κελιών κάτω από το budget — η εικόνα γίνεται λίγο πιο κοκκώδης αντί
 * να κολλήσει το παιχνίδι.
 */
const _RANGE_CELL_BUDGET = 12000;

function _rangeStepPx(speed) {
  const gridSize = canvas.grid.size;
  if ((canvas.grid.type ?? 0) !== 0) return gridSize;   // σε grid, ένα κελί = ένα βήμα

  const gridDist = canvas.scene.grid.distance || 1;
  let stepPx = Math.max(Math.round(gridSize / 4), 10);
  for (let i = 0; i < 6; i++) {
    const radiusSteps = speed / ((stepPx / gridSize) * gridDist);
    // Ο προσπελάσιμος χώρος είναι περίπου δίσκος ακτίνας radiusSteps
    if (Math.PI * radiusSteps * radiusSteps <= _RANGE_CELL_BUDGET) break;
    stepPx *= 2;
  }
  return stepPx;
}

/**
 * Σχεδιάζει τα προσπελάσιμα κελιά: γέμισμα σε οριζόντιες λωρίδες και περίγραμμα
 * μόνο στις εξωτερικές ακμές.
 *
 * Πριν σχεδιαζόταν ένα rect ανά κελί — δεκάδες χιλιάδες rects σε ένα Graphics.
 * Η συνένωση συνεχόμενων κελιών της ίδιας σειράς ρίχνει τη γεωμετρία σε λίγες
 * εκατοντάδες rects, με ίδιο οπτικό αποτέλεσμα.
 */
function _drawReachable(container, reachable, stepPx, moveColor) {
  const g = new PIXI.Graphics();

  // Ομαδοποίηση ανά σειρά, για τη συνένωση σε λωρίδες
  const rows = new Map();
  for (const k of reachable.keys()) {
    const gy = _cellGY(k);
    let row = rows.get(gy);
    if (row === undefined) rows.set(gy, (row = []));
    row.push(_cellGX(k));
  }

  g.lineStyle(0);
  g.beginFill(moveColor, 0.10);
  for (const [gy, xs] of rows) {
    xs.sort((a, b) => a - b);
    let runStart = xs[0], prev = xs[0];
    for (let i = 1; i <= xs.length; i++) {
      const gx = xs[i];
      if (i < xs.length && gx === prev + 1) { prev = gx; continue; }
      g.drawRect(runStart * stepPx, gy * stepPx,
                 (prev - runStart + 1) * stepPx, stepPx);
      runStart = prev = gx;
    }
  }
  g.endFill();

  // Περίγραμμα: ακμή προς κελί που δεν είναι προσπελάσιμο
  g.lineStyle(2, moveColor, 0.85);
  for (const k of reachable.keys()) {
    const gx = _cellGX(k);
    const gy = _cellGY(k);
    const x0 = gx * stepPx, y0 = gy * stepPx;
    const x1 = x0 + stepPx, y1 = y0 + stepPx;
    if (!reachable.has(_cellKey(gx - 1, gy))) { g.moveTo(x0, y0); g.lineTo(x0, y1); }
    if (!reachable.has(_cellKey(gx + 1, gy))) { g.moveTo(x1, y0); g.lineTo(x1, y1); }
    if (!reachable.has(_cellKey(gx, gy - 1))) { g.moveTo(x0, y0); g.lineTo(x1, y0); }
    if (!reachable.has(_cellKey(gx, gy + 1))) { g.moveTo(x0, y1); g.lineTo(x1, y1); }
  }

  container.addChild(g);
}

function _dispositionColor(token) {
  const d = token.document.disposition;
  const c = CONFIG.Canvas.dispositionColors ?? {};
  const DISP = CONST.TOKEN_DISPOSITIONS;
  if (d === DISP.FRIENDLY) return 0x00FF00;
  if (d === DISP.NEUTRAL)  return 0x00FFFF;
  if (d === DISP.HOSTILE)  return 0xFF0000;
  return 0x00FFFF;
}

// ── Κλειδιά κελιών ───────────────────────────────────────────────────────────
// Τα κελιά κλειδώνονται σε ένα ακέραιο αντί για string `${gx},${gy}`.
// Το BFS φτιάχνει δεκάδες χιλιάδες κλειδιά και ο σχεδιασμός τα διάβαζε πίσω με
// slice + parseInt: καθαρή σπατάλη σε allocation και parsing.
const _CELL_BIAS = 1 << 15;          // μετατοπίζει αρνητικές συντεταγμένες
const _CELL_STRIDE = 1 << 16;
const _cellKey = (gx, gy) => (gx + _CELL_BIAS) * _CELL_STRIDE + (gy + _CELL_BIAS);
const _cellGX = (k) => Math.floor(k / _CELL_STRIDE) - _CELL_BIAS;
const _cellGY = (k) => (k % _CELL_STRIDE) - _CELL_BIAS;

// ── Cache καθαρότητας ακμής ──────────────────────────────────────────────────
// Η διέλευση μιας ακμής κελιού εξαρτάται μόνο από τους τοίχους και το stepPx,
// όχι από το token. Έτσι πολλαπλά επιλεγμένα tokens και επαναλαμβανόμενα
// πατήματα του spacebar δεν ξαναπληρώνουν τη γεωμετρία.
let _edgeClearCache = new Map();
let _edgeClearStepPx = 0;
const _EDGE_CACHE_MAX = 400000;

function _clearEdgeClearCache() {
  if (_edgeClearCache.size) _edgeClearCache = new Map();
}

function _isEdgeClear(gx, gy, dx, dy, stepPx) {
  if (stepPx !== _edgeClearStepPx) {      // άλλαξε σκηνή ή τύπος grid
    _edgeClearStepPx = stepPx;
    _edgeClearCache = new Map();
  } else if (_edgeClearCache.size > _EDGE_CACHE_MAX) {
    _edgeClearCache = new Map();          // φράγμα μνήμης, όχι ορθότητας
  }
  // dx, dy ∈ [-2, 2], οπότε το dirId είναι μοναδικό στο 0..24
  const dirId = (dx + 2) * 5 + (dy + 2);
  const key = _cellKey(gx, gy) * 25 + dirId;
  const hit = _edgeClearCache.get(key);
  if (hit !== undefined) return hit;
  const clear = !_isMovementBlocked(
    (gx + 0.5) * stepPx, (gy + 0.5) * stepPx,
    (gx + dx + 0.5) * stepPx, (gy + dy + 0.5) * stepPx
  );
  _edgeClearCache.set(key, clear);
  return clear;
}

const _RANGE_DIRS = [
  1, 0,  -1, 0,  0, 1,  0, -1,
  1, 1,  -1, 1,  1, -1,  -1, -1,
  2, 1,  2, -1,  -2, 1,  -2, -1,
  1, 2,  -1, 2,  1, -2,  -1, -2
];

/**
 * Τα κελιά που φτάνει το token με τη δεδομένη ταχύτητα, με Dijkstra.
 *
 * Πριν ήταν FIFO χαλάρωση χωρίς priority queue: κάθε φορά που βελτιωνόταν το
 * κόστος ενός κελιού, το κελί ξαναμπαίνε στην ουρά και ξανάλεγχε όλους τους
 * 16 γείτονες. Σε gridless σκηνή με ταχύτητα 20 αυτό έβγαζε 135.000 ελέγχους
 * τοίχων για 19.500 κελιά — 6,7× περιττή δουλειά. Με το heap κάθε κελί
 * επεκτείνεται ακριβώς μία φορά.
 *
 * @returns {Map<number, number>}  ακέραιο κλειδί κελιού → κόστος σε μέτρα
 */
function _computeReachableCells(token, speed, stepPx) {
  const doc = token.document;
  const gridSizePx = canvas.grid.size;
  const gridDist = canvas.scene.grid.distance || 1;
  const metersPerStep = (stepPx / gridSizePx) * gridDist;
  const tokenW = Math.max(1, Math.round((doc.width * gridSizePx) / stepPx));
  const tokenH = Math.max(1, Math.round((doc.height * gridSizePx) / stepPx));
  const startGX = Math.round(doc.x / stepPx);
  const startGY = Math.round(doc.y / stepPx);
  const limit = speed + 0.01;

  const dist = new Map();
  const done = new Set();
  // Binary min-heap σε παράλληλους πίνακες (κόστος, κλειδί κελιού)
  const hCost = [];
  const hKey = [];

  const push = (cost, key) => {
    let i = hCost.length;
    hCost.push(cost); hKey.push(key);
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (hCost[p] <= hCost[i]) break;
      const c = hCost[p]; hCost[p] = hCost[i]; hCost[i] = c;
      const k = hKey[p];  hKey[p]  = hKey[i];  hKey[i]  = k;
      i = p;
    }
  };

  const pop = () => {
    const topCost = hCost[0], topKey = hKey[0];
    const lastCost = hCost.pop(), lastKey = hKey.pop();
    const n = hCost.length;
    if (n > 0) {
      hCost[0] = lastCost; hKey[0] = lastKey;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1, r = l + 1;
        let m = i;
        if (l < n && hCost[l] < hCost[m]) m = l;
        if (r < n && hCost[r] < hCost[m]) m = r;
        if (m === i) break;
        const c = hCost[m]; hCost[m] = hCost[i]; hCost[i] = c;
        const k = hKey[m];  hKey[m]  = hKey[i];  hKey[i]  = k;
        i = m;
      }
    }
    return [topCost, topKey];
  };

  for (let tx = 0; tx < tokenW; tx++) {
    for (let ty = 0; ty < tokenH; ty++) {
      const k = _cellKey(startGX + tx, startGY + ty);
      dist.set(k, 0);
      push(0, k);
    }
  }

  while (hCost.length > 0) {
    const [cost, key] = pop();
    if (done.has(key)) continue;        // παλιά εγγραφή του heap
    done.add(key);
    const gx = _cellGX(key);
    const gy = _cellGY(key);

    for (let d = 0; d < 32; d += 2) {
      const dx = _RANGE_DIRS[d], dy = _RANGE_DIRS[d + 1];
      const newCost = cost + Math.sqrt(dx * dx + dy * dy) * metersPerStep;
      if (newCost > limit) continue;
      const nk = _cellKey(gx + dx, gy + dy);
      if (done.has(nk)) continue;
      const prev = dist.get(nk);
      if (prev !== undefined && prev <= newCost + 0.01) continue;
      if (!_isEdgeClear(gx, gy, dx, dy, stepPx)) continue;
      dist.set(nk, newCost);
      push(newCost, nk);
    }
  }
  return dist;
}

// ════════════════════════════════════════════════════════════════════════════
// RIGHT-CLICK MOVEMENT — WALL COLLISION
// ════════════════════════════════════════════════════════════════════════════

let _movWallsCache = null;
let _wallIndexCache = null;
let _wallQueryStamp = 0;
const _wallQueryResult = [];
const _emptyWalls = [];

function _invalidateWallCaches() {
  _movWallsCache = null;
  _wallIndexCache = null;
  _clearEdgeClearCache();
  // Το ευρετήριο ήχου βλέπει τους ίδιους τοίχους, και επιπλέον την κατάσταση
  // των θυρών: ανοιγοκλείνοντας μια πόρτα αλλάζει το πεδίο.
  invalidateSoundWalls();
}

// ── Wall cache ───────────────────────────────────────────────────────────────

function _getMovWalls() {
  if (_movWallsCache) return _movWallsCache;
  _movWallsCache = [];
  let i = 0;
  for (const w of (canvas.walls?.placeables ?? [])) {
    if ((w.document.move ?? 1) === 0) continue;
    const [x1, y1, x2, y2] = w.document.c;
    // Το AABB και το _i προϋπολογίζονται μία φορά: τα διαβάζει ο spatial index
    // και το φθηνό AABB φίλτρο, δεκάδες χιλιάδες φορές ανά BFS εμβέλειας.
    _movWallsCache.push({
      x1, y1, x2, y2, _i: i++,
      minX: Math.min(x1, x2), maxX: Math.max(x1, x2),
      minY: Math.min(y1, y2), maxY: Math.max(y1, y2)
    });
  }
  return _movWallsCache;
}

// ── Spatial index ────────────────────────────────────────────────────────────
// Χωρίς αυτό, κάθε έλεγχος διαδρομής σάρωνε ΟΛΟΥΣ τους τοίχους της σκηνής.
// Το BFS εμβέλειας κάνει δεκάδες χιλιάδες ελέγχους, οπότε το κόστος ήταν
// τοίχοι × ελέγχους — εκεί κόλλαγε το spacebar σε σκηνές με πολλούς τοίχους.

function _getWallIndex() {
  if (_wallIndexCache) return _wallIndexCache;
  const walls = _getMovWalls();
  if (walls.length === 0) return (_wallIndexCache = { walls, buckets: null });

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
  // Παθολογικά μεγάλη σκηνή: γραμμική σάρωση αντί για index-γίγαντα
  if (!Number.isFinite(cols * rows) || cols * rows > 500000)
    return (_wallIndexCache = { walls, buckets: null });

  const buckets = new Array(cols * rows).fill(null);
  for (const w of walls) {
    const c0 = Math.floor((w.minX - minX) / cell), c1 = Math.floor((w.maxX - minX) / cell);
    const r0 = Math.floor((w.minY - minY) / cell), r1 = Math.floor((w.maxY - minY) / cell);
    for (let r = r0; r <= r1; r++) {
      for (let c = c0; c <= c1; c++) {
        const i = r * cols + c;
        if (buckets[i] === null) buckets[i] = [];
        buckets[i].push(w);
      }
    }
  }

  _wallIndexCache = {
    walls, buckets, cell, cols, rows, minX, minY,
    stamp: new Int32Array(walls.length)
  };
  return _wallIndexCache;
}

/**
 * Οι τοίχοι που μπορούν να απέχουν < pad από το τμήμα (x1,y1)-(x2,y2).
 * Υπερσύνολο: φιλτράρει χωρικά, δεν αποφασίζει. Ο πίνακας επαναχρησιμοποιείται,
 * οπότε ο καλών πρέπει να τον καταναλώσει πριν την επόμενη κλήση.
 */
function _wallsNear(x1, y1, x2, y2, pad) {
  const idx = _getWallIndex();
  if (!idx.buckets) return idx.walls;

  const { buckets, cell, cols, rows, minX, minY, stamp } = idx;
  const qMinX = Math.min(x1, x2) - pad, qMaxX = Math.max(x1, x2) + pad;
  const qMinY = Math.min(y1, y2) - pad, qMaxY = Math.max(y1, y2) + pad;

  let c0 = Math.floor((qMinX - minX) / cell), c1 = Math.floor((qMaxX - minX) / cell);
  let r0 = Math.floor((qMinY - minY) / cell), r1 = Math.floor((qMaxY - minY) / cell);
  if (c1 < 0 || r1 < 0 || c0 >= cols || r0 >= rows) return _emptyWalls;
  if (c0 < 0) c0 = 0;
  if (r0 < 0) r0 = 0;
  if (c1 >= cols) c1 = cols - 1;
  if (r1 >= rows) r1 = rows - 1;

  const out = _wallQueryResult;
  out.length = 0;
  const q = ++_wallQueryStamp;
  for (let r = r0; r <= r1; r++) {
    const row = r * cols;
    for (let c = c0; c <= c1; c++) {
      const bucket = buckets[row + c];
      if (bucket === null) continue;
      for (let i = 0; i < bucket.length; i++) {
        const w = bucket[i];
        if (stamp[w._i] === q) continue;   // ο ίδιος τοίχος είναι σε πολλά buckets
        stamp[w._i] = q;
        // Φθηνό AABB φίλτρο πριν την ακριβή γεωμετρία
        if (w.maxX < qMinX || w.minX > qMaxX || w.maxY < qMinY || w.minY > qMaxY) continue;
        out.push(w);
      }
    }
  }
  return out;
}

// ── Point → segment distance ─────────────────────────────────────────────────

function _wallPointSegDist(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1, dy = y2 - y1;
  const len2 = dx * dx + dy * dy;
  if (len2 < 1e-6) return Math.hypot(px - x1, py - y1);
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / len2));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

// ── Segment intersection ─────────────────────────────────────────────────────

function _wallSegsIntersect(ax, ay, bx, by, cx, cy, dx, dy) {
  const abx = bx - ax, aby = by - ay;
  const cdx = dx - cx, cdy = dy - cy;
  const c1 = abx * (cy - ay) - aby * (cx - ax);
  const c2 = abx * (dy - ay) - aby * (dx - ax);
  const c3 = cdx * (ay - cy) - cdy * (ax - cx);
  const c4 = cdx * (by - cy) - cdy * (bx - cx);
  const eps = 1e-6;
  const onSeg = (px, py, qx, qy, rx, ry) =>
    qx >= Math.min(px, rx) - eps && qx <= Math.max(px, rx) + eps &&
    qy >= Math.min(py, ry) - eps && qy <= Math.max(py, ry) + eps;
  if (((c1 > eps && c2 < -eps) || (c1 < -eps && c2 > eps)) &&
      ((c3 > eps && c4 < -eps) || (c3 < -eps && c4 > eps))) return true;
  if (Math.abs(c1) <= eps && onSeg(ax, ay, cx, cy, bx, by)) return true;
  if (Math.abs(c2) <= eps && onSeg(ax, ay, dx, dy, bx, by)) return true;
  if (Math.abs(c3) <= eps && onSeg(cx, cy, ax, ay, dx, dy)) return true;
  if (Math.abs(c4) <= eps && onSeg(cx, cy, bx, by, dx, dy)) return true;
  return false;
}

// ── Segment → segment distance ───────────────────────────────────────────────

function _wallSegSegDist(ax, ay, bx, by, cx, cy, dx, dy) {
  if (_wallSegsIntersect(ax, ay, bx, by, cx, cy, dx, dy)) return 0;
  return Math.min(
    _wallPointSegDist(ax, ay, cx, cy, dx, dy),
    _wallPointSegDist(bx, by, cx, cy, dx, dy),
    _wallPointSegDist(cx, cy, ax, ay, bx, by),
    _wallPointSegDist(dx, dy, ax, ay, bx, by)
  );
}

// ── Static circle check ──────────────────────────────────────────────────────
// Ελέγχει αν το κυκλικό token (κέντρο cx,cy, ακτίνα radius) δεν εφάπτεται τοίχου.

function _isCirclePositionClear(cx, cy, radius) {
  const near = _wallsNear(cx, cy, cx, cy, radius);
  for (let i = 0; i < near.length; i++) {
    const w = near[i];
    if (_wallPointSegDist(cx, cy, w.x1, w.y1, w.x2, w.y2) < radius) return false;
  }
  return true;
}

// ── Capsule (moving circle) check ────────────────────────────────────────────
// Η τροχιά ενός κύκλου από Α → Β είναι capsule.
// Blocked αν η ελάχιστη απόσταση path-segment → wall < radius.
// Καλύπτει ΟΛΕΣ τις γωνίες — ακόμα και τοίχους παράλληλους στην κίνηση.

function _isCirclePathClear(x1, y1, x2, y2, radius) {
  const limit = radius;
  if (Math.abs(x2 - x1) < 0.0001 && Math.abs(y2 - y1) < 0.0001)
    return _isCirclePositionClear(x1, y1, radius);
  const near = _wallsNear(x1, y1, x2, y2, limit);
  for (let i = 0; i < near.length; i++) {
    const w = near[i];
    if (_wallSegSegDist(x1, y1, x2, y2, w.x1, w.y1, w.x2, w.y2) < limit) return false;
  }
  return true;
}

// ── Walk to wall ─────────────────────────────────────────────────────────────
// Βρίσκει το πιο μακρινό ασφαλές σημείο της διαδρομής πριν τον τοίχο.
// Binary search με 22 iterations (~1/4Μ ακρίβεια).

function _moveUntilWall(sx, sy, ex, ey, radius) {
  const dx = ex - sx, dy = ey - sy;
  const dist = Math.hypot(dx, dy);
  if (dist < 0.0001) return { x: sx, y: sy };
  if (_isCirclePathClear(sx, sy, ex, ey, radius)) return { x: ex, y: ey };
  const ux = dx / dist, uy = dy / dist;
  let lo = 0, hi = 1;
  for (let i = 0; i < 22; i++) {
    const t = (lo + hi) / 2;
    if (_isCirclePathClear(sx, sy, sx + ux * dist * t, sy + uy * dist * t, radius)) lo = t;
    else hi = t;
  }
  const safeDist = Math.max(0, lo * dist - 0.5);
  return { x: sx + ux * safeDist, y: sy + uy * safeDist };
}

// ── Token radius ─────────────────────────────────────────────────────────────

function _tokenRadius(token) {
  return Math.max(token.document.width, token.document.height) * canvas.grid.size / 2;
}

// ── Backward-compatible wrappers ─────────────────────────────────────────────
// Το _isPathBlocked χρησιμοποιείται στο A* / Theta* / simplification.
// Το _isMovementBlocked χρησιμοποιείται για range BFS (center-only, radius=0.5).

function _isPathBlocked(x1, y1, x2, y2, radius) {
  return !_isCirclePathClear(x1, y1, x2, y2, radius);
}

function _isMovementBlocked(x1, y1, x2, y2, radius = 0.5) {
  return !_isCirclePathClear(x1, y1, x2, y2, radius);
}

function _hideRangeCirclesForToken(token) {
  const c = _rangeCirclesMap.get(token.id);
  if (c) {
    c.parent?.removeChild(c);
    c.destroy({ children: true });
    _rangeCirclesMap.delete(token.id);
  }
}

function hideRangeCircles() {
  for (const c of _rangeCirclesMap.values()) {
    c.parent?.removeChild(c);
    c.destroy({ children: true });
  }
  _rangeCirclesMap.clear();
}

/* -------------------------------------------- */
/*  Ειδικές οράσεις -> darkvision στο token       */
/* -------------------------------------------- */

/**
 * Δεξιότητες NPC που δίνουν darkvision, με σειρά προτεραιότητας:
 * αν το πλάσμα έχει και τις δύο, κερδίζει η πρώτη.
 */
const VISION_SKILLS = {
  // Θερμική όραση: κόκκινη απόχρωση, κρατάει χρώμα για να φαίνεται η βαφή
  thermiki_orasi:  { range: 30, color: "#ff2d00", saturation: 0 },
  // Υπέρυθρη όραση: μονόχρωμη, όπως το προεπιλεγμένο darkvision
  yperythri_orasi: { range: 30, color: null, saturation: -1 }
};

/**
 * Συγχρονίζει το darkvision του NPC με τις δεξιότητες όρασης.
 * Σβήνει μόνο ό,τι έχει βάλει η ίδια, δηλαδή όραση που είναι ήδη darkvision.
 */
async function _syncSpecialVision(actor) {
  const skills = actor.system?.skills ?? {};
  const activeKey = Object.keys(VISION_SKILLS).find(key => {
    const skill = skills[key];
    return !!skill?.hasSkill && (skill.level ?? 0) > 0;
  });

  let sight;
  if (activeKey) {
    const conf = VISION_SKILLS[activeKey];
    const defaults = CONFIG.Canvas?.visionModes?.darkvision?.vision?.defaults ?? {};
    sight = {
      enabled: true,
      visionMode: "darkvision",
      range: conf.range,
      color: conf.color,
      attenuation: defaults.attenuation ?? 0,
      brightness: defaults.brightness ?? 0,
      saturation: conf.saturation,
      contrast: defaults.contrast ?? 0
    };
  } else {
    sight = { visionMode: "basic", range: 0, color: null, saturation: 0 };
  }

  const flatten = (prefix) => Object.fromEntries(
    Object.entries(sight).map(([k, v]) => [`${prefix}sight.${k}`, v])
  );

  try {
    // Το πρωτότυπο token, για όσα θα τοποθετηθούν στο μέλλον
    if (activeKey || actor.prototypeToken?.sight?.visionMode === "darkvision") {
      await actor.update(flatten("prototypeToken."));
    }

    // Και όσα βρίσκονται ήδη σε σκηνές
    for (const token of actor.getActiveTokens()) {
      if (!activeKey && token.document.sight?.visionMode !== "darkvision") continue;
      await token.document.update(flatten(""));
    }
  } catch (err) {
    console.warn("ANDRAGATHIMA | Αποτυχία συγχρονισμού ειδικής όρασης", err);
  }
}

/**
 * Create the tooltip element
 */
function createTooltipElement() {
  console.log("Creating tooltip element...");
  
  // Remove existing tooltip if any
  if (tokenTooltip) {
    tokenTooltip.remove();
    tokenTooltip = null;
  }

  // Create tooltip element
  tokenTooltip = document.createElement('div');
  tokenTooltip.className = 'andragathima-rich-tooltip';
  tokenTooltip.style.display = 'none';
  tokenTooltip.style.position = 'fixed';
  tokenTooltip.style.zIndex = '10000';
  tokenTooltip.style.pointerEvents = 'none';
  tokenTooltip.style.backgroundColor = '#f5f5dc'; // Fallback background
  tokenTooltip.style.border = '2px solid #8b4513'; // Fallback border
  tokenTooltip.style.padding = '8px 12px';
  tokenTooltip.style.borderRadius = '5px';
  tokenTooltip.style.fontFamily = 'serif';
  document.body.appendChild(tokenTooltip);

  console.log("Tooltip element created and appended to body:", tokenTooltip);
  return tokenTooltip;
}

/**
 * Setup token tooltips when canvas is ready
 */
function setupTokenTooltips() {
  console.log("Setting up token tooltips...");
  
  // Create tooltip element
  createTooltipElement();

  // Add global canvas event listener for token hovers
  if (canvas && canvas.stage) {
    // Remove existing listeners
    canvas.stage.off('pointerover', handleTokenHover);
    canvas.stage.off('pointerout', handleTokenOut);
    
    // Add new listeners
    canvas.stage.on('pointerover', handleTokenHover);
    canvas.stage.on('pointerout', handleTokenOut);
    
    console.log("Canvas stage event listeners added");
  }

  // Also try individual token setup as backup
  if (!canvas || !canvas.tokens) {
    console.warn("Canvas or canvas.tokens not available yet");
    return;
  }
  
  const tokens = canvas.tokens.placeables;
  console.log(`Found ${tokens.length} tokens on canvas`);
  
  tokens.forEach(token => {
    setupTokenTooltipEvents(token);
  });
}

/**
 * Setup tooltip events for a specific token
 */
function setupTokenTooltipEvents(token) {
  if (!token || !token.mesh) return;
  
  const tokenElement = token.mesh;

  try {
    // Alternative approach: Use HTML element events
    const tokenHTML = token.element;
    
    if (tokenHTML) {
      // Remove existing listeners
      $(tokenHTML).off('mouseenter.tooltip mouseleave.tooltip mousemove.tooltip');
      
      // Add jQuery event listeners
      $(tokenHTML).on('mouseenter.tooltip', (event) => {
        console.log("Mouse enter on token:", token.actor?.name);
        showTokenTooltip(token, event.originalEvent || event);
      });

      $(tokenHTML).on('mousemove.tooltip', (event) => {
        updateTooltipPosition(event.originalEvent || event);
      });

      $(tokenHTML).on('mouseleave.tooltip', () => {
        console.log("Mouse leave on token:", token.actor?.name);
        hideTokenTooltip();
      });
      
      console.log(`Token tooltip events setup for: ${token.actor?.name || 'Unknown'} using HTML element`);
    } else {
      // Fallback to PIXI events
      tokenElement.removeAllListeners('pointerenter');
      tokenElement.removeAllListeners('pointermove');
      tokenElement.removeAllListeners('pointerleave');

      tokenElement.on('pointerenter', (event) => {
        console.log("Pointer enter on token:", token.actor?.name);
        showTokenTooltip(token, event);
      });

      tokenElement.on('pointermove', (event) => {
        updateTooltipPosition(event);
      });

      tokenElement.on('pointerleave', () => {
        console.log("Pointer leave on token:", token.actor?.name);
        hideTokenTooltip();
      });
      
      console.log(`Token tooltip events setup for: ${token.actor?.name || 'Unknown'} using PIXI`);
    }
  } catch (error) {
    console.warn('Failed to setup token tooltip events:', error);
  }
}

/**
 * Show tooltip for a token
 */
function showTokenTooltip(token, event) {
  // Debug: console.log("showTokenTooltip called for:", token.actor?.name);
  
  // Check if tooltips are enabled in settings
  if (!game.settings.get("andragathima", "showTokenTooltips")) {
    console.log("Token tooltips are disabled in settings");
    return;
  }
  
  if (!token.actor) {
    console.warn("Missing actor for token");
    return;
  }
  
  // Create tooltip if it doesn't exist or if it's been removed from DOM
  if (!tokenTooltip || !document.body.contains(tokenTooltip)) {
    console.log("Creating tooltip element on-demand");
    try {
      createTooltipElement();
      if (!tokenTooltip) {
        console.error("createTooltipElement() did not create the element");
        return;
      }
    } catch (error) {
      console.error("Failed to create tooltip element:", error);
      return;
    }
  }

  const actor = token.actor;
  const tooltipContent = generateTooltipContent(actor);
  
  if (!tooltipContent) {
    console.warn("No tooltip content generated for actor:", actor.name);
    return;
  }

  // Debug: console.log("Setting tooltip content and showing");
  tokenTooltip.innerHTML = tooltipContent;
  tokenTooltip.style.display = 'block';
  updateTooltipPosition(event);
}

/**
 * Update tooltip position to bottom-left of screen
 */
function updateTooltipPosition(event) {
  if (!tokenTooltip || tokenTooltip.style.display === 'none') return;

  // Position at bottom-left, with some padding from edges
  const padding = 20;
  tokenTooltip.style.left = padding + 'px';
  tokenTooltip.style.bottom = padding + 'px';
  tokenTooltip.style.top = 'auto';
  tokenTooltip.style.right = 'auto';
}

/**
 * Hide tooltip
 */
function hideTokenTooltip() {
  if (tokenTooltip) {
    tokenTooltip.style.display = 'none';
  }
}

/**
 * Generate tooltip content for an actor
 */
function generateTooltipContent(actor) {
  if (!actor || !actor.system) return null;

  try {
    const system = actor.system;
    const flags = actor.flags.andragathima || {};
    
    // Special handling for container actors - show items list instead of combat stats
    if (actor.type === 'container') {
      return generateContainerTooltipContent(actor);
    }
    
    // Special handling for note actors - show note content instead of combat stats
    if (actor.type === 'note') {
      return generateNoteTooltipContent(actor);
    }
    
    // For NPCs, check the useTargetNumbers flag; for characters, default to false
    const useTargetNumbers = flags.useTargetNumbers || false;
    
    // Check if stats should be hidden from players (only for NPCs)
    const hideStatsFromPlayers = (actor.type === 'npc') && flags.hideStatsFromPlayers && !game.user.isGM;
    
    // Function to format stat display
    const formatStat = (value, useTargetNumbers) => {
      if (hideStatsFromPlayers) return "???";
      const result = useTargetNumbers ? `${value + 11}+` : `${value >= 0 ? '+' : ''}${value}`;
      return result.replace(/^-/, '−');
    };
    
    // Function to format simple value
    const formatValue = (value) => {
      if (hideStatsFromPlayers) return "???";
      return value;
    };

  let content = `<div class="item-name">${actor.name}</div>`;
  content += `<div class="item-details">`;

  // Άμυνα (η παλιά Αντοχή)
  if (system.baseResistance !== undefined) {
    const resistance = system.baseResistance;
    const resistanceDisplay = formatStat(resistance, useTargetNumbers);
    content += `<div class="item-property"><span class="property-label">${game.i18n.localize('ANDRAGATHIMA.Resistance')}:</span> ${resistanceDisplay}</div>`;
  }

  // Ειδικές αντοχές (Specialized resistances) - εμφάνιση μόνο όσων δεν είναι 0
  if (system.resistances) {
    Object.entries(system.resistances).forEach(([key, resistance]) => {
      if (resistance.total !== undefined && resistance.total !== system.baseResistance && resistance.specialized !== 0) {
        const resistanceDisplay = formatStat(resistance.total, useTargetNumbers);
        const resistanceKey = `Resistance${key.charAt(0).toUpperCase() + key.slice(1)}`;
        content += `<div class="item-property"><span class="property-label">${game.i18n.localize(`ANDRAGATHIMA.${resistanceKey}`)}:</span> ${resistanceDisplay}</div>`;
      }
    });
  }

  // Ζαριές αποφυγής (Saving throws) - εκτός Αντανακλαστικών
  if (system.saves) {
    Object.entries(system.saves).forEach(([key, save]) => {
      if (key === 'ant') return;
      if (save.value !== undefined) {
        const saveDisplay = formatStat(save.value, useTargetNumbers);
        const saveKey = `Save${key.charAt(0).toUpperCase() + key.slice(1)}`;
        const saveLabel = game.i18n.localize(`ANDRAGATHIMA.${saveKey}`);
        content += `<div class="item-property"><span class="property-label">${saveLabel}:</span> ${saveDisplay}</div>`;
      }
    });
  }

  // Πάλη
  if (system.combat?.pali?.value !== undefined) {
    const paliDisplay = formatStat(system.combat.pali.value, useTargetNumbers);
    content += `<div class="item-property"><span class="property-label">${game.i18n.localize('ANDRAGATHIMA.Grapple')}:</span> ${paliDisplay}</div>`;
  }

  // Ταχύτητα
  if (system.combat?.speed?.value !== undefined) {
    const speedDisplay = formatValue(`${system.combat.speed.value} m`);
    content += `<div class="item-property"><span class="property-label">${game.i18n.localize('ANDRAGATHIMA.Movement')}:</span> ${speedDisplay}</div>`;
  }

  // Πρωτοβουλία
 // if (system.combat?.initiative?.value !== undefined) {
 //   const init = system.combat.initiative.value;
 //   const initDisplay = formatStat(init, useTargetNumbers);
 //   content += `<div class="item-property"><span class="property-label">${game.i18n.localize('ANDRAGATHIMA.Initiative')}:</span> ${initDisplay}</div>`;
 // }

  // Επίθεση και Ζημιά από καλύτερο όπλο (από Καταγραφή)
  const weaponInfo = getBestQuickWeaponFromRecord(actor, useTargetNumbers, hideStatsFromPlayers);
  if (weaponInfo) {
    content += weaponInfo;
  }

  // Βαθμός μαγείας (μόνο αν έχει status modifiers ή βασική αξία > 0)
  let finalMagicDegree = system.magic?.degree?.value || 0;
  const statusModifiers = actor._getStatusModifiers ? actor._getStatusModifiers() : {};
  const magicDegreeBonus = statusModifiers.other?.degree || 0;
  finalMagicDegree += magicDegreeBonus;
  
  if (finalMagicDegree > 0) {
    const degreeDisplay = formatValue(finalMagicDegree);
    content += `<div class="item-property"><span class="property-label">${game.i18n.localize('ANDRAGATHIMA.MagicDegree')}:</span> ${degreeDisplay}</div>`;
  }

  content += `</div>`;

  return content;
  
  } catch (error) {
    console.warn('Error generating tooltip content for actor:', actor?.name, error);
    return `<div class="item-name">${actor?.name || game.i18n.localize('ANDRAGATHIMA.TooltipUnknownActor')}</div><div class="item-type">${game.i18n.localize('ANDRAGATHIMA.TooltipErrorLoadingData')}</div>`;
  }
}

/**
 * Generate tooltip content specifically for container actors showing their items
 */
function generateContainerTooltipContent(actor) {
  try {
    let content = `<div class="item-name">${actor.name}</div>`;
    content += `<div class="item-details">`;
    
    // Get all items from the container
    const items = actor.items;
    
    if (items && items.size > 0) {
      items.forEach(item => {
        // Create item entry with quantity if applicable
        let itemEntry = item.name;
        if (item.system.quantity && item.system.quantity > 1) {
          itemEntry += ` (×${item.system.quantity})`;
        }
        
        content += `<div class="item-property">${itemEntry}</div>`;
      });
      
    } else {
      // Empty container
      content += `<div class="item-property">${game.i18n.localize('ANDRAGATHIMA.ContainerEmpty') || 'Empty'}</div>`;
    }
    
    content += `</div>`;
    return content;
    
  } catch (error) {
    console.warn('Error generating container tooltip content for actor:', actor?.name, error);
    return `<div class="item-name">${actor?.name || game.i18n.localize('ANDRAGATHIMA.TooltipUnknownActor')}</div><div class="item-type">${game.i18n.localize('ANDRAGATHIMA.TooltipErrorLoadingData')}</div>`;
  }
}

/**
 * Generate tooltip content specifically for note actors showing their text content
 */
function generateNoteTooltipContent(actor) {
  try {
    let content = `<div class="item-name">${actor.name}</div>`;
    content += `<div class="item-details">`;
    
    // Get notes content
    const noteContent = actor.system.notes?.content || "";
    
    if (noteContent.trim()) {
      let displayText = noteContent;
      
      // Check if user is GM or Assistant GM
      const isGMOrAssistant = game.user.isGM || game.user.role >= CONST.USER_ROLES.ASSISTANT;
      
      // Handle // comment separator
      const commentIndex = displayText.indexOf('//');
      if (commentIndex !== -1) {
        if (isGMOrAssistant) {
          // Show everything but with a visual separator
          const publicText = displayText.substring(0, commentIndex).trim();
          const privateText = displayText.substring(commentIndex + 2).trim();
          
          if (publicText && privateText) {
            displayText = publicText + '\n─────────────\n' + privateText;
          } else if (privateText) {
            displayText = '─────────────\n' + privateText;
          } else {
            displayText = publicText;
          }
        } else {
          // Hide everything after //
          displayText = displayText.substring(0, commentIndex).trim();
        }
      }
      
      if (displayText.trim()) {
        // Preserve line breaks by converting them to <br> tags
        // First strip existing HTML tags for safety, then convert line breaks
        const plainText = displayText.replace(/<[^>]*>/g, '');
        const textWithBreaks = plainText.replace(/\n/g, '<br>');
        
        // Truncate if too long - allow more text for notes
        const maxLength = 800;
        let finalText = textWithBreaks;
        if (plainText.length > maxLength) {
          // Find last <br> before maxLength to avoid cutting mid-line
          const truncatedPlain = plainText.substring(0, maxLength);
          const truncatedWithBreaks = truncatedPlain.replace(/\n/g, '<br>');
          finalText = truncatedWithBreaks + '...';
        }
        
        content += `<div class="item-property">${finalText}</div>`;
      } else {
        // Empty note after processing
        content += `<div class="item-property">${game.i18n.localize('ANDRAGATHIMA.NoteEmpty') || 'Empty'}</div>`;
      }
    } else {
      // Empty note
      content += `<div class="item-property">${game.i18n.localize('ANDRAGATHIMA.NoteEmpty') || 'Empty'}</div>`;
    }
    
    content += `</div>`;
    return content;
    
  } catch (error) {
    console.warn('Error generating note tooltip content for actor:', actor?.name, error);
    return `<div class="item-name">${actor?.name || game.i18n.localize('ANDRAGATHIMA.TooltipUnknownActor')}</div><div class="item-type">${game.i18n.localize('ANDRAGATHIMA.TooltipErrorLoadingData')}</div>`;
  }
}

/**
 * Get weapon info from Record tab (Καταγραφή) with all calculated values
 */
function getBestQuickWeaponFromRecord(actor, useTargetNumbers, hideStatsFromPlayers = false) {
  try {
    // First try to get data from an open actor sheet if available
    let weaponsData = null;
    
    // Check if there's an open sheet for this actor
    const openSheet = Object.values(ui.windows).find(w => 
      w.constructor.name === 'AndragathimaActorSheet' && w.actor?.id === actor.id
    );
    
    if (openSheet && openSheet._cachedQuickWeapons) {
      weaponsData = openSheet._cachedQuickWeapons;
    } else {
      // Manual calculation using the same logic as the sheet
      weaponsData = calculateQuickWeaponsData(actor);
    }
    
    if (!weaponsData || (weaponsData.quickWeapons.length === 0 && weaponsData.shieldWeapons.length === 0)) {
      return null;
    }
    
    // Combine all weapons with priority
    const allWeapons = [];
    
    // Add quick weapons (slots 1-8)
    weaponsData.quickWeapons.forEach((weapon, index) => {
      allWeapons.push({
        weapon: weapon,
        position: index + 1,
        showOnToken: weapon.system.showOnToken || false,
        isShield: false
      });
    });
    
    // Add shield weapons (slot 9)
    weaponsData.shieldWeapons.forEach(weapon => {
      allWeapons.push({
        weapon: weapon,
        position: 9,
        showOnToken: weapon.system.showOnToken || false,
        isShield: true
      });
    });
    
    if (allWeapons.length === 0) return null;
    
    // Find weapon with priority: first with showOnToken, or first in order
    const selectedWeapon = allWeapons.find(w => w.showOnToken) || allWeapons[0];
    
    if (!selectedWeapon) return null;
    
    const weapon = selectedWeapon.weapon;
    let content = '';
    
    // Helper functions for formatting
    const formatStat = (value) => {
      if (hideStatsFromPlayers) return "???";
      const result = useTargetNumbers ? `${value + 11}+` : `${value >= 0 ? '+' : ''}${value}`;
      return result.replace(/^-/, '−');
    };
    
    const formatValue = (value) => {
      if (hideStatsFromPlayers) return "???";
      return value;
    };
    
    // Επίθεση (από υπολογισμένες τιμές στην Καταγραφή)
    if (weapon.system.meleeAttackWithPenalty !== undefined && weapon.system.rangedAttackWithPenalty !== undefined) {
      const meleeAttack = weapon.system.meleeAttackWithPenalty;
      const rangedAttack = weapon.system.rangedAttackWithPenalty;
      
      const meleeAttackDisplay = formatStat(meleeAttack);
      const rangedAttackDisplay = formatStat(rangedAttack);
      
      content += `<div class="item-property"><span class="property-label">${game.i18n.localize('ANDRAGATHIMA.TabCombat')}:</span> ${meleeAttackDisplay}</div>`;
      if (weapon.system.hasRange) {
        content += `<div class="item-property"><span class="property-label">${game.i18n.localize('ANDRAGATHIMA.TooltipRanged')}:</span> ${rangedAttackDisplay}</div>`;
      }
    }
    
    // Ζημιά (από υπολογισμένες τιμές στην Καταγραφή)
    if (weapon.system.weaponDamage !== undefined) {
      const damage = weapon.system.weaponDamage;
      const damageType = weapon.system.damageTypeDisplay || '';
      
      let damageDisplay;
      if (hideStatsFromPlayers) {
        damageDisplay = "???";
        if (damageType) {
          damageDisplay += ` ${damageType}`;
        }
      } else {
        damageDisplay = useTargetNumbers ? `${damage + 11}+` : `${damage >= 0 ? '+' : ''}${damage}`;
        damageDisplay = damageDisplay.replace(/^-/, '−');
        if (damageType) {
          damageDisplay += ` ${damageType}`;
        }
      }
      
      content += `<div class="item-property"><span class="property-label">${game.i18n.localize('ANDRAGATHIMA.Damage')}:</span> ${damageDisplay}</div>`;
    }
    
    // Εμβέλεια (από υπολογισμένες τιμές στην Καταγραφή)
    if (weapon.system.hasRange && weapon.system.range?.displayText) {
      // Replace Greek μ with English m and add space before unit
      let rangeText = weapon.system.range.displayText.replace(/μ/g, ' m');
      // If there's no unit in the original text, add it
      if (!rangeText.includes('m')) {
        // Extract numbers and add m unit with space
        rangeText = rangeText.replace(/(\d+)/g, '$1 m');
      }
      
      const rangeDisplay = formatValue(rangeText);
      content += `<div class="item-property"><span class="property-label">${game.i18n.localize('ANDRAGATHIMA.Range')}:</span> ${rangeDisplay}</div>`;
    }
    
    return content;
    
  } catch (error) {
    console.error("Error getting weapon info from record:", error);
    return null;
  }
}

/**
 * Calculate quick weapons data manually (same logic as actor sheet)
 */
function calculateQuickWeaponsData(actor) {
  const quickWeapons = [];
  const shieldWeapons = [];
  
  const quickItems = actor.system.equipment?.quickItems || [];
  
  // Process quick weapons (slots 1-8)
  for (let quickItem of quickItems) {
    if (quickItem.id) {
      const item = actor.items.get(quickItem.id);
      if (item && item.type === 'weapon') {
        const weaponData = processWeaponForRecord(actor, item, false);
        if (weaponData) {
          quickWeapons.push(weaponData);
        }
      }
    }
  }
  
  // Process shield weapon (slot 9)
  const shieldSlot = actor.system.equipment?.slots?.shield;
  if (shieldSlot && shieldSlot.id) {
    const item = actor.items.get(shieldSlot.id);
    if (item && item.type === 'weapon') {
      const weaponData = processWeaponForRecord(actor, item, true);
      if (weaponData) {
        shieldWeapons.push(weaponData);
      }
    }
  }
  
  return { quickWeapons, shieldWeapons };
}

/**
 * Process a single weapon for the record (same logic as _prepareQuickWeapons)
 */
// Make this function globally available for level calculation
window.processWeaponForRecord = function processWeaponForRecord(actor, item, isShieldWeapon = false) {
  try {
    const weaponData = foundry.utils.duplicate(item);
    const system = actor.system;
    
    // Calculate penalties
    const proficiencyPenalty = item.system.proficiencyPenalty || 0;
    const strengthPenalty = item.system.strengthPenalty || 0;
    const rangedWeaponPenalty = item.system.rangedWeaponPenalty || 0;
    
    // Calculate weapon specialization bonus
    const weaponSpecializationBonus = getWeaponSpecializationBonus(actor, item.system.weaponType);
    
    // Get weapon-specific effects (attack and damage bonuses).
    // Πολλαπλά effects στο ίδιο stat δεν στοιβάζονται — μετράει το μεγαλύτερο.
    const weaponEffects = getWeaponEffectBonuses(item, getLocalizedDamageType);
    const weaponBaseDamageBonus = weaponEffects.baseDamage.total;
    const weaponOtherDamageTypes = weaponEffects.otherDamageTypes;
    
    // Calculate penalties specific to shield weapons
    let shieldSpecificPenalties = 0;
    if (isShieldWeapon) {
      const hasAmfidexios = system.skills?.amfidexios?.hasSkill || false;
      const hasAspidesSkill = system.skills?.opla?.hasSkill || false;
      const offHandPenalty = hasAmfidexios ? 0 : -2;
      
      let shieldProficiencyPenalty = 0;
      if (!hasAspidesSkill) {
        const weaponType = item.system.weaponType;
        const isLight = item.system.isLight || false;
        
        if (weaponType === 'aspida_varia') {
          shieldProficiencyPenalty = isLight ? -1 : -2;
        }
      }
      
      shieldSpecificPenalties = offHandPenalty + shieldProficiencyPenalty;
    }
    
    // Calculate final attack values
    // Το bonus του όπλου δεν προστίθεται στο καθολικό bonus από effects —
    // μετράει μόνο το μεγαλύτερο από τα δύο.
    const meleeBase = combineEffectBonus(system.combat.melee.attack, system.combat.melee.attackEffect, weaponEffects.meleeAttack);
    const rangedBase = combineEffectBonus(system.combat.ranged.attack, system.combat.ranged.attackEffect, weaponEffects.rangedAttack);

    weaponData.system.meleeAttackWithPenalty = meleeBase + 
      proficiencyPenalty + strengthPenalty + rangedWeaponPenalty + 
      shieldSpecificPenalties + weaponSpecializationBonus;
      
    weaponData.system.rangedAttackWithPenalty = rangedBase + 
      proficiencyPenalty + strengthPenalty + 
      shieldSpecificPenalties + weaponSpecializationBonus;
    
    // Calculate damage
    const weaponCoefficient = item.system.damage?.coefficient || 0;
    let abilityMod = 0;
    const ignoreDexterity = system.other?.ignoreDexterityInDamage || false;
    
    if (item.system.ability === 'dyn') {
      abilityMod = system.abilities.dyn.mod || 0;
    } else if (item.system.ability === 'epi') {
      abilityMod = ignoreDexterity ? 0 : (system.abilities.epi.mod || 0);
    } else if (item.system.ability === 'dyn_epi') {
      const dynMod = system.abilities.dyn.mod || 0;
      const epiMod = ignoreDexterity ? 0 : (system.abilities.epi.mod || 0);
      abilityMod = Math.max(dynMod, epiMod);
    }
    
    // Two-handed bonus (0 for shield weapons)
    let twoHandedDamageBonus = 0;
    if (!isShieldWeapon && !item.system.isLight && !item.system.isRanged) {
      const shieldSlot = system.equipment?.slots?.shield;
      const shieldSlotEmpty = !shieldSlot || !shieldSlot.id || shieldSlot.id.trim() === "";
      twoHandedDamageBonus = shieldSlotEmpty ? 1 : 0;
    }
    
    // Get weapon damage modifier from status effects
    const statusModifiers = actor?._getStatusModifiers() || { other: {} };
    const weaponDamageModifier = statusModifiers.other?.weaponDamage || 0;
    
    weaponData.system.weaponDamage = weaponCoefficient + abilityMod + twoHandedDamageBonus + weaponBaseDamageBonus + weaponDamageModifier;
    
    // Create damage display with additional damage types
    let damageDisplay = item.system.damageTypeDisplay || '';
    if (weaponOtherDamageTypes.length > 0) {
      if (damageDisplay) {
        damageDisplay += ', ' + weaponOtherDamageTypes.join(', ');
      } else {
        damageDisplay = weaponOtherDamageTypes.join(', ');
      }
    }
    
    // Set other properties
    weaponData.system.damageTypeDisplay = damageDisplay;
    weaponData.system.range.displayText = (item.system.range?.displayText || '').replace(/μ/g, ' m');
    weaponData.system.hasRange = (item.system.range?.multiplier || 0) > 0 || (item.system.range?.fixed || 0) > 0;
    
    return weaponData;
    
  } catch (error) {
    console.error("Error processing weapon for record:", error);
    return null;
  }
}

/**
 * Get weapon specialization bonus
 */
function getWeaponSpecializationBonus(actor, weaponType) {
  const eidikeysiOpla = actor.system.skills?.eidikeysi_sta_opla;
  
  if (!eidikeysiOpla?.hasSkill || !eidikeysiOpla?.category || !weaponType) {
    return 0;
  }
  
  return (weaponType === eidikeysiOpla.category) ? 2 : 0;
}

/**
 * Get localized damage type name
 */
function getLocalizedDamageType(damageType) {
  return localizeDamageType(damageType);
}

/**
 * Get damage and range from best quick weapon with calculated values (LEGACY)
 */
function getBestQuickWeaponDamage(actor) {
  const quickItems = actor.system.equipment?.quickItems || [];
  const shieldSlot = actor.system.equipment?.slots?.shield;
  
  // Create priority list: quick slots 1-8, then shield slot
  const weaponsToCheck = [];
  
  // Check quick items (slots 1-8) in order
  for (let i = 0; i < Math.min(quickItems.length, 8); i++) {
    const quickItem = quickItems[i];
    if (quickItem.id) {
      const item = actor.items.get(quickItem.id);
      if (item && item.type === 'weapon') {
        weaponsToCheck.push({
          item: item,
          position: i + 1,
          showOnToken: item.system.showOnToken || false
        });
      }
    }
  }
  
  // Check shield slot (position 9)
  if (shieldSlot && shieldSlot.id) {
    const item = actor.items.get(shieldSlot.id);
    if (item && item.type === 'weapon') {
      weaponsToCheck.push({
        item: item,
        position: 9,
        showOnToken: item.system.showOnToken || false
      });
    }
  }
  
  if (weaponsToCheck.length === 0) return null;
  
  // Find weapon with priority:
  // 1. First weapon with showOnToken = true (in order 1,2,3...8,9)  
  // 2. If no weapon has showOnToken, then the first weapon in order (1,2,3...8,9)
  let selectedWeapon = weaponsToCheck.find(w => w.showOnToken) || weaponsToCheck[0];
  
  if (!selectedWeapon) return null;
  
  const weapon = selectedWeapon.item;
  const system = weapon.system;
  let content = '';
  
  // Υπολογισμένη ζημιά (συντελεστής + bonus + ability modifier)
  const damageCoeff = system.damage?.coefficient || 0;
  const damageBonus = system.damage?.bonus || 0;
  
  // Get ability modifier for damage (use calculated values from combat system)
  let totalDamage = damageCoeff + damageBonus;
  const actor_system = actor.system;
  
  // Add the appropriate ability modifier based on weapon type
  if (system.ability === 'dyn') {
    // For STR weapons, use the melee damage modifier
    const strMod = Math.floor((actor_system.abilities?.dyn?.displayValue - 10) / 2) || 0;
    totalDamage += strMod;
  } else if (system.ability === 'epi') {
    // For DEX weapons, use DEX modifier unless ignoreDexterityInDamage is set
    if (!system.ignoreDexterityInDamage) {
      const dexMod = Math.floor((actor_system.abilities?.epi?.displayValue - 10) / 2) || 0;
      totalDamage += dexMod;
    }
  }
  
  if (totalDamage !== 0) {
    content += `<div class="item-property"><span class="property-label">${game.i18n.localize('ANDRAGATHIMA.Damage')}:</span> ${totalDamage >= 0 ? '+' : ''}${totalDamage}</div>`;
  }
  
  // Υπολογισμένη εμβέλεια
  if (system.range) {
    let rangeText = '';
    if (system.range.text) {
      rangeText = system.range.text;
    } else {
      let shortRange = system.range.short || 0;
      let longRange = system.range.long || 0;
      
      // Apply multiplier if exists
      if (system.range.multiplier > 0) {
        const abilityValue = actor_system.abilities[system.ability]?.displayValue || 10;
        shortRange = Math.floor(abilityValue * system.range.multiplier);
        longRange = shortRange * 2; // Typically long range is double short range
      }
      
      // Apply fixed range if exists
      if (system.range.fixed > 0) {
        shortRange = system.range.fixed;
        longRange = system.range.fixed;
      }
      
      if (shortRange > 0) {
        rangeText += `${shortRange} m`;
        if (longRange > 0 && longRange !== shortRange) {
          rangeText += `/${longRange} m`;
        }
      }
    }
    
    if (rangeText) {
      content += `<div class="item-property"><span class="property-label">${game.i18n.localize('ANDRAGATHIMA.Range')}:</span> ${rangeText}</div>`;
    }
  }
  
  return content;
}

/**
 * Get the best quick weapon for display based on priority (LEGACY - keeping for reference)
 */
function getBestQuickWeapon(actor, useTargetNumbers) {
  const quickItems = actor.system.equipment?.quickItems || [];
  const shieldSlot = actor.system.equipment?.slots?.shield;
  
  // Create priority list: quick slots 1-8, then shield slot
  const weaponsToCheck = [];
  
  // Check quick items (slots 1-8) in order
  for (let i = 0; i < Math.min(quickItems.length, 8); i++) {
    const quickItem = quickItems[i];
    if (quickItem.id) {
      const item = actor.items.get(quickItem.id);
      if (item && item.type === 'weapon') {
        weaponsToCheck.push({
          item: item,
          position: i + 1,
          showOnToken: item.system.showOnToken || false
        });
      }
    }
  }
  
  // Check shield slot (position 9)
  if (shieldSlot && shieldSlot.id) {
    const item = actor.items.get(shieldSlot.id);
    if (item && item.type === 'weapon') {
      weaponsToCheck.push({
        item: item,
        position: 9,
        showOnToken: item.system.showOnToken || false
      });
    }
  }
  
  if (weaponsToCheck.length === 0) return null;
  
  // Find weapon with priority:
  // 1. First weapon with showOnToken = true (in order 1,2,3...8,9)  
  // 2. If no weapon has showOnToken, then the first weapon in order (1,2,3...8,9)
  let selectedWeapon = weaponsToCheck.find(w => w.showOnToken) || weaponsToCheck[0];
  
  if (!selectedWeapon) return null;
  
  const weapon = selectedWeapon.item;
  const system = weapon.system;
  let content = '';
  
  // Επίθεση
  if (system.attack !== undefined && system.attack.bonus !== undefined) {
    const attack = system.attack.bonus;
    const attackDisplay = useTargetNumbers ? `${attack + 11}+` : `${attack >= 0 ? '+' : ''}${attack}`;
    content += `<div class="item-property"><span class="property-label">${game.i18n.localize('ANDRAGATHIMA.Attack')}:</span> ${attackDisplay}</div>`;
  }
  
  // Ζημιά
  if (system.damage !== undefined) {
    const damageCoeff = system.damage.coefficient || 0;
    const damageBonus = system.damage.bonus || 0;
    let damageText = '';
    
    if (damageCoeff > 0) {
      damageText += `${damageCoeff}`;
    }
    if (damageBonus !== 0) {
      damageText += `${damageBonus >= 0 ? '+' : ''}${damageBonus}`;
    }
    
    if (damageText) {
      content += `<div class="item-property"><span class="property-label">${game.i18n.localize('ANDRAGATHIMA.Damage')}:</span> ${damageText}</div>`;
    }
  }
  
  // Εμβέλεια (αν υπάρχει)
  if (system.range && (system.range.short > 0 || system.range.long > 0 || system.range.text)) {
    let rangeText = '';
    if (system.range.text) {
      rangeText = system.range.text;
    } else {
      const m = game.i18n.localize('ANDRAGATHIMA.MetresShort');
      if (system.range.short > 0) rangeText += `${system.range.short}${m}`;
      if (system.range.long > 0 && system.range.long !== system.range.short) {
        rangeText += `/${system.range.long}${m}`;
      }
    }
    
    if (rangeText) {
      content += `<div class="item-property"><span class="property-label">${game.i18n.localize('ANDRAGATHIMA.Range')}:</span> ${rangeText}</div>`;
    }
  }
  
  return content;
}

/**
 * Handle canvas pointer over events
 */
function handleTokenHover(event) {
  // Debug: console.log("Canvas pointer over event:", event);
  
  // Find if we're hovering over a token
  const point = event.data.global;
  const tokens = canvas.tokens.quadtree.getObjects(new PIXI.Rectangle(point.x - 1, point.y - 1, 2, 2));
  
  if (tokens.length > 0) {
    const token = tokens[0];
    console.log("Hovering over token:", token.actor?.name);
    showTokenTooltip(token, event);
  }
}

/**
 * Handle canvas pointer out events
 */
function handleTokenOut(event) {
  // Small delay to prevent flickering when moving between parts of the same token
  setTimeout(() => {
    if (tokenTooltip && tokenTooltip.style.display === 'block') {
      const point = event.data.global;
      const tokens = canvas.tokens.quadtree.getObjects(new PIXI.Rectangle(point.x - 1, point.y - 1, 2, 2));
      
      if (tokens.length === 0) {
        console.log("No longer hovering over any token");
        hideTokenTooltip();
      }
    }
  }, 50);
}

/**
 * Setup Token class hover override for direct integration
 */
function setupTokenHoverOverride() {
  console.log("Setting up Token hover override...");
  
  // Don't override if already overridden (avoid double overrides)
  if (Token.prototype._onHoverIn._andragathimaOverride) {
    console.log("Token hover already overridden, skipping");
    return;
  }
  
  // Store original methods
  const originalOnHoverIn = Token.prototype._onHoverIn;
  const originalOnHoverOut = Token.prototype._onHoverOut;
  
  // Override _onHoverIn
  Token.prototype._onHoverIn = function(event, options) {
    console.log("Token hover in:", this.actor?.name);
    
    // Call original method first
    let result;
    if (originalOnHoverIn) {
      result = originalOnHoverIn.call(this, event, options);
    }
    
    // Add our tooltip
    try {
      showTokenTooltip(this, event);
    } catch (error) {
      console.error("Error showing tooltip:", error);
    }
    
    return result;
  };
  
  // Mark as overridden
  Token.prototype._onHoverIn._andragathimaOverride = true;
  
  // Override _onHoverOut
  Token.prototype._onHoverOut = function(event, options) {
    console.log("Token hover out:", this.actor?.name);

    // Call original method first
    let result;
    if (originalOnHoverOut) {
      result = originalOnHoverOut.call(this, event, options);
    }

    // Hide our tooltip
    try {
      hideTokenTooltip();
    } catch (error) {
      console.error("Error hiding tooltip:", error);
    }

    return result;
  };
  
  // Mark as overridden
  Token.prototype._onHoverOut._andragathimaOverride = true;
  
  console.log("Token hover override setup complete");
}

/**
 * Handle token hover events (backup method)
 */
function onTokenHover(token, hovered) {
  if (hovered) {
    _hoveredToken = token;
    showTokenTooltip(token, { clientX: 0, clientY: 0 });
    if (_spaceHeld) showRangeCircles(token);
  } else {
    _hoveredToken = null;
    hideTokenTooltip();
    if (_spaceHeld && !token.controlled) _hideRangeCirclesForToken(token);
  }
}

/* -------------------------------------------- */
/*  Preload Handlebars Templates                */
/* -------------------------------------------- */

async function preloadHandlebarsTemplates() {
  const loadTemplatesFunc = globalThis.loadTemplates || foundry?.applications?.handlebars?.loadTemplates;
  return loadTemplatesFunc([
    // Actor sheets
    "systems/andragathima/templates/actor/character-sheet.html",
    "systems/andragathima/templates/actor/npc-sheet.html",
    "systems/andragathima/templates/actor/container-sheet.html",
    "systems/andragathima/templates/actor/recycle-bin.html",
    
    // Item sheets
    "systems/andragathima/templates/item/item-sheet.html",
    "systems/andragathima/templates/item/weapon-sheet.html",
    "systems/andragathima/templates/item/armor-sheet.html",
    "systems/andragathima/templates/item/equipment-sheet.html",
    "systems/andragathima/templates/item/ammunition-sheet.html",
    "systems/andragathima/templates/item/skill-sheet.html",
    "systems/andragathima/templates/item/spell-sheet.html",
    
    // Effect sheets
    "systems/andragathima/templates/effect/effect-sheet.html",
    
    // Partial templates
    "systems/andragathima/templates/actor/parts/actor-abilities.html",
    "systems/andragathima/templates/actor/parts/actor-combat.html",
    "systems/andragathima/templates/actor/parts/actor-skills.html",
    "systems/andragathima/templates/actor/parts/actor-equipment.html",
    "systems/andragathima/templates/actor/parts/actor-spells.html",
    "systems/andragathima/templates/actor/parts/actor-effects.html",
  ]);
}

/* -------------------------------------------- */
/*  System Settings                             */
/* -------------------------------------------- */

// Register system settings
function registerSystemSettings() {
  // Απαίτηση Alt για μετακίνηση με δεξί-κλικ: χωρίς αυτό, κάθε αθέλητο
  // δεξί-κλικ σε άδειο σημείο του καμβά κουνάει τα επιλεγμένα tokens.
  game.settings.register("andragathima", "requireAltForMove", {
    name: "ANDRAGATHIMA.Settings.RequireAltForMove",
    hint: "ANDRAGATHIMA.Settings.RequireAltForMoveHint",
    scope: "world",
    config: true,
    default: true,
    type: Boolean
  });

  // Κλείδωμα φύλλων αντικειμένων: όταν είναι ενεργό, μόνο GM και GM assistant
  // μπορούν να γράψουν σε αντικείμενα και ξόρκια.
  game.settings.register("andragathima", "lockItemSheets", {
    name: "ANDRAGATHIMA.Settings.LockItemSheets",
    hint: "ANDRAGATHIMA.Settings.LockItemSheetsHint",
    scope: "world",
    config: true,
    default: true,
    type: Boolean,
    onChange: () => {
      // Ξαναζωγραφίζουμε τα ανοιχτά φύλλα ώστε να αλλάξει αμέσως η κατάσταση
      for (const app of Object.values(ui.windows)) {
        if (app instanceof ItemSheet) app.render(false);
      }
    }
  });

  // Token tooltip on/off setting
  game.settings.register("andragathima", "showTokenTooltips", {
    name: "ANDRAGATHIMA.Settings.ShowTokenTooltips",
    hint: "ANDRAGATHIMA.Settings.ShowTokenTooltipsHint",
    scope: "world",
    config: true,
    default: true,
    type: Boolean
  });
  
  // Torch duration setting (in minutes)
  game.settings.register("andragathima", "torchDurationMinutes", {
    name: "ANDRAGATHIMA.Settings.TorchDuration",
    hint: "ANDRAGATHIMA.Settings.TorchDurationHint",
    scope: "world",
    config: true,
    default: 60,
    type: Number,
    range: {
      min: 1,
      max: 480,
      step: 1
    }
  });

  // Torch color setting
  game.settings.register("andragathima", "torchColor", {
    name: "ANDRAGATHIMA.Settings.TorchColor",
    hint: "ANDRAGATHIMA.Settings.TorchColorHint",
    scope: "world",
    config: true,
    default: "#ff8400",
    type: String
  });

  // Torch dim light radius setting (bright = dim / 2)
  game.settings.register("andragathima", "torchDimRadius", {
    name: "ANDRAGATHIMA.Settings.TorchDimRadius",
    hint: "ANDRAGATHIMA.Settings.TorchDimRadiusHint",
    scope: "world",
    config: true,
    default: 20,
    type: Number,
    range: {
      min: 2,
      max: 60,
      step: 2
    }
  });

  // Frightened stroke effect setting
  game.settings.register("andragathima", "frightenedStrokeShape", {
    name: "ANDRAGATHIMA.Settings.FrightenedStrokeShape",
    hint: "ANDRAGATHIMA.Settings.FrightenedStrokeShapeHint",
    scope: "world",
    config: true,
    default: "ellipse",
    type: String,
    choices: {
      "ellipse": "ANDRAGATHIMA.Settings.FrightenedStrokeEllipse",
      "rectangle": "ANDRAGATHIMA.Settings.FrightenedStrokeRectangle",
      "off": "ANDRAGATHIMA.Settings.FrightenedStrokeOff"
    }
  });

  game.settings.register("andragathima", "deadStrokeShape", {
    name: "ANDRAGATHIMA.Settings.DeadStrokeShape",
    hint: "ANDRAGATHIMA.Settings.DeadStrokeShapeHint",
    scope: "world",
    config: true,
    default: "ellipse",
    type: String,
    choices: {
      "ellipse": "ANDRAGATHIMA.Settings.DeadStrokeEllipse",
      "rectangle": "ANDRAGATHIMA.Settings.DeadStrokeRectangle",
      "off": "ANDRAGATHIMA.Settings.DeadStrokeOff"
    }
  });
}

// Initialize settings on init hook
Hooks.once("init", () => {
  registerSystemSettings();
  registerItemLockHooks();
});

/* -------------------------------------------- */
/*  Κλείδωμα αντικειμένων                       */
/* -------------------------------------------- */

// Πεδία που οι παίκτες αλλάζουν νόμιμα από το φύλλο χαρακτήρα και όχι από το
// φύλλο αντικειμένου: ποσότητα, εξοπλισμός, χρήσεις, το αν «χρησιμοποιείται»
// (εμφανίζεται στο token), και τα flags που κρατούν τη θέση στα slots.
// Το sort το γράφει το ίδιο το Foundry όταν σέρνεις αντικείμενα.
const PLAYER_WRITABLE_ITEM_FIELDS = [
  "sort",
  "flags",
  "system.quantity",
  "system.equipped",
  "system.charges",
  "system.showOnToken"
];

function _isGMOrAssistant() {
  return game.user.role >= CONST.USER_ROLES.ASSISTANT;
}

function _itemLockActive() {
  if (_isGMOrAssistant()) return false;
  return game.settings.get("andragathima", "lockItemSheets") === true;
}

function registerItemLockHooks() {
  // Αντικείμενα και ξόρκια: οι παίκτες δεν γράφουν τίποτα πέρα από τα πεδία
  // διαχείρισης εξοπλισμού.
  Hooks.on("preUpdateItem", (item, changes) => {
    if (!_itemLockActive()) return true;

    const flat = foundry.utils.flattenObject(changes);
    const blocked = Object.keys(flat).filter(path => {
      // Τα internals του Foundry (_id, _stats κ.λπ.) σφραγίζονται σε κάθε
      // ενημέρωση και δεν είναι πεδία του φύλλου.
      if (path.startsWith("_")) return false;

      // Πεδία που επιτρέπονται ρητά στους παίκτες.
      if (PLAYER_WRITABLE_ITEM_FIELDS.some(f => path === f || path.startsWith(`${f}.`))) return false;

      // Πεδίο που δεν αλλάζει τιμή δεν είναι επεξεργασία. Το Foundry στέλνει
      // μερικά αμετάβλητα σε κάθε ενημέρωση — π.χ. το type — και χωρίς αυτόν
      // τον έλεγχο θα κόβαμε νόμιμες αλλαγές για πεδία που ούτε αγγίζονται.
      if (flat[path] === foundry.utils.getProperty(item, path)) return false;

      return true;
    });
    if (blocked.length === 0) return true;

    // Διαγνωστικό: δείχνει ακριβώς ποιο πεδίο μπλοκάρεται, ώστε να φαίνεται
    // αν κάποιο νόμιμο πεδίο λείπει από τη λίστα.
    console.warn(
      `ANDRAGATHIMA | Item lock blocked "${item.name}" (${item.type})`,
      `>> BLOCKED: ${blocked.join(" , ")}`,
      `>> ALL: ${Object.keys(flat).join(" , ")}`,
      `>> CHANGES: ${JSON.stringify(changes)}`
    );

    ui.notifications.warn(game.i18n.localize("ANDRAGATHIMA.ItemLocked"));
    return false;
  });

  // Τα effects πάνω σε αντικείμενα είναι πάντα GM-only, ανεξάρτητα από το
  // κλείδωμα. Η διαγραφή μένει ελεύθερη: το πλαίσιο είναι ήδη κρυμμένο, και
  // ένα μπλόκο εδώ κινδυνεύει να πιάσει τη διαγραφή effects που συμβαίνει
  // όταν ο παίκτης πετάει ένα αντικείμενο.
  for (const hook of ["preCreateActiveEffect", "preUpdateActiveEffect"]) {
    Hooks.on(hook, (effect) => {
      if (effect.parent?.documentName !== "Item") return true;
      if (_isGMOrAssistant()) return true;

      ui.notifications.warn(game.i18n.localize("ANDRAGATHIMA.ItemEffectsLocked"));
      return false;
    });
  }
}

/* -------------------------------------------- */
/*  Torch Duration Management                   */
/* -------------------------------------------- */

/**
 * Handle world time updates to check torch duration
 */
async function onUpdateWorldTime(currentTime, deltaTime) {
  // Only check if time has actually advanced
  if (deltaTime <= 0) return;
  
  console.log(`World time updated: current=${currentTime}, delta=${deltaTime}`);
  
  // Check all tokens on the current scene for expired torches
  await checkAllTorchDurations();
}

/**
 * Calculate total torch usage time (accumulated + current session if active)
 */
function calculateTorchTotalUsage(token, torchItem, currentTime) {
  if (!torchItem) return 0;
  
  const torchAccumulatedTime = torchItem.flags?.andragathima?.accumulatedTime || 0;
  const torchStartTime = token.document.flags?.andragathima?.torchStartTime;
  const activeTorchId = token.document.flags?.andragathima?.activeTorchId;
  const isTorchLight = token.document.flags?.andragathima?.torchLight;
  
  // If this torch is currently active, add current session time
  if (isTorchLight && torchStartTime && activeTorchId === torchItem.id) {
    const currentSessionTime = currentTime - torchStartTime;
    return torchAccumulatedTime + currentSessionTime;
  }
  
  // Otherwise return just the accumulated time
  return torchAccumulatedTime;
}

/**
 * Check all tokens for expired torches (used by both time update and periodic checks)
 */
async function checkAllTorchDurations() {
  if (!canvas || !canvas.tokens || !game.time) return;
  
  const currentTime = game.time.worldTime;
  
  for (const token of canvas.tokens.placeables) {
    await checkTorchDuration(token, currentTime);
  }
}

/**
 * Check if a token's torch has expired and handle destruction
 */
async function checkTorchDuration(token, currentTime) {
  if (!token.document || !token.actor) return;
  
  const torchStartTime = token.document.flags?.andragathima?.torchStartTime;
  const activeTorchId = token.document.flags?.andragathima?.activeTorchId;
  const isTorchLight = token.document.flags?.andragathima?.torchLight;
  
  // Skip if this token doesn't have an active torch
  if (!isTorchLight || !torchStartTime || !activeTorchId) return;
  
  // Get the active torch item and calculate its total usage
  const torchItem = token.actor.items.get(activeTorchId);
  if (!torchItem) return;
  
  const totalElapsedTime = calculateTorchTotalUsage(token, torchItem, currentTime);
  const torchDurationMinutes = game.settings.get("andragathima", "torchDurationMinutes");
  const TORCH_DURATION = torchDurationMinutes * 60; // Convert minutes to seconds
  const usagePercentage = totalElapsedTime / TORCH_DURATION;
  
  // Check if torch needs dimming (80% usage) but hasn't been dimmed yet
  if (usagePercentage > 0.8 && usagePercentage < 1.0) {
    const currentLight = token.document.light;
    const isDimmed = token.document.flags?.andragathima?.torchDimmed;
    
    // Only dim if it's currently at full brightness (bright: 10) and not already marked as dimmed
    if (currentLight.bright === 10 && !isDimmed) {
      await token.document.update({
        light: {
          ...currentLight,
          bright: 8,
          dim: 8
        },
        flags: {
          andragathima: {
            ...token.document.flags.andragathima,
            torchDimmed: true
          }
        }
      });
      console.log(`Torch dimmed for token ${token.name || token.id} due to ${Math.round(usagePercentage * 100)}% usage`);
    }
  }
  
  if (totalElapsedTime >= TORCH_DURATION) {
    console.log(`Torch expired for token ${token.name || token.id}. Total elapsed: ${totalElapsedTime}s`);
    
    // Remove torch lighting first
    await token.document.update({ 
      light: {
        bright: 0,
        dim: 0
      },
      flags: { 
        andragathima: { 
          torchLight: false,
          torchStartTime: null,
          activeTorchId: null,
          torchDimmed: false
        } 
      }
    });
    
    // Destroy the torch item in a separate try-catch to isolate errors
    try {
      if (torchItem) {
        await destroyTorchItem(token.actor, torchItem);
      }
    } catch (error) {
      console.error("Error in torch destruction (isolated):", error);
      // Continue with the rest of the function even if destruction fails
    }
    
    // Show notification to the token's owner
    const owners = token.actor.ownership ? Object.entries(token.actor.ownership)
      .filter(([userId, level]) => level >= CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER)
      .map(([userId]) => userId) : [];
      
    for (const userId of owners) {
      const user = game.users.get(userId);
      if (user && user.active) {
        ui.notifications.warn(game.i18n.format('ANDRAGATHIMA.TorchBurnedOut',
          { name: token.name || token.actor.name }),
          
          { permanent: false, userId: userId });
      }
    }
  }
}

/**
 * Find a torch item (Δαυλός or Πυρσός) in an actor's inventory
 */
function findTorchItem(actor) {
  for (const item of actor.items) {
    if (item.type === 'weapon' && item.system.showOnToken) {
      const name = item.name.toLowerCase();
      if (name.includes('δαυλός') || name.includes('πυρσός') || 
          name.includes('δαυλος') || name.includes('πυρσος')) {
        return item;
      }
    }
  }
  return null;
}

/**
 * Destroy a torch item from an actor's inventory
 */
async function destroyTorchItem(actor, torchItem) {
  if (!torchItem || !torchItem.id || !actor) {
    console.warn("Invalid parameters passed to destroyTorchItem");
    return;
  }
  
  try {
    // First, find and clear the torch from quick items
    const quickItems = actor.system.equipment?.quickItems || [];
    const updatedQuickItems = quickItems.map(quickItem => {
      // Handle potentially undefined/null quickItems
      if (!quickItem) {
        return { id: "", name: "", img: "", tooltip: "" };
      }
      if (quickItem.id === torchItem.id) {
        // Clear the quick item slot
        return { id: "", name: "", img: "", tooltip: "" };
      }
      return quickItem;
    });
    
    // Prepare all updates in a single operation
    const updateData = {
      "system.equipment.quickItems": updatedQuickItems
    };
    
    // Also check and clear shield slot if needed
    const shieldSlot = actor.system.equipment?.slots?.shield;
    if (shieldSlot && shieldSlot.id === torchItem.id) {
      updateData["system.equipment.slots.shield"] = { id: "", name: "", img: "", tooltip: "" };
    }
    
    // Update all equipment references first
    await actor.update(updateData);
    
    // Now remove the item from the actor
    await torchItem.delete();
    
    console.log(`Successfully destroyed torch item "${torchItem.name}" from ${actor.name}`);
    
    // Token status effects will be updated automatically by the item deletion hook
  } catch (error) {
    console.error("Error destroying torch item:", error);
    console.error("Actor:", actor?.name, "Item:", torchItem?.name, "ItemID:", torchItem?.id);
  }
}