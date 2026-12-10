import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  Keyboard,
  Layers,
  Loader2,
  Pencil,
  Plus,
  RotateCw,
  Shuffle,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import type { Course, FlashcardItem } from '../types';

interface FlashcardsTabProps {
  course: Course;
  generating: boolean;
  onGenerateFlashcards: (course: Course, count: number) => Promise<void>;
  onUpdateFlashcards: (course: Course, flashcards: FlashcardItem[]) => void;
}

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

function formatDueIn(nextDueAt: number, now: number): string {
  const diff = nextDueAt - now;
  if (diff <= 0) return 'À revoir maintenant';
  if (diff < HOUR_MS) return `Dans ${Math.max(1, Math.round(diff / 60000))} min`;
  if (diff < DAY_MS) return `Dans ${Math.round(diff / HOUR_MS)}h`;
  return `Dans ${Math.round(diff / DAY_MS)} jour(s)`;
}

function computeCardSM2(
  card: FlashcardItem,
  rating: 'hard' | 'medium' | 'easy'
): { nextDueAt: number; intervalDays: number; easeFactor: number; repetitions: number; label: string } {
  const prevEf = card.easeFactor ?? 2.5;
  const prevReps = card.repetitions ?? 0;
  const prevInterval = card.intervalDays ?? 0;

  if (rating === 'hard') {
    return {
      nextDueAt: Date.now() + 1 * HOUR_MS,
      intervalDays: 0,
      easeFactor: Math.max(1.3, prevEf - 0.2),
      repetitions: 0,
      label: '1h',
    };
  }

  const nextReps = prevReps + 1;
  let nextIntervalDays: number;
  if (rating === 'medium') {
    nextIntervalDays = nextReps === 1 ? 0.25 : nextReps === 2 ? 2 : Math.max(2, Math.round(prevInterval * 1.4));
  } else {
    nextIntervalDays = nextReps === 1 ? 3 : nextReps === 2 ? 6 : Math.max(4, Math.round(prevInterval * prevEf));
  }

  const nextEf = rating === 'easy' ? Math.min(3.0, prevEf + 0.15) : prevEf;
  const label =
    nextIntervalDays < 1
      ? `${Math.max(1, Math.round(nextIntervalDays * 24))}h`
      : `${nextIntervalDays}j`;

  return {
    nextDueAt: Date.now() + nextIntervalDays * DAY_MS,
    intervalDays: nextIntervalDays,
    easeFactor: nextEf,
    repetitions: nextReps,
    label,
  };
}

