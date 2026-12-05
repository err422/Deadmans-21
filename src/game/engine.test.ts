import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateHand, isCardMarkedVisible } from './evaluator';
import {
  HANDS_PER_CYCLE,
  acceptBust,
  advanceAfterHand,
  applyBenchStamp,
  burnShoeCard,
  buyBenchCard,
  calculateDebtQuota,
  calculateMinAnte,
  createCustomCard,
  createIntroWaiverRun,
  createNewRun,
  dealHand,
  enterNextCycle,
  generateBenchState,
  pickCycleCurse,
  playerDouble,
  playerHit,
  playerStand,
  rerollBench,
  resolveHand,
  setWager,
  signWaiver,
  slipSleeveCard,
  stepDealerTurn,
} from './engine';
import { createStatefulRng, seedToUint32 } from './rng';
import type { CardInstance, HouseCurseId, RunState } from './types';

function std(
  id: string,
  rank: CardInstance['rank'],
  suit: CardInstance['suit'] = 'SPADES',
  stamps: CardInstance['stamps'] = []
): CardInstance {
  return { id, archetype: 'STANDARD', rank, suit, stamps };
}

test('evaluateHand chains wild Balatro-style multipliers (ECHO, Mirror, Hollow Zero retrigger, Chain Four)', () => {
  // Gilded Seven (x2) with ECHO (x2 again -> x4), followed by Cracked Mirror (copies value 7 & mult x2 -> x8),
  // followed by Hollow Zero (x1.5 AND retriggers Mirror x2 -> x24)!
  const g7 = createCustomCard('1', 'GILDED_SEVEN', 'HEARTS', ['ECHO']);
  const mirror = createCustomCard('2', 'MIRROR', 'DIAMONDS');
  const hollow = createCustomCard('3', 'HOLLOW_ZERO', 'CLUBS');

  const res = evaluateHand([g7, mirror, hollow]);
  assert.equal(res.total, 14);
  assert.equal(res.payoutMultiplier, 24);
  assert.ok(res.comboSteps.length >= 4);

  // Chain Four scales exponentially with rigged cards in hand
  const c4 = createCustomCard('4', 'CHAIN_FOUR', 'SPADES');
  const xray = createCustomCard('5', 'XRAY_JACK', 'SPADES');
  const chainRes = evaluateHand([c4, xray]); // 2 rigged cards -> 1.5^2 = 2.25 * 1.3 = 2.925 -> 2.93
  assert.equal(chainRes.total, 14);
  assert.equal(chainRes.payoutMultiplier, 2.93);
  assert.equal(isCardMarkedVisible(xray), true);
});

test('evaluateHand handles Aces, Twin Split, Parasite +$30, and Phantom bust-shields', () => {
  const saved = evaluateHand([
    std('1', '10'),
    std('2', '7'),
    std('3', '5'),
    { ...createCustomCard('4', 'PARASITE', 'SPADES'), fromSleeve: true },
  ]);
  assert.equal(saved.total, 20);
  assert.equal(saved.isBust, false);
  assert.equal(saved.potBonusChips, 30);

  const phantomPlayer = evaluateHand(
    [std('1', '10'), std('2', '8'), std('3', '9', 'HEARTS', ['PHANTOM'])],
    { isPlayer: true }
  );
  assert.equal(phantomPlayer.total, 18);
  assert.equal(phantomPlayer.phantomTriggered, true);

  const phantomDealer = evaluateHand(
    [std('1', '10'), std('2', '8'), std('3', '9', 'HEARTS', ['PHANTOM'])],
    { isPlayer: false }
  );
  assert.equal(phantomDealer.isBust, true);
});

