// Emberfall Duel — game flow: deal, play a card, the Keeper answers,
// resolve the clash, spend lantern charge on Flares, first to 0 life falls.
// Keyboard: 1-5 play a card, F flare, M mute, R restart, Enter start/again.
// Screenshot scenes: ?shot=title|play|win|loss&seed=N renders a fixed table.

import { SUITS, buildDeck, cardName, cardRule, keeperChoose, keeperIntent, makeRng, resolveClash } from './deck.js';
import { isMuted, setMuted, sfx } from './audio.js';

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
const seed = Number(params.get('seed')) || (Date.now() % 100000);
const rng = makeRng(seed);

const MAX_HP = 20;
const HAND_SIZE = 5;
const FLARE_COST = 3;

const state = {
  phase: 'title', // title | play | resolving | over
  round: 1,
  deck: [], discard: [],
  playerHand: [], keeperHand: [],
  playerHp: MAX_HP, keeperHp: MAX_HP,
  playerCharge: 1, keeperCharge: 1,
  flareArmed: false,
  clashesWon: 0, clashesLost: 0, biggestHit: 0,
};

function drawCard() {
  if (state.deck.length === 0) {
    state.deck = state.discard;
    state.discard = [];
    for (let i = state.deck.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [state.deck[i], state.deck[j]] = [state.deck[j], state.deck[i]];
    }
  }
  return state.deck.pop();
}

function newGame() {
  state.deck = buildDeck(rng);
  state.discard = [];
  state.playerHand = Array.from({ length: HAND_SIZE }, drawCard);
  state.keeperHand = Array.from({ length: HAND_SIZE }, drawCard);
  state.playerHp = MAX_HP;
  state.keeperHp = MAX_HP;
  state.playerCharge = 1;
  state.keeperCharge = 1;
  state.round = 1;
  state.flareArmed = false;
  state.clashesWon = 0;
  state.clashesLost = 0;
  state.biggestHit = 0;
  state.phase = 'play';
  $('overlay').classList.add('gone');
  clearSlots();
  setMessage('Choose a card to strike.');
  render();
  sfx.deal();
}

/* ---------------- rendering ---------------- */

function cardElement(card, opts = {}) {
  const el = document.createElement(opts.clickable ? 'button' : 'div');
  el.className = `card ${card.suit}${card.value === 10 ? ' crown' : ''}${opts.cls ? ' ' + opts.cls : ''}`;
  const suit = SUITS[card.suit];
  el.innerHTML =
    `<span class="corner tl"><span class="v">${card.value}</span><span class="s">${suit.glyph}</span></span>` +
    `<span class="big-suit">${suit.glyph}</span>` +
    `<span class="card-name">${cardName(card).toUpperCase()}</span>` +
    `<span class="card-rule">${cardRule(card)}</span>` +
    `<span class="corner br"><span class="v">${card.value}</span><span class="s">${suit.glyph}</span></span>` +
    (opts.key ? `<span class="key">${opts.key}</span>` : '') +
    (opts.power !== undefined ? `<span class="power-tag">power ${opts.power}</span>` : '');
  el.title = cardName(card);
  return el;
}

function renderCharges(el, charge) {
  el.innerHTML = '';
  for (let i = 0; i < 5; i++) {
    const pip = document.createElement('span');
    pip.className = 'pip' + (i < charge ? ' on' : '');
    el.appendChild(pip);
  }
}

function fanTransform(index, count, flip) {
  const mid = (count - 1) / 2;
  const rot = (index - mid) * 5 * (flip ? -1 : 1);
  const lift = Math.abs(index - mid) * 9;
  return `rotate(${rot}deg) translateY(${flip ? -lift : lift}px)`;
}

