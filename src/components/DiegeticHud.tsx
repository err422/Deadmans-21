import React, { useState } from 'react';
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  BookOpen,
  Eye,
  Layers,
  Pause,
  RefreshCw,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { soundEngine } from '../game/audio';
import { ARCHETYPE_CATALOG, HOUSE_CURSES } from '../game/catalog';
import { evaluateHand, isCardMarkedVisible } from '../game/evaluator';
import { generateSeedCode } from '../game/rng';
import type { ComboTriggerBeat, HighScoreLedger, RunState } from '../game/types';
import type { CameraViewMode, HoverTargetInfo } from '../three/BasementScene';

interface DiegeticHudProps {
  run: RunState;
  ledger: HighScoreLedger;
  viewMode: CameraViewMode;
  hoverTarget: HoverTargetInfo | null;
  muted: boolean;
  menuSeed: string;
  activeComboBeat: ComboTriggerBeat | null;
  onChangeMenuSeed: (seed: string) => void;
  onStart: () => void;
  onSignWaiver: () => void;
  onSkipWaiver: () => void;
  onToggleSleeveView: () => void;
  onSlipParasite: (cardId: string) => void;
  onDeclineBustSave: () => void;
  onAdjustWager: (delta: number) => void;
  onAllIn: () => void;
  onDeal: () => void;
  onHit: () => void;
  onStand: () => void;
  onDouble: () => void;
  onNextHand: () => void;
  onOpenShoe: () => void;
  onOpenRules: () => void;
  onToggleMute: () => void;
  onOpenPause: () => void;
  onRerollBench: () => void;
  onReturnToTableFromBench: () => void;
}

const ACCENT_CLASS: Record<NonNullable<HoverTargetInfo['accent']>, string> = {
  amber: 'text-[#ebb156]',
  crimson: 'text-[#eb6b71]',
  phosphor: 'text-[#9bd195]',
  bone: 'text-[#f0e8d4]',
};

