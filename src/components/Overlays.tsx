import React from 'react';
import { ARCHETYPE_CATALOG, STAMP_CATALOG } from '../game/catalog';
import type { HighScoreLedger, RunState } from '../game/types';

interface PauseModalProps {
  cycle: number;
  chips: number;
  debtQuota: number;
  runSeed: string;
  highestMultiplier: number;
  onResume: () => void;
  onRestart: () => void;
  onReturnTitle: () => void;
}

export const PauseModal: React.FC<PauseModalProps> = ({
  cycle,
  chips,
  debtQuota,
  runSeed,
  highestMultiplier,
  onResume,
  onRestart,
  onReturnTitle,
}) => {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/82 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Game Paused"
    >
      <div className="w-full max-w-md border border-[#3a433b] bg-[#111512] p-7 shadow-2xl">
        <div className="flex items-center justify-between font-mono text-xs uppercase tracking-widest text-[#948d7c]">
          <span>Session Suspended</span>
          <span className="text-[#d89a3c]">SEED {runSeed}</span>
        </div>
        <h2 className="font-display text-4xl font-bold uppercase tracking-wide text-[#ece4d0] mt-1">
          Table Paused
        </h2>

        <div className="mt-5 grid grid-cols-2 gap-3 border-y border-[#272f29] py-4 font-mono tabular-nums">
          <div>
            <div className="text-[11px] text-[#8f8978]">CURRENT ROUND</div>
            <div className="font-display text-2xl font-bold text-[#e6dec9]">Round {cycle}</div>
          </div>
          <div>
            <div className="text-[11px] text-[#8f8978]">BANKROLL / QUOTA</div>
            <div className="font-display text-2xl font-bold text-[#d89a3c]">
              ${chips.toLocaleString()} / ${debtQuota.toLocaleString()}
            </div>
          </div>
          <div className="col-span-2 pt-1 text-[11px] text-[#9b9484]">
            BEST COMBO CHAIN THIS RUN:{' '}
            <strong className="text-[#ebb156]">×{highestMultiplier.toFixed(1)}</strong>
          </div>
        </div>

        <div className="mt-6 flex flex-col gap-2.5">
          <button
            type="button"
            onClick={onResume}
            className="w-full py-3 bg-[#d89a3c] hover:bg-[#e5ab4f] text-[#090a08] font-display text-xl font-bold uppercase tracking-wider transition-colors cursor-pointer"
          >
            Resume Table
          </button>
          <button
            type="button"
            onClick={onRestart}
            className="w-full py-2.5 bg-[#191f1a] hover:bg-[#232b25] text-[#e6dec9] border border-[#323b34] font-sans text-sm font-medium transition-colors cursor-pointer"
          >
            Restart Fresh Run
          </button>
          <button
            type="button"
            onClick={onReturnTitle}
            className="w-full py-2.5 bg-transparent hover:bg-[#181d19] text-[#a69f8d] font-sans text-sm transition-colors cursor-pointer"
          >
            Return to Title
          </button>
        </div>
      </div>
    </div>
  );
};

interface GameOverModalProps {
  snapshot: RunState;
  ledger: HighScoreLedger;
  onRestart: () => void;
  onReplaySeed: (seed: string) => void;
  onReturnTitle: () => void;
}