function render() {
  $('keeperHpFill').style.width = `${Math.max(0, state.keeperHp) / MAX_HP * 100}%`;
  $('playerHpFill').style.width = `${Math.max(0, state.playerHp) / MAX_HP * 100}%`;
  $('keeperHpText').textContent = `${Math.max(0, state.keeperHp)} / ${MAX_HP} LIFE`;
  $('playerHpText').textContent = `${Math.max(0, state.playerHp)} / ${MAX_HP} LIFE`;
  renderCharges($('keeperCharges'), state.keeperCharge);
  renderCharges($('playerCharges'), state.playerCharge);
  $('roundLabel').textContent = `ROUND ${state.round}`;
  $('deckCount').textContent = `${state.deck.length} in deck`;
  $('discardCount').textContent = `${state.discard.length} spent`;

  const intent = SUITS[keeperIntent(state.keeperHand)];
  $('keeperIntent').innerHTML =
    `the Keeper is guarding <span class="suit-${intent.id}">${intent.glyph} ${intent.name}</span> — his hand runs strong there.`;

  const opp = $('keeperHand');
  opp.innerHTML = '';
  state.keeperHand.forEach((card, i) => {
    const el = cardElement(card);
    el.style.transform = fanTransform(i, state.keeperHand.length, true);
    opp.appendChild(el);
  });

  const you = $('playerHand');
  you.innerHTML = '';
  state.playerHand.forEach((card, i) => {
    const el = cardElement(card, { clickable: true, key: i + 1 });
    el.style.transform = fanTransform(i, state.playerHand.length, false);
    el.addEventListener('click', () => playCard(i));
    you.appendChild(el);
  });

  const flare = $('flareBtn');
  flare.disabled = state.phase !== 'play' || (state.playerCharge < FLARE_COST && !state.flareArmed);
  flare.classList.toggle('armed', state.flareArmed);
  flare.innerHTML = state.flareArmed
    ? '🔥 FLARE ARMED<small>next card +4 power · F to cancel</small>'
    : `🔥 FLARE<small>spend ${FLARE_COST} charge · +4 power</small>`;
}

function setMessage(text) { $('message').textContent = text; }

let toastTimer = null;
function toast(text) {
  const el = $('toast');
  el.textContent = text;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 1900);
}

function clearSlots() {
  $('playerSlot').innerHTML = '<span class="slot-label">YOU PLAY</span>';
  $('keeperSlot').innerHTML = '<span class="slot-label">KEEPER PLAYS</span>';
}

function floatDamage(slotId, text, heal = false) {
  const slot = $(slotId);
  const el = document.createElement('div');
  el.className = 'dmg-float' + (heal ? ' heal' : '');
  el.textContent = text;
  el.style.left = '38%';
  el.style.top = '34%';
  slot.appendChild(el);
  setTimeout(() => el.remove(), 1300);
}

/* ---------------- turn flow ---------------- */

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function playCard(index) {
  if (state.phase !== 'play' || !state.playerHand[index]) return;
  state.phase = 'resolving';
  const flare = state.flareArmed;
  if (flare) { state.playerCharge -= FLARE_COST; state.flareArmed = false; sfx.flare(); }
  const playerCard = state.playerHand.splice(index, 1)[0];
  clearSlots();
  $('playerSlot').appendChild(cardElement(playerCard, { cls: 'in-slot fly-in' }));
  setMessage(flare ? 'Your Flare-lit card lands!' : 'You strike — the Keeper answers…');
  sfx.play(playerCard.value);
  render();
  await wait(720);

  const keeperIndex = keeperChoose(state.keeperHand, playerCard, flare, rng);
  const keeperCard = state.keeperHand.splice(keeperIndex, 1)[0];
  $('keeperSlot').appendChild(cardElement(keeperCard, { cls: 'in-slot flip-in' }));
  sfx.answer(keeperCard.value);
  render();
  await wait(780);

  const result = resolveClash(playerCard, keeperCard, flare);
  $('versus').classList.remove('clash');
  void $('versus').offsetWidth;
  $('versus').classList.add('clash');
  sfx.clash();

  const pEl = $('playerSlot').querySelector('.card');
  const kEl = $('keeperSlot').querySelector('.card');
  pEl.insertAdjacentHTML('beforeend', `<span class="power-tag">power ${result.playerPower}</span>`);
  kEl.insertAdjacentHTML('beforeend', `<span class="power-tag">power ${result.keeperPower}</span>`);

  applyResult(playerCard, keeperCard, result);
  render();
  await wait(1500);

  state.discard.push(playerCard, keeperCard);
  if (state.keeperHp <= 0 || state.playerHp <= 0) return endGame();
  state.playerHand.push(drawCard());
  state.keeperHand.push(drawCard());
  state.round++;
  state.phase = 'play';
  clearSlots();
  setMessage('Choose a card to strike.');
  render();
  sfx.deal();
}

