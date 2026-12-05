/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BenchPickers, type BenchModalState } from './components/BenchPickers';
import { DiegeticHud } from './components/DiegeticHud';
import { GameOverModal, PauseModal, RulesModal } from './components/Overlays';
import { ShoeInspector } from './components/ShoeInspector';
import { soundEngine } from './game/audio';
import {
  acceptBust,
  advanceAfterHand,
  applyBenchStamp,
  burnShoeCard,
  buyBenchCard,
  createIntroWaiverRun,
  createNewRun,
  createTitleState,
  dealHand,
  enterNextCycle,
  generateBenchState,
  playerDouble,
  playerHit,
  playerStand,
  rerollBench,
  setWager,
  signWaiver,
  slipSleeveCard,
  stepDealerTurn,
} from './game/engine';
import { createStatefulRng, generateSeedCode } from './game/rng';
import { loadLedger, recordRunToLedger } from './game/storage';
import type { ComboTriggerBeat, HighScoreLedger, RunState } from './game/types';
import {
  BasementScene,
  type CameraViewMode,
  type HoverTargetInfo,
  type SceneAction,
} from './three/BasementScene';

export default function App() {
  const [menuSeed, setMenuSeed] = useState<string>(() => generateSeedCode());
  const [run, setRun] = useState<RunState>(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('bench') === '1') {
      const base = createNewRun();
      const benchRng = createStatefulRng(base.rngState);
      const bench = generateBenchState(1, benchRng.next);
      return {
        ...base,
        rngState: benchRng.getState(),
        phase: 'BENCH',
        chips: 360,
        bench: {
          ...bench,
          roundClearedNote: 'Round 1 cleared · $360 ready at the hydraulic table rig.',
        },
        dealerWhisper: 'The Dealer sinks into the dark. Rig the shoe while you can.',
      };
    }
    if (params.get('autostart') === '1') {
      return createNewRun();
    }
    return createTitleState();
  });

  const [ledger, setLedger] = useState<HighScoreLedger>(() => loadLedger());
  const [muted, setMuted] = useState(false);
  const [showShoe, setShowShoe] = useState(false);
  const [showRules, setShowRules] = useState(false);
  const [paused, setPaused] = useState(false);
  const [lookingAtSleeve, setLookingAtSleeve] = useState(false);
  const [benchModal, setBenchModal] = useState<BenchModalState>({ kind: 'NONE' });
  const [hoverTarget, setHoverTarget] = useState<HoverTargetInfo | null>(null);
  const [shockFlash, setShockFlash] = useState(false);
  const [activeComboBeat, setActiveComboBeat] = useState<ComboTriggerBeat | null>(null);

  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<BasementScene | null>(null);
  const recordedGameOverRef = useRef(false);
  const audioUnlockedRef = useRef(false);
  const waiverSigningRef = useRef(false);
  const waiverTimerRef = useRef<number>(0);
  const lastSpokenWhisperRef = useRef<string>('');

  // Unlock Web Audio cleanly on first genuine user interaction
  useEffect(() => {
    const unlock = () => {
      if (audioUnlockedRef.current) return;
      audioUnlockedRef.current = true;
      soundEngine.unlock();
    };
    window.addEventListener('pointerdown', unlock, { passive: true });
    window.addEventListener('keydown', unlock, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, []);

  // Derive active 3D camera mode from run phase & sleeve glance toggle
  const viewMode: CameraViewMode = useMemo(() => {
    if (run.phase === 'TITLE') return 'TITLE';
    if (run.phase === 'INTRO_WAIVER') return 'WAIVER';
    if (run.phase === 'BENCH') return 'BENCH';
    if (lookingAtSleeve && run.phase !== 'GAME_OVER') return 'SLEEVE';
    return 'TABLE';
  }, [run.phase, lookingAtSleeve]);

  const isAllIn =
    run.currentWager > 0 &&
    run.chips === 0 &&
    (run.phase === 'PLAYER_TURN' || run.phase === 'DEALER_TURN');
  const showDreadVignette =
    run.phase !== 'TITLE' &&
    run.phase !== 'INTRO_WAIVER' &&
    run.phase !== 'GAME_OVER' &&
    (run.vitals <= 1 || isAllIn);

  // Sync adaptive Web Audio soundtrack & heartbeat atmosphere with run state
  useEffect(() => {
    soundEngine.setAtmosphere({
      phase: run.phase,
      cycle: run.cycle,
      lowVital: run.vitals <= 1,
      allIn: isAllIn,
    });
  }, [run.phase, run.cycle, run.vitals, isAllIn]);

  // Trigger distorted low-pitched analog radio Dealer whispers when his dialogue updates
  useEffect(() => {
    if (
      !audioUnlockedRef.current ||
      run.phase === 'TITLE' ||
      !run.dealerWhisper ||
      run.dealerWhisper === lastSpokenWhisperRef.current
    ) {
      return;
    }
    lastSpokenWhisperRef.current = run.dealerWhisper;
    soundEngine.playDealerWhisper(run.dealerWhisper, run.dealerMood);
  }, [run.dealerWhisper, run.dealerMood, run.phase]);

  const prevPhaseRef = useRef(run.phase);

  // Reset sleeve glance / rig pickers and trigger hydraulic hatch SFX on phase transitions
  useEffect(() => {
    const prevPhase = prevPhaseRef.current;
    prevPhaseRef.current = run.phase;

    if (audioUnlockedRef.current) {
      if (prevPhase !== 'BENCH' && run.phase === 'BENCH') {
        soundEngine.playRigOpen();
      } else if (prevPhase === 'BENCH' && run.phase !== 'BENCH') {
        soundEngine.playRigSlam();
      }
    }

    if (
      run.phase === 'BENCH' ||
      run.phase === 'TITLE' ||
      run.phase === 'INTRO_WAIVER' ||
      run.phase === 'GAME_OVER'
    ) {
      setLookingAtSleeve(false);
    }
    if (run.phase !== 'BENCH') {
      setBenchModal({ kind: 'NONE' });
    }
    if (run.phase !== 'INTRO_WAIVER') {
      waiverSigningRef.current = false;
      window.clearTimeout(waiverTimerRef.current);
    }
  }, [run.phase]);

  // Choreograph sequential Balatro-style left-to-right combo trigger beats on HAND_RESULT
  useEffect(() => {
    const beats = run.phase === 'HAND_RESULT' ? run.lastResolution?.comboBeats : undefined;
    if (!beats || beats.length === 0) {
      setActiveComboBeat(null);
      return;
    }

    const timers: number[] = [];
    beats.forEach((beat, idx) => {
      const t = window.setTimeout(() => {
        setActiveComboBeat(beat);
        sceneRef.current?.hopCard(beat.cardId, beat.accent);
        if (audioUnlockedRef.current) {
          soundEngine.playComboTick(beat.pitchIndex, beat.isRetrigger);
        }
      }, 150 + idx * 220);
      timers.push(t);
    });

    const clearT = window.setTimeout(() => {
      setActiveComboBeat(null);
    }, 150 + beats.length * 220 + 850);
    timers.push(clearT);

    return () => {
      timers.forEach((t) => window.clearTimeout(t));
      setActiveComboBeat(null);
    };
  }, [run.phase, run.lastResolution]);

  // Trigger audio cues & shock crimson flash from engine events
  useEffect(() => {
    if (run.events.length === 0) return;

    let shouldFlash = false;
    for (const ev of run.events) {
      if (audioUnlockedRef.current) {
        soundEngine.playEvent(ev.type);
      }
      if (ev.type === 'VITAL_LOST' || ev.type === 'PLAYER_BUST') {
        shouldFlash = true;
      }
    }

    if (shouldFlash) {
      setShockFlash(true);
      const t = window.setTimeout(() => setShockFlash(false), 320);
      return () => window.clearTimeout(t);
    }
  }, [run.events]);

  // Persist high score ledger once upon entering GAME_OVER
  useEffect(() => {
    if (run.phase === 'GAME_OVER' && !recordedGameOverRef.current) {
      recordedGameOverRef.current = true;
      setLedger(recordRunToLedger(run));
    } else if (run.phase !== 'GAME_OVER') {
      recordedGameOverRef.current = false;
    }
  }, [run]);

  // Paced Dealer turn choreography
  useEffect(() => {
    if (run.phase !== 'DEALER_TURN' || paused) return;
    const timer = window.setTimeout(() => {
      setRun((prev) => (prev.phase === 'DEALER_TURN' ? stepDealerTurn(prev) : prev));
    }, 560);
    return () => window.clearTimeout(timer);
  }, [run.phase, run.dealerHand.length, run.dealerHoleRevealed, paused]);

  const anyModalOpen =
    showShoe || showRules || paused || benchModal.kind !== 'NONE' || run.phase === 'GAME_OVER';

  // Core state transition callbacks
  const handleStart = useCallback(() => {
    if (!audioUnlockedRef.current) {
      audioUnlockedRef.current = true;
      soundEngine.unlock();
    }
    soundEngine.playDoorIntro();
    setPaused(false);
    setShowRules(false);
    setShowShoe(false);
    setLookingAtSleeve(false);
    setBenchModal({ kind: 'NONE' });
    lastSpokenWhisperRef.current = '';
    setRun(createIntroWaiverRun(undefined, menuSeed));
  }, [menuSeed]);

  const handleSignWaiver = useCallback(() => {
    if (run.phase !== 'INTRO_WAIVER') return;
    if (waiverSigningRef.current) {
      // Pressing Space/Click a second time completes immediately without waiting
      window.clearTimeout(waiverTimerRef.current);
      waiverSigningRef.current = false;
      setRun((prev) => signWaiver(prev));
      return;
    }
    waiverSigningRef.current = true;
    sceneRef.current?.playWaiverSignAnim();
    if (audioUnlockedRef.current) {
      soundEngine.playWaiverSign();
    }
    waiverTimerRef.current = window.setTimeout(() => {
      waiverSigningRef.current = false;
      setRun((prev) => signWaiver(prev));
    }, 460);
  }, [run.phase]);

  const handleSkipWaiver = useCallback(() => {
    if (run.phase !== 'INTRO_WAIVER') return;
    window.clearTimeout(waiverTimerRef.current);
    waiverSigningRef.current = false;
    setRun((prev) => signWaiver(prev));
  }, [run.phase]);

  const handleRestart = useCallback(() => {
    const freshSeed = generateSeedCode();
    setMenuSeed(freshSeed);
    setPaused(false);
    setShowRules(false);
    setShowShoe(false);
    setLookingAtSleeve(false);
    setBenchModal({ kind: 'NONE' });
    lastSpokenWhisperRef.current = '';
    setRun(createNewRun(undefined, freshSeed));
  }, []);

  const handleReplaySeed = useCallback((seed: string) => {
    setMenuSeed(seed);
    setPaused(false);
    setShowRules(false);
    setShowShoe(false);
    setLookingAtSleeve(false);
    setBenchModal({ kind: 'NONE' });
    lastSpokenWhisperRef.current = '';
    setRun(createNewRun(undefined, seed));
  }, []);

  const handleReturnTitle = useCallback(() => {
    window.clearTimeout(waiverTimerRef.current);
    waiverSigningRef.current = false;
    setPaused(false);
    setShowRules(false);
    setShowShoe(false);
    setLookingAtSleeve(false);
    setBenchModal({ kind: 'NONE' });
    setMenuSeed(generateSeedCode());
    setRun(createTitleState());
  }, []);

  const handleToggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      soundEngine.setMuted(next);
      return next;
    });
  }, []);

  const handleSlipSleeve = useCallback((cardId: string) => {
    setRun((prev) => slipSleeveCard(prev, cardId));
    setLookingAtSleeve(false);
  }, []);

  const handleRerollBench = useCallback(() => {
    setBenchModal({ kind: 'NONE' });
    setRun((prev) => rerollBench(prev));
  }, []);

  // Unified dispatcher for clicking physical 3D props on the table & hydraulic rig
  const handleSceneAction = useCallback(
    (action: SceneAction) => {
      if (anyModalOpen || run.phase === 'TITLE') return;

      switch (action.type) {
        case 'SIGN_WAIVER':
          handleSignWaiver();
          break;
        case 'BET_MIN':
          setRun((prev) => setWager(prev, prev.minAnte));
          break;
        case 'BET_ADD':
          setRun((prev) => setWager(prev, prev.currentWager + action.delta));
          break;
        case 'BET_ALL_IN':
          setRun((prev) => setWager(prev, prev.chips));
          break;
        case 'DEAL':
          setLookingAtSleeve(false);
          setRun((prev) => dealHand(prev));
          break;
        case 'HIT':
          setLookingAtSleeve(false);
          setRun((prev) => playerHit(prev));
          break;
        case 'STAND':
          setLookingAtSleeve(false);
          setRun((prev) => playerStand(prev));
          break;
        case 'DOUBLE':
          setLookingAtSleeve(false);
          setRun((prev) => playerDouble(prev));
          break;
        case 'NEXT_HAND':
          setLookingAtSleeve(false);
          setActiveComboBeat(null);
          setRun((prev) => advanceAfterHand(prev));
          break;
        case 'INSPECT_SHOE':
          setShowShoe(true);
          break;
        case 'SLIP_SLEEVE':
          handleSlipSleeve(action.cardId);
          break;
        case 'BENCH_SELECT_CARD':
          setBenchModal({ kind: 'BUY_CARD', offer: action.offer });
          break;
        case 'BENCH_SELECT_STAMP':
          setBenchModal({ kind: 'STAMP_CARD', offer: action.offer });
          break;
        case 'BENCH_SELECT_BURN':
          setBenchModal({ kind: 'BURN_CARD' });
          break;
        case 'BENCH_NEXT_ROUND':
          setBenchModal({ kind: 'NONE' });
          setRun((prev) => enterNextCycle(prev));
          break;
      }
    },
    [anyModalOpen, run.phase, handleSignWaiver, handleSlipSleeve]
  );

  const sceneActionRef = useRef(handleSceneAction);
  sceneActionRef.current = handleSceneAction;

  // Mount Three.js BasementScene ONCE inside dedicated empty div
  useEffect(() => {
    const mount = canvasMountRef.current;
    if (!mount) return;

    const scene = new BasementScene(mount, {
      initialViewMode: viewMode,
      onAction: (action) => sceneActionRef.current(action),
      onHoverChange: (info) => setHoverTarget(info),
    });
    sceneRef.current = scene;

    return () => {
      scene.dispose();
      sceneRef.current = null;
    };
  }, []);

  // Sync game state & camera mode into Three.js whenever state updates
  useEffect(() => {
    sceneRef.current?.syncState(run);
  }, [run]);

  useEffect(() => {
    sceneRef.current?.setViewMode(viewMode);
  }, [viewMode]);

  // Global keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      const key = e.key.toLowerCase();

      if (key === 'm') {
        handleToggleMute();
        return;
      }

      if (key === '?' || (e.shiftKey && key === '/')) {
        if (run.phase !== 'GAME_OVER') setShowRules((v) => !v);
        return;
      }

      if (key === 'escape') {
        if (benchModal.kind !== 'NONE') {
          setBenchModal({ kind: 'NONE' });
        } else if (showRules) {
          setShowRules(false);
        } else if (showShoe) {
          setShowShoe(false);
        } else if (run.phase === 'INTRO_WAIVER') {
          handleSkipWaiver();
        } else if (lookingAtSleeve) {
          setLookingAtSleeve(false);
        } else if (run.phase !== 'TITLE' && run.phase !== 'GAME_OVER') {
          setPaused((v) => !v);
        }
        return;
      }

      if (
        key === 'p' &&
        run.phase !== 'TITLE' &&
        run.phase !== 'INTRO_WAIVER' &&
        run.phase !== 'GAME_OVER'
      ) {
        if (benchModal.kind === 'NONE' && !showRules && !showShoe) {
          setPaused((v) => !v);
        }
        return;
      }

      if (
        key === 'i' &&
        run.phase !== 'TITLE' &&
        run.phase !== 'INTRO_WAIVER' &&
        run.phase !== 'GAME_OVER' &&
        !paused
      ) {
        if (benchModal.kind === 'NONE' && !showRules) {
          setShowShoe((v) => !v);
        }
        return;
      }

      if (anyModalOpen) return;

      if (run.phase === 'TITLE') {
        if (key === 'enter' || key === ' ') {
          e.preventDefault();
          handleStart();
        }
        return;
      }

      if (run.phase === 'INTRO_WAIVER') {
        if (key === 'enter' || key === ' ') {
          e.preventDefault();
          handleSignWaiver();
        }
        return;
      }

      if (key === 'tab' && run.phase !== 'BENCH') {
        e.preventDefault();
        setLookingAtSleeve((v) => !v);
        return;
      }

      if (run.phase === 'BETTING') {
        if (key === ' ' || key === 'enter') {
          e.preventDefault();
          setLookingAtSleeve(false);
          setRun((prev) => dealHand(prev));
        } else if (key === 'arrowup' || key === '=') {
          setRun((prev) => setWager(prev, prev.currentWager + 25));
        } else if (key === 'arrowdown' || key === '-') {
          setRun((prev) => setWager(prev, prev.currentWager - 25));
        }
        return;
      }

      if (run.phase === 'PLAYER_TURN') {
        if (run.bustSaveWindow) {
          const parasite = run.sleeveCards.find((c) => c.archetype === 'PARASITE');
          if ((key === '1' || key === '2' || key === '3' || key === ' ') && parasite) {
            e.preventDefault();
            handleSlipSleeve(parasite.id);
          } else if (key === 'enter') {
            setRun((prev) => acceptBust(prev));
          }
          return;
        }

        if (key === 'h') {
          setLookingAtSleeve(false);
          setRun((prev) => playerHit(prev));
        } else if (key === 's') {
          setLookingAtSleeve(false);
          setRun((prev) => playerStand(prev));
        } else if (key === 'd') {
          setLookingAtSleeve(false);
          setRun((prev) => playerDouble(prev));
        } else if (key === '1' || key === '2' || key === '3') {
          const idx = Number(key) - 1;
          const card = run.sleeveCards[idx];
          if (card) {
            handleSlipSleeve(card.id);
          }
        }
        return;
      }

      if (run.phase === 'HAND_RESULT') {
        if (key === ' ' || key === 'enter') {
          e.preventDefault();
          setLookingAtSleeve(false);
          setActiveComboBeat(null);
          setRun((prev) => advanceAfterHand(prev));
        }
        return;
      }

      if (run.phase === 'BENCH') {
        if (key === ' ' || key === 'enter') {
          e.preventDefault();
          setRun((prev) => enterNextCycle(prev));
        } else if (key === 'r') {
          e.preventDefault();
          handleRerollBench();
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    anyModalOpen,
    benchModal.kind,
    handleRerollBench,
    handleSignWaiver,
    handleSkipWaiver,
    handleSlipSleeve,
    handleStart,
    handleToggleMute,
    lookingAtSleeve,
    paused,
    run.bustSaveWindow,
    run.phase,
    run.sleeveCards,
    showRules,
    showShoe,
  ]);

  return (
    <div className="relative h-[100dvh] w-screen overflow-hidden bg-[#040504] select-none">
      {/* Dedicated empty Three.js WebGL mount container */}
      <div ref={canvasMountRef} className="fixed inset-0 z-0" />

      {/* Subtle PS1 2x2 dither + CRT scanlines + radial vignette (zero backdrop-filter) */}
      <div className="ps1-dither fixed inset-0 z-10 opacity-50" />
      <div className="crt-scanlines fixed inset-0 z-10 opacity-45" />
      <div className="crt-vignette fixed inset-0 z-10" />

      {/* Pulsing crimson edge dread vignette when at 1 Vital or pushed All-In */}
      {showDreadVignette && <div className="dread-vignette fixed inset-0 z-15" />}

      {/* Crimson shock jolt flash on Vital Shatter or Bust */}
      {shockFlash && (
        <div className="pointer-events-none fixed inset-0 z-30 bg-[#c62b32]/28 animate-glitch-flash" />
      )}

      {/* Minimal diegetic overlay */}
      {run.phase !== 'GAME_OVER' && (
        <DiegeticHud
          run={run}
          ledger={ledger}
          viewMode={viewMode}
          hoverTarget={anyModalOpen ? null : hoverTarget}
          muted={muted}
          menuSeed={menuSeed}
          activeComboBeat={activeComboBeat}
          onChangeMenuSeed={setMenuSeed}
          onStart={handleStart}
          onSignWaiver={handleSignWaiver}
          onSkipWaiver={handleSkipWaiver}
          onToggleSleeveView={() => setLookingAtSleeve((v) => !v)}
          onSlipParasite={handleSlipSleeve}
          onDeclineBustSave={() => setRun((prev) => acceptBust(prev))}
          onAdjustWager={(delta) => setRun((prev) => setWager(prev, prev.currentWager + delta))}
          onAllIn={() => setRun((prev) => setWager(prev, prev.chips))}
          onDeal={() => {
            setLookingAtSleeve(false);
            setRun((prev) => dealHand(prev));
          }}
          onHit={() => {
            setLookingAtSleeve(false);
            setRun((prev) => playerHit(prev));
          }}
          onStand={() => {
            setLookingAtSleeve(false);
            setRun((prev) => playerStand(prev));
          }}
          onDouble={() => {
            setLookingAtSleeve(false);
            setRun((prev) => playerDouble(prev));
          }}
          onNextHand={() => {
            setLookingAtSleeve(false);
            setActiveComboBeat(null);
            setRun((prev) => advanceAfterHand(prev));
          }}
          onOpenShoe={() => setShowShoe(true)}
          onOpenRules={() => setShowRules(true)}
          onToggleMute={handleToggleMute}
          onOpenPause={() => setPaused(true)}
          onRerollBench={handleRerollBench}
          onReturnToTableFromBench={() => setRun((prev) => enterNextCycle(prev))}
        />
      )}

      {/* Contextual Hydraulic Table Rig Pickers */}
      <BenchPickers
        state={run}
        modal={benchModal}
        onClose={() => setBenchModal({ kind: 'NONE' })}
        onBuyCard={(offerId, dest, payBlood, replaceId) =>
          setRun((prev) => buyBenchCard(prev, offerId, dest, payBlood, replaceId))
        }
        onApplyStamp={(offerId, cardId, payBlood) =>
          setRun((prev) => applyBenchStamp(prev, offerId, cardId, payBlood))
        }
        onBurnCard={(cardId) => setRun((prev) => burnShoeCard(prev, cardId))}
      />

      {/* Shared Shoe & Sleeve Inspector */}
      {showShoe && <ShoeInspector state={run} onClose={() => setShowShoe(false)} />}

      {/* House Rules & Card Catalog */}
      {showRules && <RulesModal onClose={() => setShowRules(false)} />}

      {/* Pause Overlay */}
      {paused && (
        <PauseModal
          cycle={run.cycle}
          chips={run.chips}
          debtQuota={run.debtQuota}
          runSeed={run.runSeed}
          highestMultiplier={run.stats.highestMultiplier}
          onResume={() => setPaused(false)}
          onRestart={handleRestart}
          onReturnTitle={handleReturnTitle}
        />
      )}

      {/* Game Over Ledger */}
      {run.phase === 'GAME_OVER' && (
        <GameOverModal
          snapshot={run}
          ledger={ledger}
          onRestart={handleRestart}
          onReplaySeed={handleReplaySeed}
          onReturnTitle={handleReturnTitle}
        />
      )}
    </div>
  );
}