export const DiegeticHud: React.FC<DiegeticHudProps> = ({
  run,
  ledger,
  viewMode,
  hoverTarget,
  muted,
  menuSeed,
  activeComboBeat,
  onChangeMenuSeed,
  onStart,
  onSignWaiver,
  onSkipWaiver,
  onToggleSleeveView,
  onSlipParasite,
  onDeclineBustSave,
  onAdjustWager,
  onAllIn,
  onDeal,
  onHit,
  onStand,
  onDouble,
  onNextHand,
  onOpenShoe,
  onOpenRules,
  onToggleMute,
  onOpenPause,
  onRerollBench,
  onReturnToTableFromBench,
}) => {
  const [hoveredMenuIdx, setHoveredMenuIdx] = useState<number>(0);
  const [editingSeed, setEditingSeed] = useState(false);

  // ---------------------------------------------------------------------------
  // 1. BUCKSHOT ROULETTE-STYLE MAIN MENU (Stark PS1 terminal over tumbling 3D chips)
  // ---------------------------------------------------------------------------
  if (run.phase === 'TITLE') {
    const hoverItem = (idx: number) => {
      if (hoveredMenuIdx !== idx) {
        setHoveredMenuIdx(idx);
        soundEngine.playMenuTick();
      }
    };

    return (
      <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between px-6 sm:px-14 pt-safe pb-safe">
        <div className="h-4" />

        {/* Stark distressed Buckshot-style title + raw text-only command stack */}
        <div className="flex flex-col items-center justify-center text-center my-auto">
          <h1
            className="animate-menu-flicker font-display text-[clamp(3.2rem,11vw,6.8rem)] font-bold uppercase tracking-[0.14em] leading-[0.88] text-[#e6dec9]"
            style={{
              textShadow: '0 4px 28px rgba(0,0,0,0.95), 0 0 2px rgba(230,222,201,0.35)',
            }}
          >
            DEADMAN&apos;S <span className="text-[#c62b32]">21</span>
          </h1>

          <nav
            aria-label="Main Menu"
            className="mt-10 sm:mt-14 flex flex-col items-center gap-3.5 sm:gap-4 font-mono"
          >
            <button
              type="button"
              data-start="true"
              onMouseEnter={() => hoverItem(0)}
              onFocus={() => hoverItem(0)}
              onClick={() => {
                soundEngine.playMenuTick();
                onStart();
              }}
              className={`pointer-events-auto min-h-[44px] px-4 text-lg sm:text-xl uppercase tracking-[0.26em] transition-colors cursor-pointer ${
                hoveredMenuIdx === 0
                  ? 'text-[#f2ead6]'
                  : 'text-[#9d9684] hover:text-[#f2ead6]'
              }`}
              style={{ textShadow: '0 2px 12px rgba(0,0,0,0.95)' }}
            >
              <span className="inline-block w-5 text-left text-[#c62b32]">
                {hoveredMenuIdx === 0 ? '>' : ''}
              </span>
              START
            </button>

            <button
              type="button"
              onMouseEnter={() => hoverItem(1)}
              onFocus={() => hoverItem(1)}
              onClick={() => {
                soundEngine.playMenuTick();
                onOpenRules();
              }}
              className={`pointer-events-auto min-h-[44px] px-4 text-sm sm:text-base uppercase tracking-[0.24em] transition-colors cursor-pointer ${
                hoveredMenuIdx === 1
                  ? 'text-[#f2ead6]'
                  : 'text-[#8e8877] hover:text-[#f2ead6]'
              }`}
              style={{ textShadow: '0 2px 12px rgba(0,0,0,0.95)' }}
            >
              <span className="inline-block w-5 text-left text-[#c62b32]">
                {hoveredMenuIdx === 1 ? '>' : ''}
              </span>
              RULES
            </button>

            <button
              type="button"
              onMouseEnter={() => hoverItem(2)}
              onFocus={() => hoverItem(2)}
              onClick={() => {
                soundEngine.playMenuTick();
                onToggleMute();
              }}
              className={`pointer-events-auto min-h-[44px] px-4 text-sm sm:text-base uppercase tracking-[0.24em] transition-colors cursor-pointer ${
                hoveredMenuIdx === 2
                  ? 'text-[#f2ead6]'
                  : 'text-[#8e8877] hover:text-[#f2ead6]'
              }`}
              style={{ textShadow: '0 2px 12px rgba(0,0,0,0.95)' }}
            >
              <span className="inline-block w-5 text-left text-[#c62b32]">
                {hoveredMenuIdx === 2 ? '>' : ''}
              </span>
              AUDIO: {muted ? 'OFF' : 'ON'}
            </button>

            <div
              onMouseEnter={() => hoverItem(3)}
              className="pointer-events-auto flex items-center gap-2 min-h-[44px] px-4 text-xs sm:text-sm uppercase tracking-[0.22em]"
              style={{ textShadow: '0 2px 12px rgba(0,0,0,0.95)' }}
            >
              <span className="inline-block w-5 text-left text-[#c62b32]">
                {hoveredMenuIdx === 3 ? '>' : ''}
              </span>
              <span className={hoveredMenuIdx === 3 ? 'text-[#e6dec9]' : 'text-[#847e6e]'}>
                SEED:
              </span>
              {editingSeed ? (
                <input
                  type="text"
                  value={menuSeed}
                  maxLength={9}
                  autoFocus
                  onChange={(e) => onChangeMenuSeed(e.target.value.toUpperCase())}
                  onBlur={() => setEditingSeed(false)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === 'Escape') {
                      setEditingSeed(false);
                    }
                  }}
                  aria-label="Run Seed"
                  className="w-24 bg-[#0b0d0b] border-b border-[#d89a3c] text-[#f0e8d4] px-1 py-0.5 text-center font-mono text-xs sm:text-sm uppercase tracking-[0.18em] focus:outline-none"
                />
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    soundEngine.playMenuTick();
                    setEditingSeed(true);
                  }}
                  className="text-[#d89a3c] hover:text-[#f0c778] border-b border-transparent hover:border-[#d89a3c] tracking-[0.18em] cursor-pointer"
                >
                  {menuSeed}
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  soundEngine.playMenuTick();
                  onChangeMenuSeed(generateSeedCode());
                }}
                title="Roll random run seed"
                className="ml-1 text-[11px] text-[#7c7668] hover:text-[#e6dec9] cursor-pointer"
              >
                [RND]
              </button>
            </div>
          </nav>
        </div>

        {/* Quiet raw bottom industrial ledger stamp */}
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 font-mono text-[10px] sm:text-[11px] uppercase tracking-[0.18em] text-[#7c7669] tabular-nums">
          {ledger.totalRuns > 0 ? (
            <span>
              BEST ROUND {ledger.bestCycle} // PEAK ${ledger.bestPeakChips.toLocaleString()} //
              BEST CHAIN ×{ledger.bestMultiplier.toFixed(1)}
            </span>
          ) : (
            <span>TABLE 04 // BASEMENT DEBT LEDGER</span>
          )}
          <span className="hidden sm:inline">[ENTER] START</span>
        </div>
      </div>
    );
  }

  // ---------------------------------------------------------------------------
  // 2. BUCKSHOT DEBT WAIVER INTRO OVERLAY (Minimal sign prompt over 3D clipboard)
  // ---------------------------------------------------------------------------
  if (run.phase === 'INTRO_WAIVER') {
    return (
      <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between px-4 sm:px-7 pt-safe pb-safe">
        <div className="flex items-start justify-between">
          <div className="font-mono text-[10px] sm:text-[11px] uppercase tracking-[0.2em] text-[#8f8877]">
            SEED // {run.runSeed}
          </div>
          <button
            type="button"
            tabIndex={-1}
            onClick={onSkipWaiver}
            className="pointer-events-auto px-3 py-1.5 font-mono text-[11px] uppercase tracking-[0.18em] text-[#9c9584] hover:text-[#f0e8d4] cursor-pointer"
          >
            [ESC] SKIP
          </button>
        </div>

        <div className="flex flex-col items-center gap-2 pb-3 sm:pb-5 text-center">
          <p
            className="font-sans text-xs sm:text-sm italic text-[#d5cebc]"
            style={{ textShadow: '0 2px 10px rgba(0,0,0,0.95)' }}
          >
            “{run.dealerWhisper}”
          </p>
          <button
            type="button"
            onClick={onSignWaiver}
            className="pointer-events-auto min-h-[44px] px-6 py-2 bg-[#090b09]/88 border border-[#6a5b3c] hover:border-[#d89a3c] text-[#f0e8d4] font-mono text-xs sm:text-sm uppercase tracking-[0.2em] transition-colors cursor-pointer"
          >
            Click Waiver or Press [Space] to Sign
          </button>
        </div>
      </div>
    );
  }

  // ---------------------------------------------------------------------------
  // 3. ACTIVE PLAY & HYDRAULIC RIG DIEGETIC OVERLAYS
  // ---------------------------------------------------------------------------
  const isBench = run.phase === 'BENCH';
  const showHandTotals =
    !isBench &&
    (run.phase === 'PLAYER_TURN' ||
      run.phase === 'DEALER_TURN' ||
      run.phase === 'HAND_RESULT');

  const playerEval = evaluateHand(run.playerHand, { isPlayer: true });
  const visibleDealerCards = run.dealerHoleRevealed
    ? run.dealerHand
    : run.dealerHand.slice(0, 1);
  const dealerEval = evaluateHand(visibleDealerCards, { isPlayer: false });
  const holeCard = !run.dealerHoleRevealed ? run.dealerHand[1] : undefined;
  const holeMarked = holeCard ? isCardMarkedVisible(holeCard) : false;

  const parasiteCard = run.bustSaveWindow
    ? run.sleeveCards.find((c) => c.archetype === 'PARASITE')
    : undefined;

  const canUseSleeveNow =
    (run.phase === 'PLAYER_TURN' || run.bustSaveWindow) && run.sleeveCards.length > 0;

  const activeCurseMeta = run.activeCurse !== 'NONE' ? HOUSE_CURSES[run.activeCurse] : null;
  const riggedShoeCount = run.masterShoe.filter(
    (c) => c.archetype !== 'STANDARD' || c.stamps.length > 0
  ).length;

  let idleHint = '';
  if (isBench) {
    idleHint =
      'HYDRAULIC TABLE RIG — Draft cards, imprint brass stamps, or burn ash · [R] Reroll Rig · [Space] Slam Red Button';
  } else if (viewMode === 'SLEEVE') {
    idleHint =
      run.sleeveCards.length === 0
        ? 'HIDDEN SLEEVE IS EMPTY — Restock custom cards at the Table Rig after Round clearance · Press [Tab] to look up'
        : run.phase === 'PLAYER_TURN' || run.bustSaveWindow
          ? 'HIDDEN SLEEVE — Hover a card to lift · Click or press [1–3] to slip onto felt (consumed permanently) · [Tab] to look up'
          : 'HIDDEN SLEEVE — Inspecting tucked cards · Press [Tab] to look back at the table';
  } else if (run.phase === 'BETTING') {
    idleHint = `WAGER $${run.currentWager.toLocaleString()} — Click chip stacks to adjust bet · Click the Card Shoe to deal [Space]`;
  } else if (run.phase === 'PLAYER_TURN') {
    idleHint =
      'Click Card Shoe to Hit [H] · Ring Brass Bell to Stand [S] · Click ×2 Coin to Double [D] · [Tab] Hidden Sleeve';
  } else if (run.phase === 'DEALER_TURN') {
    idleHint = 'The Dealer turns the hole card...';
  } else if (run.phase === 'HAND_RESULT') {
    idleHint = 'Click the Card Shoe or press [Space] to continue';
  }

  const canDoubleNow =
    run.phase === 'PLAYER_TURN' &&
    !run.bustSaveWindow &&
    run.playerHand.length === 2 &&
    run.chips >= run.currentWager;

  return (
    <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between px-3 sm:px-5 pt-safe pb-safe">
      {/* TOP ROW: Compact Mobile Stats / Bench Ledger + Dealer Whisper + Utility Icons */}
      <div className="flex items-start justify-between gap-2 sm:gap-4">
        {/* Top-left: Bench Ledger / House Curse / Compact Mobile CRT Mirror */}
        <div className="flex flex-col gap-1 min-w-0 flex-1 md:flex-none md:min-w-[200px]">
          {isBench ? (
            <div className="bg-[#090c0a]/84 border border-[#3a2829] px-2.5 sm:px-3 py-1 font-mono text-[10px] sm:text-xs tabular-nums leading-tight">
              <div className="text-[#e35b61] font-semibold uppercase tracking-wider">
                <span className="md:hidden">Rig · Round {run.cycle + 1}</span>
                <span className="hidden md:inline">
                  Table Rig Open · Next: Round {run.cycle + 1}
                </span>
              </div>
              <div className="text-[#e6dec9] mt-0.5">
                <span className="md:hidden">
                  <strong>${run.chips.toLocaleString()}</strong> · ♥{run.vitals}/{run.maxVitals} ·
                  Slv {run.sleeveCards.length}/{run.maxSleeveSize}
                </span>
                <span className="hidden md:inline">
                  Bankroll <strong>${run.chips.toLocaleString()}</strong> · Vitals{' '}
                  <strong className={run.vitals <= 1 ? 'text-[#e35b61]' : 'text-[#e6dec9]'}>
                    {run.vitals}/{run.maxVitals}
                  </strong>{' '}
                  · Sleeve <strong>{run.sleeveCards.length}/{run.maxSleeveSize}</strong>
                </span>
              </div>
            </div>
          ) : (
            <>
              <div className="md:hidden bg-[#090c0a]/80 border border-[#2a322b] px-2.5 py-1 font-mono text-[10px] tabular-nums leading-tight text-[#e6dec9]">
                <div className="flex items-center gap-1.5">
                  <span className="text-[#d89a3c] font-bold">${run.chips.toLocaleString()}</span>
                  <span className="text-[#8d8676]">/ ${run.debtQuota.toLocaleString()}</span>
                  <span className="text-[#e35b61] ml-auto font-bold">
                    ♥ {run.vitals}/{run.maxVitals}
                  </span>
                </div>
                <div className="text-[#9e9786] mt-0.5">
                  ROUND {run.cycle} · HAND {run.handInCycle}/{run.handsPerCycle}
                </div>
              </div>

              {activeCurseMeta && (
                <div className="bg-[#180a0b]/82 border border-[#5a2225] px-2.5 sm:px-3 py-1 font-mono text-[10px] sm:text-[11px] text-[#f0a5a9] leading-snug">
                  <span className="uppercase tracking-wider font-semibold text-[#e35b61]">
                    Curse · {activeCurseMeta.name}
                  </span>
                  <span className="hidden sm:inline">: {activeCurseMeta.description}</span>
                </div>
              )}
            </>
          )}
        </div>

        {/* Top-center: Quiet Dealer Whisper / Round-Cleared Note */}
        <div className="hidden md:flex flex-col items-center max-w-xl text-center">
          {run.dealerWhisper && (
            <p
              className="px-4 py-1 bg-[#070807]/62 font-sans text-xs sm:text-sm italic text-[#d5cebc] tracking-wide"
              style={{ textShadow: '0 1px 6px rgba(0,0,0,0.95)' }}
            >
              “{run.dealerWhisper}”
            </p>
          )}
          {isBench && run.bench?.roundClearedNote && (
            <div className="mt-1 font-mono text-[11px] text-[#9bd195] bg-[#090d0a]/75 px-3 py-0.5">
              {run.bench.roundClearedNote}
            </div>
          )}
        </div>

        {/* Top-right: Quick Deck-Rig Preview Badge + Utility Icons */}
        <div className="flex items-center justify-end gap-1.5 shrink-0 md:min-w-[200px]">
          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onOpenShoe();
            }}
            aria-label={`Inspect Shared Shoe (${run.drawPile.length} cards left, ${riggedShoeCount} rigged)`}
            title={`Shared Shoe: ${run.drawPile.length} left · ${riggedShoeCount} rigged cards [I]`}
            className="pointer-events-auto flex items-center gap-1.5 h-10 sm:h-8 px-2.5 border border-[#3a433b]/70 bg-[#0b0e0c]/78 text-[#d8d0bc] hover:border-[#d89a3c] hover:text-[#f5eedc] font-mono text-[11px] transition-colors cursor-pointer"
          >
            <Layers className="h-3.5 w-3.5 text-[#d89a3c]" />
            <span className="tabular-nums">{run.drawPile.length}</span>
            {riggedShoeCount > 0 && (
              <span className="hidden sm:inline border-l border-[#333c34] pl-1.5 text-[10px] text-[#9bd195] tabular-nums">
                RIG {riggedShoeCount}
              </span>
            )}
          </button>

          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onOpenRules();
            }}
            aria-label="How to Play"
            title="Rules & Card Catalog [?]"
            className="pointer-events-auto flex h-10 w-10 sm:h-8 sm:w-8 items-center justify-center border border-[#3a433b]/70 bg-[#0b0e0c]/78 text-[#d8d0bc] hover:border-[#d89a3c] hover:text-[#f5eedc] transition-colors cursor-pointer"
          >
            <BookOpen className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleMute();
            }}
            aria-label={muted ? 'Unmute audio' : 'Mute audio'}
            title="Toggle Audio [M]"
            className="pointer-events-auto flex h-10 w-10 sm:h-8 sm:w-8 items-center justify-center border border-[#3a433b]/70 bg-[#0b0e0c]/78 text-[#d8d0bc] hover:border-[#d89a3c] hover:text-[#f5eedc] transition-colors cursor-pointer"
          >
            {muted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
          </button>

          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onOpenPause();
            }}
            aria-label="Pause"
            title="Pause [P / Esc]"
            className="pointer-events-auto flex h-10 w-10 sm:h-8 sm:w-8 items-center justify-center border border-[#3a433b]/70 bg-[#0b0e0c]/78 text-[#d8d0bc] hover:border-[#d89a3c] hover:text-[#f5eedc] transition-colors cursor-pointer"
          >
            <Pause className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* MIDDLE FLOATING DIEGETIC CALLOUTS */}
      <div className="flex flex-1 flex-col items-center justify-between py-3">
        {/* Dealer total whisper-tag */}
        <div className="min-h-[28px]">
          {showHandTotals && viewMode === 'TABLE' && (
            <div className="flex items-center gap-2 bg-[#070907]/72 px-3 py-0.5 font-mono text-xs tabular-nums text-[#cfc7b4]">
              <span className="text-[#9e9786] uppercase tracking-wider text-[10px]">Dealer</span>
              <span className="font-display text-xl font-bold text-[#ece4d0] leading-none">
                {run.dealerHoleRevealed ? dealerEval.total : `${dealerEval.total} + ?`}
              </span>
              {holeMarked && holeCard && (
                <span className="text-[#8eb689] text-[10px] font-semibold">
                  [MARKED: {ARCHETYPE_CATALOG[holeCard.archetype].shortTag || holeCard.rank}]
                </span>
              )}
              {run.dealerHoleRevealed && dealerEval.isBust && (
                <span className="text-[#9bd195] text-[10px] font-bold uppercase">BUST</span>
              )}
            </div>
          )}
        </div>

        {/* Upper-center Settlement Banner, Bust-Save Bar & Sequential Balatro Combo Tick */}
        <div className="flex flex-col items-center gap-2 mb-auto mt-1">
          {run.bustSaveWindow && parasiteCard && (
            <div className="pointer-events-auto flex flex-col items-center gap-2 border border-[#c62b32] bg-[#16090a]/94 px-6 py-3 shadow-[0_14px_40px_rgba(0,0,0,0.92)]">
              <div className="font-mono text-xs uppercase tracking-widest text-[#f28a90]">
                BUSTED AT {playerEval.total} — PARASITE SAVE AVAILABLE
              </div>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => onSlipParasite(parasiteCard.id)}
                  className="px-5 py-1.5 bg-[#c62b32] hover:bg-[#dc3941] text-[#f8f3e6] font-display text-xl font-bold uppercase tracking-wider cursor-pointer"
                >
                  Slip Parasite (-2) &amp; Survive
                </button>
                <button
                  type="button"
                  onClick={onDeclineBustSave}
                  className="px-4 py-1.5 bg-[#1a1f1b] hover:bg-[#252c26] border border-[#3a433b] font-mono text-xs text-[#c7bfa8] cursor-pointer"
                >
                  Accept Bust
                </button>
              </div>
            </div>
          )}

          {run.phase === 'HAND_RESULT' && run.lastResolution && viewMode === 'TABLE' && (
            <div className="flex flex-col items-center bg-[#080b09]/88 border-y border-[#3a433b] px-6 py-2 text-center shadow-[0_8px_24px_rgba(0,0,0,0.85)]">
              <div
                className={`font-display-stroke text-3xl font-bold uppercase tracking-wide leading-none ${
                  run.lastResolution.netChips > 0
                    ? 'text-[#d89a3c]'
                    : run.lastResolution.netChips < 0
                      ? 'text-[#e35b61]'
                      : 'text-[#e6dec9]'
                }`}
              >
                {run.lastResolution.headline}
                {run.lastResolution.netChips !== 0 && (
                  <span className="ml-2.5 tabular-nums">
                    {run.lastResolution.netChips > 0
                      ? `+$${run.lastResolution.netChips.toLocaleString()}`
                      : `-$${Math.abs(run.lastResolution.netChips).toLocaleString()}`}
                  </span>
                )}
              </div>
              <div className="mt-0.5 font-mono text-[11px] text-[#cfc7b4]">
                {run.lastResolution.subline}
              </div>
              {run.lastResolution.comboSteps.length > 0 && (
                <div className="mt-1 flex flex-wrap justify-center gap-1.5 font-mono text-[10px] text-[#ebb156]">
                  {run.lastResolution.comboSteps.map((step: string, i: number) => (
                    <span key={`${step}-${i}`} className="bg-[#1b160d] px-1.5 py-0.5">
                      {step}
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Sequential Balatro-style Pop-Up Combo Trigger Beat */}
          {activeComboBeat && viewMode === 'TABLE' && (
            <div
              key={`${activeComboBeat.cardId}_${activeComboBeat.pitchIndex}`}
              className="animate-combo-tick flex items-center gap-2.5 bg-[#090c0a]/92 border border-[#5d4620] px-4 py-1.5 shadow-[0_10px_28px_rgba(0,0,0,0.9)]"
            >
              <span
                className={`font-display text-2xl font-bold uppercase tracking-wider leading-none ${
                  ACCENT_CLASS[activeComboBeat.accent]
                }`}
              >
                {activeComboBeat.label}
              </span>
              <span className="font-mono text-xs font-bold text-[#f0e8d4] tabular-nums border-l border-[#363d37] pl-2.5">
                ×{activeComboBeat.runningMultiplier.toFixed(1)}
              </span>
            </div>
          )}
        </div>

        {/* Player hand total + live Balatro combo multiplier */}
        <div className="min-h-[30px]">
          {showHandTotals && (
            <div className="flex items-center gap-2.5 bg-[#070907]/76 px-3.5 py-1 font-mono text-xs tabular-nums">
              <span className="text-[#9e9786] uppercase tracking-wider text-[10px]">Your Hand</span>
              <span
                className={`font-display text-2xl font-bold leading-none ${
                  playerEval.isBust
                    ? 'text-[#e35b61]'
                    : playerEval.total === 21
                      ? 'text-[#ebb156]'
                      : 'text-[#ece4d0]'
                }`}
              >
                {playerEval.total}
              </span>
              {playerEval.isSoft && !playerEval.isBust && (
                <span className="text-[10px] text-[#9e9786]">SOFT</span>
              )}
              {playerEval.payoutMultiplier > 1 && (
                <span className="font-display text-xl font-bold text-[#ebb156] leading-none">
                  ×{playerEval.payoutMultiplier.toFixed(1)}
                </span>
              )}
              {playerEval.potBonusChips > 0 && (
                <span className="text-[11px] font-semibold text-[#9bd195]">
                  +${playerEval.potBonusChips}
                </span>
              )}
              {playerEval.phantomTriggered && (
                <span className="text-[10px] text-[#8eb689] uppercase">PHANTOM SHIELD</span>
              )}
              {run.currentWager > 0 && (
                <span className="text-[11px] text-[#9e9786] border-l border-[#2c332d] pl-2">
                  POT ${run.currentWager.toLocaleString()}
                </span>
              )}
            </div>
          )}
        </div>
      </div>

      {/* DESKTOP BOTTOM ROW (md+) */}
      <div className="hidden md:flex items-end justify-between gap-4">
        <div className="min-w-[220px]">
          {!isBench && (
            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                onToggleSleeveView();
              }}
              className={`pointer-events-auto flex items-center gap-2 px-3.5 py-2 border font-mono text-xs transition-colors cursor-pointer whitespace-nowrap ${
                viewMode === 'SLEEVE'
                  ? 'border-[#d89a3c] bg-[#241b0f]/92 text-[#f3cb7b]'
                  : run.bustSaveWindow
                    ? 'border-[#e35b61] bg-[#361114]/92 text-[#f7b0b4]'
                    : canUseSleeveNow
                      ? 'border-[#8f6a2e] bg-[#14120e]/88 text-[#e9d7b0] hover:border-[#d89a3c]'
                      : 'border-[#333c34] bg-[#0b0e0c]/82 text-[#b0a896] hover:border-[#556157]'
              }`}
            >
              {viewMode === 'SLEEVE' ? (
                <>
                  <ArrowUpFromLine className="h-3.5 w-3.5 text-[#d89a3c]" />
                  <span>Look Up at Table [Tab]</span>
                </>
              ) : (
                <>
                  <ArrowDownToLine className="h-3.5 w-3.5 text-[#d89a3c]" />
                  <span className="tabular-nums">
                    Hidden Sleeve ({run.sleeveCards.length}/{run.maxSleeveSize}) [Tab]
                  </span>
                </>
              )}
            </button>
          )}
        </div>

        <div className="flex-1 flex justify-center">
          {hoverTarget ? (
            <div className="bg-[#060807]/88 border-t border-[#3c453d] px-5 py-2 text-center max-w-xl shadow-[0_8px_24px_rgba(0,0,0,0.85)]">
              <div
                className={`font-display text-xl font-bold uppercase tracking-wide leading-tight ${
                  ACCENT_CLASS[hoverTarget.accent ?? 'bone']
                }`}
              >
                {hoverTarget.title}
              </div>
              {hoverTarget.subtitle && (
                <div className="font-mono text-[11px] text-[#cfc7b4] mt-0.5">
                  {hoverTarget.subtitle}
                </div>
              )}
            </div>
          ) : (
            <div
              className="px-4 py-1.5 bg-[#060807]/68 font-mono text-[11px] text-[#bcb4a1] text-center max-w-2xl"
              style={{ textShadow: '0 1px 4px rgba(0,0,0,0.95)' }}
            >
              {idleHint}
            </div>
          )}
        </div>

        <div className="min-w-[220px] flex items-center justify-end gap-2">
          {isBench ? (
            <>
              <button
                type="button"
                tabIndex={-1}
                disabled={!run.bench || run.chips < run.bench.rerollCost}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onRerollBench();
                }}
                title="Roll fresh randomized cards, stamps, and burn stock [R]"
                className="pointer-events-auto flex items-center gap-1.5 px-3 py-2 bg-[#161c18]/92 hover:bg-[#222a24] disabled:opacity-45 disabled:hover:bg-[#161c18]/92 border border-[#5f4720] hover:border-[#d89a3c] disabled:border-[#2d342e] text-[#ebb156] disabled:text-[#7c7566] font-mono text-xs font-semibold uppercase tracking-wider cursor-pointer disabled:cursor-not-allowed whitespace-nowrap tabular-nums"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>Reroll · ${run.bench?.rerollCost ?? 0} [R]</span>
              </button>
              <button
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onReturnToTableFromBench();
                }}
                className="pointer-events-auto flex items-center gap-2 px-4 py-2 bg-[#c62b32] hover:bg-[#dc3941] border border-[#ff7b82]/50 text-[#f8f3e6] font-display text-lg font-bold uppercase tracking-wider shadow-[0_6px_20px_rgba(198,43,50,0.45)] cursor-pointer whitespace-nowrap"
              >
                <Eye className="h-4 w-4" />
                <span>Slam Red Button [Space]</span>
              </button>
            </>
          ) : (
            <div className="hidden lg:block font-mono text-[10px] text-[#8d8676] bg-[#070907]/60 px-2.5 py-1 tabular-nums">
              ROUND {run.cycle} · HAND {run.handInCycle}/{run.handsPerCycle} · QUOTA $
              {run.debtQuota.toLocaleString()}
            </div>
          )}
        </div>
      </div>

      {/* MOBILE THUMB-ZONE CONTROLS (<md) */}
      <div className="flex md:hidden flex-col gap-2 w-full">
        {hoverTarget && (
          <div className="bg-[#060807]/92 border-t border-[#3c453d] px-3 py-1.5 text-center shadow-[0_6px_18px_rgba(0,0,0,0.85)]">
            <div
              className={`font-display text-lg font-bold uppercase tracking-wide leading-tight ${
                ACCENT_CLASS[hoverTarget.accent ?? 'bone']
              }`}
            >
              {hoverTarget.title}
            </div>
            {hoverTarget.subtitle && (
              <div className="font-mono text-[10px] text-[#cfc7b4] mt-0.5 leading-snug">
                {hoverTarget.subtitle}
              </div>
            )}
          </div>
        )}

        {isBench ? (
          <div className="flex items-stretch gap-2">
            <button
              type="button"
              disabled={!run.bench || run.chips < run.bench.rerollCost}
              onClick={onRerollBench}
              className="pointer-events-auto min-h-[48px] px-3.5 flex items-center justify-center gap-1.5 bg-[#161c18]/94 active:bg-[#232b25] disabled:opacity-45 border border-[#6e5225] text-[#ebb156] font-mono text-xs font-bold uppercase tracking-wider cursor-pointer disabled:cursor-not-allowed whitespace-nowrap tabular-nums"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>${run.bench?.rerollCost ?? 0}</span>
            </button>
            <button
              type="button"
              onClick={onReturnToTableFromBench}
              className="pointer-events-auto flex-1 min-h-[48px] flex items-center justify-center gap-2 bg-[#c62b32] active:bg-[#dc3941] border border-[#ff7b82]/50 text-[#f8f3e6] font-display text-xl font-bold uppercase tracking-wider shadow-[0_6px_20px_rgba(198,43,50,0.45)] cursor-pointer whitespace-nowrap"
            >
              <Eye className="h-4 w-4" />
              <span>Slam Button · R{run.cycle + 1}</span>
            </button>
          </div>
        ) : viewMode === 'SLEEVE' ? (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onToggleSleeveView}
              className="pointer-events-auto flex-1 min-h-[46px] flex items-center justify-center gap-2 border border-[#d89a3c] bg-[#241b0f]/94 text-[#f3cb7b] font-display text-xl font-bold uppercase tracking-wider cursor-pointer"
            >
              <ArrowUpFromLine className="h-4 w-4 text-[#d89a3c]" />
              <span>Look Up at Table</span>
            </button>
          </div>
        ) : run.phase === 'BETTING' ? (
          <div className="flex items-stretch gap-1.5">
            <button
              type="button"
              onClick={() => onAdjustWager(-25)}
              aria-label="Decrease wager by 25"
              className="pointer-events-auto min-h-[46px] px-3 bg-[#111512]/90 border border-[#3a433b] text-[#d8d0bc] font-mono text-xs font-bold active:bg-[#1e241f] cursor-pointer whitespace-nowrap"
            >
              -$25
            </button>
            <button
              type="button"
              onClick={() => onAdjustWager(25)}
              aria-label="Increase wager by 25"
              className="pointer-events-auto min-h-[46px] px-3 bg-[#111512]/90 border border-[#3a433b] text-[#d8d0bc] font-mono text-xs font-bold active:bg-[#1e241f] cursor-pointer whitespace-nowrap"
            >
              +$25
            </button>
            <button
              type="button"
              onClick={onAllIn}
              className="pointer-events-auto min-h-[46px] px-3 bg-[#241112]/92 border border-[#7c272d] text-[#f3a6aa] font-mono text-xs font-bold active:bg-[#3a1618] cursor-pointer whitespace-nowrap"
            >
              ALL
            </button>
            <button
              type="button"
              onClick={onDeal}
              className="pointer-events-auto flex-1 min-h-[46px] px-4 bg-[#d89a3c] active:bg-[#e7ac50] text-[#090a08] font-display text-xl font-bold uppercase tracking-wider cursor-pointer whitespace-nowrap tabular-nums"
            >
              Deal ${run.currentWager}
            </button>
          </div>
        ) : run.phase === 'PLAYER_TURN' && !run.bustSaveWindow ? (
          <div className="flex items-stretch gap-1.5">
            <button
              type="button"
              onClick={onHit}
              className="pointer-events-auto flex-1 min-h-[46px] bg-[#d89a3c] active:bg-[#e7ac50] text-[#090a08] font-display text-xl font-bold uppercase tracking-wider cursor-pointer whitespace-nowrap"
            >
              Hit
            </button>
            <button
              type="button"
              onClick={onStand}
              className="pointer-events-auto flex-1 min-h-[46px] bg-[#161c18]/94 border border-[#4a544b] text-[#ece4d0] font-display text-xl font-bold uppercase tracking-wider active:bg-[#232b25] cursor-pointer whitespace-nowrap"
            >
              Stand
            </button>
            <button
              type="button"
              disabled={!canDoubleNow}
              onClick={onDouble}
              className="pointer-events-auto min-h-[46px] px-3.5 bg-[#19160e]/92 border border-[#7a5d2a] disabled:border-[#2a302b] disabled:opacity-40 text-[#ebb156] font-display text-xl font-bold uppercase cursor-pointer whitespace-nowrap"
            >
              ×2
            </button>
            <button
              type="button"
              onClick={onToggleSleeveView}
              className={`pointer-events-auto min-h-[46px] px-3 border font-mono text-xs font-bold flex items-center gap-1 cursor-pointer whitespace-nowrap ${
                canUseSleeveNow
                  ? 'border-[#8f6a2e] bg-[#1a150c]/94 text-[#f2c978]'
                  : 'border-[#333c34] bg-[#0b0e0c]/88 text-[#a9a290]'
              }`}
            >
              <ArrowDownToLine className="h-3.5 w-3.5 text-[#d89a3c]" />
              <span className="tabular-nums">{run.sleeveCards.length}</span>
            </button>
          </div>
        ) : run.phase === 'HAND_RESULT' ? (
          <button
            type="button"
            onClick={onNextHand}
            className="pointer-events-auto w-full min-h-[48px] bg-[#d89a3c] active:bg-[#e7ac50] text-[#090a08] font-display text-2xl font-bold uppercase tracking-wider cursor-pointer"
          >
            {run.handInCycle >= run.handsPerCycle && run.chips >= run.debtQuota
              ? 'Open Table Rig'
              : 'Next Hand'}
          </button>
        ) : (
          <div className="px-3 py-2 bg-[#060807]/72 font-mono text-[11px] text-[#bcb4a1] text-center">
            {run.phase === 'DEALER_TURN' ? 'The Dealer turns the hole card...' : idleHint}
          </div>
        )}
      </div>
    </div>
  );
};
