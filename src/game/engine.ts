import {
  ALL_STAMPS,
  ARCHETYPE_CATALOG,
  DRAFTABLE_ARCHETYPES,
  STAMP_CATALOG,
  pickWhisper,
} from './catalog';
import { evaluateHand } from './evaluator';
import {
  createStatefulRng,
  generateSeedCode,
  normalizeSeedCode,
  seedToUint32,
  type RngFn,
} from './rng';
import type {
  BenchCardOffer,
  BenchStampOffer,
  BenchState,
  CardArchetype,
  CardInstance,
  CardStamp,
  GameEvent,
  HouseCurseId,
  RunState,
  StandardRank,
  Suit,
} from './types';

export type { RngFn };

function resolveRng(
  state: RunState,
  explicitRng?: RngFn
): { rng: RngFn; getNextState: () => number } {
  if (explicitRng) {
    return { rng: explicitRng, getNextState: () => state.rngState };
  }
  const stateful = createStatefulRng(state.rngState);
  return { rng: stateful.next, getNextState: stateful.getState };
}

const STANDARD_RANKS: StandardRank[] = [
  'A',
  '2',
  '3',
  '4',
  '5',
  '6',
  '7',
  '8',
  '9',
  '10',
  'J',
  'Q',
  'K',
];

const SUITS: Suit[] = ['SPADES', 'HEARTS', 'DIAMONDS', 'CLUBS'];

export const HANDS_PER_CYCLE = 4;
export const MAX_SLEEVE_SIZE = 3;
export const MIN_SHOE_SIZE = 10;
export const STARTING_CHIPS = 200;
export const STARTING_VITALS = 3;

export function calculateDebtQuota(cycle: number): number {
  const raw = (300 + (cycle - 1) * 240) * Math.pow(1.28, cycle - 1);
  return Math.round(raw / 10) * 10;
}

export function calculateMinAnte(cycle: number, curse: HouseCurseId): number {
  const base = Math.max(25, Math.round((25 + (cycle - 1) * 20) / 5) * 5);
  if (curse === 'DOUBLE_ANTE') return base * 2;
  if (curse === 'TITHE_POT') return base + 15;
  return base;
}

const RANDOM_CURSE_POOL: HouseCurseId[] = [
  'HITS_SOFT_17',
  'DEALER_WINS_TIES',
  'DOUBLE_ANTE',
  'SHADOW_SHOE',
  'SHORT_SHOE',
  'TITHE_POT',
];

export function pickCycleCurse(
  cycle: number,
  rng: RngFn = Math.random,
  previousCurse: HouseCurseId = 'NONE'
): HouseCurseId {
  if (cycle <= 1) return 'NONE';
  const eligible = RANDOM_CURSE_POOL.filter((c) => c !== previousCurse);
  return eligible[Math.floor(rng() * eligible.length)] ?? RANDOM_CURSE_POOL[0];
}

export function shuffleCards<T>(items: T[], rng: RngFn = Math.random): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function createCustomCard(
  id: string,
  archetype: Exclude<CardArchetype, 'STANDARD'>,
  suit: Suit,
  stamps: CardStamp[] = []
): CardInstance {
  const rankMap: Record<Exclude<CardArchetype, 'STANDARD'>, CardInstance['rank']> = {
    PARASITE: '-2',
    HOLLOW_ZERO: '0',
    CHAIN_FOUR: '4',
    TWIN_SPLIT: '3/8',
    LEAD_WEIGHT: '12',
    MIRROR: '=',
    GILDED_SEVEN: '7',
    BLOOD_ACE: 'A',
    LOAN_SHARK: '5',
    XRAY_JACK: 'J',
    SHORT_FUSE: '4',
  };

  return {
    id,
    archetype,
    rank: rankMap[archetype],
    suit,
    stamps: [...stamps],
  };
}

export function createStarterShoe(
  startId = 1,
  rng: RngFn = Math.random
): { cards: CardInstance[]; nextId: number } {
  let seq = startId;
  const cards: CardInstance[] = [];

  // Pick 2 random suits for this run's 26-card base deck so suit mix & artwork vary every run
  const starterSuits = shuffleCards(SUITS, rng).slice(0, 2);

  for (const suit of starterSuits) {
    for (const rank of STANDARD_RANKS) {
      cards.push({
        id: `c_${seq++}`,
        archetype: 'STANDARD',
        rank,
        suit,
        stamps: [],
      });
    }
  }

  // Randomly mutate 3 slots into distinct random anomaly cards + append 1 wild bonus anomaly card
  const anomalyCount = rng() < 0.45 ? 4 : 3;
  const chosenAnomalies = shuffleCards(DRAFTABLE_ARCHETYPES, rng).slice(0, anomalyCount);
  const slotIndices = shuffleCards(
    cards.map((_, i) => i),
    rng
  );

  for (let i = 0; i < chosenAnomalies.length; i++) {
    const archetype = chosenAnomalies[i];
    const suit = SUITS[Math.floor(rng() * SUITS.length)];
    const stamps: CardStamp[] =
      rng() < 0.25 ? [ALL_STAMPS[Math.floor(rng() * ALL_STAMPS.length)]] : [];

    if (i < chosenAnomalies.length - 1) {
      const targetIdx = slotIndices[i];
      cards[targetIdx] = createCustomCard(cards[targetIdx].id, archetype, suit, stamps);
    } else {
      cards.push(createCustomCard(`c_${seq++}`, archetype, suit, stamps));
    }
  }

  // Randomly imprint 2–3 standard cards in the shoe with random Cursed Stamps
  const stampedStandardCount = rng() < 0.45 ? 3 : 2;
  const untouchedIndices = slotIndices.slice(chosenAnomalies.length);
  for (let i = 0; i < stampedStandardCount && i < untouchedIndices.length; i++) {
    const idx = untouchedIndices[i];
    const stamp = ALL_STAMPS[Math.floor(rng() * ALL_STAMPS.length)];
    cards[idx] = {
      ...cards[idx],
      stamps: [stamp],
    };
  }

  return { cards, nextId: seq };
}

