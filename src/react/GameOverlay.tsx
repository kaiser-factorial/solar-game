import { useEffect, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import type Phaser from 'phaser';
import {
  ThemeProvider,
  ToastProvider,
  HealthBar,
  Splash,
  GlobalAnimation,
  Kbd,
  type GlobalAnimationVariant,
  type GlobalAnimationTone,
} from 'puxel';
import { state } from '../systems/save';
import { getScene, subscribeScene } from './sceneStore';
import { useTouchLayout } from './useTouchLayout';
import { FieldBook } from './FieldBook';
import { FullscreenButton } from './FullscreenButton';
import { SettingsPanel } from './SettingsPanel';
import { CharacterCreatorPanel } from './CharacterCreatorPanel';

/**
 * DOM overlay rendered inside game.domContainer, above the Phaser canvas.
 * Gameplay code stays Phaser-only; it just emits 'ss-scene' / 'ss-celebrate'
 * on game.events, and this component reacts. See src/react/mount.tsx.
 */
export type SceneKey = 'boot' | 'signin' | 'creator' | 'starmap' | 'planet' | 'room';

interface Celebration {
  id: number;
  variant: GlobalAnimationVariant;
  tone?: GlobalAnimationTone;
}

let celebrationSeq = 0;

export function GameOverlay({ game }: { game: Phaser.Game }) {
  // useSyncExternalStore (not useState+useEffect) because 'ss-scene' can fire
  // before a React effect would have subscribed — see sceneStore.ts.
  const touch = useTouchLayout();
  const scene = useSyncExternalStore(subscribeScene, getScene);
  const lobbyDisplay = scene === 'signin' && document.getElementById('ss-display');
  const [hearts, setHearts] = useState(() => ({ ...state.save.hearts }));
  const [hasBlaster, setHasBlaster] = useState(() => state.hasBlaster());
  const [celebration, setCelebration] = useState<Celebration | null>(null);

  useEffect(() => {
    const onCelebrate = (payload: { variant: GlobalAnimationVariant; tone?: GlobalAnimationTone }) => {
      celebrationSeq += 1;
      setCelebration({ id: celebrationSeq, ...payload });
    };
    game.events.on('ss-celebrate', onCelebrate);
    const unsub = state.onChange(() => {
      setHearts({ ...state.save.hearts });
      setHasBlaster(state.hasBlaster());
    });
    return () => {
      game.events.off('ss-celebrate', onCelebrate);
      unsub();
    };
  }, [game]);

  // HP is a live-combat resource — showing it on the star map (where nothing
  // can hurt you) is just clutter, per playtest feedback.
  const showHearts = scene === 'planet' || scene === 'room';

  return (
    <ThemeProvider defaultTheme="arcade" storageKey="moonshard-theme">
      {/* Not using useToast() yet, but this is the documented standard
          scaffolding alongside ThemeProvider — wiring it in now means any
          future toast (e.g. "signed in!") just calls the hook, no restructure. */}
      <ToastProvider>
        {scene === 'boot' && (
          <div
            style={{
              position: 'absolute',
              inset: 0,
              pointerEvents: 'none',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Splash
              title="Moon Shard"
              subtitle="an interplanetary treasure hunt"
              prompt="warming up the rockets..."
              shader
            />
          </div>
        )}
        {showHearts && (
          <div
            className="px-pixelated px-game-hud-bars"
            style={{ position: 'absolute', left: 16, top: 8, width: 168, pointerEvents: 'none' }}
          >
            {/* cells=max so each pip is exactly one heart (the default cells=10
                is meant for percentage-style HP pools, not our small 3-10 count).
                px-game-hud-bars makes cells compress to fit the fixed width as
                max grows, instead of overflowing past it. */}
            <HealthBar kind="hp" value={hearts.current} max={hearts.max} cells={hearts.max} label="HP" />
          </div>
        )}
        {(scene === 'starmap' || scene === 'planet' || scene === 'room') &&
          <FieldBook key={scene} game={game} place={scene} touch={touch} />}
        {scene === 'planet' && !touch && (
          <div
            style={{
              position: 'absolute',
              left: 12,
              bottom: 10,
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              gap: '3px 12px',
              color: '#9fb0d8',
              fontSize: 12,
              opacity: 0.85,
              pointerEvents: 'none',
            }}
          >
            <span>
              <Kbd>←</Kbd>
              <Kbd>→</Kbd> / <Kbd>A</Kbd>
              <Kbd>D</Kbd> move
            </span>
            <span aria-hidden style={{ opacity: 0.5 }}>
              ·
            </span>
            <span>
              <Kbd>Space</Kbd> jump
            </span>
            <span aria-hidden style={{ opacity: 0.5 }}>
              ·
            </span>
            <span>
              <Kbd>X</Kbd> attack
            </span>
            {hasBlaster && (
              <>
                <span aria-hidden style={{ opacity: 0.5 }}>
                  ·
                </span>
                <span>
                  <Kbd>B</Kbd> blast
                </span>
              </>
            )}
            <span aria-hidden style={{ opacity: 0.5 }}>
              ·
            </span>
            <span>
              <Kbd>E</Kbd> use
            </span>
            <span aria-hidden style={{ opacity: 0.5 }}>
              ·
            </span>
            <span>
              <Kbd>F</Kbd> eat
            </span>
            <span aria-hidden style={{ opacity: 0.5 }}>
              ·
            </span>
            <span>
              <Kbd>I</Kbd> bag · <Kbd>L</Kbd> journal · <Kbd>Esc</Kbd> pause
            </span>
          </div>
        )}
        {lobbyDisplay && createPortal(<FullscreenButton />, lobbyDisplay)}
        {scene === 'creator' && <CharacterCreatorPanel game={game} />}
        {scene === 'creator' && createPortal(
          <div className="ss-creator-display">
            <button type="button" className="ss-creator-back" onClick={() => game.events.emit('ss-creator-back')}>← Back</button>
            <FullscreenButton />
          </div>, document.body
        )}
        {celebration && (
          <GlobalAnimation
            key={celebration.id}
            variant={celebration.variant}
            tone={celebration.tone}
            loop={false}
            onComplete={() => setCelebration(null)}
            style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}
          />
        )}
        {/* The rest of this overlay is pointerEvents:none (decorative) —
            reset it here since Settings needs real clicks. */}
        <div style={{ pointerEvents: 'auto' }}>
          <SettingsPanel game={game} />
        </div>
      </ToastProvider>
    </ThemeProvider>
  );
}
