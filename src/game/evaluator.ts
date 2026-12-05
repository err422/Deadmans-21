import { ARCHETYPE_CATALOG } from './catalog';
import type { CardInstance, ComboTriggerBeat, HandEvaluation } from './types';

function standardBaseValue(rank: CardInstance['rank']): number {
  switch (rank) {
    case 'A':
      return 11;
    case 'K':
    case 'Q':
    case 'J':
    case '10':
      return 10;
    case '-2':
      return -2;
    case '0':
      return 0;
    case '3/8':
      return 8;
    case '12':
      return 12;
    case '=':
      return 5;
    default:
      return Number(rank) || 0;
  }
}

export function isCardMarkedVisible(card: CardInstance): boolean {
  return card.archetype === 'XRAY_JACK' || card.stamps.includes('MARKED');
}

export function isCardRigged(card: CardInstance): boolean {
  return ARCHETYPE_CATALOG[card.archetype].isCustom || card.stamps.length > 0;
}

export function hasBloodRisk(card: CardInstance): boolean {
  return card.archetype === 'BLOOD_ACE' || card.stamps.includes('BLOOD');
}

function singleCardEffect(
  card: CardInstance,
  riggedCountInHand: number,
  prevCardMult: number
): {
  mult: number;
  potBonus: number;
  label: string;
  tickLabel: string;
  accent: ComboTriggerBeat['accent'];
} {
  let mult = 1;
  let potBonus = 0;

  switch (card.archetype) {
    case 'PARASITE':
      potBonus += 30;
      break;
    case 'HOLLOW_ZERO':
      mult *= 1.5;
      break;
    case 'CHAIN_FOUR':
      mult *= Math.pow(1.5, Math.max(1, riggedCountInHand));
      break;
    case 'TWIN_SPLIT':
      mult *= 1.4;
      break;
    case 'LEAD_WEIGHT':
      mult *= 3.5;
      break;
    case 'MIRROR':
      mult *= Math.max(1.25, prevCardMult);
      break;
    case 'GILDED_SEVEN':
      mult *= 2.0;
      break;
    case 'BLOOD_ACE':
      mult *= 3.0;
      break;
    case 'XRAY_JACK':
      mult *= 1.3;
      break;
    case 'SHORT_FUSE':
      mult *= 1.75;
      break;
    default:
      break;
  }

  for (const stamp of card.stamps) {
    if (stamp === 'GILDED') mult *= 1.5;
    if (stamp === 'BLOOD') mult *= 2.5;
  }

  const meta = ARCHETYPE_CATALOG[card.archetype];
  const name = meta.isCustom ? meta.name : `${card.rank}`;

  const parts: string[] = [];
  if (potBonus > 0) parts.push(`+$${potBonus}`);
  if (mult > 1) parts.push(`×${Math.round(mult * 100) / 100}`);

  let accent: ComboTriggerBeat['accent'] = meta.isCustom ? meta.accent : 'amber';
  if (card.stamps.includes('BLOOD') || card.archetype === 'BLOOD_ACE') {
    accent = 'crimson';
  } else if (potBonus > 0 && mult <= 1) {
    accent = 'phosphor';
  }

  return {
    mult,
    potBonus,
    label: parts.length > 0 ? `${name} ${parts.join(' ')}` : '',
    tickLabel: parts.join(' '),
    accent,
  };
}

/**
 * Evaluates a Blackjack hand with full Balatro-style left-to-right chaining multipliers,
 * ECHO retriggers, Hollow Zero left-retriggers, Cracked Mirror value+mult copies,
 * Twin Splits, Parasite negatives, Phantom bust-shields, and structured ComboTriggerBeats.
 */