export function createStarterSleeve(
  startId: number,
  rng: RngFn = Math.random
): { cards: CardInstance[]; nextId: number } {
  let seq = startId;
  const picks = shuffleCards(DRAFTABLE_ARCHETYPES, rng);
  const cards: CardInstance[] = [];

  // Slot 1 & 2: Two distinct random anomaly cards with random suits (and occasional bonus stamp)
  for (let i = 0; i < 2; i++) {
    const archetype = picks[i];
    const suit = SUITS[Math.floor(rng() * SUITS.length)];
    const bonusStamp =
      i === 1 && rng() < 0.4 ? [ALL_STAMPS[Math.floor(rng() * ALL_STAMPS.length)]] : [];
    cards.push(createCustomCard(`c_${seq++}`, archetype, suit, bonusStamp));
  }

  // Slot 3: Either a 3rd distinct anomaly card OR a randomized stamped standard card
  if (rng() < 0.5) {
    const archetype = picks[2];
    const suit = SUITS[Math.floor(rng() * SUITS.length)];
    cards.push(createCustomCard(`c_${seq++}`, archetype, suit));
  } else {
    const rank = STANDARD_RANKS[Math.floor(rng() * STANDARD_RANKS.length)];
    const suit = SUITS[Math.floor(rng() * SUITS.length)];
    const stampCount = rng() < 0.25 ? 2 : 1;
    const stamps = shuffleCards(ALL_STAMPS, rng).slice(0, stampCount);
    cards.push({
      id: `c_${seq++}`,
      archetype: 'STANDARD',
      rank,
      suit,
      stamps,
    });
  }

  return { cards: shuffleCards(cards, rng), nextId: seq };
}

export function createTitleState(rng?: RngFn, seedInput?: string): RunState {
  const run = createNewRun(rng, seedInput);
  return {
    ...run,
    phase: 'TITLE',
    events: [],
  };
}

export function createIntroWaiverRun(rng?: RngFn, seedInput?: string): RunState {
  const run = createNewRun(rng, seedInput);
  return {
    ...run,
    phase: 'INTRO_WAIVER',
    dealerMood: 'IDLE',
    dealerWhisper: 'Sign the release. The house does not refund breath.',
    events: [],
  };
}

export function signWaiver(state: RunState): RunState {
  if (state.phase !== 'INTRO_WAIVER') return state;
  const { rng, getNextState } = resolveRng(state);
  return {
    ...state,
    phase: 'BETTING',
    rngState: getNextState(),
    dealerMood: 'IDLE',
    dealerWhisper: pickWhisper('IDLE', Math.floor(rng() * 100)),
    events: [{ type: 'WAIVER_SIGNED' }],
  };
}

export function createNewRun(explicitRng?: RngFn, seedInput?: string): RunState {
  const runSeed = seedInput ? normalizeSeedCode(seedInput) : generateSeedCode();
  const stateful = createStatefulRng(seedToUint32(runSeed));
  const rng = explicitRng ?? stateful.next;

  const shoeInit = createStarterShoe(1, rng);
  const sleeveInit = createStarterSleeve(shoeInit.nextId, rng);
  const cycle = 1;
  const activeCurse = pickCycleCurse(cycle, rng, 'NONE');
  const debtQuota = calculateDebtQuota(cycle);
  const minAnte = calculateMinAnte(cycle, activeCurse);
  const drawPile = shuffleCards(shoeInit.cards, rng);

  return {
    phase: 'BETTING',
    runSeed,
    rngState: stateful.getState(),
    cycle,
    handInCycle: 1,
    handsPerCycle: HANDS_PER_CYCLE,
    chips: STARTING_CHIPS,
    debtQuota,
    minAnte,
    vitals: STARTING_VITALS,
    maxVitals: STARTING_VITALS,
    currentWager: Math.min(50, STARTING_CHIPS),
    activeCurse,
    masterShoe: shoeInit.cards,
    drawPile,
    discardPile: [],
    sleeveCards: sleeveInit.cards,
    maxSleeveSize: MAX_SLEEVE_SIZE,
    playerHand: [],
    dealerHand: [],
    dealerHoleRevealed: false,
    bustSaveWindow: false,
    lastBurnedCard: null,
    dealerMood: 'IDLE',
    dealerWhisper: pickWhisper('IDLE', Math.floor(rng() * 100)),
    lastResolution: null,
    bench: null,
    stats: {
      handsPlayed: 0,
      handsWon: 0,
      blackjacks: 0,
      peakChips: STARTING_CHIPS,
      biggestPayout: 0,
      highestMultiplier: 1,
      sleeveSlips: 0,
      cardsRigged: 0,
      cardsBurned: 0,
    },
    events: [],
    nextIdSeq: sleeveInit.nextId,
  };
}

export function setWager(state: RunState, desired: number): RunState {
  if (state.phase !== 'BETTING') return state;
  const min = Math.min(state.minAnte, state.chips);
  const clamped = Math.max(min, Math.min(state.chips, Math.round(desired / 5) * 5));
  const isAllIn = clamped === state.chips && state.chips > 0;
  return {
    ...state,
    currentWager: clamped,
    dealerMood: isAllIn ? 'INTRIGUED' : 'IDLE',
    dealerWhisper: isAllIn
      ? pickWhisper('INTRIGUED', state.stats.handsPlayed + state.cycle)
      : state.dealerWhisper,
    events: [{ type: isAllIn ? 'ALL_IN' : 'CHIP_BET' }],
  };
}

