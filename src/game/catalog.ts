import type { CardArchetype, CardStamp, DealerMood, HouseCurseId, Suit } from './types';

export interface ArchetypeMeta {
  archetype: CardArchetype;
  name: string;
  shortTag: string;
  rankLabel: string;
  description: string;
  accent: 'bone' | 'amber' | 'crimson' | 'phosphor';
  baseCost: number;
  bloodCost: number;
  isCustom: boolean;
}

export interface StampMeta {
  stamp: CardStamp;
  name: string;
  badge: string;
  description: string;
  accent: 'amber' | 'crimson' | 'phosphor';
  baseCost: number;
  bloodCost: number;
}

export interface HouseCurseMeta {
  id: HouseCurseId;
  name: string;
  description: string;
}

export const SUIT_SYMBOLS: Record<Suit, string> = {
  SPADES: '♠',
  HEARTS: '♥',
  DIAMONDS: '♦',
  CLUBS: '♣',
};

export const IS_RED_SUIT: Record<Suit, boolean> = {
  SPADES: false,
  HEARTS: true,
  DIAMONDS: true,
  CLUBS: false,
};

export const ARCHETYPE_CATALOG: Record<CardArchetype, ArchetypeMeta> = {
  STANDARD: {
    archetype: 'STANDARD',
    name: 'Standard Card',
    shortTag: 'STD',
    rankLabel: 'STD',
    description: 'Unaltered house card.',
    accent: 'bone',
    baseCost: 0,
    bloodCost: 0,
    isCustom: false,
  },
  PARASITE: {
    archetype: 'PARASITE',
    name: 'Parasite',
    shortTag: '-2 · +$30',
    rankLabel: '-2',
    description: 'Subtracts 2 from hand total & adds +$30 pot. Clutch-saves a 22–23 bust from your sleeve.',
    accent: 'phosphor',
    baseCost: 90,
    bloodCost: 1,
    isCustom: true,
  },
  HOLLOW_ZERO: {
    archetype: 'HOLLOW_ZERO',
    name: 'Hollow Zero',
    shortTag: '0 · ×1.5 + RETRIG',
    rankLabel: '0',
    description: 'Worth 0. Grants ×1.5 mult AND retriggers the card immediately to its left!',
    accent: 'phosphor',
    baseCost: 110,
    bloodCost: 1,
    isCustom: true,
  },
  CHAIN_FOUR: {
    archetype: 'CHAIN_FOUR',
    name: 'Chain Four',
    shortTag: '4 · ×1.5/RIG',
    rankLabel: '4',
    description: 'Worth 4. Multiplies payout by ×1.5 for EVERY custom or stamped card in your hand.',
    accent: 'amber',
    baseCost: 120,
    bloodCost: 1,
    isCustom: true,
  },
  TWIN_SPLIT: {
    archetype: 'TWIN_SPLIT',
    name: 'Twin Split',
    shortTag: '3/8 · ×1.4',
    rankLabel: '3/8',
    description: 'Flexes automatically between 3 and 8 for the strongest non-bust total, plus ×1.4 mult.',
    accent: 'amber',
    baseCost: 95,
    bloodCost: 1,
    isCustom: true,
  },
  LEAD_WEIGHT: {
    archetype: 'LEAD_WEIGHT',
    name: 'Lead Weight',
    shortTag: '12 · ×3.5',
    rankLabel: '12',
    description: 'Brutal 12-value trap in the Shared Shoe. Wrecks the Dealer—or pays ×3.5 if you survive holding it.',
    accent: 'crimson',
    baseCost: 115,
    bloodCost: 1,
    isCustom: true,
  },
  MIRROR: {
    archetype: 'MIRROR',
    name: 'Cracked Mirror',
    shortTag: '= · COPY MULT',
    rankLabel: '=',
    description: 'Copies BOTH the numeric value AND the multiplier of the card directly to its left!',
    accent: 'amber',
    baseCost: 125,
    bloodCost: 1,
    isCustom: true,
  },
  GILDED_SEVEN: {
    archetype: 'GILDED_SEVEN',
    name: 'Gilded Seven',
    shortTag: '7 · ×2.0',
    rankLabel: '7',
    description: 'Worth 7. Doubles the hand multiplier (×2.0)—explodes when chained with Mirror or Echo.',
    accent: 'amber',
    baseCost: 115,
    bloodCost: 1,
    isCustom: true,
  },
  BLOOD_ACE: {
    archetype: 'BLOOD_ACE',
    name: 'Blood Ace',
    shortTag: 'A · ×3.0!',
    rankLabel: 'A',
    description: 'Flexible 1 or 11. Triples payout (×3.0) on win, but shatters 1 Vital bulb if you lose holding it.',
    accent: 'crimson',
    baseCost: 130,
    bloodCost: 1,
    isCustom: true,
  },
  LOAN_SHARK: {
    archetype: 'LOAN_SHARK',
    name: 'Loan Shark',
    shortTag: '5 · +$100',
    rankLabel: '5',
    description: 'Worth 5. Immediately pays +$100 on draw to you—or skims -$60 if the Dealer draws it.',
    accent: 'amber',
    baseCost: 105,
    bloodCost: 1,
    isCustom: true,
  },
  XRAY_JACK: {
    archetype: 'XRAY_JACK',
    name: 'X-Ray Jack',
    shortTag: '10 · EYE · ×1.3',
    rankLabel: 'J',
    description: 'Worth 10. Always visible through the card back in the Dealer’s hole slot, plus ×1.3 mult.',
    accent: 'phosphor',
    baseCost: 85,
    bloodCost: 1,
    isCustom: true,
  },
  SHORT_FUSE: {
    archetype: 'SHORT_FUSE',
    name: 'Short Fuse',
    shortTag: '4 · BURN · ×1.75',
    rankLabel: '4',
    description: 'Worth 4. Immediately torches the top card of the shoe on draw and grants ×1.75 mult.',
    accent: 'crimson',
    baseCost: 95,
    bloodCost: 1,
    isCustom: true,
  },
};