function applyResult(playerCard, keeperCard, result) {
  const pEl = $('playerSlot').querySelector('.card');
  const kEl = $('keeperSlot').querySelector('.card');
  if (result.winner === 'clash') {
    pEl.classList.add('loser'); kEl.classList.add('loser');
    state.playerHp -= 1; state.keeperHp -= 1;
    floatDamage('playerSlot', '−1'); floatDamage('keeperSlot', '−1');
    setMessage(`Dead even at ${result.playerPower} — sparks singe you both!`);
    return;
  }
  const playerWon = result.winner === 'player';
  const winCard = playerWon ? playerCard : keeperCard;
  const loseCard = playerWon ? keeperCard : playerCard;
  (playerWon ? pEl : kEl).classList.add('winner');
  (playerWon ? kEl : pEl).classList.add('loser');
  if (playerWon) {
    state.keeperHp -= result.damage;
    state.playerCharge = Math.min(5, state.playerCharge + 1);
    state.clashesWon++;
    state.biggestHit = Math.max(state.biggestHit, result.damage);
    floatDamage('keeperSlot', `−${result.damage}`);
    $('keeperHud').classList.add('shake');
    setTimeout(() => $('keeperHud').classList.remove('shake'), 500);
    setMessage(`${cardName(playerCard)} breaks through — ${result.damage} damage!`);
    sfx.win();
  } else {
    state.playerHp -= result.damage;
    state.keeperCharge = Math.min(5, state.keeperCharge + 1);
    state.clashesLost++;
    floatDamage('playerSlot', `−${result.damage}`);
    $('playerHud').classList.add('shake');
    setTimeout(() => $('playerHud').classList.remove('shake'), 500);
    setMessage(`The Keeper's ${cardName(keeperCard)} answers — ${result.damage} damage to you.`);
    sfx.lose();
  }
  if (winCard.value === 10) {
    if (playerWon) { state.playerHp = Math.min(MAX_HP, state.playerHp + 2); floatDamage('playerSlot', '+2', true); }
    else { state.keeperHp = Math.min(MAX_HP, state.keeperHp + 2); floatDamage('keeperSlot', '+2', true); }
    toast('👑 The Crown mends its bearer (+2 life)');
    sfx.heal();
  }
  if (loseCard.value === 1) {
    if (playerWon && state.keeperCharge > 0) {
      state.keeperCharge--; state.playerCharge = Math.min(5, state.playerCharge + 1);
      toast('✦ Your Spark was snuffed — no wait, his was. Charge stolen!');
    } else if (!playerWon && state.playerCharge > 0) {
      state.playerCharge--; state.keeperCharge = Math.min(5, state.keeperCharge + 1);
      toast('✦ Your Spark is snuffed — the Keeper steals your charge!');
    }
    sfx.steal();
  }
}

function endGame() {
  state.phase = 'over';
  const won = state.keeperHp <= 0;
  $('overlay').classList.remove('gone');
  $('titlePanel').classList.add('hidden');
  $('endPanel').classList.remove('hidden');
  $('endCrest').textContent = won ? '★' : '◆';
  $('endTitle').innerHTML = won ? 'VICTORY' : 'THE LANTERN<br><span>DIMS</span>';
  $('endLine').textContent = won
    ? 'The Keeper bows. The lantern burns for you tonight.'
    : 'The Keeper keeps his court — this time. Shuffle and strike again.';
  $('endStats').innerHTML =
    `<div class="stat"><b>${state.round}</b><span>ROUNDS</span></div>` +
    `<div class="stat"><b>${state.clashesWon}</b><span>CLASHES WON</span></div>` +
    `<div class="stat"><b>${state.biggestHit}</b><span>BIGGEST HIT</span></div>` +
    `<div class="stat"><b>${Math.max(0, state.playerHp)}</b><span>LIFE LEFT</span></div>`;
  setMessage(won ? 'Victory — the court is yours.' : 'Defeat — the lantern dims.');
  render();
  if (won) sfx.fanfare(); else sfx.toll();
}