function drawFromShoe(
  drawPile: CardInstance[],
  discardPile: CardInstance[],
  rng: RngFn
): { card: CardInstance | null; nextDraw: CardInstance[]; nextDiscard: CardInstance[] } {
  let pool = [...drawPile];
  let disc = [...discardPile];

  if (pool.length === 0 && disc.length > 0) {
    pool = shuffleCards(disc, rng);
    disc = [];
  }

  if (pool.length === 0) {
    return { card: null, nextDraw: pool, nextDiscard: disc };
  }

  const [card, ...rest] = pool;
  return { card, nextDraw: rest, nextDiscard: disc };
}

function applyCardEntryEffects(
  card: CardInstance,
  recipient: 'PLAYER' | 'DEALER',
  chips: number,
  drawPile: CardInstance[],
  discardPile: CardInstance[],
  events: GameEvent[],
  rng: RngFn
): {
  chips: number;
  drawPile: CardInstance[];
  discardPile: CardInstance[];
  burnedCard: CardInstance | null;
} {
  let nextChips = chips;
  let nextDraw = drawPile;
  let nextDiscard = discardPile;
  let burnedCard: CardInstance | null = null;

  if (card.archetype === 'LOAN_SHARK') {
    if (recipient === 'PLAYER') {
      nextChips += 100;
      events.push({ type: 'CHIP_SIPHON', detail: 'Loan Shark +$100' });
    } else {
      nextChips = Math.max(0, nextChips - 60);
      events.push({ type: 'CHIP_SIPHON', detail: 'Dealer Loan Shark -$60' });
    }
  }

  if (card.archetype === 'SHORT_FUSE') {
    const burned = drawFromShoe(nextDraw, nextDiscard, rng);
    nextDraw = burned.nextDraw;
    nextDiscard = burned.nextDiscard;
    if (burned.card) {
      burnedCard = burned.card;
      nextDiscard = [...nextDiscard, burned.card];
      events.push({
        type: 'SHORT_FUSE_BURN',
        detail: `Burned ${burned.card.rank} from shoe`,
      });
    }
  }

  return { chips: nextChips, drawPile: nextDraw, discardPile: nextDiscard, burnedCard };
}

function canSleeveSaveBust(state: RunState, currentPlayerHand: CardInstance[]): boolean {
  const evalNow = evaluateHand(currentPlayerHand, { isPlayer: true });
  if (!evalNow.isBust) return false;

  const negatives = state.sleeveCards.filter((c) => c.archetype === 'PARASITE');
  if (negatives.length === 0) return false;

  const simulated = evaluateHand(
    [...currentPlayerHand, ...negatives.map((c) => ({ ...c, fromSleeve: true }))],
    { isPlayer: true }
  );
  return !simulated.isBust;
}

export function dealHand(state: RunState, explicitRng?: RngFn): RunState {
  if (state.phase !== 'BETTING') return state;
  const wager = Math.max(
    Math.min(state.minAnte, state.chips),
    Math.min(state.currentWager, state.chips)
  );
  if (wager <= 0) return state;

  const { rng, getNextState } = resolveRng(state, explicitRng);
  let chips = state.chips - wager;
  let drawPile = [...state.drawPile];
  let discardPile = [...state.discardPile];
  const events: GameEvent[] = [{ type: 'CARD_DEALT' }];
  let lastBurnedCard: CardInstance | null = null;

  const playerHand: CardInstance[] = [];
  const dealerHand: CardInstance[] = [];

  const sequence: ('PLAYER' | 'DEALER')[] = ['PLAYER', 'DEALER', 'PLAYER', 'DEALER'];
  for (const target of sequence) {
    const res = drawFromShoe(drawPile, discardPile, rng);
    drawPile = res.nextDraw;
    discardPile = res.nextDiscard;
    if (!res.card) continue;

    if (target === 'PLAYER') {
      playerHand.push(res.card);
      const eff = applyCardEntryEffects(res.card, 'PLAYER', chips, drawPile, discardPile, events, rng);
      chips = eff.chips;
      drawPile = eff.drawPile;
      discardPile = eff.discardPile;
      if (eff.burnedCard) lastBurnedCard = eff.burnedCard;
    } else {
      dealerHand.push(res.card);
      if (dealerHand.length === 1) {
        const eff = applyCardEntryEffects(res.card, 'DEALER', chips, drawPile, discardPile, events, rng);
        chips = eff.chips;
        drawPile = eff.drawPile;
        discardPile = eff.discardPile;
        if (eff.burnedCard) lastBurnedCard = eff.burnedCard;
      }
    }
  }

  const pEval = evaluateHand(playerHand, { isPlayer: true });
  const isAllIn = chips === 0;
  const nextStats = {
    ...state.stats,
    handsPlayed: state.stats.handsPlayed + 1,
    peakChips: Math.max(state.stats.peakChips, chips),
  };

  const nextState: RunState = {
    ...state,
    phase: 'PLAYER_TURN',
    rngState: getNextState(),
    chips,
    currentWager: wager,
    drawPile,
    discardPile,
    playerHand,
    dealerHand,
    dealerHoleRevealed: false,
    bustSaveWindow: false,
    lastBurnedCard,
    lastResolution: null,
    dealerMood: isAllIn ? 'INTRIGUED' : 'IDLE',
    dealerWhisper: isAllIn
      ? pickWhisper('INTRIGUED', nextStats.handsPlayed)
      : 'Click the shoe to hit, ring the bell to stand, or glance down at your sleeve.',
    stats: nextStats,
    events,
  };

  if (pEval.isBust) {
    if (canSleeveSaveBust(nextState, playerHand)) {
      return {
        ...nextState,
        bustSaveWindow: true,
        dealerMood: 'MOCKING',
        dealerWhisper: 'Over 21 already... check your sleeve.',
      };
    }
    return resolveHand(nextState);
  }

  if (pEval.isNaturalBlackjack) {
    return {
      ...nextState,
      phase: 'DEALER_TURN',
      dealerMood: 'RATTLED',
      dealerWhisper: 'Natural twenty-one. Let us see my hole card.',
      events: [...events, { type: 'BLACKJACK' }],
    };
  }

  return nextState;
}