function normalizeAnswer(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export const FlashcardsTab: React.FC<FlashcardsTabProps> = ({
  course,
  generating,
  onGenerateFlashcards,
  onUpdateFlashcards,
}) => {
  const [cardCount, setCardCount] = useState(10);
  const [creating, setCreating] = useState(false);
  const [newFront, setNewFront] = useState('');
  const [newBack, setNewBack] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editFront, setEditFront] = useState('');
  const [editBack, setEditBack] = useState('');
  const [reviewAll, setReviewAll] = useState(false);
  const [shuffledOrder, setShuffledOrder] = useState<string[] | null>(null);
  const [index, setIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [typingMode, setTypingMode] = useState(false);
  const [typedInput, setTypedInput] = useState('');
  const [typedChecked, setTypedChecked] = useState<boolean | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [ankiNotice, setAnkiNotice] = useState<string | null>(null);

  // Initialiser depuis keyConcepts si course.flashcards n'existe pas encore
  const allCards: FlashcardItem[] = useMemo(() => {
    if (course.flashcards && course.flashcards.length > 0) {
      return course.flashcards;
    }
    const now = Date.now();
    const list: FlashcardItem[] = [];
    course.sheets.forEach((sheet, sIdx) => {
      sheet.keyConcepts.forEach((kc, kIdx) => {
        list.push({
          id: `fc_sheet_${sIdx}_${kIdx}`,
          front: kc.term,
          back: kc.definition,
          isCustom: false,
          nextDueAt: now,
        });
      });
    });
    return list;
  }, [course.flashcards, course.sheets]);

  const now = Date.now();
  const dueCards = useMemo(
    () => allCards.filter((c) => c.nextDueAt <= now),
    [allCards, now]
  );

  const visibleCards = useMemo(() => {
    const base = reviewAll ? allCards : dueCards;
    if (!shuffledOrder) return base;
    const orderMap = new Map(shuffledOrder.map((id, i) => [id, i]));
    return [...base].sort((a, b) => (orderMap.get(a.id) ?? 9999) - (orderMap.get(b.id) ?? 9999));
  }, [reviewAll, allCards, dueCards, shuffledOrder]);

  useEffect(() => {
    setIndex(0);
    setFlipped(false);
    setShuffledOrder(null);
    setEditingId(null);
  }, [course.id, reviewAll]);

  useEffect(() => {
    if (index >= visibleCards.length && visibleCards.length > 0) {
      setIndex(visibleCards.length - 1);
    }
  }, [visibleCards.length, index]);

  const rateCard = (cardId: string, rating: 'hard' | 'medium' | 'easy') => {
    const target = allCards.find((c) => c.id === cardId);
    if (!target) return;
    const sm2 = computeCardSM2(target, rating);
    const updated = allCards.map((c) =>
      c.id === cardId
        ? {
            ...c,
            lastRating: rating,
            nextDueAt: sm2.nextDueAt,
            intervalDays: sm2.intervalDays,
            easeFactor: sm2.easeFactor,
            repetitions: sm2.repetitions,
          }
        : c
    );
    onUpdateFlashcards(course, updated);
    setFlipped(false);
    setTypedInput('');
    setTypedChecked(null);
    if (reviewAll && index < visibleCards.length - 1) {
      setIndex((i) => i + 1);
    }
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (visibleCards.length === 0) return;
      const currentCard = visibleCards[index];

      if (e.code === 'Space') {
        e.preventDefault();
        setFlipped((f) => !f);
      } else if (e.key === 'ArrowRight' && index < visibleCards.length - 1) {
        setIndex((i) => i + 1);
        setFlipped(false);
      } else if (e.key === 'ArrowLeft' && index > 0) {
        setIndex((i) => i - 1);
        setFlipped(false);
      } else if (currentCard && e.key === '1') {
        rateCard(currentCard.id, 'hard');
      } else if (currentCard && e.key === '2') {
        rateCard(currentCard.id, 'medium');
      } else if (currentCard && e.key === '3') {
        rateCard(currentCard.id, 'easy');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [visibleCards, index]);

  const handleCreateCard = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newFront.trim() || !newBack.trim()) return;
    const created: FlashcardItem = {
      id: `fc_custom_${Date.now()}`,
      front: newFront.trim(),
      back: newBack.trim(),
      isCustom: true,
      nextDueAt: Date.now(),
    };
    onUpdateFlashcards(course, [...allCards, created]);
    setNewFront('');
    setNewBack('');
    setCreating(false);
  };

  const handleSaveEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingId || !editFront.trim() || !editBack.trim()) return;
    onUpdateFlashcards(
      course,
      allCards.map((c) =>
        c.id === editingId ? { ...c, front: editFront.trim(), back: editBack.trim() } : c
      )
    );
    setEditingId(null);
  };

  const handleDeleteCard = (id: string) => {
    onUpdateFlashcards(
      course,
      allCards.filter((c) => c.id !== id)
    );
  };

  const handleShuffle = () => {
    const ids = visibleCards.map((c) => c.id);
    for (let i = ids.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [ids[i], ids[j]] = [ids[j], ids[i]];
    }
    setShuffledOrder(ids);
    setIndex(0);
    setFlipped(false);
  };

  const handleExportAnki = () => {
    if (allCards.length === 0) return;
    const escapeField = (s: string) => s.replace(/\t/g, ' ').replace(/\r?\n/g, '<br>');
    const lines = [
      '#separator:tab',
      '#html:true',
      ...allCards.map((c) => `${escapeField(c.front)}\t${escapeField(c.back)}`),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const slug = course.title
      .toLowerCase()
      .replace(/[^a-z0-9]+/gi, '-')
      .replace(/^-|-$/g, '') || 'cours';
    a.href = url;
    a.download = `revisia-${slug}-anki.txt`;
    a.click();
    URL.revokeObjectURL(url);
    setAnkiNotice(`${allCards.length} carte(s) exportée(s) au format Anki (.txt)`);
    setTimeout(() => setAnkiNotice(null), 3500);
  };

  const handleImportAnki = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const text = await file.text();
    const rawLines = text.split(/\r?\n/);
    const nowTs = Date.now();
    const imported: FlashcardItem[] = [];

    const stripQuotes = (val: string) =>
      val.startsWith('"') && val.endsWith('"') ? val.slice(1, -1).replace(/""/g, '"') : val;
    const cleanHtml = (val: string) =>
      stripQuotes(val.trim()).replace(/<br\s*\/?>/gi, '\n');

    rawLines.forEach((line, i) => {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) return;
      let parts = trimmed.split('\t');
      if (parts.length < 2) parts = trimmed.split(';');
      if (parts.length < 2) parts = trimmed.split(',');
      if (parts.length < 2) return;
      const front = cleanHtml(parts[0]);
      const back = cleanHtml(parts.slice(1).join(' '));
      if (!front || !back) return;
      imported.push({
        id: `fc_anki_${nowTs}_${i}`,
        front,
        back,
        isCustom: true,
        nextDueAt: nowTs,
      });
    });

    if (imported.length > 0) {
      onUpdateFlashcards(course, [...allCards, ...imported]);
      setAnkiNotice(`${imported.length} carte(s) importée(s) depuis ${file.name}`);
    } else {
      setAnkiNotice('Aucune carte valide détectée (format attendu : Recto [Tab ou ;] Verso).');
    }
    setTimeout(() => setAnkiNotice(null), 4000);
  };

  const current = visibleCards[index];
  const progressPct = visibleCards.length > 0 ? Math.round(((index + 1) / visibleCards.length) * 100) : 0;

  return (
    <div className="space-y-5">
      {/* Barre de contrôle */}
      {ankiNotice && (
        <div className="px-3.5 py-2 rounded-lg bg-[#DCE7F9]/60 dark:bg-blue-950/60 border border-[#1E40AF]/20 text-xs text-[#1E40AF] dark:text-blue-300 font-medium">
          {ankiNotice}
        </div>
      )}
      <div className="p-4 rounded-xl bg-white dark:bg-zinc-900 border border-[#E6E4DD] dark:border-zinc-800 flex flex-wrap items-center justify-between gap-3">
        <div className="text-xs text-[#5C5952] dark:text-zinc-300 flex items-center gap-2 tabular-nums">
          <span className="font-semibold text-[#1C1B18] dark:text-zinc-100">
            {dueCards.length} à revoir
          </span>
          <span>•</span>
          <span>{allCards.length} au total</span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setTypingMode((t) => !t);
              setTypedInput('');
              setTypedChecked(null);
              setFlipped(false);
            }}
            title="Basculer entre retournement classique et saisie active"
            className={`px-2.5 py-1.5 rounded-lg border text-xs font-medium flex items-center gap-1 transition-colors ${
              typingMode
                ? 'bg-[#1E40AF] border-[#1E40AF] text-white'
                : 'border-[#E6E4DD] dark:border-zinc-700 bg-white dark:bg-zinc-800 hover:bg-[#F1EFE9] dark:hover:bg-zinc-700'
            }`}
          >
            <Keyboard className="w-3.5 h-3.5" />
            {typingMode ? 'Mode Saisie' : 'Saisie'}
          </button>

          <button
            onClick={() => setCreating((v) => !v)}
            className="px-3 py-1.5 rounded-lg border border-[#E6E4DD] dark:border-zinc-700 bg-[#FAF9F6] dark:bg-zinc-800 hover:bg-[#F1EFE9] dark:hover:bg-zinc-700 text-xs font-medium flex items-center gap-1"
          >
            <Plus className="w-3.5 h-3.5" />
            Nouvelle carte
          </button>

          <input
            ref={fileInputRef}
            type="file"
            accept=".txt,.csv,.tsv"
            onChange={handleImportAnki}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            title="Importer des flashcards Anki / CSV"
            className="px-2.5 py-1.5 rounded-lg border border-[#E6E4DD] dark:border-zinc-700 bg-white dark:bg-zinc-800 hover:bg-[#F1EFE9] dark:hover:bg-zinc-700 text-xs font-medium flex items-center gap-1"
          >
            <Upload className="w-3.5 h-3.5" />
            Import Anki
          </button>
          <button
            type="button"
            disabled={allCards.length === 0}
            onClick={handleExportAnki}
            title="Exporter vers Anki (.txt séparé par tabulations)"
            className="px-2.5 py-1.5 rounded-lg border border-[#E6E4DD] dark:border-zinc-700 bg-white dark:bg-zinc-800 hover:bg-[#F1EFE9] dark:hover:bg-zinc-700 disabled:opacity-40 text-xs font-medium flex items-center gap-1"
          >
            <Download className="w-3.5 h-3.5" />
            Export Anki
          </button>

          <select
            value={cardCount}
            onChange={(e) => setCardCount(Number(e.target.value))}
            className="px-2.5 py-1.5 rounded-lg border border-[#E6E4DD] dark:border-zinc-700 bg-white dark:bg-zinc-800 text-xs"
          >
            <option value={5}>5 cartes</option>
            <option value={10}>10 cartes</option>
            <option value={15}>15 cartes</option>
            <option value={20}>20 cartes</option>
            <option value={30}>30 cartes</option>
          </select>

          <button
            disabled={generating}
            onClick={() => onGenerateFlashcards(course, cardCount)}
            className="px-3.5 py-1.5 rounded-lg bg-[#1C1B18] dark:bg-zinc-100 hover:bg-[#32302B] dark:hover:bg-white disabled:opacity-50 text-white dark:text-zinc-900 text-xs font-medium flex items-center gap-1.5"
          >
            {generating ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Sparkles className="w-3.5 h-3.5" />
            )}
            Générer par IA
          </button>
        </div>
      </div>

      {/* Formulaire création manuelle */}
      {creating && (
        <form
          onSubmit={handleCreateCard}
          className="p-4 rounded-xl bg-white dark:bg-zinc-900 border border-[#1E40AF]/40 dark:border-blue-500/40 space-y-3"
        >
          <div className="text-xs font-semibold">Nouvelle flashcard</div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              type="text"
              value={newFront}
              onChange={(e) => setNewFront(e.target.value)}
              placeholder="Recto (question / terme)..."
              className="px-3 py-2 rounded-lg border border-[#E6E4DD] dark:border-zinc-700 bg-[#FAF9F6] dark:bg-zinc-800 text-xs"
            />
            <input
              type="text"
              value={newBack}
              onChange={(e) => setNewBack(e.target.value)}
              placeholder="Verso (réponse / définition)..."
              className="px-3 py-2 rounded-lg border border-[#E6E4DD] dark:border-zinc-700 bg-[#FAF9F6] dark:bg-zinc-800 text-xs"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setCreating(false)}
              className="px-3 py-1.5 rounded-lg border border-[#E6E4DD] dark:border-zinc-700 text-xs"
            >
              Annuler
            </button>
            <button
              type="submit"
              className="px-3.5 py-1.5 rounded-lg bg-[#1C1B18] dark:bg-zinc-100 text-white dark:text-zinc-900 text-xs font-semibold"
            >
              Ajouter
            </button>
          </div>
        </form>
      )}

      {allCards.length === 0 ? (
        <div className="p-10 rounded-xl bg-white dark:bg-zinc-900 border border-dashed border-[#D8D5CD] dark:border-zinc-700 text-center space-y-2">
          <Layers className="w-7 h-7 text-[#78756E] mx-auto" />
          <div className="text-sm font-medium">Aucune flashcard pour l&apos;instant</div>
          <div className="text-xs text-[#78756E] dark:text-zinc-400">
            Choisis un nombre de cartes et clique sur « Générer par IA », ou crée les tiennes manuellement.
          </div>
        </div>
      ) : visibleCards.length === 0 ? (
        <div className="p-8 rounded-xl bg-white dark:bg-zinc-900 border border-[#E6E4DD] dark:border-zinc-800 text-center space-y-3">
          <div className="text-sm font-semibold text-emerald-700 dark:text-emerald-400">
            Toutes les flashcards dues ont été révisées
          </div>
          <div className="text-xs text-[#78756E] dark:text-zinc-400">
            Difficile : +1h • Moyen : +5h • Facile : +3 jours
          </div>
          <button
            onClick={() => setReviewAll(true)}
            className="px-4 py-2 rounded-lg bg-[#FAF9F6] dark:bg-zinc-800 border border-[#D8D5CD] dark:border-zinc-700 text-xs font-semibold text-[#1C1B18] dark:text-zinc-200 hover:bg-[#F1EFE9]"
          >
            Revoir toutes les cartes ({allCards.length})
          </button>
        </div>
      ) : (
        <>
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs text-[#78756E] dark:text-zinc-400">
              <span className="tabular-nums">
                Carte {index + 1} / {visibleCards.length} •{' '}
                <span className="inline-flex items-center gap-1">
                  <Clock className="w-3 h-3" />
                  {formatDueIn(current.nextDueAt, now)}
                </span>
              </span>
              <div className="flex items-center gap-3">
                <button
                  onClick={handleShuffle}
                  title="Mélanger l'ordre des cartes"
                  className="hover:text-[#1C1B18] dark:hover:text-zinc-200 flex items-center gap-1 font-medium"
                >
                  <Shuffle className="w-3.5 h-3.5" />
                  Mélanger
                </button>
                <button
                  onClick={() => setReviewAll((r) => !r)}
                  className="text-[#1E40AF] dark:text-blue-400 hover:underline font-medium"
                >
                  {reviewAll ? `Uniquement dues (${dueCards.length})` : `Voir toutes (${allCards.length})`}
                </button>
                <button
                  onClick={() => {
                    setEditingId(current.id);
                    setEditFront(current.front);
                    setEditBack(current.back);
                  }}
                  title="Modifier cette carte"
                  className="hover:text-[#1C1B18] dark:hover:text-zinc-200"
                >
                  <Pencil className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={() => handleDeleteCard(current.id)}
                  title="Supprimer cette carte"
                  className="text-rose-600 hover:text-rose-700"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Barre de progression fine */}
            <div className="w-full h-1 rounded-full bg-[#EAE7DF] dark:bg-zinc-800 overflow-hidden">
              <div
                className="h-full bg-[#1E40AF] dark:bg-blue-500 transition-all duration-300"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>

          {editingId === current.id ? (
            <form
              onSubmit={handleSaveEdit}
              className="p-6 rounded-2xl bg-white dark:bg-zinc-900 border border-[#1E40AF]/50 space-y-3"
            >
              <div className="text-xs font-semibold">Modifier la flashcard</div>
              <textarea
                rows={2}
                value={editFront}
                onChange={(e) => setEditFront(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-[#E6E4DD] dark:border-zinc-700 bg-[#FAF9F6] dark:bg-zinc-800 text-sm"
              />
              <textarea
                rows={3}
                value={editBack}
                onChange={(e) => setEditBack(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-[#E6E4DD] dark:border-zinc-700 bg-[#FAF9F6] dark:bg-zinc-800 text-sm"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditingId(null)}
                  className="px-3 py-1.5 rounded-lg border border-[#E6E4DD] dark:border-zinc-700 text-xs"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  className="px-3.5 py-1.5 rounded-lg bg-[#1C1B18] dark:bg-zinc-100 text-white dark:text-zinc-900 text-xs font-semibold flex items-center gap-1"
                >
                  <Check className="w-3.5 h-3.5" />
                  Enregistrer
                </button>
              </div>
            </form>
          ) : typingMode ? (
            <div className="p-6 rounded-2xl bg-white dark:bg-zinc-900 border border-[#E6E4DD] dark:border-zinc-700 space-y-4">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-wider px-2.5 py-0.5 rounded bg-[#F1EFE9] dark:bg-zinc-800 text-[#5C5952] dark:text-zinc-300">
                  Rappel actif — Saisie
                </span>
              </div>
              <div className="font-editorial text-2xl font-medium text-[#1C1B18] dark:text-zinc-100">
                {current.front}
              </div>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const userNorm = normalizeAnswer(typedInput);
                  const expectedNorm = normalizeAnswer(current.back);
                  const ok =
                    userNorm.length >= 2 &&
                    (expectedNorm === userNorm ||
                      expectedNorm.includes(userNorm) ||
                      userNorm.includes(expectedNorm));
                  setTypedChecked(ok);
                }}
                className="flex flex-col sm:flex-row gap-2"
              >
                <input
                  type="text"
                  value={typedInput}
                  onChange={(e) => setTypedInput(e.target.value)}
                  placeholder="Tape ta réponse puis appuie sur Entrée..."
                  className="flex-1 px-3.5 py-2.5 rounded-lg border border-[#E6E4DD] dark:border-zinc-700 bg-[#FAF9F6] dark:bg-zinc-800 text-sm focus:outline-none focus:border-[#1E40AF]"
                />
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-[#1C1B18] dark:bg-zinc-100 text-white dark:text-zinc-900 text-xs font-semibold shrink-0"
                >
                  Vérifier
                </button>
              </form>
              {typedChecked !== null && (
                <div
                  className={`p-3.5 rounded-xl border text-xs space-y-1 ${
                    typedChecked
                      ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-300 text-emerald-900 dark:text-emerald-200'
                      : 'bg-amber-50 dark:bg-amber-950/40 border-amber-300 text-amber-900 dark:text-amber-200'
                  }`}
                >
                  <div className="font-semibold">
                    {typedChecked ? 'Bonne réponse !' : 'À revoir :'}
                  </div>
                  <div className="text-sm leading-relaxed">{current.back}</div>
                </div>
              )}
            </div>
          ) : (
            <div className="perspective-1000">
              <button
                type="button"
                onClick={() => setFlipped((f) => !f)}
                className={`relative w-full min-h-64 transition-transform duration-300 preserve-3d cursor-pointer text-center ${
                  flipped ? 'rotate-y-180' : ''
                }`}
              >
                {/* Recto */}
                <div className="absolute inset-0 backface-hidden p-8 rounded-2xl bg-white dark:bg-zinc-900 border border-[#E6E4DD] dark:border-zinc-700 shadow-xs flex flex-col items-center justify-center gap-4">
                  <span className="text-[11px] font-semibold uppercase tracking-wider px-2.5 py-0.5 rounded bg-[#F1EFE9] dark:bg-zinc-800 text-[#5C5952] dark:text-zinc-300 flex items-center gap-1.5">
                    <RotateCw className="w-3 h-3" />
                    Recto — Question
                  </span>
                  <div className="font-editorial text-2xl font-medium text-[#1C1B18] dark:text-zinc-100 max-w-xl">
                    {current.front}
                  </div>
                  <span className="text-[11px] text-[#9A968E] dark:text-zinc-500">
                    Cliquer ou appuyer sur Espace
                  </span>
                </div>

                {/* Verso */}
                <div className="absolute inset-0 backface-hidden rotate-y-180 p-8 rounded-2xl bg-[#FAF9F6] dark:bg-zinc-900 border-2 border-[#1E40AF]/30 dark:border-blue-500/40 shadow-xs flex flex-col items-center justify-center gap-4">
                  <span className="text-[11px] font-semibold uppercase tracking-wider px-2.5 py-0.5 rounded bg-[#DCE7F9] dark:bg-blue-950 text-[#1E40AF] dark:text-blue-300 flex items-center gap-1.5">
                    <RotateCw className="w-3 h-3" />
                    Verso — Réponse
                  </span>
                  <div className="text-base text-[#1C1B18] dark:text-zinc-200 max-w-xl leading-relaxed">
                    {current.back}
                  </div>
                  <span className="text-[11px] text-[#9A968E] dark:text-zinc-500">
                    Noter avec les touches 1, 2 ou 3
                  </span>
                </div>
              </button>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <button
                disabled={index === 0}
                onClick={() => {
                  setIndex((i) => i - 1);
                  setFlipped(false);
                }}
                className="px-3 py-1.5 rounded-lg border border-[#E6E4DD] dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs font-medium disabled:opacity-40 flex items-center gap-1"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                Précédente
              </button>
              <button
                disabled={index >= visibleCards.length - 1}
                onClick={() => {
                  setIndex((i) => i + 1);
                  setFlipped(false);
                }}
                className="px-3 py-1.5 rounded-lg border border-[#E6E4DD] dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs font-medium disabled:opacity-40 flex items-center gap-1"
              >
                Suivante
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={() => rateCard(current.id, 'hard')}
                className="px-3 py-1.5 rounded-lg bg-rose-50 dark:bg-rose-950/60 border border-rose-200/70 dark:border-rose-900 text-rose-700 dark:text-rose-300 hover:bg-rose-100 text-xs font-semibold flex items-center gap-1.5 tabular-nums"
              >
                <kbd className="text-[10px] opacity-60 font-mono">1</kbd>
                Difficile ({computeCardSM2(current, 'hard').label})
              </button>
              <button
                onClick={() => rateCard(current.id, 'medium')}
                className="px-3 py-1.5 rounded-lg bg-amber-50 dark:bg-amber-950/60 border border-amber-200/70 dark:border-amber-900 text-amber-800 dark:text-amber-300 hover:bg-amber-100 text-xs font-semibold flex items-center gap-1.5 tabular-nums"
              >
                <kbd className="text-[10px] opacity-60 font-mono">2</kbd>
                Moyen ({computeCardSM2(current, 'medium').label})
              </button>
              <button
                onClick={() => rateCard(current.id, 'easy')}
                className="px-3 py-1.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200/70 dark:border-emerald-900 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 text-xs font-semibold flex items-center gap-1.5 tabular-nums"
              >
                <kbd className="text-[10px] opacity-60 font-mono">3</kbd>
                Facile ({computeCardSM2(current, 'easy').label})
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
};