export const DRAFTABLE_ARCHETYPES: Exclude<CardArchetype, 'STANDARD'>[] = [
  'PARASITE',
  'HOLLOW_ZERO',
  'CHAIN_FOUR',
  'TWIN_SPLIT',
  'LEAD_WEIGHT',
  'MIRROR',
  'GILDED_SEVEN',
  'BLOOD_ACE',
  'LOAN_SHARK',
  'XRAY_JACK',
  'SHORT_FUSE',
];

export const STAMP_CATALOG: Record<CardStamp, StampMeta> = {
  GILDED: {
    stamp: 'GILDED',
    name: 'Gilded Foil',
    badge: '×1.5',
    description: 'Multiplies winning hand payout by ×1.5 (stacks multiplicatively).',
    accent: 'amber',
    baseCost: 90,
    bloodCost: 1,
  },
  ECHO: {
    stamp: 'ECHO',
    name: 'Echo Seal',
    badge: 'ECHO',
    description: 'Triggers this card’s multiplier and pot bonus a SECOND time in the combo chain!',
    accent: 'amber',
    baseCost: 135,
    bloodCost: 1,
  },
  MARKED: {
    stamp: 'MARKED',
    name: 'Marked Back',
    badge: 'EYE',
    description: 'Bleeds through the back so you always see it when dealt as the Dealer’s hole card.',
    accent: 'phosphor',
    baseCost: 65,
    bloodCost: 1,
  },
  PHANTOM: {
    stamp: 'PHANTOM',
    name: 'Phantom Ink',
    badge: 'SAFE',
    description: 'If this card would push your hand over 21, its value collapses to 0 instead of busting.',
    accent: 'phosphor',
    baseCost: 110,
    bloodCost: 1,
  },
  BLOOD: {
    stamp: 'BLOOD',
    name: 'Blood Seal',
    badge: '×2.5!',
    description: 'Massive ×2.5 win multiplier, but losing a hand holding it shatters 1 Vital bulb.',
    accent: 'crimson',
    baseCost: 100,
    bloodCost: 1,
  },
};

export const ALL_STAMPS: CardStamp[] = ['GILDED', 'ECHO', 'MARKED', 'PHANTOM', 'BLOOD'];

export const HOUSE_CURSES: Record<HouseCurseId, HouseCurseMeta> = {
  NONE: {
    id: 'NONE',
    name: 'Standard Rules',
    description: 'Dealer stands on all 17s. Pushes return your wager.',
  },
  HITS_SOFT_17: {
    id: 'HITS_SOFT_17',
    name: 'Hungry Dealer',
    description: 'Dealer hits on Soft 17, hunting higher totals.',
  },
  DEALER_WINS_TIES: {
    id: 'DEALER_WINS_TIES',
    name: 'House Takes Ties',
    description: 'Equal totals now count as a Dealer victory.',
  },
  DOUBLE_ANTE: {
    id: 'DOUBLE_ANTE',
    name: 'Predatory Ante',
    description: 'Minimum ante is doubled this round.',
  },
  SHADOW_SHOE: {
    id: 'SHADOW_SHOE',
    name: 'No Safe Harbour',
    description: 'Dealer hits Soft 17 and pushes below 21 go to the house.',
  },
  SHORT_SHOE: {
    id: 'SHORT_SHOE',
    name: 'Cut Shoe',
    description: '6 random cards are burned unseen from the shoe before the round starts.',
  },
  TITHE_POT: {
    id: 'TITHE_POT',
    name: 'Blood Tithe',
    description: 'Minimum ante climbs by +$15, but every winning hand pays an extra +$25 bounty.',
  },
};

export const DEALER_WHISPERS: Record<DealerMood, string[]> = {
  IDLE: [
    'Toss your chips onto the felt.',
    'Four hands to clear the meter.',
    'Count the shoe. It remembers.',
  ],
  INTRIGUED: [
    'All in? Your knuckles are white.',
    'Heavy stack. Let us see what surfaces.',
    'The lamp dims when you bet it all.',
  ],
  MOCKING: [
    'Over twenty-one. Pay the dark.',
    'You built this shoe yourself.',
    'One bulb closer to black.',
  ],
  RATTLED: [
    'Keep both wrists on the wood.',
    'That card was not in my shoe.',
    'What did you slide from your cuff?',
  ],
  LETHAL: [
    'Twenty-one. Hand it over.',
    'Hear the glass crack?',
    'The debt climbs either way.',
  ],
};

export function pickWhisper(mood: DealerMood, seedIndex: number): string {
  const pool = DEALER_WHISPERS[mood];
  return pool[Math.abs(seedIndex) % pool.length];
}