export function playerHit(state: RunState, explicitRng?: RngFn): RunState {
  if (state.phase !== 'PLAYER_TURN' || state.bustSaveWindow) return state;

  const { rng, getNextState } = resolveRng(state, explicitRng);
  const events: GameEvent[] = [{ type: 'CARD_DEALT' }];
  const res = drawFromShoe(state.drawPile, state.discardPile, rng);
  if (!res.card) return state;

  let drawPile = res.nextDraw;
  let discardPile = res.nextDiscard;
  const playerHand = [...state.playerHand, res.card];

  const eff = applyCardEntryEffects(res.card, 'PLAYER', state.chips, drawPile, discardPile, events, rng);
  const chips = eff.chips;
  drawPile = eff.drawPile;
  discardPile = eff.discardPile;

  const pEval = evaluateHand(playerHand, { isPlayer: true });
  const updated: RunState = {
    ...state,
    rngState: getNextState(),
    chips,
    drawPile,
    discardPile,
    playerHand,
    lastBurnedCard: eff.burnedCard ?? state.lastBurnedCard,
    stats: {
      ...state.stats,
      peakChips: Math.max(state.stats.peakChips, chips),
    },
    events,
  };

  if (pEval.isBust) {
    if (canSleeveSaveBust(updated, playerHand)) {
      return {
        ...updated,
        bustSaveWindow: true,
        dealerMood: 'MOCKING',
        dealerWhisper: `Bust at ${pEval.total}. Glance down to slip a Parasite—or fold.`,
        events: [...events, { type: 'PLAYER_BUST' }],
      };
    }
    return resolveHand(updated);
  }

  return {
    ...updated,
    dealerWhisper: pEval.phantomTriggered
      ? 'Phantom ink swallowed that bust.'
      : pEval.total === 21
        ? 'Twenty-one. Ring the bell—or chain another card from your sleeve.'
        : state.dealerWhisper,
  };
}

export function acceptBust(state: RunState): RunState {
  if (state.phase !== 'PLAYER_TURN' || !state.bustSaveWindow) return state;
  return resolveHand({
    ...state,
    bustSaveWindow: false,
  });
}

export function playerDouble(state: RunState, explicitRng?: RngFn): RunState {
  if (state.phase !== 'PLAYER_TURN' || state.bustSaveWindow) return state;
  if (state.chips < state.currentWager) return state;

  const doubledState: RunState = {
    ...state,
    chips: state.chips - state.currentWager,
    currentWager: state.currentWager * 2,
    dealerMood: 'INTRIGUED',
    dealerWhisper: 'Double down. One draw decides it.',
  };

  const afterHit = playerHit(doubledState, explicitRng);
  if (afterHit.phase !== 'PLAYER_TURN' || afterHit.bustSaveWindow) {
    return afterHit;
  }

  return {
    ...afterHit,
    phase: 'DEALER_TURN',
    events: [...afterHit.events, { type: 'ALL_IN' }],
  };
}

export function playerStand(state: RunState): RunState {
  if (state.phase !== 'PLAYER_TURN' || state.bustSaveWindow) return state;
  return {
    ...state,
    phase: 'DEALER_TURN',
    dealerWhisper: 'Bell rung. My turn.',
    events: [{ type: 'BELL_RING' }],
  };
}

/**
 * Slips a card from the Hidden Sleeve directly onto the felt.
 * The card is PERMANENTLY CONSUMED (removed) from `sleeveCards`!
 */
export function slipSleeveCard(state: RunState, cardId: string, explicitRng?: RngFn): RunState {
  if (state.phase !== 'PLAYER_TURN') return state;
  const idx = state.sleeveCards.findIndex((c) => c.id === cardId);
  if (idx === -1) return state;

  const chosen = state.sleeveCards[idx];
  if (state.bustSaveWindow && chosen.archetype !== 'PARASITE') {
    return state;
  }

  const { rng, getNextState } = resolveRng(state, explicitRng);

  // Consumed — disappears from sleeve completely!
  const nextSleeve = state.sleeveCards.filter((c) => c.id !== cardId);

  const slippedCard: CardInstance = {
    ...chosen,
    fromSleeve: true,
  };

  const events: GameEvent[] = [
    { type: 'SLEEVE_SLIPPED', detail: ARCHETYPE_CATALOG[chosen.archetype].name },
  ];
  const eff = applyCardEntryEffects(
    slippedCard,
    'PLAYER',
    state.chips,
    state.drawPile,
    state.discardPile,
    events,
    rng
  );

  const playerHand = [...state.playerHand, slippedCard];
  const pEval = evaluateHand(playerHand, { isPlayer: true });

  const updated: RunState = {
    ...state,
    rngState: getNextState(),
    chips: eff.chips,
    drawPile: eff.drawPile,
    discardPile: eff.discardPile,
    sleeveCards: nextSleeve,
    playerHand,
    lastBurnedCard: eff.burnedCard ?? state.lastBurnedCard,
    bustSaveWindow: false,
    dealerMood: 'RATTLED',
    dealerWhisper: pickWhisper('RATTLED', state.stats.sleeveSlips + state.cycle),
    stats: {
      ...state.stats,
      sleeveSlips: state.stats.sleeveSlips + 1,
      peakChips: Math.max(state.stats.peakChips, eff.chips),
    },
    events,
  };

  if (pEval.isBust) {
    if (canSleeveSaveBust(updated, playerHand)) {
      return {
        ...updated,
        bustSaveWindow: true,
      };
    }
    return resolveHand(updated);
  }

  return updated;
}

