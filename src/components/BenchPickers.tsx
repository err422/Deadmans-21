import React, { useRef, useState } from 'react';
import { ARCHETYPE_CATALOG, STAMP_CATALOG } from '../game/catalog';
import { createCustomCard, MIN_SHOE_SIZE } from '../game/engine';
import type { BenchCardOffer, BenchStampOffer, CardInstance, RunState } from '../game/types';
import { PlayingCard } from './PlayingCard';

export type BenchModalState =
  | { kind: 'NONE' }
  | { kind: 'BUY_CARD'; offer: BenchCardOffer }
  | { kind: 'STAMP_CARD'; offer: BenchStampOffer }
  | { kind: 'BURN_CARD' };

interface BenchPickersProps {
  state: RunState;
  modal: BenchModalState;
  onClose: () => void;
  onBuyCard: (
    offerId: string,
    destination: 'SHOE' | 'SLEEVE',
    payWithBlood: boolean,
    replaceSleeveId?: string
  ) => void;
  onApplyStamp: (offerId: string, targetCardId: string, payWithBlood: boolean) => void;
  onBurnCard: (targetCardId: string) => void;
}

export const BenchPickers: React.FC<BenchPickersProps> = ({
  state,
  modal,
  onClose,
  onBuyCard,
  onApplyStamp,
  onBurnCard,
}) => {
  const [destination, setDestination] = useState<'SHOE' | 'SLEEVE'>('SLEEVE');
  const [payWithBlood, setPayWithBlood] = useState(false);

  // Guard against mobile browsers firing a synthetic delayed `click` right after a 3D canvas tap opens this modal
  const prevModalRef = useRef<BenchModalState>({ kind: 'NONE' });
  const openedAtRef = useRef<number>(0);
  if (prevModalRef.current !== modal) {
    prevModalRef.current = modal;
    if (modal.kind !== 'NONE') {
      openedAtRef.current = performance.now();
    }
  }
  const isGhostTap = () => performance.now() - openedAtRef.current < 320;

  if (modal.kind === 'NONE' || !state.bench) return null;

  // 1. Contextual buy confirmation for a physical card clicked on the Side Workbench
  if (modal.kind === 'BUY_CARD') {
    const offer = modal.offer;
    const meta = ARCHETYPE_CATALOG[offer.archetype];
    const preview = createCustomCard(
      offer.offerId,
      offer.archetype,
      offer.suit,
      offer.bonusStamp ? [offer.bonusStamp] : []
    );
    const bonusStampMeta = offer.bonusStamp ? STAMP_CATALOG[offer.bonusStamp] : null;
    const sleeveFull = state.sleeveCards.length >= state.maxSleeveSize;
    const canAffordChips = state.chips >= offer.chipCost;
    const canAffordBlood = state.vitals > offer.bloodCost;

    return (
      <div
        className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
        role="dialog"
        aria-modal="true"
        aria-label={`Acquire ${meta.name}`}
      >
        <div className="w-full max-w-lg max-h-[90dvh] overflow-y-auto border border-[#3c453d] bg-[#111512] p-4 sm:p-6 shadow-2xl">
          <div className="flex gap-3.5 sm:gap-4 items-start">
            <PlayingCard card={preview} size="md" />
            <div className="flex-1 min-w-0">
              <div className="font-mono text-xs text-[#d89a3c] uppercase">Table Rig Draft</div>
              <h3 className="font-display text-2xl sm:text-3xl font-bold uppercase text-[#ece4d0] leading-tight">
                {meta.name}
              </h3>
              <div className="font-mono text-xs text-[#a9a290] mt-0.5">{meta.shortTag}</div>
              <p className="text-xs sm:text-sm text-[#c7bfa8] leading-relaxed mt-2">{meta.description}</p>
              {bonusStampMeta && (
                <div className="mt-2 border border-[#5f4720] bg-[#1a150b] px-2.5 py-1.5 font-mono text-[11px] text-[#ebb156]">
                  <span className="uppercase font-bold">
                    Pre-Stamped · {bonusStampMeta.name} ({bonusStampMeta.badge})
                  </span>
                  <span className="text-[#c7bfa8]"> — {bonusStampMeta.description}</span>
                </div>
              )}
            </div>
          </div>

          {/* Destination choice: Hidden Sleeve vs Shared Shoe */}
          <div className="mt-4 sm:mt-5 grid grid-cols-2 gap-2 bg-[#0b0e0c] p-1 border border-[#2a322b]">
            <button
              type="button"
              onClick={() => {
                if (isGhostTap()) return;
                setDestination('SLEEVE');
              }}
              className={`min-h-[44px] py-2 px-2 font-mono text-[11px] sm:text-xs font-semibold transition-colors cursor-pointer ${
                destination === 'SLEEVE'
                  ? 'bg-[#312615] text-[#f2c978]'
                  : 'text-[#8c8676] hover:text-[#d8d1be]'
              }`}
            >
              Sleeve ({state.sleeveCards.length}/{state.maxSleeveSize})
            </button>
            <button
              type="button"
              onClick={() => {
                if (isGhostTap()) return;
                setDestination('SHOE');
              }}
              className={`min-h-[44px] py-2 px-2 font-mono text-[11px] sm:text-xs font-semibold transition-colors cursor-pointer ${
                destination === 'SHOE'
                  ? 'bg-[#253027] text-[#ece4d0]'
                  : 'text-[#8c8676] hover:text-[#d8d1be]'
              }`}
            >
              Shared Shoe ({state.masterShoe.length})
            </button>
          </div>

          {destination === 'SLEEVE' && sleeveFull ? (
            <div className="mt-4">
              <div className="font-mono text-xs text-[#d89a3c] mb-2">
                Sleeve full — pick which sleeve card to move into the Shared Shoe:
              </div>
              <div className="flex flex-wrap items-center gap-2.5 sm:gap-3 justify-center">
                {state.sleeveCards.map((c) => (
                  <PlayingCard
                    key={c.id}
                    card={c}
                    size="sm"
                    interactive
                    onClick={() => {
                      if (isGhostTap()) return;
                      if (!canAffordChips && !canAffordBlood) return;
                      onBuyCard(offer.offerId, 'SLEEVE', !canAffordChips && canAffordBlood, c.id);
                      onClose();
                    }}
                  />
                ))}
              </div>
            </div>
          ) : (
            <div className="mt-4 sm:mt-5 grid grid-cols-2 gap-2.5">
              <button
                type="button"
                disabled={!canAffordChips}
                onClick={() => {
                  if (isGhostTap()) return;
                  onBuyCard(offer.offerId, destination, false);
                  onClose();
                }}
                className="min-h-[48px] py-3 bg-[#d89a3c] hover:bg-[#e5ab4f] disabled:bg-[#222723] disabled:text-[#666156] text-[#090a08] font-display text-xl font-bold uppercase tracking-wider cursor-pointer disabled:cursor-not-allowed"
              >
                Buy · ${offer.chipCost}
              </button>
              <button
                type="button"
                disabled={!canAffordBlood}
                onClick={() => {
                  if (isGhostTap()) return;
                  onBuyCard(offer.offerId, destination, true);
                  onClose();
                }}
                className="min-h-[48px] py-3 bg-[#3a1417] hover:bg-[#521b20] disabled:bg-[#1a1e1b] disabled:text-[#5d5950] text-[#f3a6aa] border border-[#7c272d] disabled:border-[#262b27] font-display text-xl font-bold uppercase tracking-wider cursor-pointer disabled:cursor-not-allowed"
              >
                Blood · -1 Vital
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={() => {
              if (isGhostTap()) return;
              onClose();
            }}
            className="mt-3 w-full min-h-[44px] py-2 font-mono text-xs text-[#9c9584] hover:text-[#ece4d0] cursor-pointer"
          >
            Put Card Back
          </button>
        </div>
      </div>
    );
  }

  // 2. Stamp Card Picker OR Incinerator Burn Picker
  const isStamp = modal.kind === 'STAMP_CARD';
  const stampOffer = isStamp ? modal.offer : null;
  const stampMeta = stampOffer ? STAMP_CATALOG[stampOffer.stamp] : null;
  const canAffordStamp = stampOffer
    ? payWithBlood
      ? state.vitals > stampOffer.bloodCost
      : state.chips >= stampOffer.chipCost
    : false;
  const canBurn =
    state.bench.burnsRemaining > 0 &&
    state.chips >= state.bench.burnCost &&
    state.masterShoe.length > MIN_SHOE_SIZE;

  const groups: { label: string; cards: CardInstance[] }[] = isStamp
    ? [
        { label: 'Hidden Sleeve Cards', cards: state.sleeveCards },
        { label: 'Shared Shoe Cards', cards: state.masterShoe },
      ]
    : [{ label: `Shared Shoe (Min ${MIN_SHOE_SIZE} cards)`, cards: state.masterShoe }];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
      role="dialog"
      aria-modal="true"
      aria-label={isStamp ? `Apply ${stampMeta?.name}` : 'Burn a Shoe Card'}
    >
      <div className="flex max-h-[88dvh] w-full max-w-4xl flex-col border border-[#3a433b] bg-[#111512] shadow-2xl">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#272f29] bg-[#0c0f0d] px-4 sm:px-6 py-3.5 sm:py-4">
          <div className="min-w-0">
            <h3 className="font-display text-xl sm:text-2xl font-bold uppercase tracking-wide text-[#ece4d0]">
              {isStamp
                ? `Imprint ${stampMeta?.name} (${stampMeta?.badge})`
                : `Incinerate 1 Card · $${state.bench.burnCost}`}
            </h3>
            <p className="text-xs text-[#a69f8d] mt-0.5">
              {isStamp
                ? stampMeta?.description
                : 'Select a card from the Shared Shoe to permanently burn to ash.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {isStamp && stampOffer && (
              <div className="flex bg-[#161b17] p-1 border border-[#2b332c] font-mono text-[11px]">
                <button
                  type="button"
                  onClick={() => {
                    if (isGhostTap()) return;
                    setPayWithBlood(false);
                  }}
                  className={`min-h-[36px] px-2.5 py-1 cursor-pointer whitespace-nowrap ${
                    !payWithBlood ? 'bg-[#d89a3c] text-[#090a08] font-bold' : 'text-[#9c9584]'
                  }`}
                >
                  Pay ${stampOffer.chipCost}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (isGhostTap()) return;
                    setPayWithBlood(true);
                  }}
                  className={`min-h-[36px] px-2.5 py-1 cursor-pointer whitespace-nowrap ${
                    payWithBlood ? 'bg-[#7c272d] text-[#f5d5d7] font-bold' : 'text-[#9c9584]'
                  }`}
                >
                  Blood (-1 Vital)
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={() => {
                if (isGhostTap()) return;
                onClose();
              }}
              className="min-h-[40px] px-3.5 py-1.5 border border-[#39423a] bg-[#171c18] font-mono text-xs text-[#e6dec9] cursor-pointer"
            >
              Cancel
            </button>
          </div>
        </div>

        <div className="overflow-y-auto p-4 sm:p-6 space-y-5 sm:space-y-6">
          {groups.map((g) => (
            <div key={g.label}>
              <div className="font-mono text-xs uppercase tracking-wider text-[#9c9584] mb-3">
                {g.label} · {g.cards.length}
              </div>
              <div className="flex flex-wrap gap-2.5">
                {g.cards.map((card) => {
                  const disabled = isStamp
                    ? !canAffordStamp || (stampOffer ? card.stamps.includes(stampOffer.stamp) : true)
                    : !canBurn;
                  return (
                    <PlayingCard
                      key={card.id}
                      card={card}
                      size="sm"
                      interactive={!disabled}
                      disabled={disabled}
                      onClick={() => {
                        if (isGhostTap()) return;
                        if (isStamp && stampOffer) {
                          onApplyStamp(stampOffer.offerId, card.id, payWithBlood);
                        } else {
                          onBurnCard(card.id);
                        }
                        onClose();
                      }}
                    />
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
