import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Columns2,
  Copy,
  FileImage,
  Gamepad2,
  Layers,
  LayoutGrid,
  Loader2,
  Printer,
  Sparkles,
  Square,
  Trash2,
  Volume2,
  X,
} from 'lucide-react';
import type { Course, FlashcardItem, FlashSheet, LearningActivityType } from '../types';
import { FlashcardsTab } from './FlashcardsTab';
import { LearningTab } from './LearningTab';
import { PdfAnnotatorTab } from './PdfAnnotatorTab';

interface CourseViewProps {
  course: Course;
  subjectName: string;
  onUpdateCourse: (updated: Course) => void;
  onDeleteCourse: (courseId: string) => void;
  onGenerateSheets: (course: Course) => Promise<void>;
  onGenerateFlashcards: (course: Course, count: number) => Promise<void>;
  onGenerateActivities: (
    course: Course,
    activities: LearningActivityType[],
    count: number,
    difficulty: 'easy' | 'medium' | 'hard'
  ) => Promise<void>;
  onRecordEvaluation: (course: Course, score: number, questionCount: number) => void;
  generatingTarget: 'sheets' | 'flashcards' | 'learning' | null;
}

type CourseTab = 'sheets' | 'flashcards' | 'learning' | 'pdf_notes';

export const CourseView: React.FC<CourseViewProps> = ({
  course,
  subjectName,
  onUpdateCourse,
  onDeleteCourse,
  onGenerateSheets,
  onGenerateFlashcards,
  onGenerateActivities,
  onRecordEvaluation,
  generatingTarget,
}) => {
  const [activeTab, setActiveTab] = useState<CourseTab>('sheets');
  const [copiedSheetId, setCopiedSheetId] = useState<string | null>(null);
  const [showPitfalls, setShowPitfalls] = useState(false);
  const [speakingSheetId, setSpeakingSheetId] = useState<string | null>(null);
  const [splitPdf, setSplitPdf] = useState(false);
  const [bristolMode, setBristolMode] = useState(false);
  const [bristolIdx, setBristolIdx] = useState(0);

  useEffect(() => {
    setBristolIdx(0);
    return () => {
      if ('speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, [course.id]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!e.altKey) return;
      if (e.key === '1') { e.preventDefault(); setActiveTab('sheets'); }
      else if (e.key === '2') { e.preventDefault(); setActiveTab('flashcards'); }
      else if (e.key === '3') { e.preventDefault(); setActiveTab('learning'); }
      else if (e.key === '4') { e.preventDefault(); setActiveTab('pdf_notes'); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const toggleSpeakAllSheets = () => {
    if (!('speechSynthesis' in window) || course.sheets.length === 0) return;
    if (speakingSheetId) {
      window.speechSynthesis.cancel();
      setSpeakingSheetId(null);
      return;
    }
    const text = course.sheets
      .map((s) =>
        [
          s.title,
          s.summary,
          s.outline.length ? `Plan : ${s.outline.join('. ')}` : '',
          s.keyConcepts.length
            ? `Définitions clés : ${s.keyConcepts.map((k) => `${k.term} : ${k.definition}`).join('. ')}`
            : '',
        ]
          .filter(Boolean)
          .join('. ')
      )
      .join('. ');
    const utt = new SpeechSynthesisUtterance(text);
    utt.lang = 'fr-FR';
    utt.rate = 1.02;
    utt.onend = () => setSpeakingSheetId(null);
    utt.onerror = () => setSpeakingSheetId(null);
    setSpeakingSheetId(course.id);
    window.speechSynthesis.speak(utt);
  };

  const updateSheetNotes = (sheet: FlashSheet, customNotes: string) => {
    const updatedSheets = course.sheets.map((s) =>
      s.id === sheet.id ? { ...s, customNotes, updatedAt: Date.now() } : s
    );
    onUpdateCourse({ ...course, sheets: updatedSheets, updatedAt: Date.now() });
  };

  const copySheetAsMarkdown = async (sheet: FlashSheet) => {
    const md = [
      `# ${sheet.title}`,
      '',
      sheet.summary,
      '',
      '## Plan essentiel',
      ...sheet.outline.map((o) => `- ${o}`),
      '',
      '## Définitions & Notions clés',
      ...sheet.keyConcepts.map((k) => `- **${k.term}** : ${k.definition}`),
      '',
      ...(sheet.pitfalls.length
        ? ['## Pièges fréquents', ...sheet.pitfalls.map((p) => `- ⚠️ ${p}`)]
        : []),
      ...(sheet.customNotes ? ['', '## Notes personnelles', sheet.customNotes] : []),
    ].join('\n');

    await navigator.clipboard.writeText(md);
    setCopiedSheetId(sheet.id);
    setTimeout(() => setCopiedSheetId(null), 2000);
  };

  const totalFlashcards =
    course.flashcards && course.flashcards.length > 0
      ? course.flashcards.length
      : course.sheets.reduce((acc, s) => acc + s.keyConcepts.length, 0);
  const chapterScore = course.reviewState.lastScore ?? 0;
  const totalPitfalls = course.sheets.reduce((acc, s) => acc + s.pitfalls.length, 0);

  // Rétention estimée (modèle Ebbinghaus basé sur intervalDays et jours écoulés)
  const retentionPct = (() => {
    const refStr = course.reviewState.lastReviewDate;
    const refMs = refStr ? new Date(refStr).getTime() : course.createdAt;
    const daysElapsed = Math.max(0, (Date.now() - refMs) / (24 * 60 * 60 * 1000));
    const stability = Math.max(1, course.reviewState.intervalDays || 1);
    return Math.max(12, Math.min(100, Math.round(Math.exp(-daysElapsed / (stability * 1.4)) * 100)));
  })();

  return (
    <div className="max-w-5xl mx-auto px-8 py-8 space-y-6">
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2 text-xs text-[#787774] dark:text-zinc-400">
            <span className="px-2 py-0.5 rounded bg-[#f1f1ef] dark:bg-zinc-800 text-[#37352f] dark:text-zinc-200 font-medium">
              {subjectName}
            </span>
            <span>•</span>
            <span>Prochaine révision : {course.reviewState.nextReviewDate}</span>
            {course.estimatedMinutes && (
              <>
                <span>•</span>
                <span>Durée estimée IA : {Math.round((course.estimatedMinutes / 60) * 10) / 10}h</span>
              </>
            )}
          </div>

          <button
            onClick={() => onDeleteCourse(course.id)}
            title="Supprimer ce chapitre"
            className="p-1.5 rounded-md text-[#787774] hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950"
          >
            <Trash2 className="w-4 h-4" />
          </button>
        </div>

        <input
          type="text"
          value={course.title}
          onChange={(e) =>
            onUpdateCourse({ ...course, title: e.target.value, updatedAt: Date.now() })
          }
          className="w-full font-editorial text-3xl sm:text-4xl font-semibold tracking-tight text-[#1C1B18] dark:text-zinc-100 bg-transparent border-none focus:outline-none"
        />

        <div className="no-print p-3 rounded-xl bg-white dark:bg-zinc-900 border border-[#E6E4DD] dark:border-zinc-800 flex flex-wrap items-center gap-4">
          <div className="text-xs font-medium text-[#5C5952] dark:text-zinc-300 shrink-0">
            Maîtrise du chapitre
          </div>
          <div className="flex-1 min-w-28 h-1.5 rounded-full bg-[#EFECE5] dark:bg-zinc-800 overflow-hidden">
            <div
              className={`h-full transition-all duration-300 ${
                chapterScore < 55
                  ? 'bg-rose-600'
                  : chapterScore < 75
                    ? 'bg-amber-500'
                    : 'bg-emerald-600'
              }`}
              style={{ width: `${Math.max(3, chapterScore)}%` }}
            />
          </div>
          <div className="text-xs font-bold text-[#1C1B18] dark:text-zinc-100 shrink-0 tabular-nums">
            {course.reviewState.lastScore !== undefined ? `${chapterScore}%` : 'Non évalué'}
          </div>
          <div className="w-px h-4 bg-[#E6E4DD] dark:bg-zinc-800 hidden sm:block" />
          <div className="flex items-center gap-2 text-xs tabular-nums">
            <span className="text-[#78756E] dark:text-zinc-400">Rétention :</span>
            <span
              className={`font-semibold ${
                retentionPct >= 75
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : retentionPct >= 50
                    ? 'text-amber-700 dark:text-amber-400'
                    : 'text-rose-700 dark:text-rose-400'
              }`}
            >
              {retentionPct}%
            </span>
            {/* Mini-courbe prévisionnelle 14 jours */}
            <svg width="56" height="18" viewBox="0 0 56 18" className="shrink-0 opacity-85" aria-label="Courbe d'oubli 14 jours">
              <polyline
                fill="none"
                stroke={retentionPct >= 75 ? '#15803d' : retentionPct >= 50 ? '#b45309' : '#be123c'}
                strokeWidth="1.7"
                strokeLinecap="round"
                points={Array.from({ length: 8 }, (_, d) => {
                  const stability = Math.max(1, course.reviewState.intervalDays || 1);
                  const val = Math.max(10, Math.min(100, Math.exp(-(d * 2) / (stability * 1.4)) * (retentionPct / 100) * 100));
                  const x = d * 8;
                  const y = 16 - (val / 100) * 14;
                  return `${x},${y.toFixed(1)}`;
                }).join(' ')}
              />
            </svg>
          </div>
          {totalPitfalls > 0 && (
            <>
              <div className="w-px h-4 bg-[#E6E4DD] dark:bg-zinc-800 hidden sm:block" />
              <button
                type="button"
                onClick={() => setShowPitfalls((v) => !v)}
                className={`px-2 py-1 rounded-md text-xs font-medium tabular-nums flex items-center gap-1 transition-colors ${
                  showPitfalls
                    ? 'bg-amber-100 dark:bg-amber-950/70 text-amber-900 dark:text-amber-200'
                    : 'text-amber-800 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/40'
                }`}
              >
                <AlertTriangle className="w-3.5 h-3.5" />
                {totalPitfalls} piège{totalPitfalls > 1 ? 's' : ''} clé{totalPitfalls > 1 ? 's' : ''}
                <ChevronDown
                  className={`w-3.5 h-3.5 transition-transform ${showPitfalls ? 'rotate-180' : ''}`}
                />
              </button>
            </>
          )}
        </div>

        {showPitfalls && totalPitfalls > 0 && (
          <div className="no-print p-4 rounded-xl bg-amber-50/80 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-900 space-y-2.5 animate-fade-slide">
            <div className="flex items-center justify-between">
              <div className="text-xs font-semibold text-amber-900 dark:text-amber-300 flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5" />
                Checklist anti-pièges du chapitre ({totalPitfalls})
              </div>
              <button
                type="button"
                onClick={() => setShowPitfalls(false)}
                className="p-1 rounded hover:bg-amber-200/50 dark:hover:bg-amber-900/50 text-amber-800 dark:text-amber-300"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <ul className="space-y-1.5 text-xs text-amber-950 dark:text-amber-200">
              {course.sheets.flatMap((sheet) =>
                sheet.pitfalls.map((p, idx) => (
                  <li
                    key={`${sheet.id}-${idx}`}
                    className="flex items-start gap-2 bg-white/70 dark:bg-zinc-900/60 px-3 py-2 rounded-lg border border-amber-200/50 dark:border-amber-900/50"
                  >
                    <span className="font-bold text-amber-700 dark:text-amber-400 shrink-0">•</span>
                    <span>{p}</span>
                  </li>
                ))
              )}
            </ul>
          </div>
        )}

        {/* Onglets */}
        <div className="no-print flex flex-wrap items-center justify-between gap-2 border-b border-[#E6E4DD] dark:border-zinc-800 pt-1">
          <div className="flex items-center gap-1 overflow-x-auto">
            <button
              onClick={() => setActiveTab('sheets')}
              className={`px-3 py-2 text-xs sm:text-sm font-medium border-b-2 transition-colors flex items-center gap-1.5 shrink-0 ${
                activeTab === 'sheets'
                  ? 'border-[#1E40AF] dark:border-blue-400 text-[#1E40AF] dark:text-blue-400'
                  : 'border-transparent text-[#78756E] dark:text-zinc-400 hover:text-[#1C1B18] dark:hover:text-zinc-200'
              }`}
            >
              <BookOpen className="w-4 h-4" />
              Fiches ({course.sheets.length})
            </button>
            <button
              onClick={() => setActiveTab('flashcards')}
              className={`px-3 py-2 text-xs sm:text-sm font-medium border-b-2 transition-colors flex items-center gap-1.5 shrink-0 ${
                activeTab === 'flashcards'
                  ? 'border-[#1E40AF] dark:border-blue-400 text-[#1E40AF] dark:text-blue-400'
                  : 'border-transparent text-[#78756E] dark:text-zinc-400 hover:text-[#1C1B18] dark:hover:text-zinc-200'
              }`}
            >
              <Layers className="w-4 h-4" />
              Flashcards ({totalFlashcards})
            </button>
            <button
              onClick={() => setActiveTab('learning')}
              className={`px-3 py-2 text-xs sm:text-sm font-medium border-b-2 transition-colors flex items-center gap-1.5 shrink-0 ${
                activeTab === 'learning'
                  ? 'border-[#1E40AF] dark:border-blue-400 text-[#1E40AF] dark:text-blue-400'
                  : 'border-transparent text-[#78756E] dark:text-zinc-400 hover:text-[#1C1B18] dark:hover:text-zinc-200'
              }`}
            >
              <Gamepad2 className="w-4 h-4" />
              Apprentissage
            </button>
            <button
              onClick={() => setActiveTab('pdf_notes')}
              className={`px-3 py-2 text-xs sm:text-sm font-medium border-b-2 transition-colors flex items-center gap-1.5 shrink-0 ${
                activeTab === 'pdf_notes'
                  ? 'border-[#1E40AF] dark:border-blue-400 text-[#1E40AF] dark:text-blue-400'
                  : 'border-transparent text-[#78756E] dark:text-zinc-400 hover:text-[#1C1B18] dark:hover:text-zinc-200'
              }`}
            >
              <FileImage className="w-4 h-4" />
              PDF &amp; Notes
            </button>
          </div>

          <div className="flex items-center gap-2 pb-1.5">
            {activeTab !== 'pdf_notes' && (
              <button
                type="button"
                onClick={() => setSplitPdf((s) => !s)}
                title="Afficher le PDF à gauche et les fiches/exercices à droite"
                className={`px-2.5 py-1 rounded-md border text-[11px] font-medium flex items-center gap-1 transition-colors ${
                  splitPdf
                    ? 'bg-[#1E40AF] border-[#1E40AF] text-white'
                    : 'border-[#E6E4DD] dark:border-zinc-700 bg-white dark:bg-zinc-900 text-[#5C5952] dark:text-zinc-300 hover:bg-[#F1EFE9]'
                }`}
              >
                <Columns2 className="w-3.5 h-3.5" />
                Vue partagée PDF
              </button>
            )}
          </div>
        </div>
      </div>

      <div key={activeTab} className={`animate-fade-slide ${splitPdf && activeTab !== 'pdf_notes' ? 'grid grid-cols-1 xl:grid-cols-2 gap-6 items-start' : ''}`}>
        {splitPdf && activeTab !== 'pdf_notes' && (
          <div className="sticky top-4 p-3 rounded-xl bg-white dark:bg-zinc-900 border border-[#E6E4DD] dark:border-zinc-800">
            <PdfAnnotatorTab
              compact
              course={course}
              onUpdateAnnotations={(pdfAnnotations) =>
                onUpdateCourse({ ...course, pdfAnnotations, updatedAt: Date.now() })
              }
              onUpdateNotes={(notesMarkdown) =>
                onUpdateCourse({ ...course, notesMarkdown, updatedAt: Date.now() })
              }
            />
          </div>
        )}
        <div className="min-w-0">
        {activeTab === 'sheets' && (
        <div className="space-y-5">
          <div className="no-print flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-[#78756E] dark:text-zinc-400">
              Fiches de synthèse du cours. Utilise l&apos;assistant à droite pour les ajuster.
            </p>
            <div className="flex items-center gap-2">
              {course.sheets.length > 1 && (
                <button
                  type="button"
                  onClick={() => setBristolMode((b) => !b)}
                  title="Afficher sous forme de fiche Bristol paginée"
                  className={`px-3 py-1.5 rounded-lg border text-xs font-medium flex items-center gap-1.5 transition-colors ${
                    bristolMode
                      ? 'bg-[#1C1B18] dark:bg-zinc-100 text-white dark:text-zinc-900 border-[#1C1B18]'
                      : 'border-[#E6E4DD] dark:border-zinc-700 bg-white dark:bg-zinc-900 hover:bg-[#F1EFE9] dark:hover:bg-zinc-800 text-[#1C1B18] dark:text-zinc-200'
                  }`}
                >
                  <LayoutGrid className="w-3.5 h-3.5" />
                  {bristolMode ? 'Vue Liste' : 'Fiche Bristol'}
                </button>
              )}
              {course.sheets.length > 0 && 'speechSynthesis' in window && (
                <button
                  type="button"
                  onClick={toggleSpeakAllSheets}
                  className={`px-3 py-1.5 rounded-lg border text-xs font-medium flex items-center gap-1.5 transition-colors ${
                    speakingSheetId
                      ? 'bg-[#1E40AF] border-[#1E40AF] text-white'
                      : 'border-[#E6E4DD] dark:border-zinc-700 bg-white dark:bg-zinc-900 hover:bg-[#F1EFE9] dark:hover:bg-zinc-800 text-[#1C1B18] dark:text-zinc-200'
                  }`}
                >
                  {speakingSheetId ? <Square className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
                  {speakingSheetId ? 'Arrêter' : 'Écouter'}
                </button>
              )}
              {course.sheets.length > 0 && (
                <button
                  onClick={() => window.print()}
                  className="px-3 py-1.5 rounded-lg border border-[#E6E4DD] dark:border-zinc-700 bg-white dark:bg-zinc-900 hover:bg-[#F1EFE9] dark:hover:bg-zinc-800 text-[#1C1B18] dark:text-zinc-200 text-xs font-medium flex items-center gap-1.5"
                >
                  <Printer className="w-3.5 h-3.5" />
                  Imprimer / PDF
                </button>
              )}
              <button
                disabled={generatingTarget !== null}
                onClick={() => onGenerateSheets(course)}
                className="px-3.5 py-1.5 rounded-lg bg-[#1C1B18] dark:bg-zinc-100 hover:bg-[#32302B] dark:hover:bg-white disabled:opacity-50 text-white dark:text-zinc-900 text-xs font-medium flex items-center gap-1.5"
              >
                {generatingTarget === 'sheets' ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Sparkles className="w-3.5 h-3.5" />
                )}
                {course.sheets.length > 0 ? 'Régénérer les fiches' : 'Générer les fiches'}
              </button>
            </div>
          </div>

          {course.sheets.length === 0 ? (
            <div className="p-10 rounded-xl bg-white dark:bg-zinc-900 border border-dashed border-[#d4d4d0] dark:border-zinc-700 text-center space-y-2">
              <BookOpen className="w-7 h-7 text-indigo-500 mx-auto" />
              <div className="text-sm font-medium">Aucune fiche pour l&apos;instant</div>
              <div className="text-xs text-[#787774]">
                Clique sur &laquo; Générer les fiches &raquo; pour synthétiser ce cours automatiquement.
              </div>
            </div>
          ) : (
            <>
              {bristolMode && course.sheets.length > 1 && (
                <div className="no-print flex items-center justify-between px-3 py-2 rounded-lg bg-white dark:bg-zinc-900 border border-[#E6E4DD] dark:border-zinc-800 text-xs">
                  <button
                    type="button"
                    disabled={bristolIdx === 0}
                    onClick={() => setBristolIdx((i) => Math.max(0, i - 1))}
                    className="px-2.5 py-1 rounded border border-[#E6E4DD] dark:border-zinc-700 disabled:opacity-40 flex items-center gap-1"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                    Fiche préc.
                  </button>
                  <span className="font-semibold tabular-nums">
                    Fiche Bristol {bristolIdx + 1} / {course.sheets.length}
                  </span>
                  <button
                    type="button"
                    disabled={bristolIdx >= course.sheets.length - 1}
                    onClick={() => setBristolIdx((i) => Math.min(course.sheets.length - 1, i + 1))}
                    className="px-2.5 py-1 rounded border border-[#E6E4DD] dark:border-zinc-700 disabled:opacity-40 flex items-center gap-1"
                  >
                    Fiche suiv.
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
              {(bristolMode ? [course.sheets[Math.min(bristolIdx, course.sheets.length - 1)]] : course.sheets).map((sheet) => (
              <div
                key={sheet.id}
                className="p-6 rounded-xl bg-white dark:bg-zinc-900 border border-[#e8e8e4] dark:border-zinc-800 space-y-5 shadow-2xs"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="text-lg font-bold">{sheet.title}</h3>
                    <p className="text-sm text-[#37352f] dark:text-zinc-300 mt-2 leading-relaxed">
                      {sheet.summary}
                    </p>
                  </div>
                  <button
                    onClick={() => copySheetAsMarkdown(sheet)}
                    className="px-2.5 py-1 rounded-lg border border-[#e8e8e4] dark:border-zinc-700 text-xs flex items-center gap-1 shrink-0"
                  >
                    {copiedSheetId === sheet.id ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                        Copié
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        Markdown
                      </>
                    )}
                  </button>
                </div>

                {sheet.outline.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="text-xs font-semibold uppercase tracking-wider text-[#787774]">
                      Plan essentiel
                    </div>
                    <ul className="list-disc pl-5 space-y-1 text-sm text-[#37352f] dark:text-zinc-300">
                      {sheet.outline.map((item, idx) => (
                        <li key={idx}>{item}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {sheet.keyConcepts.length > 0 && (
                  <div className="space-y-2">
                    <div className="text-xs font-semibold uppercase tracking-wider text-[#787774]">
                      Définitions &amp; Notions clés
                    </div>
                    <div className="grid grid-cols-1 gap-2">
                      {sheet.keyConcepts.map((kc, idx) => (
                        <div
                          key={idx}
                          className="p-3 rounded-lg bg-[#FAF9F6] dark:bg-zinc-800/70 border border-[#E6E4DD] dark:border-zinc-700 border-l-3 border-l-[#1E40AF] dark:border-l-blue-500"
                        >
                          <span className="text-sm font-semibold text-[#1C1B18] dark:text-zinc-100">
                            {kc.term} :{' '}
                          </span>
                          <span className="text-sm text-[#4A4843] dark:text-zinc-300">{kc.definition}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {sheet.pitfalls.length > 0 && (
                  <div className="p-4 rounded-lg bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 space-y-1.5">
                    <div className="text-xs font-semibold text-amber-900 dark:text-amber-300 flex items-center gap-1.5">
                      <AlertTriangle className="w-3.5 h-3.5" />
                      Pièges fréquents &amp; points de vigilance
                    </div>
                    <ul className="list-disc pl-5 space-y-1 text-xs text-amber-950 dark:text-amber-200">
                      {sheet.pitfalls.map((p, idx) => (
                        <li key={idx}>{p}</li>
                      ))}
                    </ul>
                  </div>
                )}

                <div className="pt-2 border-t border-[#f1f1ef] dark:border-zinc-800 space-y-1.5">
                  <label className="text-xs font-medium text-[#787774]">
                    Tes annotations personnelles (façon Notion)
                  </label>
                  <textarea
                    rows={3}
                    value={sheet.customNotes}
                    onChange={(e) => updateSheetNotes(sheet, e.target.value)}
                    placeholder="Ajoute tes propres remarques..."
                    className="w-full p-2.5 rounded-lg bg-[#fbfbfa] dark:bg-zinc-800 border border-[#e8e8e4] dark:border-zinc-700 text-sm"
                  />
                </div>
              </div>
            ))
            }
            </>
          )}
        </div>
      )}

      {activeTab === 'flashcards' && (
        <FlashcardsTab
          course={course}
          generating={generatingTarget === 'flashcards'}
          onGenerateFlashcards={onGenerateFlashcards}
          onUpdateFlashcards={(c, flashcards: FlashcardItem[]) =>
            onUpdateCourse({ ...c, flashcards, updatedAt: Date.now() })
          }
        />
      )}

      {activeTab === 'learning' && (
        <LearningTab
          course={course}
          generating={generatingTarget === 'learning'}
          onGenerateActivities={onGenerateActivities}
          onRecordEvaluation={onRecordEvaluation}
        />
      )}

      {activeTab === 'pdf_notes' && (
        <PdfAnnotatorTab
          course={course}
          onUpdateAnnotations={(pdfAnnotations) =>
            onUpdateCourse({ ...course, pdfAnnotations, updatedAt: Date.now() })
          }
          onUpdateNotes={(notesMarkdown) =>
            onUpdateCourse({ ...course, notesMarkdown, updatedAt: Date.now() })
          }
        />
      )}
        </div>
      </div>
    </div>
  );
};