export function stepDealerTurn(state: RunState, explicitRng?: RngFn): RunState {
  if (state.phase !== 'DEALER_TURN') return state;

  const { rng, getNextState } = resolveRng(state, explicitRng);
  const events: GameEvent[] = [];
  let chips = state.chips;
  let drawPile = [...state.drawPile];
  let discardPile = [...state.discardPile];
  let lastBurnedCard = state.lastBurnedCard;

  if (!state.dealerHoleRevealed) {
    const holeCard = state.dealerHand[1];
    if (holeCard) {
      const eff = applyCardEntryEffects(holeCard, 'DEALER', chips, drawPile, discardPile, events, rng);
      chips = eff.chips;
      drawPile = eff.drawPile;
      discardPile = eff.discardPile;
      if (eff.burnedCard) lastBurnedCard = eff.burnedCard;
    }

    const dEval = evaluateHand(state.dealerHand, { isPlayer: false });
    const pEval = evaluateHand(state.playerHand, { isPlayer: true });

    const revealedState: RunState = {
      ...state,
      rngState: getNextState(),
      chips,
      drawPile,
      discardPile,
      lastBurnedCard,
      dealerHoleRevealed: true,
      events: [{ type: 'CARD_DEALT' }, ...events],
      dealerWhisper: dEval.isNaturalBlackjack
        ? pickWhisper('LETHAL', state.cycle)
        : `Dealer reveals ${dEval.total}.`,
    };

    if (pEval.isNaturalBlackjack) {
      return resolveHand(revealedState);
    }

    return revealedState;
  }

  const dEval = evaluateHand(state.dealerHand, { isPlayer: false });
  const hitsSoft17 = state.activeCurse === 'HITS_SOFT_17' || state.activeCurse === 'SHADOW_SHOE';
  const mustHit =
    !dEval.isBust && (dEval.total < 17 || (dEval.total === 17 && dEval.isSoft && hitsSoft17));

  if (!mustHit) {
    return resolveHand(state);
  }

  const draw = drawFromShoe(drawPile, discardPile, rng);
  drawPile = draw.nextDraw;
  discardPile = draw.nextDiscard;

  if (!draw.card) {
    return resolveHand(state);
  }

  const dealerHand = [...state.dealerHand, draw.card];
  const eff = applyCardEntryEffects(draw.card, 'DEALER', chips, drawPile, discardPile, events, rng);
  chips = eff.chips;
  drawPile = eff.drawPile;
  discardPile = eff.discardPile;
  if (eff.burnedCard) lastBurnedCard = eff.burnedCard;

  const nextDEval = evaluateHand(dealerHand, { isPlayer: false });

  const nextState: RunState = {
    ...state,
    rngState: getNextState(),
    chips,
    drawPile,
    discardPile,
    dealerHand,
    lastBurnedCard,
    events: [{ type: 'CARD_DEALT' }, ...events],
    dealerMood: nextDEval.isBust ? 'RATTLED' : nextDEval.total === 21 ? 'LETHAL' : state.dealerMood,
    dealerWhisper:
      draw.card.archetype === 'LEAD_WEIGHT'
        ? 'A Lead 12… you poisoned the shoe.'
        : draw.card.archetype === 'PARASITE'
          ? 'Parasite dragged my total down…'
          : nextDEval.isBust
            ? `Dealer busts at ${nextDEval.total}!`
            : `Dealer draws to ${nextDEval.total}.`,
  };

  if (nextDEval.isBust) {
    return resolveHand(nextState);
  }

  return nextState;
}