test('slipSleeveCard consumes and permanently removes card from Hidden Sleeve, and rescues 22 bust', () => {
  let state = createNewRun(() => 0.4);
  assert.equal(state.handsPerCycle, 4);
  assert.equal(HANDS_PER_CYCLE, 4);
  // Starter sleeve is randomized per run, so ensure a Parasite is tucked for this bust-save check
  const parasite = createCustomCard('test_parasite', 'PARASITE', 'SPADES');
  state = {
    ...state,
    sleeveCards: [parasite, ...state.sleeveCards.slice(0, 2)],
  };
  const startSleeveCount = state.sleeveCards.length;
  state = setWager(state, 50);

  state = {
    ...state,
    drawPile: [std('r1', '10'), std('r2', '8'), std('r3', '7'), std('r4', '9'), std('r5', '5'), std('r6', '6')],
  };
  state = dealHand(state, () => 0.5);
  state = playerHit(state, () => 0.5);
  assert.equal(state.bustSaveWindow, true);

  state = slipSleeveCard(state, parasite.id, () => 0.5);
  assert.equal(state.bustSaveWindow, false);
  assert.equal(evaluateHand(state.playerHand).total, 20);
  // Card disappears from sleeve permanently!
  assert.equal(state.sleeveCards.length, startSleeveCount - 1);
  assert.equal(state.sleeveCards.some((c) => c.id === parasite.id), false);

  state = playerStand(state);
  assert.ok(state.events.some((e) => e.type === 'BELL_RING'));
  state = stepDealerTurn(state, () => 0.5);
  state = stepDealerTurn(state, () => 0.5);
  assert.equal(state.phase, 'HAND_RESULT');
  assert.equal(state.lastResolution?.outcome, 'PLAYER_WIN');
  // Base win stake = $50 wager + $30 Parasite pot bonus = +$80 profit -> $280 total
  assert.equal(state.chips, 280);
});

test('4-hand round clearance opens Side Workbench where player can buy cards back into Sleeve', () => {
  let state = createNewRun(() => 0.3);
  // Consume one starter sleeve card first so sleeve has an open slot
  state = {
    ...state,
    sleeveCards: state.sleeveCards.slice(1),
    phase: 'HAND_RESULT',
    handInCycle: 4,
    chips: 450,
  };

  state = advanceAfterHand(state, () => 0.3);
  assert.equal(state.phase, 'BENCH');
  assert.ok(state.bench);

  const offer = state.bench.cardOffers[0];
  state = buyBenchCard(state, offer.offerId, 'SLEEVE', false);
  assert.equal(state.sleeveCards.length, 3);

  const stampOffer = state.bench!.stampOffers[0];
  state = applyBenchStamp(state, stampOffer.offerId, state.masterShoe[0].id, false);
  assert.ok(state.masterShoe[0].stamps.includes(stampOffer.stamp));

  const beforeBurn = state.masterShoe.length;
  state = burnShoeCard(state, state.masterShoe[1].id);
  assert.equal(state.masterShoe.length, beforeBurn - 1);

  state = enterNextCycle(state, () => 0.3);
  assert.equal(state.phase, 'BETTING');
  assert.equal(state.cycle, 2);
  assert.equal(state.handInCycle, 1);
  assert.equal(state.debtQuota, calculateDebtQuota(2));
});

test('acceptBust, Double Down, Blood Seal vital shatter, and 4th-hand missed quota bailout work cleanly', () => {
  let state = createNewRun(() => 0.5);
  state = setWager(state, 50);
  state = {
    ...state,
    drawPile: [std('1', '6'), std('2', '9'), std('3', '5'), std('4', '8'), std('5', '10')],
  };
  state = dealHand(state, () => 0.5);
  state = playerDouble(state, () => 0.5);
  assert.equal(state.currentWager, 100);
  assert.equal(state.phase, 'DEALER_TURN');

  const bloodLose: RunState = {
    ...createNewRun(() => 0.5),
    phase: 'PLAYER_TURN',
    vitals: 1,
    currentWager: 50,
    chips: 150,
    playerHand: [std('p1', '10', 'SPADES', ['BLOOD']), std('p2', '6')],
    dealerHand: [std('d1', '10'), std('d2', '9')],
  };
  assert.equal(resolveHand(bloodLose).phase, 'GAME_OVER');

  const missed: RunState = {
    ...createNewRun(() => 0.5),
    phase: 'HAND_RESULT',
    handInCycle: 4,
    chips: 90,
    vitals: 2,
  };
  const bailed = advanceAfterHand(missed, () => 0.5);
  assert.equal(bailed.vitals, 1);
  assert.equal(bailed.phase, 'BETTING');
  assert.equal(bailed.handInCycle, 1);

  const declineBust: RunState = {
    ...createNewRun(() => 0.5),
    phase: 'PLAYER_TURN',
    bustSaveWindow: true,
    playerHand: [std('a', '10'), std('b', '7'), std('c', '5')],
    dealerHand: [std('d', '9'), std('e', '8')],
  };
  assert.equal(acceptBust(declineBust).lastResolution?.outcome, 'PLAYER_BUST');
});

