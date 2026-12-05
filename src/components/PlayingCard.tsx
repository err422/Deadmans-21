import React from 'react';
import { ARCHETYPE_CATALOG, IS_RED_SUIT, STAMP_CATALOG, SUIT_SYMBOLS } from '../game/catalog';
import { isCardMarkedVisible } from '../game/evaluator';
import type { CardArchetype, CardInstance } from '../game/types';
import cardBackArtUrl from '../assets/images/card_back_art_1796486509693.jpg';

export const CARD_BACK_IMAGE = cardBackArtUrl;

interface PlayingCardProps {
  card: CardInstance;
  faceDown?: boolean;
  size?: 'sm' | 'md' | 'lg';
  interactive?: boolean;
  highlightSave?: boolean;
  disabled?: boolean;
  hotkey?: string;
  onClick?: () => void;
  className?: string;
}

function ArchetypeGlyph({ archetype, className }: { archetype: CardArchetype; className?: string }) {
  switch (archetype) {
    case 'PARASITE':
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.7">
          <path d="M5 17c2-6 5-9 11-10-1 5-4 8-11 10Z" />
          <path d="M9 13l-2-3m6-1-1-3m3 6 3 1" strokeLinecap="round" />
        </svg>
      );
    case 'HOLLOW_ZERO':
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.8">
          <ellipse cx="12" cy="12" rx="6" ry="8.5" />
          <ellipse cx="12" cy="12" rx="2.5" ry="4.5" strokeDasharray="2 2" />
        </svg>
      );
    case 'TWIN_SPLIT':
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.8">
          <path d="M12 4v16M5 9l7-5 7 5M5 15l7 5 7-5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case 'LEAD_WEIGHT':
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.8">
          <path d="M8 7a4 4 0 0 1 8 0" />
          <path d="M6 9h12l2 10H4L6 9Z" strokeLinejoin="round" />
        </svg>
      );
    case 'MIRROR':
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.7">
          <rect x="6" y="3" width="12" height="18" rx="1" />
          <path d="M6 10l5 3-3 4 4 4" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case 'GILDED_SEVEN':
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.8">
          <path d="M4 17l2-9 6 4 6-4 2 9H4Z" strokeLinejoin="round" />
          <path d="M6 20h12" strokeLinecap="round" />
        </svg>
      );
    case 'BLOOD_ACE':
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.8">
          <path d="M12 3.5c3.5 5 6.5 8 6.5 11.5a6.5 6.5 0 1 1-13 0c0-3.5 3-6.5 6.5-11.5Z" />
          <path d="M12 10v6m-3-3h6" strokeLinecap="round" />
        </svg>
      );
    case 'LOAN_SHARK':
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.8">
          <path d="M4 9l3 5 3-5 2 5 2-5 3 5 3-5" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M4 17h16" strokeLinecap="round" />
        </svg>
      );
    case 'XRAY_JACK':
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.8">
          <path d="M2.5 12s3.5-6 9.5-6 9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6Z" />
          <circle cx="12" cy="12" r="2.75" />
        </svg>
      );
    case 'SHORT_FUSE':
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.8">
          <path d="M12 3c2 3 5 4.5 5 8.5a5 5 0 1 1-10 0c0-2 1-4 2.5-5.5 0 2 1 3 2.5 3 0-2-.5-4 0-6Z" />
        </svg>
      );
    default:
      return null;
  }
}

const SIZE_CLASSES: Record<NonNullable<PlayingCardProps['size']>, string> = {
  sm: 'w-[76px] h-[108px]',
  md: 'w-[98px] h-[140px]',
  lg: 'w-[116px] h-[164px]',
};