export function resolveHand(state: RunState): RunState {
  const pEval = evaluateHand(state.playerHand, { isPlayer: true });
  const dEval = evaluateHand(state.dealerHand, { isPlayer: false });
  const wager = state.currentWager;
  const mult = pEval.payoutMultiplier;
  const titheBounty = state.activeCurse === 'TITHE_POT' ? 25 : 0;
  const potBonus = pEval.potBonusChips + titheBounty;
  const baseWinStake = wager + potBonus;
  const dealerWinsTies =
    state.activeCurse === 'DEALER_WINS_TIES' ||
    (state.activeCurse === 'SHADOW_SHOE' && pEval.total < 21);

  let outcome: NonNullable<RunState['lastResolution']>['outcome'];
  let payoutReturn = 0;
  let netChips = -wager;
  let vitalDelta = 0;
  let headline = '';
  let subline = '';
  const events: GameEvent[] = [...state.events];
  let dealerMood = state.dealerMood;

  if (pEval.isBust) {
    outcome = 'PLAYER_BUST';
    payoutReturn = 0;
    netChips = -wager;
    headline = `BUST AT ${pEval.total}`;
    subline = `Lost $${wager} wager.`;
    dealerMood = 'MOCKING';
    events.push({ type: 'PLAYER_BUST' });
  } else if (pEval.isNaturalBlackjack && !dEval.isNaturalBlackjack) {
    outcome = 'PLAYER_BLACKJACK';
    const profit = Math.round(baseWinStake * 1.5 * mult);
    payoutReturn = wager + profit;
    netChips = profit;
    headline = 'BLACKJACK';
    subline = mult > 1 ? `+$${profit} (×${mult.toFixed(2)} chain)` : `+$${profit} (3:2 payout)`;
    dealerMood = 'RATTLED';
    events.push({ type: 'BLACKJACK' });
  } else if (dEval.isBust) {
    outcome = 'DEALER_BUST';
    const profit = Math.round(baseWinStake * mult);
    payoutReturn = wager + profit;
    netChips = profit;
    headline = `DEALER BUSTS (${dEval.total})`;
    subline = mult > 1 ? `Won +$${profit} at ×${mult.toFixed(2)} chain.` : `Won +$${profit}.`;
    dealerMood = 'RATTLED';
    events.push({ type: 'DEALER_BUST' });
  } else if (pEval.total > dEval.total) {
    outcome = 'PLAYER_WIN';
    const profit = Math.round(baseWinStake * mult);
    payoutReturn = wager + profit;
    netChips = profit;
    headline = `${pEval.total} BEATS ${dEval.total}`;
    subline = mult > 1 ? `Won +$${profit} at ×${mult.toFixed(2)} chain.` : `Won +$${profit}.`;
    dealerMood = 'RATTLED';
    events.push({ type: 'PLAYER_WIN' });
  } else if (pEval.total === dEval.total && !dealerWinsTies) {
    outcome = 'PUSH';
    payoutReturn = wager;
    netChips = 0;
    headline = `PUSH AT ${pEval.total}`;
    subline = `Wager of $${wager} returned.`;
    dealerMood = 'IDLE';
    events.push({ type: 'PUSH' });
  } else {
    outcome = 'DEALER_WIN';
    payoutReturn = 0;
    netChips = -wager;
    headline =
      pEval.total === dEval.total
        ? `HOUSE TAKES TIE (${dEval.total})`
        : `DEALER WINS (${dEval.total} vs ${pEval.total})`;
    subline = `Lost $${wager} wager.`;
    dealerMood = 'LETHAL';
    events.push({ type: 'PLAYER_BUST' });
  }

  const lostHand = outcome === 'PLAYER_BUST' || outcome === 'DEALER_WIN';
  if (lostHand && pEval.bloodRiskCount > 0) {
    vitalDelta = -1;
    subline += ' Blood Seal shattered 1 Vital!';
    events.push({ type: 'VITAL_LOST', detail: 'Blood Seal backfire' });
  }

  const nextChips = state.chips + payoutReturn;
  const nextVitals = Math.max(0, state.vitals + vitalDelta);

  // Only shoe cards go to discardPile (consumed sleeve cards vanish cleanly!)
  const shoeDiscardAdditions = [
    ...state.playerHand.filter((c) => !c.fromSleeve),
    ...state.dealerHand,
  ];

  const isWin =
    outcome === 'PLAYER_WIN' || outcome === 'DEALER_BUST' || outcome === 'PLAYER_BLACKJACK';
  const isFinalHand = state.handInCycle >= state.handsPerCycle;
  const quotaClearedNext = isFinalHand && nextChips >= state.debtQuota && nextVitals > 0;
  const quotaFailedNext =
    (isFinalHand && nextChips < state.debtQuota) || nextChips < Math.min(state.minAnte, 25);

  const nextStats = {
    ...state.stats,
    handsWon: state.stats.handsWon + (isWin ? 1 : 0),
    blackjacks: state.stats.blackjacks + (outcome === 'PLAYER_BLACKJACK' ? 1 : 0),
    peakChips: Math.max(state.stats.peakChips, nextChips),
    biggestPayout: Math.max(state.stats.biggestPayout, netChips > 0 ? netChips : 0),
    highestMultiplier: Math.max(state.stats.highestMultiplier, isWin ? mult : 1),
  };

  return {
    ...state,
    phase: nextVitals <= 0 ? 'GAME_OVER' : 'HAND_RESULT',
    chips: nextChips,
    vitals: nextVitals,
    dealerHoleRevealed: true,
    bustSaveWindow: false,
    discardPile: [...state.discardPile, ...shoeDiscardAdditions],
    dealerMood,
    dealerWhisper:
      nextVitals <= 0
        ? 'Flatline. The room goes dark.'
        : isWin
          ? pickWhisper('RATTLED', nextStats.handsWon)
          : pickWhisper('MOCKING', nextStats.handsPlayed),
    lastResolution: {
      outcome,
      playerTotal: pEval.total,
      dealerTotal: dEval.total,
      wager,
      multiplier: mult,
      potBonusChips: potBonus,
      comboSteps: pEval.comboSteps,
      comboBeats: isWin ? pEval.comboBeats : [],
      netChips,
      vitalDelta,
      headline,
      subline,
      quotaClearedNext,
      quotaFailedNext,
    },
    stats: nextStats,
    events,
  };
}

export function generateBenchState(
  cycle: number,
  rng: RngFn = Math.random,
  rerollCount = 0
): BenchState {
  const pickedArchetypes = shuffleCards(DRAFTABLE_ARCHETYPES, rng).slice(0, 3);
  const priceScale = 1 + (cycle - 1) * 0.24;

  const cardOffers: BenchCardOffer[] = pickedArchetypes.map((archetype, idx) => {
    const meta = ARCHETYPE_CATALOG[archetype];
    const suit = SUITS[Math.floor(rng() * SUITS.length)];
    const bonusStamp: CardStamp | undefined =
      rng() < 0.4 ? ALL_STAMPS[Math.floor(rng() * ALL_STAMPS.length)] : undefined;
    const marketJitter = 0.85 + rng() * 0.32;
    const stampPremium = bonusStamp ? 20 : 0;
    return {
      offerId: `offer_c_${cycle}_${rerollCount}_${idx}`,
      archetype,
      suit,
      bonusStamp,
      chipCost: Math.max(
        40,
        Math.round(((meta.baseCost + stampPremium) * priceScale * marketJitter) / 5) * 5
      ),
      bloodCost: meta.bloodCost,
      purchased: false,
    };
  });

  const pickedStamps = shuffleCards(ALL_STAMPS, rng).slice(0, 2);
  const stampOffers: BenchStampOffer[] = pickedStamps.map((stamp, idx) => {
    const meta = STAMP_CATALOG[stamp];
    const marketJitter = 0.85 + rng() * 0.32;
    return {
      offerId: `offer_s_${cycle}_${rerollCount}_${idx}`,
      stamp,
      chipCost: Math.max(35, Math.round((meta.baseCost * priceScale * marketJitter) / 5) * 5),
      bloodCost: meta.bloodCost,
      purchased: false,
    };
  });

  const burnRoll = rng();
  const burnsRemaining = burnRoll < 0.2 ? 1 : burnRoll < 0.75 ? 2 : 3;
  const burnJitter = 0.82 + rng() * 0.34;
  const baseReroll = Math.round((30 + (cycle - 1) * 10 + rerollCount * 20) / 5) * 5;

  return {
    cardOffers,
    stampOffers,
    burnCost: Math.max(35, Math.round((55 * priceScale * burnJitter) / 5) * 5),
    burnsRemaining,
    rerollCost: baseReroll,
    rerollCount,
    roundClearedNote: `Round ${cycle} quota cleared. Rig your shoe or restock your sleeve.`,
  };
}