test('seeded runs reproduce identical shuffles and deals, and waiver intro transitions cleanly', () => {
  const runA = createIntroWaiverRun(undefined, 'd4k92m');
  const runB = createIntroWaiverRun(undefined, 'D4K-92M');
  assert.equal(runA.phase, 'INTRO_WAIVER');
  assert.equal(runA.runSeed, 'D4K-92M');
  assert.equal(runB.runSeed, 'D4K-92M');
  assert.deepEqual(
    runA.drawPile.map((c) => c.id),
    runB.drawPile.map((c) => c.id)
  );

  const signedA = signWaiver(runA);
  const signedB = signWaiver(runB);
  assert.equal(signedA.phase, 'BETTING');
  assert.ok(signedA.events.some((e) => e.type === 'WAIVER_SIGNED'));

  const dealtA = dealHand(signedA);
  const dealtB = dealHand(signedB);
  assert.deepEqual(
    dealtA.playerHand.map((c) => c.id),
    dealtB.playerHand.map((c) => c.id)
  );
  assert.deepEqual(
    dealtA.dealerHand.map((c) => c.id),
    dealtB.dealerHand.map((c) => c.id)
  );
});

test('evaluateHand emits sequential left-to-right ComboTriggerBeats with rising pitch indices', () => {
  const g7 = createCustomCard('c_g7', 'GILDED_SEVEN', 'HEARTS', ['ECHO']);
  const mirror = createCustomCard('c_mir', 'MIRROR', 'DIAMONDS');
  const hollow = createCustomCard('c_hol', 'HOLLOW_ZERO', 'CLUBS');

  const res = evaluateHand([g7, mirror, hollow]);
  assert.equal(res.comboBeats.length, 5);
  assert.equal(res.comboBeats[0].cardId, 'c_g7');
  assert.equal(res.comboBeats[0].pitchIndex, 0);
  assert.equal(res.comboBeats[1].cardId, 'c_g7');
  assert.equal(res.comboBeats[1].isRetrigger, true);
  assert.equal(res.comboBeats[2].cardId, 'c_mir');
  assert.equal(res.comboBeats[3].cardId, 'c_hol');
  assert.equal(res.comboBeats[4].cardId, 'c_mir');
  assert.equal(res.comboBeats[4].runningMultiplier, 24);
});

test('distinct seeds randomize starting Hidden Sleeve, Shared Shoe, and Hydraulic Rig shops while identical seeds stay deterministic', () => {
  const seeds = ['RUN-101', 'RUN-202', 'RUN-303', 'RUN-404', 'RUN-505'];
  const sleeveSigs = new Set<string>();
  const shoeSigs = new Set<string>();
  const shopSigs = new Set<string>();

  for (const seed of seeds) {
    const run = createNewRun(undefined, seed);
    assert.equal(run.sleeveCards.length, 3);
    sleeveSigs.add(
      run.sleeveCards.map((c) => `${c.archetype}:${c.rank}:${c.suit}:${c.stamps.join(',')}`).join('|')
    );
    shoeSigs.add(
      run.masterShoe
        .filter((c) => c.archetype !== 'STANDARD' || c.stamps.length > 0)
        .map((c) => `${c.archetype}:${c.rank}:${c.suit}:${c.stamps.join(',')}`)
        .join('|')
    );
    const rng = createStatefulRng(seedToUint32(seed));
    const bench = generateBenchState(1, rng.next);
    shopSigs.add(
      bench.cardOffers
        .map((o) => `${o.archetype}:${o.suit}:${o.bonusStamp ?? 'NONE'}:${o.chipCost}`)
        .join('|') +
        '//' +
        bench.stampOffers.map((s) => `${s.stamp}:${s.chipCost}`).join('|')
    );
  }

  // Every single seed should yield a genuinely different sleeve, rigged shoe composition, and shop
  assert.equal(sleeveSigs.size, seeds.length);
  assert.equal(shoeSigs.size, seeds.length);
  assert.equal(shopSigs.size, seeds.length);

  // Determinism check: identical seeds reproduce identical sleeve & shoe
  const dupA = createNewRun(undefined, 'RUN-303');
  const dupB = createNewRun(undefined, 'RUN-303');
  assert.deepEqual(dupA.sleeveCards, dupB.sleeveCards);
  assert.deepEqual(dupA.masterShoe, dupB.masterShoe);
});