export function evaluateHand(
  cards: CardInstance[],
  options: { isPlayer?: boolean } = {}
): HandEvaluation {
  const isPlayer = options.isPlayer ?? true;

  if (cards.length === 0) {
    return {
      total: 0,
      isSoft: false,
      isBust: false,
      isNaturalBlackjack: false,
      phantomTriggered: false,
      payoutMultiplier: 1,
      potBonusChips: 0,
      comboSteps: [],
      comboBeats: [],
      bloodRiskCount: 0,
      resolvedValues: [],
      displayLabel: '0',
    };
  }

  const resolvedValues: number[] = [];
  const flexReductions: { index: number; delta: number }[] = [];
  const phantomIndices: number[] = [];

  const riggedCountInHand = cards.filter(isCardRigged).length;
  let payoutMultiplier = 1;
  let potBonusChips = 0;
  let bloodRiskCount = 0;
  const comboSteps: string[] = [];
  const comboBeats: ComboTriggerBeat[] = [];
  const perCardBaseMult: number[] = [];

  // Pass 1: Numeric values & Left-to-Right Balatro combo chain
  for (let i = 0; i < cards.length; i++) {
    const card = cards[i];
    if (hasBloodRisk(card)) {
      bloodRiskCount += 1;
    }

    // Numeric value
    let val: number;
    if (card.archetype === 'MIRROR') {
      val = i > 0 ? resolvedValues[i - 1] : 5;
    } else if (card.archetype === 'PARASITE') {
      val = -2;
    } else if (card.archetype === 'HOLLOW_ZERO') {
      val = 0;
    } else if (card.archetype === 'LEAD_WEIGHT') {
      val = 12;
    } else if (card.archetype === 'TWIN_SPLIT') {
      val = 8;
      flexReductions.push({ index: i, delta: 5 });
    } else if (card.rank === 'A' || card.archetype === 'BLOOD_ACE') {
      val = 11;
      flexReductions.push({ index: i, delta: 10 });
    } else {
      val = standardBaseValue(card.rank);
    }

    resolvedValues.push(val);
    if (isPlayer && card.stamps.includes('PHANTOM') && val > 0) {
      phantomIndices.push(i);
    }

    // Combo multiplier evaluation
    const prevMult = i > 0 ? perCardBaseMult[i - 1] : 1;
    const eff = singleCardEffect(card, riggedCountInHand, prevMult);
    perCardBaseMult.push(eff.mult);

    const triggers = card.stamps.includes('ECHO') ? 2 : 1;
    for (let t = 0; t < triggers; t++) {
      if (eff.mult > 1 || eff.potBonus > 0) {
        payoutMultiplier *= eff.mult;
        potBonusChips += eff.potBonus;
        if (eff.label) {
          comboSteps.push(t === 1 ? `${eff.label} (ECHO)` : eff.label);
        }
        comboBeats.push({
          cardId: card.id,
          label: t === 1 ? `ECHO ${eff.tickLabel}` : eff.tickLabel,
          accent: eff.accent,
          pitchIndex: comboBeats.length,
          runningMultiplier: Math.min(999, Math.round(payoutMultiplier * 100) / 100),
          potDelta: eff.potBonus,
          isRetrigger: t === 1,
        });
      }
    }

    // Hollow Zero retriggers the card directly to its left!
    if (card.archetype === 'HOLLOW_ZERO' && i > 0) {
      const leftCard = cards[i - 1];
      const leftPrev = i > 1 ? perCardBaseMult[i - 2] : 1;
      const leftEff = singleCardEffect(leftCard, riggedCountInHand, leftPrev);
      if (leftEff.mult > 1 || leftEff.potBonus > 0) {
        payoutMultiplier *= leftEff.mult;
        potBonusChips += leftEff.potBonus;
        comboSteps.push(`Retrigger ${leftEff.label}`);
        comboBeats.push({
          cardId: leftCard.id,
          label: `RETRIG ${leftEff.tickLabel}`,
          accent: leftEff.accent,
          pitchIndex: comboBeats.length,
          runningMultiplier: Math.min(999, Math.round(payoutMultiplier * 100) / 100),
          potDelta: leftEff.potBonus,
          isRetrigger: true,
        });
      }
    }
  }

  let total = resolvedValues.reduce((acc, v) => acc + v, 0);

  // Optimize flex cards (Aces 11->1, Twin Split 8->3)
  let activeFlexCount = 0;
  if (flexReductions.length > 0 && total > 21) {
    const n = Math.min(flexReductions.length, 10);
    let bestMask = 0;
    let bestUnder = -Infinity;
    let lowestOver = Infinity;
    let lowestOverMask = 0;

    for (let mask = 0; mask < 1 << n; mask++) {
      let reduced = 0;
      for (let bit = 0; bit < n; bit++) {
        if (mask & (1 << bit)) {
          reduced += flexReductions[bit].delta;
        }
      }
      const candidate = total - reduced;
      if (candidate <= 21 && candidate > bestUnder) {
        bestUnder = candidate;
        bestMask = mask;
      }
      if (candidate > 21 && candidate < lowestOver) {
        lowestOver = candidate;
        lowestOverMask = mask;
      }
    }

    const chosenMask = bestUnder > -Infinity ? bestMask : lowestOverMask;
    for (let bit = 0; bit < n; bit++) {
      if (chosenMask & (1 << bit)) {
        const idx = flexReductions[bit].index;
        resolvedValues[idx] -= flexReductions[bit].delta;
        total -= flexReductions[bit].delta;
      } else {
        activeFlexCount += 1;
      }
    }
  } else {
    activeFlexCount = flexReductions.length;
  }

  // Apply Phantom Ink bust-shield on player hands
  let phantomTriggered = false;
  if (isPlayer && total > 21 && phantomIndices.length > 0) {
    for (let k = phantomIndices.length - 1; k >= 0 && total > 21; k--) {
      const idx = phantomIndices[k];
      if (resolvedValues[idx] > 0) {
        total -= resolvedValues[idx];
        resolvedValues[idx] = 0;
        phantomTriggered = true;
      }
    }
  }

  const hasHighAce = cards.some(
    (c, idx) => (c.rank === 'A' || c.archetype === 'BLOOD_ACE') && resolvedValues[idx] === 11
  );
  const isSoft = hasHighAce && total <= 21;
  const isBust = total > 21;
  const isNaturalBlackjack = cards.length === 2 && total === 21 && !cards.some((c) => c.fromSleeve);

  const cleanMult = Math.min(999, Math.round(payoutMultiplier * 100) / 100);

  let displayLabel: string;
  if (isBust) {
    displayLabel = `BUST · ${total}`;
  } else if (isNaturalBlackjack) {
    displayLabel = '21 · BLACKJACK';
  } else if (isSoft && total < 21) {
    displayLabel = `${total - 10} / ${total}`;
  } else if (
    activeFlexCount > 0 &&
    cards.some((c, i) => c.archetype === 'TWIN_SPLIT' && resolvedValues[i] === 8) &&
    total < 21
  ) {
    displayLabel = `${total - 5} / ${total}`;
  } else {
    displayLabel = `${total}`;
  }

  return {
    total,
    isSoft,
    isBust,
    isNaturalBlackjack,
    phantomTriggered,
    payoutMultiplier: cleanMult,
    potBonusChips,
    comboSteps,
    comboBeats,
    bloodRiskCount,
    resolvedValues,
    displayLabel,
  };
}