export const PlayingCard: React.FC<PlayingCardProps> = ({
  card,
  faceDown = false,
  size = 'md',
  interactive = false,
  highlightSave = false,
  disabled = false,
  hotkey,
  onClick,
  className = '',
}) => {
  const meta = ARCHETYPE_CATALOG[card.archetype];
  const isCustom = meta.isCustom;
  const suitChar = SUIT_SYMBOLS[card.suit];
  const isRed = IS_RED_SUIT[card.suit];
  const markedHole = faceDown && isCardMarkedVisible(card);

  const tooltipText = [
    `${isCustom ? meta.name : `${card.rank}${suitChar}`} (${card.rank})`,
    isCustom ? meta.description : null,
    ...card.stamps.map((s) => `${STAMP_CATALOG[s].name}: ${STAMP_CATALOG[s].description}`),
  ]
    .filter(Boolean)
    .join(' — ');

  const animationClass = card.fromSleeve ? 'animate-sleeve-slip' : 'animate-card-enter';

  // Face-down card (Dealer hole card)
  if (faceDown) {
    return (
      <div
        className={`relative ${SIZE_CLASSES[size]} rounded-[5px] overflow-hidden border border-[#4a4232] bg-[#161511] shadow-[0_10px_22px_rgba(0,0,0,0.75)] select-none ${animationClass} ${className}`}
        title={markedHole ? `Marked card visible through back: ${card.rank}${suitChar}` : 'Dealer face-down hole card'}
        aria-label={markedHole ? `Marked hole card showing ${card.rank} of ${card.suit.toLowerCase()}` : 'Face-down card'}
      >
        <img
          src={CARD_BACK_IMAGE}
          alt=""
          referrerPolicy="no-referrer"
          className="h-full w-full object-cover scale-[1.28] opacity-90"
        />
        <div className="absolute inset-0 bg-gradient-to-b from-black/20 via-transparent to-black/45 pointer-events-none" />

        {markedHole && (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#09130d]/72 border-2 border-[#8eb689]/80">
            <span className="font-mono text-[10px] tracking-wider text-[#8eb689] font-semibold">
              MARKED
            </span>
            <span className="font-display text-4xl font-bold leading-none text-[#c6e8bf] tabular-nums drop-shadow-[0_2px_6px_rgba(0,0,0,0.95)]">
              {card.rank}
            </span>
            <span className="text-sm text-[#8eb689] leading-none mt-0.5">{suitChar}</span>
          </div>
        )}
      </div>
    );
  }

  const accentBorder =
    highlightSave
      ? 'border-[#8eb689] shadow-[0_0_0_2px_rgba(142,182,137,0.45),0_12px_26px_rgba(0,0,0,0.85)]'
      : isCustom
        ? meta.accent === 'crimson'
          ? 'border-[#8f292e]'
          : meta.accent === 'phosphor'
            ? 'border-[#5a7d56]'
            : 'border-[#966e2c]'
        : card.stamps.length > 0
          ? 'border-[#a57b34]'
          : 'border-[#a99e85]';

  const surfaceClass = isCustom
    ? 'bg-[#151816] text-[#ece4d0]'
    : 'bg-[#e6dec8] text-[#171614]';

  const customAccentText =
    meta.accent === 'crimson'
      ? 'text-[#e35b61]'
      : meta.accent === 'phosphor'
        ? 'text-[#9ac894]'
        : 'text-[#e5af55]';

  const rankColor = isCustom
    ? customAccentText
    : isRed
      ? 'text-[#a81f24]'
      : 'text-[#181715]';

  const content = (
    <div
      className={`relative ${SIZE_CLASSES[size]} rounded-[5px] border ${accentBorder} ${surfaceClass} shadow-[0_10px_24px_rgba(0,0,0,0.78)] flex flex-col justify-between p-1.5 select-none transition-transform duration-150 ${
        interactive && !disabled
          ? 'cursor-pointer hover:-translate-y-2 hover:border-[#e5af55] focus-visible:outline-2 focus-visible:outline-[#d89a3c]'
          : ''
      } ${disabled ? 'opacity-40 grayscale cursor-not-allowed' : ''} ${animationClass} ${className}`}
      title={tooltipText}
    >
      {/* Subtle worn paper/grime overlay */}
      <div
        className="pointer-events-none absolute inset-0 rounded-[4px]"
        style={{
          backgroundImage: isCustom
            ? 'radial-gradient(circle at 50% 25%, rgba(255,244,214,0.06), transparent 72%)'
            : 'radial-gradient(circle at 50% 50%, transparent 55%, rgba(62,48,26,0.16) 100%)',
        }}
      />

      {/* Top corner rank & suit */}
      <div className="relative z-10 flex items-start justify-between leading-none">
        <div className={`flex flex-col items-center ${rankColor}`}>
          <span
            className={`font-display font-bold tracking-tight tabular-nums ${
              size === 'sm' ? 'text-lg leading-none' : size === 'lg' ? 'text-2xl leading-none' : 'text-xl leading-none'
            }`}
          >
            {card.rank}
          </span>
          <span className={size === 'sm' ? 'text-[10px]' : 'text-xs'}>{suitChar}</span>
        </div>

        {hotkey && (
          <span className="font-mono text-[10px] font-semibold px-1 py-0.5 bg-[#090b09]/85 text-[#d89a3c] border border-[#3e3829] leading-none">
            {hotkey}
          </span>
        )}
      </div>

      {/* Center focal emblem */}
      <div className="relative z-10 flex flex-col items-center justify-center my-auto text-center px-0.5">
        {isCustom ? (
          <>
            <ArchetypeGlyph
              archetype={card.archetype}
              className={`${size === 'sm' ? 'w-5 h-5' : 'w-7 h-7'} ${customAccentText}`}
            />
            <span
              className={`font-display font-bold uppercase tracking-wide leading-tight mt-0.5 ${
                size === 'sm' ? 'text-[10px]' : 'text-xs'
              } text-[#e8e0cc]`}
            >
              {meta.name}
            </span>
            {size !== 'sm' && (
              <span className="font-mono text-[9px] text-[#a9a290] leading-tight mt-0.5">
                {meta.shortTag}
              </span>
            )}
          </>
        ) : (
          <span
            className={`${size === 'sm' ? 'text-2xl' : size === 'lg' ? 'text-4xl' : 'text-3xl'} leading-none ${rankColor} opacity-90`}
          >
            {suitChar}
          </span>
        )}
      </div>

      {/* Bottom stamps & mirrored corner */}
      <div className="relative z-10 flex items-end justify-between gap-1 leading-none">
        <div className="flex flex-wrap gap-0.5">
          {card.stamps.map((stamp) => {
            const sMeta = STAMP_CATALOG[stamp];
            const stampStyle =
              sMeta.accent === 'crimson'
                ? 'bg-[#3d1114] text-[#f29a9e] border-[#9c2a30]'
                : sMeta.accent === 'phosphor'
                  ? 'bg-[#132417] text-[#a7d6a1] border-[#4b7548]'
                  : 'bg-[#33240d] text-[#f0c574] border-[#9e7229]';
            return (
              <span
                key={stamp}
                className={`font-mono text-[8px] font-semibold px-1 py-0.5 border leading-none ${stampStyle}`}
              >
                {sMeta.badge}
              </span>
            );
          })}
        </div>

        <span
          className={`font-display font-bold tabular-nums rotate-180 ${
            size === 'sm' ? 'text-xs' : 'text-sm'
          } ${rankColor} opacity-75`}
        >
          {card.rank}
        </span>
      </div>

      {/* Bust-Save urgency label */}
      {highlightSave && (
        <div className="absolute -top-2.5 left-1/2 -translate-x-1/2 z-20 bg-[#8eb689] text-[#070807] font-mono text-[9px] font-bold px-1.5 py-0.5 whitespace-nowrap shadow">
          SAVE BUST
        </div>
      )}
    </div>
  );

  if (interactive && onClick) {
    return (
      <button
        type="button"
        disabled={disabled}
        onClick={(e) => {
          e.currentTarget.blur();
          onClick();
        }}
        className="text-left focus:outline-none"
        aria-label={`${isCustom ? meta.name : `${card.rank} of ${card.suit.toLowerCase()}`}${
          card.stamps.length > 0 ? `, stamped ${card.stamps.join(', ')}` : ''
        }`}
      >
        {content}
      </button>
    );
  }

  return content;
};
