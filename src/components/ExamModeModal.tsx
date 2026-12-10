import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  BookA,
  CalendarClock,
  Check,
  CheckCircle2,
  Clock,
  GraduationCap,
  ListOrdered,
  Loader2,
  Pause,
  Play,
  RotateCcw,
  Sparkles,
  X,
  XCircle,
} from 'lucide-react';
import type { Course, QuizQuestion, Subject } from '../types';
import {
  generateExamRepassageOrder,
  generateSubjectExamQuiz,
} from '../lib/gemini';

interface ExamModeModalProps {
  subject: Subject;
  courses: Course[];
  geminiApiKey: string;
  geminiModel: string;
  onUpdateSubject: (updated: Subject) => void;
  onOpenCourse: (courseId: string) => void;
  onClose: () => void;
}

const TIMER_PRESETS = [15, 20, 30, 45, 60];

export const ExamModeModal: React.FC<ExamModeModalProps> = ({
  subject,
  courses,
  geminiApiKey,
  geminiModel,
  onUpdateSubject,
  onOpenCourse,
  onClose,
}) => {
  const [tab, setTab] = useState<'repassage' | 'partiel' | 'pieges' | 'glossaire'>('repassage');
  const [checkedPitfalls, setCheckedPitfalls] = useState<Record<string, boolean>>({});
  const [glossaryQuery, setGlossaryQuery] = useState('');
  const [examDate, setExamDate] = useState(subject.examDate || '');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const [repassagePlan, setRepassagePlan] = useState<
    Array<{
      courseId: string;
      courseTitle: string;
      priorityRank: number;
      recommendedMinutes: number;
      reason: string;
    }>
  >([]);

  const [questionCount, setQuestionCount] = useState(15);
  const [durationMinutes, setDurationMinutes] = useState(20);
  const [secondsLeft, setSecondsLeft] = useState(20 * 60);
  const [timerRunning, setTimerRunning] = useState(false);
  const [autoSubmitted, setAutoSubmitted] = useState(false);

  const [partielQuiz, setPartielQuiz] = useState<QuizQuestion[]>([]);
  const [partielAnswers, setPartielAnswers] = useState<Record<string, number[]>>({});
  const [partielSubmitted, setPartielSubmitted] = useState(false);

  useEffect(() => {
    if (!timerRunning || partielSubmitted || partielQuiz.length === 0) return;
    const id = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          setTimerRunning(false);
          setPartielSubmitted(true);
          setAutoSubmitted(true);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [timerRunning, partielSubmitted, partielQuiz.length]);

  const applyDurationMinutes = (mins: number) => {
    const clamped = Math.max(1, Math.min(240, Math.round(mins || 1)));
    setDurationMinutes(clamped);
    setSecondsLeft(clamped * 60);
  };

  const handleSaveDateAndPlan = async () => {
    setError('');
    onUpdateSubject({ ...subject, examDate: examDate || undefined });
    if (courses.length === 0) {
      setError('Aucun chapitre dans cette matière.');
      return;
    }
    setLoading(true);
    try {
      const plan = await generateExamRepassageOrder(
        geminiApiKey,
        geminiModel,
        subject.name,
        examDate || 'Non précisée',
        courses
      );
      setRepassagePlan(plan.sort((a, b) => a.priorityRank - b.priorityRank));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur IA');
    } finally {
      setLoading(false);
    }
  };

  const handleLaunchPartiel = async () => {
    setError('');
    if (courses.length === 0) {
      setError('Ajoute au moins un chapitre pour lancer un partiel.');
      return;
    }
    setLoading(true);
    setPartielSubmitted(false);
    setAutoSubmitted(false);
    setPartielAnswers({});
    setTimerRunning(false);
    try {
      const questions = await generateSubjectExamQuiz(
        geminiApiKey,
        geminiModel,
        subject.name,
        courses,
        questionCount
      );
      setPartielQuiz(questions);
      setSecondsLeft(durationMinutes * 60);
      setTimerRunning(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur génération partiel');
    } finally {
      setLoading(false);
    }
  };

  const handleSubmitPartiel = (byTimer = false) => {
    setTimerRunning(false);
    setPartielSubmitted(true);
    if (byTimer) setAutoSubmitted(true);
    if (partielQuiz.length > 0) {
      const score = Math.round(
        (partielQuiz.filter((q) => {
          const c = [...(partielAnswers[q.id] ?? [])].sort().join(',');
          const e = [...q.correctIndices].sort().join(',');
          return c === e;
        }).length /
          partielQuiz.length) *
          100
      );
      const nextHistory = [
        ...(subject.examHistory ?? []),
        {
          date: new Date().toISOString().slice(0, 10),
          scorePct: score,
          questionCount: partielQuiz.length,
        },
      ].slice(-10);
      onUpdateSubject({ ...subject, examHistory: nextHistory });
    }
  };

  const partielScore = partielSubmitted
    ? Math.round(
        (partielQuiz.filter((q) => {
          const c = [...(partielAnswers[q.id] ?? [])].sort().join(',');
          const e = [...q.correctIndices].sort().join(',');
          return c === e;
        }).length /
          Math.max(1, partielQuiz.length)) *
          100
      )
    : null;

  const timerMins = String(Math.floor(secondsLeft / 60)).padStart(2, '0');
  const timerSecs = String(secondsLeft % 60).padStart(2, '0');

  return (
    <div className="fixed inset-0 z-50 bg-black/45 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-[#F8F7F4] dark:bg-zinc-900 rounded-2xl border border-[#E6E4DD] dark:border-zinc-700 w-full max-w-3xl max-h-[90vh] overflow-y-auto shadow-2xl">
        <div className="px-6 py-4 border-b border-[#E6E4DD] dark:border-zinc-800 flex items-center justify-between sticky top-0 bg-[#F8F7F4] dark:bg-zinc-900 z-10">
          <div className="flex items-center gap-2.5">
            <GraduationCap className="w-5 h-5 text-[#1E40AF] dark:text-blue-400" />
            <h2 className="font-editorial text-lg font-semibold text-[#1C1B18] dark:text-zinc-100">
              {subject.name} — Préparation &amp; Partiel blanc
            </h2>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-[#EAE7DF] dark:hover:bg-zinc-800 text-[#5C5952] dark:text-zinc-400"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-6 pt-3 border-b border-[#E6E4DD] dark:border-zinc-800 flex items-center gap-2 bg-white/60 dark:bg-zinc-900">
          <button
            onClick={() => setTab('repassage')}
            className={`px-3 py-2 text-xs font-semibold border-b-2 flex items-center gap-1.5 transition-colors ${
              tab === 'repassage'
                ? 'border-[#1E40AF] dark:border-blue-400 text-[#1E40AF] dark:text-blue-400'
                : 'border-transparent text-[#78756E] dark:text-zinc-400'
            }`}
          >
            <ListOrdered className="w-4 h-4" />
            Date d&apos;examen &amp; Ordre de repassage
          </button>
          <button
            onClick={() => setTab('partiel')}
            className={`px-3 py-2 text-xs font-semibold border-b-2 flex items-center gap-1.5 transition-colors ${
              tab === 'partiel'
                ? 'border-[#1E40AF] dark:border-blue-400 text-[#1E40AF] dark:text-blue-400'
                : 'border-transparent text-[#78756E] dark:text-zinc-400'
            }`}
          >
            <GraduationCap className="w-4 h-4" />
            Partiel blanc chronométré
          </button>
          <button
            onClick={() => setTab('pieges')}
            className={`px-3 py-2 text-xs font-semibold border-b-2 flex items-center gap-1.5 transition-colors ${
              tab === 'pieges'
                ? 'border-[#1E40AF] dark:border-blue-400 text-[#1E40AF] dark:text-blue-400'
                : 'border-transparent text-[#78756E] dark:text-zinc-400'
            }`}
          >
            <AlertTriangle className="w-4 h-4" />
            Checklist Pièges
          </button>
          <button
            onClick={() => setTab('glossaire')}
            className={`px-3 py-2 text-xs font-semibold border-b-2 flex items-center gap-1.5 transition-colors ${
              tab === 'glossaire'
                ? 'border-[#1E40AF] dark:border-blue-400 text-[#1E40AF] dark:text-blue-400'
                : 'border-transparent text-[#78756E] dark:text-zinc-400'
            }`}
          >
            <BookA className="w-4 h-4" />
            Glossaire A–Z
          </button>
        </div>

        <div className="p-6 space-y-5">
          {error && (
            <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-900 text-xs text-rose-700 dark:text-rose-200">
              {error}
            </div>
          )}

          {tab === 'repassage' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-end gap-3 p-4 rounded-xl bg-white dark:bg-zinc-800/60 border border-[#E6E4DD] dark:border-zinc-700">
                <div className="space-y-1 flex-1 min-w-48">
                  <label className="text-xs font-medium text-[#5C5952] dark:text-zinc-300 flex items-center gap-1.5">
                    <CalendarClock className="w-3.5 h-3.5 text-[#1E40AF] dark:text-blue-400" />
                    Date de l&apos;examen de {subject.name}
                  </label>
                  <input
                    type="date"
                    value={examDate}
                    onChange={(e) => setExamDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-[#E6E4DD] dark:border-zinc-700 bg-[#FAF9F6] dark:bg-zinc-900 text-xs"
                  />
                </div>
                <button
                  disabled={loading}
                  onClick={handleSaveDateAndPlan}
                  className="px-4 py-2 rounded-lg bg-[#1C1B18] dark:bg-zinc-100 hover:bg-[#32302B] dark:hover:bg-white disabled:opacity-50 text-white dark:text-zinc-900 text-xs font-semibold flex items-center gap-1.5"
                >
                  {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                  Calculer l&apos;ordre de repassage
                </button>
              </div>

              {repassagePlan.length > 0 && (
                <div className="space-y-2.5">
                  <div className="text-xs font-semibold uppercase tracking-wider text-[#78756E] dark:text-zinc-400">
                    Ordre conseillé selon tes difficultés et chapitres déjà faits
                  </div>
                  {repassagePlan.map((item) => (
                    <div
                      key={item.courseId}
                      className="p-4 rounded-xl bg-white dark:bg-zinc-900 border border-[#E6E4DD] dark:border-zinc-800 flex items-start justify-between gap-3"
                    >
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="w-6 h-6 rounded-full bg-[#1C1B18] dark:bg-zinc-100 text-white dark:text-zinc-900 text-xs font-bold flex items-center justify-center tabular-nums">
                            {item.priorityRank}
                          </span>
                          <span className="text-sm font-semibold text-[#1C1B18] dark:text-zinc-100">
                            {item.courseTitle}
                          </span>
                          <span className="text-[11px] px-2 py-0.5 rounded bg-[#DCE7F9] dark:bg-blue-950 text-[#1E40AF] dark:text-blue-300 tabular-nums">
                            {Math.round((item.recommendedMinutes / 60) * 10) / 10}h conseillées
                          </span>
                        </div>
                        <p className="text-xs text-[#5C5952] dark:text-zinc-400 pl-8">{item.reason}</p>
                      </div>
                      <button
                        onClick={() => {
                          onOpenCourse(item.courseId);
                          onClose();
                        }}
                        className="px-3 py-1.5 rounded-lg border border-[#E6E4DD] dark:border-zinc-700 hover:bg-[#F1EFE9] dark:hover:bg-zinc-800 text-xs font-medium shrink-0"
                      >
                        Ouvrir
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === 'partiel' && (
            <div className="space-y-4">
              {/* Paramètres du partiel blanc + chrono configurable */}
              <div className="p-4 rounded-xl bg-white dark:bg-zinc-800/60 border border-[#E6E4DD] dark:border-zinc-700 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <p className="text-xs text-[#5C5952] dark:text-zinc-300">
                    Tire un examen blanc sur les {courses.length} chapitre(s) de{' '}
                    <strong>{subject.name}</strong>.
                  </p>

                  <div className="flex items-center gap-2">
                    <select
                      value={questionCount}
                      onChange={(e) => setQuestionCount(Number(e.target.value))}
                      className="px-2.5 py-1.5 rounded-lg border border-[#E6E4DD] dark:border-zinc-700 bg-[#FAF9F6] dark:bg-zinc-900 text-xs"
                    >
                      <option value={10}>10 questions</option>
                      <option value={15}>15 questions</option>
                      <option value={20}>20 questions</option>
                      <option value={30}>30 questions</option>
                    </select>

                    <button
                      disabled={loading}
                      onClick={handleLaunchPartiel}
                      className="px-4 py-2 rounded-lg bg-[#1C1B18] dark:bg-zinc-100 hover:bg-[#32302B] dark:hover:bg-white disabled:opacity-50 text-white dark:text-zinc-900 text-xs font-semibold flex items-center gap-1.5"
                    >
                      {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <GraduationCap className="w-4 h-4" />}
                      {partielQuiz.length > 0 ? 'Nouveau Partiel' : 'Lancer le Partiel'}
                    </button>
                  </div>
                </div>

                {/* Configuration du chrono */}
                <div className="pt-2 border-t border-[#EFECE5] dark:border-zinc-700 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-1.5 text-xs">
                    <span className="text-[#78756E] dark:text-zinc-400 flex items-center gap-1 mr-1">
                      <Clock className="w-3.5 h-3.5" />
                      Chrono :
                    </span>
                    {TIMER_PRESETS.map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => applyDurationMinutes(m)}
                        className={`px-2 py-1 rounded-md text-xs font-medium tabular-nums border transition-colors ${
                          durationMinutes === m
                            ? 'bg-[#1E40AF] border-[#1E40AF] text-white'
                            : 'bg-[#FAF9F6] dark:bg-zinc-900 border-[#E6E4DD] dark:border-zinc-700 text-[#5C5952] dark:text-zinc-300 hover:bg-[#F1EFE9]'
                        }`}
                      >
                        {m} min
                      </button>
                    ))}
                    <div className="flex items-center gap-1 ml-1">
                      <input
                        type="number"
                        min={1}
                        max={240}
                        value={durationMinutes}
                        onChange={(e) => applyDurationMinutes(Number(e.target.value))}
                        className="w-16 px-2 py-1 rounded-md border border-[#E6E4DD] dark:border-zinc-700 bg-[#FAF9F6] dark:bg-zinc-900 text-xs tabular-nums text-center"
                      />
                      <span className="text-[11px] text-[#78756E] dark:text-zinc-400">min</span>
                    </div>
                  </div>

                  {partielQuiz.length > 0 && !partielSubmitted && (
                    <div className="flex items-center gap-2">
                      <span
                        className={`px-2.5 py-1 rounded-lg text-sm font-bold tabular-nums border ${
                          secondsLeft <= 60
                            ? 'bg-rose-50 dark:bg-rose-950/60 border-rose-300 text-rose-700 dark:text-rose-300 animate-pulse'
                            : secondsLeft <= 300
                              ? 'bg-amber-50 dark:bg-amber-950/60 border-amber-300 text-amber-800 dark:text-amber-300'
                              : 'bg-[#FAF9F6] dark:bg-zinc-900 border-[#E6E4DD] dark:border-zinc-700 text-[#1C1B18] dark:text-zinc-100'
                        }`}
                      >
                        {timerMins}:{timerSecs}
                      </span>
                      <button
                        type="button"
                        onClick={() => setTimerRunning((r) => !r)}
                        title={timerRunning ? 'Mettre le chrono en pause' : 'Reprendre le chrono'}
                        className="p-1.5 rounded-lg border border-[#E6E4DD] dark:border-zinc-700 hover:bg-[#F1EFE9] dark:hover:bg-zinc-800"
                      >
                        {timerRunning ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                      </button>
                      <button
                        type="button"
                        onClick={() => setSecondsLeft(durationMinutes * 60)}
                        title="Réinitialiser le chrono à la durée choisie"
                        className="p-1.5 rounded-lg border border-[#E6E4DD] dark:border-zinc-700 hover:bg-[#F1EFE9] dark:hover:bg-zinc-800"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {partielScore !== null && (
                <div className="p-4 rounded-xl bg-white dark:bg-zinc-900 border-2 border-[#1E40AF]/40 dark:border-blue-500/40 flex flex-wrap items-center justify-between gap-2">
                  <div className="text-sm font-bold text-[#1C1B18] dark:text-zinc-100 tabular-nums">
                    Note obtenue au Partiel : {partielScore}% (
                    {Math.round((partielScore / 100) * 20 * 10) / 10} / 20)
                  </div>
                  {autoSubmitted && (
                    <span className="text-xs font-medium text-amber-700 dark:text-amber-300">
                      Temps écoulé — copie rendue automatiquement
                    </span>
                  )}
                </div>
              )}

              {partielQuiz.map((q, idx) => {
                const chosen = partielAnswers[q.id] ?? [];
                return (
                  <div
                    key={q.id}
                    className="p-4 rounded-xl bg-white dark:bg-zinc-900 border border-[#E6E4DD] dark:border-zinc-800 space-y-2.5"
                  >
                    <div className="text-sm font-semibold text-[#1C1B18] dark:text-zinc-100">
                      {idx + 1}. {q.question}
                    </div>
                    <div className="space-y-1.5">
                      {q.options.map((opt, optIdx) => {
                        const isSel = chosen.includes(optIdx);
                        const isCorr = q.correctIndices.includes(optIdx);
                        let cls = 'border-[#E6E4DD] dark:border-zinc-700 bg-[#FAF9F6] dark:bg-zinc-800/40';
                        if (partielSubmitted) {
                          if (isCorr) cls = 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-400';
                          else if (isSel) cls = 'bg-rose-50 dark:bg-rose-950/50 border-rose-400';
                        } else if (isSel) {
                          cls = 'bg-[#DCE7F9]/70 dark:bg-blue-950 border-[#1E40AF] dark:border-blue-500';
                        }
                        return (
                          <button
                            key={optIdx}
                            onClick={() => {
                              if (partielSubmitted) return;
                              setPartielAnswers((prev) => ({
                                ...prev,
                                [q.id]: q.isMultipleChoice
                                  ? (prev[q.id] ?? []).includes(optIdx)
                                    ? (prev[q.id] ?? []).filter((i) => i !== optIdx)
                                    : [...(prev[q.id] ?? []), optIdx]
                                  : [optIdx],
                              }));
                            }}
                            className={`w-full px-3 py-2 rounded-lg border text-left text-xs flex items-center justify-between ${cls}`}
                          >
                            <span>{opt}</span>
                            {partielSubmitted && isCorr && <CheckCircle2 className="w-4 h-4 text-emerald-600" />}
                            {partielSubmitted && isSel && !isCorr && <XCircle className="w-4 h-4 text-rose-600" />}
                          </button>
                        );
                      })}
                    </div>
                    {partielSubmitted && (
                      <div className="p-2.5 rounded-lg bg-[#FAF9F6] dark:bg-zinc-800 text-xs text-[#4A4843] dark:text-zinc-300">
                        {q.explanation}
                      </div>
                    )}
                  </div>
                );
              })}

              {partielQuiz.length > 0 && !partielSubmitted && (
                <button
                  onClick={() => handleSubmitPartiel(false)}
                  className="w-full py-2.5 rounded-xl bg-[#1C1B18] dark:bg-zinc-100 hover:bg-[#32302B] dark:hover:bg-white text-white dark:text-zinc-900 text-sm font-semibold"
                >
                  Rendre ma copie de Partiel
                </button>
              )}

              {(subject.examHistory?.length ?? 0) > 0 && (
                <div className="p-4 rounded-xl bg-white dark:bg-zinc-900 border border-[#E6E4DD] dark:border-zinc-800 space-y-2">
                  <div className="text-xs font-semibold uppercase tracking-wider text-[#78756E] dark:text-zinc-400">
                    Historique des partiels blancs
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {subject.examHistory!.map((h, i) => (
                      <div
                        key={i}
                        className="px-2.5 py-1.5 rounded-lg bg-[#FAF9F6] dark:bg-zinc-800 border border-[#E6E4DD] dark:border-zinc-700 text-xs tabular-nums"
                      >
                        <span className="text-[#78756E] dark:text-zinc-400">{h.date} • </span>
                        <span className="font-bold text-[#1C1B18] dark:text-zinc-100">
                          {Math.round((h.scorePct / 100) * 20 * 10) / 10}/20
                        </span>{' '}
                        <span className="text-[11px] text-[#78756E]">({h.scorePct}%)</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {tab === 'pieges' && (
            <div className="space-y-3">
              {courses.every((c) => c.sheets.every((s) => s.pitfalls.length === 0)) ? (
                <div className="p-8 rounded-xl bg-white dark:bg-zinc-900 border border-dashed border-[#D8D5CD] dark:border-zinc-700 text-center text-xs text-[#78756E]">
                  Aucun piège enregistré dans les fiches de {subject.name} pour l&apos;instant.
                </div>
              ) : (
                courses.map((c) => {
                  const pitfalls = c.sheets.flatMap((s) => s.pitfalls);
                  if (pitfalls.length === 0) return null;
                  return (
                    <div
                      key={c.id}
                      className="p-4 rounded-xl bg-white dark:bg-zinc-900 border border-[#E6E4DD] dark:border-zinc-800 space-y-2.5"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-sm font-semibold text-[#1C1B18] dark:text-zinc-100">
                          {c.title}
                        </span>
                        <button
                          onClick={() => {
                            onOpenCourse(c.id);
                            onClose();
                          }}
                          className="text-xs text-[#1E40AF] dark:text-blue-400 hover:underline font-medium"
                        >
                          Ouvrir
                        </button>
                      </div>
                      <div className="space-y-1.5">
                        {pitfalls.map((p, idx) => {
                          const key = `${c.id}_${idx}`;
                          const done = Boolean(checkedPitfalls[key]);
                          return (
                            <button
                              key={key}
                              type="button"
                              onClick={() =>
                                setCheckedPitfalls((prev) => ({ ...prev, [key]: !prev[key] }))
                              }
                              className={`w-full px-3 py-2 rounded-lg border text-left text-xs flex items-start gap-2.5 transition-colors ${
                                done
                                  ? 'bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-900 text-emerald-900 dark:text-emerald-200 line-through opacity-75'
                                  : 'bg-[#FAF9F6] dark:bg-zinc-800/60 border-[#E6E4DD] dark:border-zinc-700 text-[#1C1B18] dark:text-zinc-200'
                              }`}
                            >
                              <span
                                className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 mt-0.5 ${
                                  done
                                    ? 'bg-emerald-600 border-emerald-600 text-white'
                                    : 'border-[#C9C5BA] dark:border-zinc-600'
                                }`}
                              >
                                {done && <Check className="w-3 h-3" />}
                              </span>
                              <span>{p}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}

          {tab === 'glossaire' && (() => {
            const allTerms = courses
              .flatMap((c) =>
                c.sheets.flatMap((s) =>
                  s.keyConcepts.map((kc) => ({ ...kc, courseTitle: c.title, courseId: c.id }))
                )
              )
              .sort((a, b) => a.term.localeCompare(b.term, 'fr'));
            const q = glossaryQuery.trim().toLowerCase();
            const filtered = q
              ? allTerms.filter(
                  (t) =>
                    t.term.toLowerCase().includes(q) ||
                    t.definition.toLowerCase().includes(q)
                )
              : allTerms;
            return (
              <div className="space-y-3">
                <input
                  type="text"
                  value={glossaryQuery}
                  onChange={(e) => setGlossaryQuery(e.target.value)}
                  placeholder={`Filtrer les ${allTerms.length} définitions de ${subject.name}...`}
                  className="w-full px-3.5 py-2 rounded-lg border border-[#E6E4DD] dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs focus:outline-none focus:border-[#1E40AF]"
                />
                {filtered.length === 0 ? (
                  <div className="p-8 rounded-xl bg-white dark:bg-zinc-900 border border-dashed border-[#D8D5CD] dark:border-zinc-700 text-center text-xs text-[#78756E]">
                    Aucune définition trouvée.
                  </div>
                ) : (
                  <div className="divide-y divide-[#EFECE5] dark:divide-zinc-800 rounded-xl bg-white dark:bg-zinc-900 border border-[#E6E4DD] dark:border-zinc-800 max-h-[52vh] overflow-y-auto">
                    {filtered.map((item, idx) => (
                      <div key={idx} className="p-3.5 space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-semibold text-[#1C1B18] dark:text-zinc-100">
                            {item.term}
                          </span>
                          <button
                            onClick={() => {
                              onOpenCourse(item.courseId);
                              onClose();
                            }}
                            className="text-[11px] text-[#1E40AF] dark:text-blue-400 hover:underline shrink-0"
                          >
                            {item.courseTitle}
                          </button>
                        </div>
                        <p className="text-xs text-[#4A4843] dark:text-zinc-300 leading-relaxed">
                          {item.definition}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })()}
        </div>
      </div>
    </div>
  );
};