export function rerollBench(state: RunState, explicitRng?: RngFn): RunState {
  if (state.phase !== 'BENCH' || !state.bench) return state;
  if (state.chips < state.bench.rerollCost) return state;

  const { rng, getNextState } = resolveRng(state, explicitRng);
  const nextCount = state.bench.rerollCount + 1;
  const nextBench = generateBenchState(state.cycle, rng, nextCount);

  return {
    ...state,
    rngState: getNextState(),
    chips: state.chips - state.bench.rerollCost,
    bench: {
      ...nextBench,
      roundClearedNote: `Rig restocked (${nextCount}×) · Fresh cards & stamps surfaced.`,
    },
    events: [{ type: 'CHIP_BET', detail: 'Rig Rerolled' }],
  };
}

export function advanceAfterHand(state: RunState, explicitRng?: RngFn): RunState {
  if (state.phase !== 'HAND_RESULT') return state;

  const { rng, getNextState } = resolveRng(state, explicitRng);
  const isFinalHand = state.handInCycle >= state.handsPerCycle;

  if (isFinalHand) {
    if (state.chips >= state.debtQuota) {
      const interestSkim = Math.round((state.debtQuota * 0.2) / 5) * 5;
      const postSkimChips = Math.max(150, state.chips - interestSkim);
      return {
        ...state,
        phase: 'BENCH',
        rngState: getNextState(),
        chips: postSkimChips,
        playerHand: [],
        dealerHand: [],
        lastResolution: null,
        bench: {
          ...generateBenchState(state.cycle, rng),
          roundClearedNote: `Round ${state.cycle} cleared · $${interestSkim} skimmed · $${postSkimChips} ready at the table rig.`,
        },
        dealerMood: 'RATTLED',
        dealerWhisper: 'Quota cleared. The table opens.',
        events: [{ type: 'QUOTA_CLEARED' }],
      };
    } else {
      const nextVitals = state.vitals - 1;
      if (nextVitals <= 0) {
        return {
          ...state,
          phase: 'GAME_OVER',
          vitals: 0,
          dealerMood: 'LETHAL',
          dealerWhisper: 'Quota missed. All bulbs dark.',
          events: [{ type: 'VITAL_LOST', detail: 'Missed Debt Quota' }],
        };
      }

      const bailoutChips = Math.max(state.chips, Math.round((state.debtQuota * 0.65) / 5) * 5);
      const freshDraw = shuffleCards(state.masterShoe, rng);

      return {
        ...state,
        phase: 'BETTING',
        rngState: getNextState(),
        vitals: nextVitals,
        handInCycle: 1,
        chips: bailoutChips,
        currentWager: Math.min(state.minAnte, bailoutChips),
        drawPile: freshDraw,
        discardPile: [],
        playerHand: [],
        dealerHand: [],
        lastResolution: null,
        dealerMood: 'LETHAL',
        dealerWhisper: `Quota missed. Bulb shattered—emergency loan to $${bailoutChips}.`,
        events: [{ type: 'VITAL_LOST', detail: 'Quota Missed — Bailout Issued' }],
      };
    }
  }

  if (state.chips < 5) {
    const nextVitals = state.vitals - 1;
    if (nextVitals <= 0) {
      return {
        ...state,
        phase: 'GAME_OVER',
        vitals: 0,
        dealerMood: 'LETHAL',
        dealerWhisper: 'Empty stack. Empty tubes.',
        events: [{ type: 'VITAL_LOST', detail: 'Bankrupt' }],
      };
    }

    const bailoutChips = Math.max(125, Math.round((state.debtQuota * 0.45) / 5) * 5);
    return {
      ...state,
      phase: 'BETTING',
      vitals: nextVitals,
      handInCycle: state.handInCycle + 1,
      chips: bailoutChips,
      currentWager: Math.min(state.minAnte, bailoutChips),
      playerHand: [],
      dealerHand: [],
      lastResolution: null,
      dealerMood: 'MOCKING',
      dealerWhisper: `Broke. 1 Vital shattered for a $${bailoutChips} blood loan.`,
      events: [{ type: 'VITAL_LOST', detail: 'Bankruptcy Loan' }],
    };
  }

  const nextWager = Math.max(
    Math.min(state.minAnte, state.chips),
    Math.min(state.currentWager, state.chips)
  );

  return {
    ...state,
    phase: 'BETTING',
    handInCycle: state.handInCycle + 1,
    currentWager: nextWager,
    playerHand: [],
    dealerHand: [],
    lastResolution: null,
    dealerMood: 'IDLE',
    dealerWhisper: pickWhisper('IDLE', state.stats.handsPlayed + state.handInCycle),
    events: [],
  };
}