/* ---------------- input ---------------- */

function toggleFlare() {
  if (state.phase !== 'play') return;
  if (state.flareArmed) { state.flareArmed = false; toast('Flare banked again.'); }
  else if (state.playerCharge >= FLARE_COST) { state.flareArmed = true; toast('🔥 Flare armed — your next card burns +4 hotter.'); sfx.flare(); }
  else { toast(`You need ${FLARE_COST} charge to Flare — win clashes to earn it.`); return; }
  render();
}

$('flareBtn').addEventListener('click', toggleFlare);
$('muteBtn').addEventListener('click', () => {
  const now = setMuted(!isMuted());
  $('muteBtn').textContent = now ? '♪ sound off' : '♪ sound on';
});
$('startBtn').addEventListener('click', newGame);
$('againBtn').addEventListener('click', newGame);

window.addEventListener('keydown', (e) => {
  const key = e.key.toLowerCase();
  if (key >= '1' && key <= '5') playCard(Number(key) - 1);
  else if (key === 'f') toggleFlare();
  else if (key === 'm') $('muteBtn').click();
  else if (key === 'r') newGame();
  else if (key === 'enter' && state.phase !== 'play' && state.phase !== 'resolving') newGame();
});

/* ---------------- ambience & screenshot scenes ---------------- */

function spawnEmbers() {
  const box = $('embers');
  for (let i = 0; i < 26; i++) {
    const dot = document.createElement('span');
    dot.className = 'ember-dot';
    const size = 4 + rng() * 9;
    dot.style.width = dot.style.height = `${size}px`;
    dot.style.left = `${rng() * 100}%`;
    dot.style.animationDuration = `${7 + rng() * 9}s`;
    dot.style.animationDelay = `${-rng() * 14}s`;
    box.appendChild(dot);
  }
}

/** Fixed, readable table states for the entry screenshots (?shot=...). */
function shotScene(name) {
  state.deck = buildDeck(rng);
  state.discard = state.deck.splice(0, 9);
  state.playerHand = [
    { suit: 'ember', value: 9 }, { suit: 'tide', value: 7 }, { suit: 'star', value: 6 },
    { suit: 'thorn', value: 10 }, { suit: 'ember', value: 1 },
  ];
  state.keeperHand = [
    { suit: 'thorn', value: 8 }, { suit: 'ember', value: 5 }, { suit: 'tide', value: 9 },
    { suit: 'star', value: 3 }, { suit: 'thorn', value: 4 },
  ];
  state.round = 7;
  state.playerCharge = 4;
  state.keeperCharge = 2;
  state.clashesWon = 5;
  state.biggestHit = 8;

  if (name === 'title') {
    state.phase = 'title';
    state.playerHp = 20; state.keeperHp = 20;
    setMessage('The lantern court awaits.');
    render();
    return;
  }
  $('overlay').classList.add('gone');
  if (name === 'play') {
    state.phase = 'play';
    state.playerHp = 14; state.keeperHp = 11;
    state.flareArmed = true;
    const mine = { suit: 'ember', value: 8 };
    const his = { suit: 'thorn', value: 9 };
    $('playerSlot').appendChild(cardElement(mine, { cls: 'in-slot winner', power: 15 }));
    $('keeperSlot').appendChild(cardElement(his, { cls: 'in-slot loser', power: 9 }));
    setMessage('Ember beats Thorn — 6 damage!');
    toast('🔥 Flare armed — your next card burns +4 hotter.');
  } else if (name === 'win' || name === 'loss') {
    state.playerHp = name === 'win' ? 9 : 0;
    state.keeperHp = name === 'win' ? 0 : 6;
    render();
    endGame();
    return;
  }
  render();
}

spawnEmbers();
const shot = params.get('shot');
if (shot) shotScene(shot);
else {
  state.deck = buildDeck(rng);
  state.playerHand = Array.from({ length: HAND_SIZE }, drawCard);
  state.keeperHand = Array.from({ length: HAND_SIZE }, drawCard);
  render();
}
