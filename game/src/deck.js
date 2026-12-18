// Emberfall Duel — suits, deck building and the clash rules.
// Four suits, values 1 (Spark) to 10 (Crown). Ember beats Thorn beats Tide
// beats Ember for +3 power; Star is wild, +2 against everything.

export const SUITS = {
  ember: { id: 'ember', name: 'Ember', glyph: '◆', beats: 'thorn' },
  thorn: { id: 'thorn', name: 'Thorn', glyph: '▲', beats: 'tide' },
  tide: { id: 'tide', name: 'Tide', glyph: '●', beats: 'ember' },
  star: { id: 'star', name: 'Star', glyph: '★', beats: null },
};

const TITLES = {
  1: 'Spark', 2: 'Moth', 3: 'Wick', 4: 'Cinder', 5: 'Lantern',
  6: 'Beacon', 7: 'Pyre', 8: 'Comet', 9: 'Warden', 10: 'Crown',
};

/** Deterministic RNG so seeded screenshot scenes and replays match. */
export function makeRng(seed) {
  let s = (seed >>> 0) || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export function cardName(card) {
  return `${TITLES[card.value]} of ${SUITS[card.suit].name}s`;
}

export function cardRule(card) {
  if (card.value === 10) return 'wins: heal 2';
  if (card.value === 1) return 'loses: steal charge';
  if (card.suit === 'star') return 'wild · +2 power';
  return `beats ${SUITS[SUITS[card.suit].beats].name} · +3`;
}

/** A fresh 40-card deck: every suit, values 1..10, shuffled with rng. */
export function buildDeck(rng) {
  const deck = [];
  for (const suit of Object.keys(SUITS)) {
    for (let value = 1; value <= 10; value++) deck.push({ suit, value });
  }
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}

/** Power bonus `card` gets against `foe` from the suit cycle. */
export function suitBonus(card, foe) {
  if (card.suit === 'star') return foe.suit === 'star' ? 0 : 2;
  if (foe.suit === 'star') return 0;
  return SUITS[card.suit].beats === foe.suit ? 3 : 0;
}

/**
 * Resolve one clash. `flare` adds +4 to the player's card.
 * Returns powers, winner ('player' | 'keeper' | 'clash') and damage dealt
 * to the loser (the power difference, at least 1; a clash singes both for 1).
 */
export function resolveClash(playerCard, keeperCard, flare) {
  const playerPower = playerCard.value + suitBonus(playerCard, keeperCard) + (flare ? 4 : 0);
  const keeperPower = keeperCard.value + suitBonus(keeperCard, playerCard);
  if (playerPower === keeperPower) {
    return { playerPower, keeperPower, winner: 'clash', damage: 1 };
  }
  const winner = playerPower > keeperPower ? 'player' : 'keeper';
  return { playerPower, keeperPower, winner, damage: Math.abs(playerPower - keeperPower) };
}

/** The suit the Keeper's hand is strongest in — his readable "intent". */
export function keeperIntent(hand) {
  const tally = {};
  for (const c of hand) tally[c.suit] = (tally[c.suit] || 0) + c.value;
  let best = 'ember';
  for (const suit of Object.keys(tally)) if (tally[suit] > (tally[best] || 0)) best = suit;
  return best;
}

/**
 * Keeper AI: reads the player's card (he answers second, that is his edge)
 * but plays like a proud duellist — he takes the cheapest win, refuses to
 * waste a Crown on a Spark, and sometimes gambles a mid card to save charge
 * plays for later. `rng` keeps him from being perfectly predictable.
 */
export function keeperChoose(hand, playerCard, flare, rng) {
  const scored = hand.map((card, index) => {
    const r = resolveClash(playerCard, card, flare);
    return { card, index, margin: r.keeperPower - r.playerPower };
  });
  const wins = scored.filter((s) => s.margin > 0).sort((a, b) => a.card.value - b.card.value);
  const ties = scored.filter((s) => s.margin === 0).sort((a, b) => a.card.value - b.card.value);
  const losses = scored.filter((s) => s.margin < 0).sort((a, b) => a.card.value - b.card.value);

  // A Spark that loses steals charge: he will not feed it a Crown.
  const cheapWin = wins.find((s) => s.card.value <= 8) || (playerCard.value >= 6 ? wins[0] : null);
  if (cheapWin && rng() > 0.12) return cheapWin.index;
  if (ties.length && rng() > 0.35) return ties[0].index;
  if (wins.length && playerCard.value >= 8) return wins[0].index;
  if (losses.length) {
    // Dump the cheapest loser, but keep a Spark to steal charge back.
    const dump = losses.find((s) => s.card.value > 1) || losses[0];
    return dump.index;
  }
  return (ties[0] || wins[0] || scored[0]).index;
}
