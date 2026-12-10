import React, { useEffect, useState } from 'react';
import { Coffee, Pause, Play, RotateCcw, Timer } from 'lucide-react';

type Preset = { label: string; focusMin: number; breakMin: number };

const PRESETS: Preset[] = [
  { label: '25/5', focusMin: 25, breakMin: 5 },
  { label: '50/10', focusMin: 50, breakMin: 10 },
];

function playSoftChime() {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(587.33, ctx.currentTime); // Ré5
    osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.18); // La5
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.55);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.6);
  } catch {
    // Ignore si audio bloqué
  }
}

function notifyNative(title: string, body: string) {
  try {
    if ('Notification' in window && Notification.permission === 'granted') {
      new Notification(title, { body });
    }
  } catch {
    // Ignore si non supporté
  }
}

export const PomodoroWidget: React.FC = () => {
  const [presetIdx, setPresetIdx] = useState(0);
  const [mode, setMode] = useState<'focus' | 'break'>('focus');
  const [secondsLeft, setSecondsLeft] = useState(PRESETS[0].focusMin * 60);
  const [running, setRunning] = useState(false);

  const preset = PRESETS[presetIdx];

  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          setRunning(false);
          playSoftChime();
          const nextMode = mode === 'focus' ? 'break' : 'focus';
          notifyNative(
            'Revisia — Timer terminé',
            mode === 'focus'
              ? `Session de ${preset.focusMin} min terminée. Temps de pause (${preset.breakMin} min) !`
              : 'Pause terminée, prêt pour la prochaine session !'
          );
          setMode(nextMode);
          return (nextMode === 'focus' ? preset.focusMin : preset.breakMin) * 60;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [running, mode, preset]);

  const reset = () => {
    setRunning(false);
    setSecondsLeft((mode === 'focus' ? preset.focusMin : preset.breakMin) * 60);
  };

  const toggleMode = () => {
    setRunning(false);
    const next = mode === 'focus' ? 'break' : 'focus';
    setMode(next);
    setSecondsLeft((next === 'focus' ? preset.focusMin : preset.breakMin) * 60);
  };

  const cyclePreset = () => {
    const nextIdx = (presetIdx + 1) % PRESETS.length;
    setPresetIdx(nextIdx);
    setRunning(false);
    setMode('focus');
    setSecondsLeft(PRESETS[nextIdx].focusMin * 60);
  };

  const mins = String(Math.floor(secondsLeft / 60)).padStart(2, '0');
  const secs = String(secondsLeft % 60).padStart(2, '0');
  const totalSecs = (mode === 'focus' ? preset.focusMin : preset.breakMin) * 60;
  const pctDone = Math.max(0, Math.min(1, (totalSecs - secondsLeft) / Math.max(1, totalSecs)));
  const r = 6;
  const circ = 2 * Math.PI * r;

  return (
    <div className="flex items-center gap-1 px-2 py-1 rounded-lg border border-[#E6E4DD] dark:border-zinc-800 bg-white dark:bg-zinc-900 text-xs">
      <button
        onClick={toggleMode}
        title={mode === 'focus' ? `Passer en pause (${preset.breakMin} min)` : `Passer en focus (${preset.focusMin} min)`}
        className={`flex items-center gap-1.5 px-1.5 py-0.5 rounded font-medium transition-colors ${
          mode === 'focus'
            ? 'text-[#1C1B18] dark:text-zinc-100'
            : 'text-emerald-700 dark:text-emerald-400'
        }`}
      >
        <svg width="16" height="16" viewBox="0 0 16 16" className="-rotate-90 shrink-0">
          <circle cx="8" cy="8" r={r} fill="none" stroke="currentColor" strokeOpacity="0.18" strokeWidth="2" />
          <circle
            cx="8"
            cy="8"
            r={r}
            fill="none"
            stroke={mode === 'focus' ? '#1E40AF' : '#15803d'}
            strokeWidth="2"
            strokeDasharray={circ}
            strokeDashoffset={circ * (1 - pctDone)}
            strokeLinecap="round"
          />
        </svg>
        {mode === 'focus' ? (
          <Timer className="w-3 h-3 text-[#78756E] dark:text-zinc-400 hidden sm:block" />
        ) : (
          <Coffee className="w-3 h-3" />
        )}
        <span className="tabular-nums font-semibold tracking-tight">
          {mins}:{secs}
        </span>
      </button>

      <button
        onClick={cyclePreset}
        title="Alterner format Pomodoro (25/5 ou 50/10)"
        className="px-1.5 py-0.5 rounded text-[10px] font-medium tabular-nums text-[#78756E] dark:text-zinc-400 hover:bg-[#F1EFE9] dark:hover:bg-zinc-800"
      >
        {preset.label}
      </button>

      <div className="w-px h-3.5 bg-[#E6E4DD] dark:bg-zinc-800 mx-0.5" />

      <button
        onClick={() => {
          if (!running && 'Notification' in window && Notification.permission === 'default') {
            Notification.requestPermission().catch(() => {});
          }
          setRunning((r) => !r);
        }}
        title={running ? 'Pause' : 'Démarrer le timer'}
        className="p-1 rounded hover:bg-[#F1EFE9] dark:hover:bg-zinc-800 text-[#4A4843] dark:text-zinc-300"
      >
        {running ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
      </button>

      <button
        onClick={reset}
        title="Réinitialiser"
        className="p-1 rounded hover:bg-[#F1EFE9] dark:hover:bg-zinc-800 text-[#78756E] dark:text-zinc-400"
      >
        <RotateCcw className="w-3 h-3" />
      </button>
    </div>
  );
};