export function buyBenchCard(
  state: RunState,
  offerId: string,
  destination: 'SHOE' | 'SLEEVE',
  payWithBlood: boolean,
  replaceSleeveId?: string
): RunState {
  if (state.phase !== 'BENCH' || !state.bench) return state;
  const offer = state.bench.cardOffers.find((o) => o.offerId === offerId && !o.purchased);
  if (!offer) return state;

  if (payWithBlood) {
    if (state.vitals <= offer.bloodCost) return state;
  } else {
    if (state.chips < offer.chipCost) return state;
  }

  const newCard = createCustomCard(
    `c_${state.nextIdSeq}`,
    offer.archetype,
    offer.suit,
    offer.bonusStamp ? [offer.bonusStamp] : []
  );
  let nextShoe = state.masterShoe;
  let nextSleeve = state.sleeveCards;

  if (destination === 'SHOE') {
    nextShoe = [...state.masterShoe, newCard];
  } else {
    if (state.sleeveCards.length < state.maxSleeveSize) {
      nextSleeve = [...state.sleeveCards, newCard];
    } else if (replaceSleeveId) {
      const replaced = state.sleeveCards.find((c) => c.id === replaceSleeveId);
      nextSleeve = state.sleeveCards.map((c) => (c.id === replaceSleeveId ? newCard : c));
      if (replaced) {
        nextShoe = [...state.masterShoe, replaced];
      }
    } else {
      return state;
    }
  }

  return {
    ...state,
    chips: payWithBlood ? state.chips : state.chips - offer.chipCost,
    vitals: payWithBlood ? state.vitals - offer.bloodCost : state.vitals,
    masterShoe: nextShoe,
    sleeveCards: nextSleeve,
    nextIdSeq: state.nextIdSeq + 1,
    bench: {
      ...state.bench,
      cardOffers: state.bench.cardOffers.map((o) =>
        o.offerId === offerId ? { ...o, purchased: true } : o
      ),
    },
    stats: {
      ...state.stats,
      cardsRigged: state.stats.cardsRigged + 1,
    },
    events: [
      {
        type: payWithBlood ? 'VITAL_LOST' : 'STAMP_APPLIED',
        detail: ARCHETYPE_CATALOG[offer.archetype].name,
      },
    ],
  };
}

export function applyBenchStamp(
  state: RunState,
  offerId: string,
  targetCardId: string,
  payWithBlood: boolean
): RunState {
  if (state.phase !== 'BENCH' || !state.bench) return state;
  const offer = state.bench.stampOffers.find((o) => o.offerId === offerId && !o.purchased);
  if (!offer) return state;

  if (payWithBlood) {
    if (state.vitals <= offer.bloodCost) return state;
  } else {
    if (state.chips < offer.chipCost) return state;
  }

  const inShoe = state.masterShoe.find((c) => c.id === targetCardId);
  const inSleeve = state.sleeveCards.find((c) => c.id === targetCardId);
  const target = inShoe ?? inSleeve;
  if (!target || target.stamps.includes(offer.stamp)) return state;

  const updateCard = (c: CardInstance): CardInstance =>
    c.id === targetCardId ? { ...c, stamps: [...c.stamps, offer.stamp] } : c;

  return {
    ...state,
    chips: payWithBlood ? state.chips : state.chips - offer.chipCost,
    vitals: payWithBlood ? state.vitals - offer.bloodCost : state.vitals,
    masterShoe: inShoe ? state.masterShoe.map(updateCard) : state.masterShoe,
    sleeveCards: inSleeve ? state.sleeveCards.map(updateCard) : state.sleeveCards,
    bench: {
      ...state.bench,
      stampOffers: state.bench.stampOffers.map((o) =>
        o.offerId === offerId ? { ...o, purchased: true } : o
      ),
    },
    stats: {
      ...state.stats,
      cardsRigged: state.stats.cardsRigged + 1,
    },
    events: [{ type: 'STAMP_APPLIED', detail: STAMP_CATALOG[offer.stamp].name }],
  };
}

export function burnShoeCard(state: RunState, targetCardId: string): RunState {
  if (state.phase !== 'BENCH' || !state.bench) return state;
  if (state.bench.burnsRemaining <= 0) return state;
  if (state.chips < state.bench.burnCost) return state;
  if (state.masterShoe.length <= MIN_SHOE_SIZE) return state;

  const exists = state.masterShoe.some((c) => c.id === targetCardId);
  if (!exists) return state;

  return {
    ...state,
    chips: state.chips - state.bench.burnCost,
    masterShoe: state.masterShoe.filter((c) => c.id !== targetCardId),
    bench: {
      ...state.bench,
      burnsRemaining: state.bench.burnsRemaining - 1,
    },
    stats: {
      ...state.stats,
      cardsBurned: state.stats.cardsBurned + 1,
    },
    events: [{ type: 'CARD_BURNED' }],
  };
}

export function enterNextCycle(state: RunState, explicitRng?: RngFn): RunState {
  if (state.phase !== 'BENCH') return state;

  const { rng, getNextState } = resolveRng(state, explicitRng);
  const nextCycle = state.cycle + 1;
  const activeCurse = pickCycleCurse(nextCycle, rng, state.activeCurse);
  const debtQuota = calculateDebtQuota(nextCycle);
  const minAnte = calculateMinAnte(nextCycle, activeCurse);
  const nextChips = Math.max(state.chips, minAnte);
  let drawPile = shuffleCards(state.masterShoe, rng);
  let discardPile: CardInstance[] = [];

  // Cut Shoe curse secretly torches 6 cards off the top of the freshly shuffled shoe!
  if (activeCurse === 'SHORT_SHOE' && drawPile.length > 12) {
    discardPile = drawPile.slice(0, 6);
    drawPile = drawPile.slice(6);
  }

  return {
    ...state,
    phase: 'BETTING',
    rngState: getNextState(),
    cycle: nextCycle,
    handInCycle: 1,
    chips: nextChips,
    debtQuota,
    minAnte,
    currentWager: Math.min(Math.max(minAnte, Math.round((nextChips * 0.25) / 5) * 5), nextChips),
    activeCurse,
    drawPile,
    discardPile,
    playerHand: [],
    dealerHand: [],
    dealerHoleRevealed: false,
    bustSaveWindow: false,
    lastBurnedCard: null,
    lastResolution: null,
    bench: null,
    dealerMood: 'IDLE',
    dealerWhisper: `Round ${nextCycle}. Quota climbs to $${debtQuota}.`,
    events: [{ type: 'CARD_DEALT' }],
  };
}
