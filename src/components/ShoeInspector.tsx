import React, { useMemo, useState } from 'react';
import { ARCHETYPE_CATALOG } from '../game/catalog';
import type { RunState } from '../game/types';
import { PlayingCard } from './PlayingCard';

interface ShoeInspectorProps {
  state: RunState;
  onClose: () => void;
}

export const ShoeInspector: React.FC<ShoeInspectorProps> = ({ state, onClose }) => {
  const [filter, setFilter] = useState<'ALL' | 'REMAINING' | 'RIGGED'>('REMAINING');

  const remainingIds = useMemo(() => new Set(state.drawPile.map((c) => c.id)), [state.drawPile]);

  const displayedShoe = useMemo(() => {
    return state.masterShoe.filter((card) => {
      if (filter === 'REMAINING') return remainingIds.has(card.id);
      if (filter === 'RIGGED') {
        return ARCHETYPE_CATALOG[card.archetype].isCustom || card.stamps.length > 0;
      }
      return true;
    });
  }, [state.masterShoe, filter, remainingIds]);

  const customCount = state.masterShoe.filter(
    (c) => ARCHETYPE_CATALOG[c.archetype].isCustom || c.stamps.length > 0
  ).length;
  const tensRemaining = state.drawPile.filter(
    (c) => ['10', 'J', 'Q', 'K', '12'].includes(c.rank)
  ).length;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/82 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Shared Shoe and Hidden Sleeve Inspector"
    >
      <div className="flex max-h-[90dvh] w-full max-w-4xl flex-col border border-[#3a433b] bg-[#111512] shadow-2xl">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#272f29] bg-[#0c0f0d] px-4 sm:px-6 py-3.5 sm:py-4">
          <div className="min-w-0">
            <h2 className="font-display text-xl sm:text-2xl font-bold uppercase tracking-wide text-[#ece4d0]">
              Shared Shoe &amp; Sleeve Ledger
            </h2>
            <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono text-[11px] sm:text-xs text-[#9c9584] tabular-nums">
              <span>Remaining: {state.drawPile.length}/{state.masterShoe.length}</span>
              <span aria-hidden="true">·</span>
              <span>Rigged: {customCount}</span>
              <span aria-hidden="true">·</span>
              <span>10+ Left: {tensRemaining}</span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex bg-[#171c18] p-1 border border-[#2b332c]">
              {(['REMAINING', 'RIGGED', 'ALL'] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setFilter(tab)}
                  className={`min-h-[34px] px-2 sm:px-2.5 py-1 font-mono text-[10px] sm:text-[11px] transition-colors cursor-pointer whitespace-nowrap ${
                    filter === tab
                      ? 'bg-[#2a342c] text-[#ece4d0]'
                      : 'text-[#878070] hover:text-[#cfc8b6]'
                  }`}
                >
                  {tab === 'REMAINING'
                    ? `Shoe (${state.drawPile.length})`
                    : tab === 'RIGGED'
                      ? `Rigged (${customCount})`
                      : `All (${state.masterShoe.length})`}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={onClose}
              className="min-h-[40px] px-3.5 py-1.5 border border-[#3b443c] bg-[#181d19] hover:bg-[#232a24] font-mono text-xs text-[#e6dec9] cursor-pointer whitespace-nowrap"
            >
              Close
            </button>
          </div>
        </div>

        <div className="overflow-y-auto p-4 sm:p-6 space-y-5 sm:space-y-6">
          {/* Hidden Sleeve */}
          <div>
            <div className="font-mono text-xs uppercase tracking-wider text-[#d89a3c] mb-3">
              Hidden Sleeve · {state.sleeveCards.length} / {state.maxSleeveSize} (Consumable — Restock at Table Rig)
            </div>
            {state.sleeveCards.length === 0 ? (
              <div className="border border-[#252c26] bg-[#0d100e] p-4 font-mono text-xs text-[#8b8575]">
                Your sleeve is empty. Clear this round&apos;s debt quota to draft new cards from the Hydraulic Table Rig.
              </div>
            ) : (
              <div className="flex flex-wrap gap-3">
                {state.sleeveCards.map((card) => (
                  <div key={card.id} className="flex flex-col items-center gap-1">
                    <PlayingCard card={card} size="sm" />
                    <span className="font-mono text-[10px] text-[#d89a3c]">READY · CONSUMED ON SLIP</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Shared Shoe */}
          <div>
            <div className="font-mono text-xs uppercase tracking-wider text-[#9c9584] mb-3">
              Shared Rigged Shoe (Both You &amp; Dealer Draw From Here)
            </div>
            {displayedShoe.length === 0 ? (
              <div className="border border-[#252c26] bg-[#0d100e] p-6 text-center font-mono text-xs text-[#8b8575]">
                No cards match this filter.
              </div>
            ) : (
              <div className="flex flex-wrap gap-2.5">
                {displayedShoe.map((card) => {
                  const inDraw = remainingIds.has(card.id);
                  return (
                    <div key={card.id} className="relative">
                      <PlayingCard card={card} size="sm" disabled={!inDraw} />
                      {!inDraw && (
                        <span className="absolute bottom-1 left-1/2 -translate-x-1/2 bg-black/85 px-1 font-mono text-[8px] text-[#9e9786]">
                          DRAWN
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
