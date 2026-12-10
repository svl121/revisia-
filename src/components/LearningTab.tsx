import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Gamepad2,
  HelpCircle,
  Loader2,
  RotateCcw,
  Shuffle,
  Sparkles,
  Trophy,
  XCircle,
} from 'lucide-react';
import type { Course, LearningActivityType, QuizQuestion } from '../types';

interface LearningTabProps {
  course: Course;
  generating: boolean;
  onGenerateActivities: (
    course: Course,
    activities: LearningActivityType[],
    count: number,
    difficulty: 'easy' | 'medium' | 'hard'
  ) => Promise<void>;
  onRecordEvaluation: (course: Course, score: number, questionCount: number) => void;
}

const ACTIVITY_OPTIONS: Array<{ id: LearningActivityType; label: string }> = [
  { id: 'qcm', label: 'QCM' },
  { id: 'true_false', label: 'Vrai / Faux' },
  { id: 'fill_blank', label: 'Texte à trous' },
  { id: 'matching', label: 'Mini-jeu Paires' },
  { id: 'open_case', label: 'Cas pratique' },
];

export const LearningTab: React.FC<LearningTabProps> = ({
  course,
  generating,
  onGenerateActivities,
  onRecordEvaluation,
}) => {
  const [learningMode, setLearningMode] = useState<'training' | 'evaluation'>('training');
  const [selectedTypes, setSelectedTypes] = useState<LearningActivityType[]>([
    'qcm',
    'true_false',
    'matching',
  ]);
  const [randomMix, setRandomMix] = useState(false);
  const [countPerType, setCountPerType] = useState(5);
  const [difficulty, setDifficulty] = useState<'easy' | 'medium' | 'hard'>('medium');

  // Correction globale uniquement quand l'utilisateur clique sur "Voir les résultats"
  const [submittedAll, setSubmittedAll] = useState(false);
  const [globalScore, setGlobalScore] = useState<number | null>(null);
  const [errorFilter, setErrorFilter] = useState<{
    qcm: Set<string>;
    tf: Set<string>;
    blank: Set<string>;
  } | null>(null);

  // Réponses utilisateur (aucune révélation avant submittedAll === true)
  const [qcmAnswers, setQcmAnswers] = useState<Record<string, number[]>>({});
  const [tfAnswers, setTfAnswers] = useState<Record<string, boolean>>({});
  const [blankInputs, setBlankInputs] = useState<Record<string, string>>({});
  const [selectedLeft, setSelectedLeft] = useState<string | null>(null);
  const [matchedPairs, setMatchedPairs] = useState<Record<string, Record<string, string>>>({});
  const [openCaseInputs, setOpenCaseInputs] = useState<Record<string, string>>({});

  // Méthode Feynman (explication libre d'une notion clé)
  const keyConcepts = useMemo(
    () => course.sheets.flatMap((s) => s.keyConcepts),
    [course.sheets]
  );
  const [feynmanIdx, setFeynmanIdx] = useState(0);
  const [feynmanText, setFeynmanText] = useState('');
  const [feynmanChecked, setFeynmanChecked] = useState(false);
  const [speedQcm, setSpeedQcm] = useState(false);
  const [speedSeconds, setSpeedSeconds] = useState(30);

  useEffect(() => {
    if (!speedQcm || submittedAll || course.quiz.length === 0) return;
    const id = window.setInterval(() => {
      setSpeedSeconds((s) => (s <= 1 ? 30 : s - 1));
    }, 1000);
    return () => window.clearInterval(id);
  }, [speedQcm, submittedAll, course.quiz.length]);

  const activeConcept = keyConcepts[feynmanIdx] ?? null;
  const feynmanAnalysis = useMemo(() => {
    if (!feynmanChecked || !activeConcept) return null;
    const norm = (s: string) =>
      s
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9\s]/g, ' ');
    const userWords = new Set(norm(feynmanText).split(/\s+/).filter((w) => w.length >= 4));
    const expectedWords = Array.from(
      new Set(norm(activeConcept.definition).split(/\s+/).filter((w) => w.length >= 4))
    );
    const matched = expectedWords.filter((w) => userWords.has(w));
    const missing = expectedWords.filter((w) => !userWords.has(w)).slice(0, 6);
    const pct = expectedWords.length > 0 ? Math.round((matched.length / expectedWords.length) * 100) : 0;
    return { pct, matched, missing };
  }, [feynmanChecked, activeConcept, feynmanText]);

  const toggleType = (id: LearningActivityType) => {
    setRandomMix(false);
    setSelectedTypes((prev) =>
      prev.includes(id) ? prev.filter((t) => t !== id) : [...prev, id]
    );
  };

  const resetAllAnswers = () => {
    setSubmittedAll(false);
    setGlobalScore(null);
    setErrorFilter(null);
    setQcmAnswers({});
    setTfAnswers({});
    setBlankInputs({});
    setSelectedLeft(null);
    setMatchedPairs({});
    setOpenCaseInputs({});
  };

  const wrongCounts = useMemo(() => {
    if (!submittedAll) return { qcm: [] as string[], tf: [] as string[], blank: [] as string[], total: 0 };
    const qcm = course.quiz
      .filter((q) => {
        if (errorFilter && !errorFilter.qcm.has(q.id)) return false;
        const chosen = [...(qcmAnswers[q.id] ?? [])].sort().join(',');
        const expected = [...q.correctIndices].sort().join(',');
        return chosen !== expected;
      })
      .map((q) => q.id);
    const tf = (course.learning?.trueFalse ?? [])
      .filter((item) => {
        if (errorFilter && !errorFilter.tf.has(item.id)) return false;
        return tfAnswers[item.id] !== item.isTrue;
      })
      .map((item) => item.id);
    const blank = (course.learning?.fillBlanks ?? [])
      .filter((item) => {
        if (errorFilter && !errorFilter.blank.has(item.id)) return false;
        return (blankInputs[item.id] ?? '').trim().toLowerCase() !== item.answer.trim().toLowerCase();
      })
      .map((item) => item.id);
    return { qcm, tf, blank, total: qcm.length + tf.length + blank.length };
  }, [submittedAll, course, errorFilter, qcmAnswers, tfAnswers, blankInputs]);

  const handleRetryErrors = () => {
    if (wrongCounts.total === 0) return;
    setErrorFilter({
      qcm: new Set(wrongCounts.qcm),
      tf: new Set(wrongCounts.tf),
      blank: new Set(wrongCounts.blank),
    });
    setQcmAnswers((prev) => {
      const next = { ...prev };
      wrongCounts.qcm.forEach((id) => delete next[id]);
      return next;
    });
    setTfAnswers((prev) => {
      const next = { ...prev };
      wrongCounts.tf.forEach((id) => delete next[id]);
      return next;
    });
    setBlankInputs((prev) => {
      const next = { ...prev };
      wrongCounts.blank.forEach((id) => delete next[id]);
      return next;
    });
    setSubmittedAll(false);
    setGlobalScore(null);
  };

  const handleGenerate = async () => {
    const toGenerate: LearningActivityType[] = randomMix
      ? ['qcm', 'true_false', 'fill_blank', 'matching', 'open_case']
      : selectedTypes.length > 0
        ? selectedTypes
        : ['qcm'];
    resetAllAnswers();
    await onGenerateActivities(course, toGenerate, countPerType, difficulty);
  };

  const toggleQcmOption = (q: QuizQuestion, optIndex: number) => {
    if (submittedAll) return;
    setQcmAnswers((prev) => {
      const current = prev[q.id] ?? [];
      if (!q.isMultipleChoice) return { ...prev, [q.id]: [optIndex] };
      const exists = current.includes(optIndex);
      return {
        ...prev,
        [q.id]: exists ? current.filter((i) => i !== optIndex) : [...current, optIndex],
      };
    });
  };

  const handleValidateAll = () => {
    let totalItems = 0;
    let correctItems = 0;

    // 1. QCM
    const visibleQcm = errorFilter ? course.quiz.filter((q) => errorFilter.qcm.has(q.id)) : course.quiz;
    for (const q of visibleQcm) {
      totalItems += 1;
      const chosen = [...(qcmAnswers[q.id] ?? [])].sort().join(',');
      const expected = [...q.correctIndices].sort().join(',');
      if (chosen === expected) correctItems += 1;
    }

    // 2. Vrai / Faux
    const visibleTf = errorFilter
      ? (course.learning?.trueFalse ?? []).filter((tf) => errorFilter.tf.has(tf.id))
      : (course.learning?.trueFalse ?? []);
    for (const tf of visibleTf) {
      totalItems += 1;
      if (tfAnswers[tf.id] === tf.isTrue) correctItems += 1;
    }

    // 3. Texte à trous
    const visibleBlanks = errorFilter
      ? (course.learning?.fillBlanks ?? []).filter((fb) => errorFilter.blank.has(fb.id))
      : (course.learning?.fillBlanks ?? []);
    for (const fb of visibleBlanks) {
      totalItems += 1;
      const userVal = (blankInputs[fb.id] ?? '').trim().toLowerCase();
      if (userVal === fb.answer.trim().toLowerCase()) correctItems += 1;
    }

    // 4. Mini-jeu Paires
    if (!errorFilter) {
      for (const mg of course.learning?.matchingGames ?? []) {
        const userMap = matchedPairs[mg.id] ?? {};
        for (const p of mg.pairs) {
          totalItems += 1;
          if (userMap[p.left] === p.right) correctItems += 1;
        }
      }
    }

    const score = totalItems > 0 ? Math.round((correctItems / totalItems) * 100) : 0;
    setGlobalScore(score);
    setSubmittedAll(true);
    if (learningMode === 'evaluation' && totalItems > 0) {
      onRecordEvaluation(course, score, totalItems);
    }
  };

  const learning = course.learning;
  const hasAnyContent =
    course.quiz.length > 0 ||
    (learning?.trueFalse?.length ?? 0) > 0 ||
    (learning?.fillBlanks?.length ?? 0) > 0 ||
    (learning?.matchingGames?.length ?? 0) > 0 ||
    (learning?.openCases?.length ?? 0) > 0;

  const shuffledMatching = useMemo(() => {
    return (learning?.matchingGames ?? []).map((game) => ({
      ...game,
      shuffledRight: [...game.pairs].map((p) => p.right).sort((a, b) => a.localeCompare(b)),
    }));
  }, [learning?.matchingGames]);

  return (
    <div className="space-y-6">
      {/* Bascule Entraînement vs Évaluation (seul mode modifiant le score du chapitre) */}
      <div className="p-3 rounded-xl bg-white dark:bg-zinc-900 border border-[#e8e8e4] dark:border-zinc-800 flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-lg bg-[#f1f1ef] dark:bg-zinc-800 p-1">
          <button
            onClick={() => setLearningMode('training')}
            className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${
              learningMode === 'training'
                ? 'bg-white dark:bg-zinc-900 text-[#1f1f1f] dark:text-zinc-100 shadow-2xs'
                : 'text-[#787774]'
            }`}
          >
            Entraînement (libre)
          </button>
          <button
            onClick={() => setLearningMode('evaluation')}
            className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${
              learningMode === 'evaluation'
                ? 'bg-indigo-600 text-white shadow-2xs'
                : 'text-[#787774]'
            }`}
          >
            Évaluation (compte pour le score)
          </button>
        </div>

        <span className="text-[11px] text-[#787774]">
          {learningMode === 'evaluation'
            ? 'Ce mode ajuste progressivement le score de réussite du chapitre.'
            : 'Entraînement libre : ne modifie pas le score du chapitre.'}
        </span>
      </div>

      {/* Sélecteur d'activités + Difficulté */}
      <div className="p-4 rounded-xl bg-white dark:bg-zinc-900 border border-[#e8e8e4] dark:border-zinc-800 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs font-semibold text-[#1f1f1f] dark:text-zinc-100 flex items-center gap-1.5">
            <Gamepad2 className="w-4 h-4 text-indigo-600" />
            Paramètres des exercices
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={difficulty}
              onChange={(e) => setDifficulty(e.target.value as 'easy' | 'medium' | 'hard')}
              className="px-2.5 py-1 rounded-lg border border-[#e0e0dc] dark:border-zinc-700 bg-white dark:bg-zinc-800 text-xs font-medium"
            >
              <option value="easy">Niveau : Facile</option>
              <option value="medium">Niveau : Moyen</option>
              <option value="hard">Niveau : Difficile</option>
            </select>

            <select
              value={countPerType}
              onChange={(e) => setCountPerType(Number(e.target.value))}
              className="px-2 py-1 rounded-lg border border-[#e0e0dc] dark:border-zinc-700 bg-white dark:bg-zinc-800 text-xs"
            >
              <option value={4}>4 / format</option>
              <option value={6}>6 / format</option>
              <option value={10}>10 / format</option>
            </select>

            <button
              disabled={generating}
              onClick={handleGenerate}
              className="px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-medium flex items-center gap-1.5"
            >
              {generating ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Sparkles className="w-3.5 h-3.5" />
              )}
              Générer les exercices
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {ACTIVITY_OPTIONS.map((opt) => {
            const active = !randomMix && selectedTypes.includes(opt.id);
            return (
              <button
                key={opt.id}
                onClick={() => toggleType(opt.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                  active
                    ? 'bg-indigo-50 dark:bg-indigo-950 border-indigo-400 text-indigo-700 dark:text-indigo-300'
                    : 'bg-[#f8f8f6] dark:bg-zinc-800 border-[#e0e0dc] dark:border-zinc-700 text-[#5c5b57] dark:text-zinc-300'
                }`}
              >
                {opt.label}
              </button>
            );
          })}

          <button
            onClick={() => setRandomMix((r) => !r)}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium border flex items-center gap-1.5 transition-colors ${
              randomMix
                ? 'bg-violet-600 border-violet-600 text-white'
                : 'bg-[#f8f8f6] dark:bg-zinc-800 border-[#e0e0dc] dark:border-zinc-700 text-[#5c5b57] dark:text-zinc-300'
            }`}
          >
            <Shuffle className="w-3.5 h-3.5" />
            Aléatoire
          </button>
        </div>
      </div>

      {/* Résultat global (uniquement après validation finale) */}
      {submittedAll && globalScore !== null && (
        <div
          className={`p-4 rounded-xl border flex flex-wrap items-center justify-between gap-3 ${
            globalScore >= 75
              ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-300 text-emerald-900 dark:text-emerald-200'
              : 'bg-amber-50 dark:bg-amber-950/40 border-amber-300 text-amber-900 dark:text-amber-200'
          }`}
        >
          <div className="flex items-center gap-2 text-sm font-bold">
            <Trophy className="w-5 h-5" />
            Score obtenu : {globalScore}% —{' '}
            {learningMode === 'evaluation'
              ? 'Le score du chapitre a été mis à jour progressivement !'
              : 'Mode Entraînement : le score du chapitre reste inchangé.'}
          </div>
          <div className="flex items-center gap-2">
            {wrongCounts.total > 0 && (
              <button
                onClick={handleRetryErrors}
                className="px-3 py-1.5 rounded-lg bg-[#1C1B18] dark:bg-zinc-100 text-white dark:text-zinc-900 text-xs font-semibold flex items-center gap-1.5 hover:opacity-90"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Rejouer mes erreurs ({wrongCounts.total})
              </button>
            )}
            <button
              onClick={resetAllAnswers}
              className="px-3 py-1.5 rounded-lg bg-white dark:bg-zinc-900 border border-[#e0e0dc] dark:border-zinc-700 text-xs font-medium flex items-center gap-1"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Tout refaire
            </button>
          </div>
        </div>
      )}

      {!hasAnyContent && (
        <div className="p-10 rounded-xl bg-white dark:bg-zinc-900 border border-dashed border-[#d4d4d0] dark:border-zinc-700 text-center space-y-2">
          <HelpCircle className="w-7 h-7 text-indigo-500 mx-auto" />
          <div className="text-sm font-medium">
            Choisis la difficulté et les formats ci-dessus puis clique sur « Générer les exercices »
          </div>
          <div className="text-xs text-[#787774]">
            Les corrections restent cachées jusqu&apos;à ce que tu cliques sur « Voir les résultats ».
          </div>
        </div>
      )}

      {/* 1. Mini-jeu d'association (Paires) — sans révélation avant la fin */}
      {!errorFilter && shuffledMatching.map((game) => {
        const userMap = matchedPairs[game.id] ?? {};
        const assignedCount = Object.keys(userMap).length;
        return (
          <div
            key={game.id}
            className="p-5 rounded-xl bg-white dark:bg-zinc-900 border border-[#e8e8e4] dark:border-zinc-800 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold flex items-center gap-2">
                <Gamepad2 className="w-4 h-4 text-violet-600" />
                Mini-jeu Paires : {game.title}
              </h3>
              <span className="text-xs text-[#787774]">
                {assignedCount} / {game.pairs.length} associées
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div className="space-y-2">
                {game.pairs.map((p) => {
                  const chosenRight = userMap[p.left];
                  const isSelected = selectedLeft === p.left;
                  const isCorrect = submittedAll && chosenRight === p.right;
                  const isWrong = submittedAll && chosenRight !== p.right;
                  return (
                    <button
                      key={p.left}
                      disabled={submittedAll}
                      onClick={() => setSelectedLeft(p.left)}
                      className={`w-full p-2.5 rounded-lg border text-xs text-left transition-colors ${
                        isCorrect
                          ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-400'
                          : isWrong
                            ? 'bg-rose-50 dark:bg-rose-950/40 border-rose-400'
                            : isSelected
                              ? 'bg-indigo-50 dark:bg-indigo-950 border-indigo-500'
                              : chosenRight
                                ? 'bg-violet-50/70 dark:bg-violet-950/30 border-violet-300'
                                : 'bg-[#f8f8f6] dark:bg-zinc-800 border-[#e0e0dc] dark:border-zinc-700'
                      }`}
                    >
                      <div className="font-semibold">{p.left}</div>
                      {chosenRight && (
                        <div className="text-[11px] opacity-80 mt-0.5">→ {chosenRight}</div>
                      )}
                      {isWrong && (
                        <div className="text-[11px] text-emerald-600 mt-0.5">
                          Attendu : {p.right}
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>

              <div className="space-y-2">
                {game.shuffledRight.map((rightText) => (
                  <button
                    key={rightText}
                    disabled={submittedAll || !selectedLeft}
                    onClick={() => {
                      if (!selectedLeft) return;
                      setMatchedPairs((prev) => ({
                        ...prev,
                        [game.id]: { ...(prev[game.id] ?? {}), [selectedLeft]: rightText },
                      }));
                      setSelectedLeft(null);
                    }}
                    className="w-full p-2.5 rounded-lg border text-xs text-left bg-white dark:bg-zinc-900 border-[#e0e0dc] dark:border-zinc-700 hover:border-indigo-400 disabled:opacity-60"
                  >
                    {rightText}
                  </button>
                ))}
              </div>
            </div>
          </div>
        );
      })}

      {/* 2. Vrai / Faux */}
      {(learning?.trueFalse?.length ?? 0) > 0 && (!errorFilter || errorFilter.tf.size > 0) && (
        <div className="space-y-3">
          <h3 className="text-sm font-bold">Vrai / Faux</h3>
          {(errorFilter
            ? learning!.trueFalse.filter((tf) => errorFilter.tf.has(tf.id))
            : learning!.trueFalse
          ).map((tf) => {
            const picked = tfAnswers[tf.id];
            const isCorrect = submittedAll && picked === tf.isTrue;
            return (
              <div
                key={tf.id}
                className="p-4 rounded-xl bg-white dark:bg-zinc-900 border border-[#e8e8e4] dark:border-zinc-800 space-y-2.5"
              >
                <div className="text-sm font-medium">{tf.statement}</div>
                <div className="flex items-center gap-2">
                  {[true, false].map((val) => {
                    let cls = 'bg-[#f8f8f6] dark:bg-zinc-800 border-[#e0e0dc] dark:border-zinc-700';
                    if (submittedAll) {
                      if (val === tf.isTrue) cls = 'bg-emerald-600 border-emerald-600 text-white';
                      else if (picked === val) cls = 'bg-rose-600 border-rose-600 text-white';
                    } else if (picked === val) {
                      cls = 'bg-indigo-600 border-indigo-600 text-white';
                    }
                    return (
                      <button
                        key={String(val)}
                        disabled={submittedAll}
                        onClick={() => setTfAnswers((prev) => ({ ...prev, [tf.id]: val }))}
                        className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold border ${cls}`}
                      >
                        {val ? 'Vrai' : 'Faux'}
                      </button>
                    );
                  })}
                </div>
                {submittedAll && (
                  <div
                    className={`text-xs p-2.5 rounded-lg ${
                      isCorrect
                        ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-200'
                        : 'bg-rose-50 dark:bg-rose-950/40 text-rose-800 dark:text-rose-200'
                    }`}
                  >
                    {isCorrect ? 'Exact ! ' : `Faux (réponse : ${tf.isTrue ? 'Vrai' : 'Faux'}). `}
                    {tf.explanation}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* 3. Texte à trous */}
      {(learning?.fillBlanks?.length ?? 0) > 0 && (!errorFilter || errorFilter.blank.size > 0) && (
        <div className="space-y-3">
          <h3 className="text-sm font-bold">Texte à trous</h3>
          {(errorFilter
            ? learning!.fillBlanks.filter((fb) => errorFilter.blank.has(fb.id))
            : learning!.fillBlanks
          ).map((fb) => {
            const val = blankInputs[fb.id] ?? '';
            const isCorrect =
              submittedAll && val.trim().toLowerCase() === fb.answer.trim().toLowerCase();
            return (
              <div
                key={fb.id}
                className="p-4 rounded-xl bg-white dark:bg-zinc-900 border border-[#e8e8e4] dark:border-zinc-800 space-y-2.5"
              >
                <div className="text-sm">{fb.sentenceWithBlank}</div>
                <input
                  type="text"
                  disabled={submittedAll}
                  value={val}
                  onChange={(e) =>
                    setBlankInputs((prev) => ({ ...prev, [fb.id]: e.target.value }))
                  }
                  placeholder={fb.hint ? `Indice : ${fb.hint}` : 'Tape le mot manquant...'}
                  className="w-full sm:w-80 px-3 py-1.5 rounded-lg border border-[#e0e0dc] dark:border-zinc-700 bg-[#fbfbfa] dark:bg-zinc-800 text-xs"
                />
                {submittedAll && (
                  <div
                    className={`text-xs p-2.5 rounded-lg ${
                      isCorrect
                        ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-200'
                        : 'bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-200'
                    }`}
                  >
                    Réponse attendue : <strong>{fb.answer}</strong> — {fb.explanation}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* 4. Cas pratiques */}
      {!errorFilter && (learning?.openCases?.length ?? 0) > 0 && (
        <div className="space-y-3">
          <h3 className="text-sm font-bold">Cas pratiques &amp; Questions ouvertes</h3>
          {learning!.openCases.map((oc) => (
            <div
              key={oc.id}
              className="p-4 rounded-xl bg-white dark:bg-zinc-900 border border-[#e8e8e4] dark:border-zinc-800 space-y-2.5"
            >
              <div className="text-sm font-medium">{oc.prompt}</div>
              <textarea
                rows={3}
                disabled={submittedAll}
                value={openCaseInputs[oc.id] ?? ''}
                onChange={(e) =>
                  setOpenCaseInputs((prev) => ({ ...prev, [oc.id]: e.target.value }))
                }
                placeholder="Rédige ta réponse avant de voir la correction..."
                className="w-full p-2.5 rounded-lg border border-[#e0e0dc] dark:border-zinc-700 bg-[#fbfbfa] dark:bg-zinc-800 text-xs"
              />
              {submittedAll && (
                <div className="p-3 rounded-lg bg-[#f8f8f6] dark:bg-zinc-800 text-xs space-y-1.5">
                  <div className="font-semibold">Points clés attendus :</div>
                  <ul className="list-disc pl-5 space-y-0.5">
                    {oc.expectedKeyPoints.map((kp, i) => (
                      <li key={i}>{kp}</li>
                    ))}
                  </ul>
                  <div className="pt-1 font-semibold">Réponse type :</div>
                  <p>{oc.modelAnswer}</p>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* 5. QCM */}
      {course.quiz.length > 0 && (!errorFilter || errorFilter.qcm.size > 0) && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold">
              QCM ({errorFilter ? errorFilter.qcm.size : course.quiz.length})
            </h3>
            <div className="flex items-center gap-2">
              {speedQcm && !submittedAll && (
                <span className={`px-2 py-0.5 rounded text-xs font-bold tabular-nums ${speedSeconds <= 5 ? 'bg-rose-100 text-rose-700 animate-pulse' : 'bg-[#DCE7F9] text-[#1E40AF]'}`}>
                  {speedSeconds}s / question
                </span>
              )}
              <button
                type="button"
                onClick={() => {
                  setSpeedQcm((v) => !v);
                  setSpeedSeconds(30);
                }}
                className={`px-2.5 py-1 rounded-lg border text-xs font-medium flex items-center gap-1 transition-colors ${
                  speedQcm
                    ? 'bg-[#1E40AF] border-[#1E40AF] text-white'
                    : 'bg-white dark:bg-zinc-900 border-[#E6E4DD] dark:border-zinc-700 text-[#5C5952] dark:text-zinc-300'
                }`}
              >
                <Clock className="w-3.5 h-3.5" />
                Chrono Concours (30s/Q)
              </button>
            </div>
          </div>
          {(errorFilter ? course.quiz.filter((q) => errorFilter.qcm.has(q.id)) : course.quiz).map((q, qIdx) => {
            const chosen = qcmAnswers[q.id] ?? [];
            return (
              <div
                key={q.id}
                className="p-5 rounded-xl bg-white dark:bg-zinc-900 border border-[#e8e8e4] dark:border-zinc-800 space-y-3"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="text-sm font-semibold">
                    {qIdx + 1}. {q.question}
                  </div>
                  <span className="text-[11px] px-2 py-0.5 rounded bg-[#f1f1ef] dark:bg-zinc-800 shrink-0">
                    {q.isMultipleChoice ? 'Choix multiple' : 'Choix unique'}
                  </span>
                </div>

                <div className="space-y-1.5">
                  {q.options.map((opt, optIdx) => {
                    const isSelected = chosen.includes(optIdx);
                    const isCorrect = q.correctIndices.includes(optIdx);

                    let style =
                      'bg-[#fbfbfa] dark:bg-zinc-800/50 border-[#e8e8e4] dark:border-zinc-700 hover:bg-[#f3f3f0]';
                    if (submittedAll) {
                      if (isCorrect) style = 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-400';
                      else if (isSelected && !isCorrect)
                        style = 'bg-rose-50 dark:bg-rose-950/50 border-rose-400';
                    } else if (isSelected) {
                      style = 'bg-[#DCE7F9]/70 dark:bg-blue-950/60 border-[#1E40AF] dark:border-blue-500';
                    }

                    return (
                      <button
                        key={optIdx}
                        disabled={submittedAll}
                        onClick={() => toggleQcmOption(q, optIdx)}
                        className={`w-full px-3.5 py-2 rounded-lg border text-left text-sm flex items-center justify-between ${style}`}
                      >
                        <span>{opt}</span>
                        {submittedAll && isCorrect && (
                          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                        )}
                        {submittedAll && isSelected && !isCorrect && (
                          <XCircle className="w-4 h-4 text-rose-600 shrink-0" />
                        )}
                      </button>
                    );
                  })}
                </div>

                {submittedAll && (
                  <div className="p-3 rounded-lg bg-[#f8f8f6] dark:bg-zinc-800 text-xs space-y-1">
                    <div className="font-semibold">Correction :</div>
                    <p>{q.explanation}</p>
                    {q.courseCitation && (
                      <p className="italic text-[#787774]">Source : &laquo; {q.courseCitation} &raquo;</p>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Bouton unique final pour tout corriger */}
      {hasAnyContent && !submittedAll && (
        <button
          onClick={handleValidateAll}
          className="w-full py-3 rounded-xl bg-[#1C1B18] dark:bg-zinc-100 hover:bg-[#32302B] dark:hover:bg-white text-white dark:text-zinc-900 text-sm font-bold shadow-xs transition-colors"
        >
          Voir les résultats &amp; Corriger tous les exercices
        </button>
      )}

      {/* Méthode Feynman : Explication libre d'un concept */}
      {activeConcept && (
        <div className="p-5 rounded-xl bg-white dark:bg-zinc-900 border border-[#E6E4DD] dark:border-zinc-800 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-[#1C1B18] dark:text-zinc-100">
                Méthode Feynman — Expliquer avec tes propres mots
              </h3>
              <p className="text-xs text-[#78756E] dark:text-zinc-400">
                Explique la notion ci-dessous simplement, comme à quelqu&apos;un qui ne connaît pas le cours.
              </p>
            </div>
            <select
              value={feynmanIdx}
              onChange={(e) => {
                setFeynmanIdx(Number(e.target.value));
                setFeynmanText('');
                setFeynmanChecked(false);
              }}
              className="px-2.5 py-1.5 rounded-lg border border-[#E6E4DD] dark:border-zinc-700 bg-[#FAF9F6] dark:bg-zinc-800 text-xs max-w-xs"
            >
              {keyConcepts.map((kc, idx) => (
                <option key={idx} value={idx}>
                  {kc.term}
                </option>
              ))}
            </select>
          </div>

          <textarea
            rows={3}
            value={feynmanText}
            onChange={(e) => setFeynmanText(e.target.value)}
            placeholder={`Explique « ${activeConcept.term} » avec tes mots...`}
            className="w-full p-3 rounded-lg border border-[#E6E4DD] dark:border-zinc-700 bg-[#FAF9F6] dark:bg-zinc-800 text-xs focus:outline-none focus:border-[#1E40AF]"
          />

          <div className="flex justify-end">
            <button
              type="button"
              disabled={!feynmanText.trim()}
              onClick={() => setFeynmanChecked(true)}
              className="px-3.5 py-1.5 rounded-lg bg-[#1C1B18] dark:bg-zinc-100 disabled:opacity-40 text-white dark:text-zinc-900 text-xs font-semibold"
            >
              Comparer au cours
            </button>
          </div>

          {feynmanAnalysis && (
            <div className="p-3.5 rounded-xl bg-[#FAF9F6] dark:bg-zinc-800/70 border border-[#E6E4DD] dark:border-zinc-700 space-y-2 text-xs">
              <div className="font-semibold text-[#1C1B18] dark:text-zinc-100 tabular-nums">
                Couverture des mots-clés : {feynmanAnalysis.pct}%
              </div>
              {feynmanAnalysis.missing.length > 0 && (
                <div className="text-amber-800 dark:text-amber-300">
                  Notions absentes de ton explication :{' '}
                  <span className="font-semibold">{feynmanAnalysis.missing.join(', ')}</span>
                </div>
              )}
              <div className="pt-1 border-t border-[#E6E4DD] dark:border-zinc-700 text-[#4A4843] dark:text-zinc-300">
                <span className="font-semibold text-[#1C1B18] dark:text-zinc-100">Définition de référence : </span>
                {activeConcept.definition}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