export const GameOverModal: React.FC<GameOverModalProps> = ({
  snapshot,
  ledger,
  onRestart,
  onReplaySeed,
  onReturnTitle,
}) => {
  const isNewRecord = snapshot.cycle >= ledger.bestCycle && snapshot.cycle > 0;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#050605]/92 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Run Ledger — Game Over"
    >
      <div className="w-full max-w-lg max-h-[90dvh] overflow-y-auto border border-[#6e2428] bg-[#111412] p-5 sm:p-7 shadow-[0_24px_60px_rgba(0,0,0,0.95)]">
        <div className="flex items-center justify-between gap-2">
          <span className="font-mono text-xs uppercase tracking-widest text-[#e35b61]">
            Vitals Flatlined · SEED {snapshot.runSeed}
          </span>
          {isNewRecord && (
            <span className="font-mono text-xs font-bold text-[#d89a3c]">NEW RECORD</span>
          )}
        </div>

        <h2 className="font-display text-4xl sm:text-5xl font-bold uppercase tracking-wide text-[#ece4d0] mt-1 leading-none">
          Claimed by the House
        </h2>
        <p className="text-sm text-[#a69f8d] mt-2">{snapshot.dealerWhisper}</p>

        {/* Core run metrics */}
        <div className="mt-5 sm:mt-6 grid grid-cols-3 gap-2.5 sm:gap-3 border-y border-[#29302a] py-4 sm:py-5 font-mono tabular-nums">
          <div>
            <div className="text-[10px] text-[#8d8676] uppercase">Round Reached</div>
            <div className="font-display text-3xl font-bold text-[#ece4d0] mt-0.5">
              {snapshot.cycle}
            </div>
            <div className="text-[11px] text-[#858070]">Best: {ledger.bestCycle}</div>
          </div>
          <div>
            <div className="text-[10px] text-[#8d8676] uppercase">Peak Bankroll</div>
            <div className="font-display text-3xl font-bold text-[#d89a3c] mt-0.5">
              ${snapshot.stats.peakChips.toLocaleString()}
            </div>
            <div className="text-[11px] text-[#858070]">
              Best: ${ledger.bestPeakChips.toLocaleString()}
            </div>
          </div>
          <div>
            <div className="text-[10px] text-[#8d8676] uppercase">Best Chain</div>
            <div className="font-display text-3xl font-bold text-[#8eb689] mt-0.5">
              ×{snapshot.stats.highestMultiplier.toFixed(1)}
            </div>
            <div className="text-[11px] text-[#858070]">
              Record: ×{ledger.bestMultiplier.toFixed(1)}
            </div>
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 font-mono text-xs text-[#918a7a] tabular-nums">
          <span>Biggest Hand: +${snapshot.stats.biggestPayout.toLocaleString()}</span>
          <span aria-hidden="true">·</span>
          <span>
            Won: {snapshot.stats.handsWon}/{snapshot.stats.handsPlayed}
          </span>
          <span aria-hidden="true">·</span>
          <span>Slips: {snapshot.stats.sleeveSlips}</span>
          <span aria-hidden="true">·</span>
          <span>Rigged: {snapshot.stats.cardsRigged}</span>
        </div>

        <div className="mt-7 flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            data-start="true"
            onClick={onRestart}
            className="flex-1 min-w-[140px] py-3.5 bg-[#d89a3c] hover:bg-[#e5ab4f] text-[#090a08] font-display text-2xl font-bold uppercase tracking-wider transition-colors cursor-pointer whitespace-nowrap"
          >
            New Seed
          </button>
          <button
            type="button"
            onClick={() => onReplaySeed(snapshot.runSeed)}
            className="px-4 py-3.5 bg-[#1d221e] hover:bg-[#272f28] text-[#e6dec9] border border-[#3d473e] font-mono text-xs uppercase tracking-wider transition-colors cursor-pointer whitespace-nowrap"
          >
            Replay {snapshot.runSeed}
          </button>
          <button
            type="button"
            onClick={onReturnTitle}
            className="px-4 py-3.5 bg-[#141815] hover:bg-[#202621] text-[#a9a290] border border-[#2c332d] font-sans text-sm font-medium transition-colors cursor-pointer whitespace-nowrap"
          >
            Title
          </button>
        </div>
      </div>
    </div>
  );
};

interface RulesModalProps {
  onClose: () => void;
}