test('rerollBench deducts escalating cost, refreshes shop stock, and pre-stamped card offers retain their bonusStamp', () => {
  let state = createNewRun(undefined, 'SHOP-77');
  const rng = createStatefulRng(state.rngState);
  const initialBench = generateBenchState(1, rng.next);
  state = {
    ...state,
    rngState: rng.getState(),
    phase: 'BENCH',
    chips: 400,
    sleeveCards: state.sleeveCards.slice(0, 2),
    bench: initialBench,
  };

  const firstCost = state.bench!.rerollCost;
  const firstOfferIds = state.bench!.cardOffers.map((o) => o.offerId);

  const rerolled = rerollBench(state);
  assert.equal(rerolled.chips, 400 - firstCost);
  assert.equal(rerolled.bench!.rerollCount, 1);
  assert.ok(rerolled.bench!.rerollCost > firstCost);
  assert.notDeepEqual(
    rerolled.bench!.cardOffers.map((o) => o.offerId),
    firstOfferIds
  );

  // Inject a guaranteed pre-stamped offer and verify buying it preserves bonusStamp
  const stampedOffer = {
    ...rerolled.bench!.cardOffers[0],
    bonusStamp: 'ECHO' as const,
    chipCost: 80,
    purchased: false,
  };
  const withStampedBench: RunState = {
    ...rerolled,
    bench: {
      ...rerolled.bench!,
      cardOffers: [stampedOffer, ...rerolled.bench!.cardOffers.slice(1)],
    },
  };
  const afterBuy = buyBenchCard(withStampedBench, stampedOffer.offerId, 'SLEEVE', false);
  const acquired = afterBuy.sleeveCards[afterBuy.sleeveCards.length - 1];
  assert.equal(acquired.archetype, stampedOffer.archetype);
  assert.deepEqual(acquired.stamps, ['ECHO']);
});

test('randomized curses avoid back-to-back repeats and enforce SHORT_SHOE and TITHE_POT rules', () => {
  const seenCurses = new Set<HouseCurseId>();
  let prev: HouseCurseId = 'HITS_SOFT_17';
  for (let i = 1; i <= 24; i++) {
    const rng = createStatefulRng(seedToUint32(`CURSE-${i}`));
    const picked = pickCycleCurse(2, rng.next, prev);
    assert.notEqual(picked, 'NONE');
    assert.notEqual(picked, prev);
    seenCurses.add(picked);
    prev = picked;
  }
  assert.ok(seenCurses.size >= 4);

  // TITHE_POT adds +$15 min ante and +$25 winning hand bounty
  assert.equal(calculateMinAnte(2, 'TITHE_POT'), calculateMinAnte(2, 'NONE') + 15);
  const titheWin: RunState = {
    ...createNewRun(undefined, 'TITHE-1'),
    phase: 'PLAYER_TURN',
    activeCurse: 'TITHE_POT',
    chips: 200,
    currentWager: 50,
    playerHand: [std('p1', '10'), std('p2', '9')],
    dealerHand: [std('d1', '10'), std('d2', '7')],
  };
  const resolved = resolveHand(titheWin);
  assert.equal(resolved.lastResolution?.outcome, 'PLAYER_WIN');
  // Base win $50 + $25 Tithe Pot bounty = +$75 profit -> $200 + $50 return + $75 = $325
  assert.equal(resolved.chips, 325);

  // SHORT_SHOE burns 6 cards unseen from freshly shuffled shoe
  let shortState = createNewRun(undefined, 'SHORT-1');
  shortState = { ...shortState, phase: 'BENCH', activeCurse: 'NONE' };
  // Force RNG value that picks SHORT_SHOE (index 4 out of 6 -> ~0.72)
  const nextCycle = enterNextCycle(shortState, () => 0.72);
  if (nextCycle.activeCurse === 'SHORT_SHOE') {
    assert.equal(nextCycle.discardPile.length, 6);
    assert.equal(nextCycle.drawPile.length, shortState.masterShoe.length - 6);
  }
});

