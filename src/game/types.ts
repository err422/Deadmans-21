export type Suit = 'SPADES' | 'HEARTS' | 'DIAMONDS' | 'CLUBS';

export type StandardRank =
  | 'A'
  | '2'
  | '3'
  | '4'
  | '5'
  | '6'
  | '7'
  | '8'
  | '9'
  | '10'
  | 'J'
  | 'Q'
  | 'K';

export type CardArchetype =
  | 'STANDARD'
  | 'PARASITE'
  | 'HOLLOW_ZERO'
  | 'CHAIN_FOUR'
  | 'TWIN_SPLIT'
  | 'LEAD_WEIGHT'
  | 'MIRROR'
  | 'GILDED_SEVEN'
  | 'BLOOD_ACE'
  | 'LOAN_SHARK'
  | 'XRAY_JACK'
  | 'SHORT_FUSE';

export type CardStamp = 'GILDED' | 'ECHO' | 'MARKED' | 'PHANTOM' | 'BLOOD';

export type HouseCurseId =
  | 'NONE'
  | 'DEALER_WINS_TIES'
  | 'HITS_SOFT_17'
  | 'DOUBLE_ANTE'
  | 'SHADOW_SHOE'
  | 'SHORT_SHOE'
  | 'TITHE_POT';

export type DealerMood = 'IDLE' | 'INTRIGUED' | 'MOCKING' | 'RATTLED' | 'LETHAL';

export type GamePhase =
  | 'TITLE'
  | 'INTRO_WAIVER'
  | 'BETTING'
  | 'PLAYER_TURN'
  | 'DEALER_TURN'
  | 'HAND_RESULT'
  | 'BENCH'
  | 'GAME_OVER';

export type HandOutcome =
  | 'PLAYER_BLACKJACK'
  | 'PLAYER_WIN'
  | 'DEALER_BUST'
  | 'PUSH'
  | 'DEALER_WIN'
  | 'PLAYER_BUST';

export interface CardInstance {
  id: string;
  archetype: CardArchetype;
  rank: StandardRank | '-2' | '0' | '3/8' | '12' | '=';
  suit: Suit;
  stamps: CardStamp[];
  /** Whether this card entered the current hand via the player's Hidden Sleeve */
  fromSleeve?: boolean;
}

export interface ComboTriggerBeat {
  cardId: string;
  label: string;
  accent: 'amber' | 'crimson' | 'phosphor' | 'bone';
  pitchIndex: number;
  runningMultiplier: number;
  potDelta: number;
  isRetrigger?: boolean;
}

export interface HandEvaluation {
  total: number;
  isSoft: boolean;
  isBust: boolean;
  isNaturalBlackjack: boolean;
  phantomTriggered: boolean;
  payoutMultiplier: number;
  potBonusChips: number;
  comboSteps: string[];
  comboBeats: ComboTriggerBeat[];
  bloodRiskCount: number;
  resolvedValues: number[];
  displayLabel: string;
}

export interface BenchCardOffer {
  offerId: string;
  archetype: Exclude<CardArchetype, 'STANDARD'>;
  suit: Suit;
  bonusStamp?: CardStamp;
  chipCost: number;
  bloodCost: number;
  purchased: boolean;
}

export interface BenchStampOffer {
  offerId: string;
  stamp: CardStamp;
  chipCost: number;
  bloodCost: number;
  purchased: boolean;
}

export interface BenchState {
  cardOffers: BenchCardOffer[];
  stampOffers: BenchStampOffer[];
  burnCost: number;
  burnsRemaining: number;
  rerollCost: number;
  rerollCount: number;
  roundClearedNote: string;
}

export interface HandResolutionSummary {
  outcome: HandOutcome;
  playerTotal: number;
  dealerTotal: number;
  wager: number;
  multiplier: number;
  potBonusChips: number;
  comboSteps: string[];
  comboBeats: ComboTriggerBeat[];
  netChips: number;
  vitalDelta: number;
  headline: string;
  subline: string;
  quotaClearedNext?: boolean;
  quotaFailedNext?: boolean;
}

export type GameEventType =
  | 'WAIVER_SIGNED'
  | 'CARD_DEALT'
  | 'SLEEVE_SLIPPED'
  | 'BELL_RING'
  | 'CHIP_BET'
  | 'ALL_IN'
  | 'PLAYER_WIN'
  | 'BLACKJACK'
  | 'PLAYER_BUST'
  | 'DEALER_BUST'
  | 'PUSH'
  | 'VITAL_LOST'
  | 'QUOTA_CLEARED'
  | 'STAMP_APPLIED'
  | 'CARD_BURNED'
  | 'SHORT_FUSE_BURN'
  | 'CHIP_SIPHON';

export interface GameEvent {
  type: GameEventType;
  detail?: string;
}

export interface RunStats {
  handsPlayed: number;
  handsWon: number;
  blackjacks: number;
  peakChips: number;
  biggestPayout: number;
  highestMultiplier: number;
  sleeveSlips: number;
  cardsRigged: number;
  cardsBurned: number;
}

export interface RunState {
  phase: GamePhase;
  runSeed: string;
  rngState: number;
  cycle: number;
  handInCycle: number;
  handsPerCycle: number;
  chips: number;
  debtQuota: number;
  minAnte: number;
  vitals: number;
  maxVitals: number;
  currentWager: number;
  activeCurse: HouseCurseId;
  masterShoe: CardInstance[];
  drawPile: CardInstance[];
  discardPile: CardInstance[];
  /** Consumable personal cards tucked under the table in your sleeve (disappear when slipped!) */
  sleeveCards: CardInstance[];
  maxSleeveSize: number;
  playerHand: CardInstance[];
  dealerHand: CardInstance[];
  dealerHoleRevealed: boolean;
  bustSaveWindow: boolean;
  lastBurnedCard: CardInstance | null;
  dealerMood: DealerMood;
  dealerWhisper: string;
  lastResolution: HandResolutionSummary | null;
  bench: BenchState | null;
  stats: RunStats;
  events: GameEvent[];
  nextIdSeq: number;
}

export interface RunRecord {
  id: string;
  seed: string;
  cycle: number;
  peakChips: number;
  biggestPayout: number;
  highestMultiplier: number;
  handsWon: number;
  timestamp: number;
}

export interface HighScoreLedger {
  bestCycle: number;
  bestPeakChips: number;
  bestPayout: number;
  bestMultiplier: number;
  totalRuns: number;
  recentRuns: RunRecord[];
}