export const RulesModal: React.FC<RulesModalProps> = ({ onClose }) => {
  const customCards = Object.values(ARCHETYPE_CATALOG).filter((a) => a.isCustom);
  const stamps = Object.values(STAMP_CATALOG);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/84 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="How to Play Deadman's 21"
    >
      <div className="flex max-h-[90dvh] w-full max-w-3xl flex-col border border-[#3a433b] bg-[#111512] shadow-2xl">
        <div className="flex items-center justify-between gap-3 border-b border-[#272f29] bg-[#0c0f0d] px-4 sm:px-6 py-3.5 sm:py-4">
          <div className="min-w-0">
            <h2 className="font-display text-2xl sm:text-3xl font-bold uppercase tracking-wide text-[#ece4d0]">
              House Rules &amp; Deck Rigging
            </h2>
            <p className="font-mono text-[11px] sm:text-xs text-[#9c9584]">
              Beat 21 · Meet the 4-Hand Debt Quota · Chain Wild Multipliers
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] px-3.5 py-1.5 border border-[#3b443c] bg-[#181d19] hover:bg-[#232a24] font-mono text-xs text-[#e6dec9] cursor-pointer shrink-0"
          >
            Close
          </button>
        </div>

        <div className="overflow-y-auto p-4 sm:p-6 space-y-5 sm:space-y-6 text-sm text-[#c7bfa9]">
          <section className="space-y-2">
            <h3 className="font-display text-xl font-bold uppercase text-[#d89a3c]">
              01. 4-Hand Rounds, Diegetic Table &amp; Vitals
            </h3>
            <p className="leading-relaxed">
              Every <strong>Round</strong> lasts <strong>4 Hands</strong>. Watch your{' '}
              <strong>Bankroll</strong> and <strong>Debt Quota</strong> on the glowing CRT monitor
              to your left, and your <strong>3 Vital Bulbs</strong> to your right. Click the
              physical <strong>Chip Stacks</strong> to bet, the <strong>Card Shoe</strong> to Deal
              or Hit, the <strong>Brass Bell</strong> to Stand, and the <strong>×2 Coin</strong> to
              Double Down. Hover any card flat on the felt to lift and read it. Meet the Quota after
              Hand 4 and the Dealer sinks into darkness while a <strong>Hydraulic Table Rig</strong>{' '}
              pops straight out of the felt. Slam its glowing red button to seal the hatch and
              summon the Dealer for the next Round.
            </p>
          </section>

          <section className="space-y-2">
            <h3 className="font-display text-xl font-bold uppercase text-[#d89a3c]">
              02. Shared Shoe vs. Consumable Hidden Sleeve
            </h3>
            <p className="leading-relaxed">
              Both you and the Dealer draw from the same rigged <strong>Shared Shoe</strong>. Press{' '}
              <code className="font-mono text-[#e6dec9]">Tab</code> (or click{' '}
              <strong>Hidden Sleeve</strong>) to glance under the table edge at your tucked personal
              cards. Slipping a sleeve card onto the felt <strong>permanently consumes it</strong>—
              restock your sleeve with fresh combo cards from the Hydraulic Table Rig between
              rounds. Cards and <strong>Echo / Gilded / Chain</strong> stamps trigger left-to-right
              to multiply your hand payout exponentially!
            </p>
          </section>

          <section>
            <h3 className="font-display text-xl font-bold uppercase text-[#d89a3c] mb-2.5">
              03. Custom Anomaly Cards
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {customCards.map((c) => (
                <div key={c.archetype} className="border border-[#262e28] bg-[#151916] p-3">
                  <div className="flex items-center justify-between font-mono text-xs">
                    <span className="font-bold text-[#ece4d0]">{c.name}</span>
                    <span className="text-[#d89a3c]">{c.shortTag}</span>
                  </div>
                  <p className="text-xs text-[#9f9886] mt-1 leading-relaxed">{c.description}</p>
                </div>
              ))}
            </div>
          </section>

          <section>
            <h3 className="font-display text-xl font-bold uppercase text-[#d89a3c] mb-2.5">
              04. Cursed Stamps
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {stamps.map((s) => (
                <div key={s.stamp} className="border border-[#262e28] bg-[#151916] p-3">
                  <div className="flex items-center justify-between font-mono text-xs">
                    <span className="font-bold text-[#ece4d0]">{s.name}</span>
                    <span className="text-[#8eb689]">{s.badge}</span>
                  </div>
                  <p className="text-xs text-[#9f9886] mt-1 leading-relaxed">{s.description}</p>
                </div>
              ))}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
};
