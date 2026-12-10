import React, { useMemo, useState } from 'react';
import { AlertTriangle, FileUp, Loader2, Sparkles, X } from 'lucide-react';
import type { Course, Semester, Subject } from '../types';
import { extractTextFromBase64Pdf, extractTextFromFile } from '../lib/pdfExtractor';
import { analyzePdfForImport, matchSubjectLocally } from '../lib/gemini';

interface ImportModalProps {
  semesters: Semester[];
  subjects: Subject[];
  courses: Course[];
  defaultSubjectId?: string;
  initialFile?: File | null;
  geminiApiKey: string;
  geminiModel: string;
  onImportComplete: (payload: {
    semesterId: string;
    subjectId: string;
    newSubjectName?: string;
    title: string;
    fileName?: string;
    rawText: string;
    pdfBytes?: Uint8Array;
    estimatedMinutes?: number;
    estimatedDifficulty?: 'easy' | 'medium' | 'hard';
    difficultyReason?: string;
    autoGenerate: boolean;
  }) => Promise<void>;
  onClose: () => void;
}

export const ImportModal: React.FC<ImportModalProps> = ({
  semesters,
  subjects,
  courses,
  defaultSubjectId,
  initialFile,
  geminiApiKey,
  geminiModel,
  onImportComplete,
  onClose,
}) => {
  const [semesterId, setSemesterId] = useState(semesters[0]?.id || '');
  const [subjectId, setSubjectId] = useState(defaultSubjectId || subjects[0]?.id || '__new__');
  const [newSubjectName, setNewSubjectName] = useState('');
  const [title, setTitle] = useState('');
  const [fileName, setFileName] = useState<string | undefined>();
  const [rawText, setRawText] = useState('');
  const [pdfBytes, setPdfBytes] = useState<Uint8Array | undefined>();
  const [estimatedMinutes, setEstimatedMinutes] = useState<number | undefined>();
  const [estimatedDifficulty, setEstimatedDifficulty] = useState<'easy' | 'medium' | 'hard' | undefined>();
  const [difficultyReason, setDifficultyReason] = useState<string | undefined>();

  const [autoGenerate, setAutoGenerate] = useState(Boolean(geminiApiKey));
  const [extracting, setExtracting] = useState(false);
  const [analyzingAi, setAnalyzingAi] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  React.useEffect(() => {
    if (!initialFile) return;
    setError('');
    setExtracting(true);
    extractTextFromFile(initialFile)
      .then(async (extracted) => {
        setFileName(initialFile.name);
        setPdfBytes(extracted.bytes);
        setTitle((prev) => prev || initialFile.name.replace(/\.pdf$/i, ''));
        setRawText(extracted.text);
        setExtracting(false);
        await runAiClassification(initialFile.name, extracted.text);
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : 'Impossible de lire le PDF.');
        setExtracting(false);
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialFile]);

  // Détection de doublon dans la matière choisie
  const duplicateCourse = useMemo(() => {
    if (subjectId === '__new__') return null;
    const normTitle = title.trim().toLowerCase();
    const normFile = fileName?.trim().toLowerCase();
    return (
      courses.find(
        (c) =>
          c.subjectId === subjectId &&
          ((normFile && c.sourceFileName?.toLowerCase() === normFile) ||
            (normTitle && c.title.toLowerCase() === normTitle))
      ) ?? null
    );
  }, [courses, subjectId, title, fileName]);

  const runAiClassification = async (name: string, text: string) => {
    if (!geminiApiKey || !text.trim()) return;
    setAnalyzingAi(true);
    try {
      const res = await analyzePdfForImport(geminiApiKey, geminiModel, name, text, subjects);
      setTitle(res.suggestedTitle);
      if (res.matchedSubjectId) {
        setSubjectId(res.matchedSubjectId);
      } else {
        setSubjectId('__new__');
        setNewSubjectName(res.suggestedSubjectName);
      }
      setEstimatedDifficulty(res.estimatedDifficulty);
      setEstimatedMinutes(res.estimatedMinutes);
      setDifficultyReason(res.difficultyReason);
    } catch {
      const localId = matchSubjectLocally(name, text, subjects);
      if (localId) setSubjectId(localId);
    } finally {
      setAnalyzingAi(false);
    }
  };

  const handleElectronPick = async () => {
    if (!window.electronAPI) return;
    setError('');
    setExtracting(true);
    try {
      const files = await window.electronAPI.openPdfDialog();
      if (files.length === 0) return;
      const first = files[0];
      const extracted = await extractTextFromBase64Pdf(first.data);
      setFileName(first.name);
      setPdfBytes(extracted.bytes);
      if (!title) setTitle(first.name.replace(/\.pdf$/i, ''));
      setRawText(extracted.text);
      setExtracting(false);
      await runAiClassification(first.name, extracted.text);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible de lire le PDF.');
      setExtracting(false);
    }
  };

  const handleFileInput = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    setExtracting(true);
    try {
      const extracted = await extractTextFromFile(file);
      setFileName(file.name);
      setPdfBytes(extracted.bytes);
      if (!title) setTitle(file.name.replace(/\.pdf$/i, ''));
      setRawText(extracted.text);
      setExtracting(false);
      await runAiClassification(file.name, extracted.text);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible de lire le PDF.');
      setExtracting(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !rawText.trim()) {
      setError('Ajoute un titre et importe un PDF (ou colle le texte du cours).');
      return;
    }
    if (subjectId === '__new__' && !newSubjectName.trim()) {
      setError('Indique le nom de la nouvelle matière.');
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      await onImportComplete({
        semesterId,
        subjectId,
        newSubjectName: subjectId === '__new__' ? newSubjectName.trim() : undefined,
        title: title.trim(),
        fileName,
        rawText: rawText.trim(),
        pdfBytes,
        estimatedMinutes,
        estimatedDifficulty,
        difficultyReason,
        autoGenerate,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erreur lors de l'import.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/45 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white dark:bg-zinc-900 rounded-2xl border border-[#E6E4DD] dark:border-zinc-700 w-full max-w-xl max-h-[92vh] overflow-y-auto shadow-xl">
        <div className="px-6 py-4 border-b border-[#E6E4DD] dark:border-zinc-800 flex items-center justify-between">
          <h2 className="text-base font-bold text-[#1f1f1f] dark:text-zinc-100">
            Importer un chapitre (PDF ou texte)
          </h2>
          <button onClick={onClose} className="p-1 rounded hover:bg-[#f1f1ef] dark:hover:bg-zinc-800">
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {/* Zone import PDF */}
          <div className="p-5 rounded-xl border border-dashed border-[#1E40AF]/40 dark:border-indigo-700 bg-[#DCE7F9]/50/40 dark:bg-indigo-950/20 text-center space-y-2">
            {extracting ? (
              <div className="flex items-center justify-center gap-2 text-sm text-[#1E40AF] dark:text-blue-300">
                <Loader2 className="w-4 h-4 animate-spin" />
                Extraction du PDF...
              </div>
            ) : analyzingAi ? (
              <div className="flex items-center justify-center gap-2 text-sm text-[#1E40AF] dark:text-blue-300">
                <Loader2 className="w-4 h-4 animate-spin" />
                L&apos;IA analyse le cours (matière, difficulté, durée idéale)...
              </div>
            ) : (
              <>
                <FileUp className="w-6 h-6 text-[#1E40AF] mx-auto" />
                <div className="text-xs text-[#37352f] dark:text-zinc-300">
                  {fileName ? (
                    <span className="font-semibold text-[#1E40AF] dark:text-blue-300">
                      PDF chargé : {fileName}
                    </span>
                  ) : (
                    'Sélectionne un PDF — l’IA détectera automatiquement la matière et la durée de révision'
                  )}
                </div>
                <div className="flex items-center justify-center gap-2 pt-1">
                  {window.electronAPI ? (
                    <button
                      type="button"
                      onClick={handleElectronPick}
                      className="px-3 py-1.5 rounded-lg bg-white dark:bg-zinc-800 border border-indigo-200 dark:border-indigo-700 text-xs font-medium text-[#1E40AF] dark:text-blue-300"
                    >
                      Choisir un PDF
                    </button>
                  ) : (
                    <label className="px-3 py-1.5 rounded-lg bg-white dark:bg-zinc-800 border border-indigo-200 text-xs font-medium text-indigo-700 cursor-pointer">
                      Choisir un PDF
                      <input type="file" accept=".pdf" onChange={handleFileInput} className="hidden" />
                    </label>
                  )}
                </div>
              </>
            )}
          </div>

          {/* Alerte doublon */}
          {duplicateCourse && (
            <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 flex items-start gap-2.5 text-xs text-amber-900 dark:text-amber-200">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <div>
                <strong>Doublon détecté :</strong> un chapitre similaire (« {duplicateCourse.title} ») existe
                déjà dans cette matière. Vérifie avant d&apos;importer à nouveau.
              </div>
            </div>
          )}

          {/* Estimation IA */}
          {estimatedMinutes && (
            <div className="p-3 rounded-xl bg-[#DCE7F9]/40 dark:bg-blue-950/30 border border-indigo-200 dark:border-indigo-800 text-xs space-y-1">
              <div className="font-semibold text-indigo-900 dark:text-indigo-200 flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5" />
                Estimation IA :{' '}
                {estimatedDifficulty === 'hard'
                  ? 'Difficile'
                  : estimatedDifficulty === 'easy'
                    ? 'Facile'
                    : 'Moyen'}{' '}
                — {Math.round((estimatedMinutes / 60) * 10) / 10}h recommandées dans le planning
              </div>
              {difficultyReason && (
                <div className="text-[#5c5b57] dark:text-zinc-300">{difficultyReason}</div>
              )}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-xs font-medium text-[#5c5b57] dark:text-zinc-300">
                Année / Semestre
              </label>
              <select
                value={semesterId}
                onChange={(e) => setSemesterId(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-[#E6E4DD] dark:border-zinc-700 bg-white dark:bg-zinc-800 text-xs"
              >
                {semesters.map((sem) => (
                  <option key={sem.id} value={sem.id}>
                    {sem.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium text-[#5c5b57] dark:text-zinc-300">Matière</label>
              <select
                value={subjectId}
                onChange={(e) => setSubjectId(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-[#E6E4DD] dark:border-zinc-700 bg-white dark:bg-zinc-800 text-xs"
              >
                {subjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
                <option value="__new__">+ Créer une nouvelle matière</option>
              </select>
            </div>
          </div>

          {subjectId === '__new__' && (
            <div className="space-y-1">
              <label className="text-xs font-medium text-[#5c5b57] dark:text-zinc-300">
                Nom de la nouvelle matière
              </label>
              <input
                type="text"
                value={newSubjectName}
                onChange={(e) => setNewSubjectName(e.target.value)}
                placeholder="Ex: Anatomie, Droit civil..."
                className="w-full px-3 py-2 rounded-lg border border-[#E6E4DD] dark:border-zinc-700 bg-white dark:bg-zinc-800 text-sm"
              />
            </div>
          )}

          <div className="space-y-1">
            <label className="text-xs font-medium text-[#5c5b57] dark:text-zinc-300">
              Titre du chapitre
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Ex: Chapitre 3 — Les obligations"
              className="w-full px-3 py-2 rounded-lg border border-[#E6E4DD] dark:border-zinc-700 bg-white dark:bg-zinc-800 text-sm"
            />
          </div>

          <div className="space-y-1">
            <label className="text-xs font-medium text-[#5c5b57] dark:text-zinc-300">
              Texte extrait (modifiable)
            </label>
            <textarea
              rows={4}
              value={rawText}
              onChange={(e) => setRawText(e.target.value)}
              placeholder="Le texte du PDF apparaîtra ici automatiquement..."
              className="w-full p-3 rounded-lg border border-[#E6E4DD] dark:border-zinc-700 bg-white dark:bg-zinc-800 text-xs font-mono"
            />
          </div>

          <label className="flex items-center gap-2 text-xs text-[#37352f] dark:text-zinc-300 cursor-pointer">
            <input
              type="checkbox"
              checked={autoGenerate}
              disabled={!geminiApiKey}
              onChange={(e) => setAutoGenerate(e.target.checked)}
              className="rounded"
            />
            <Sparkles className="w-3.5 h-3.5 text-[#1E40AF]" />
            Générer fiches + QCM et caler dans le planning selon la difficulté
          </label>

          {error && <div className="text-xs text-rose-600">{error}</div>}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg border border-[#E6E4DD] dark:border-zinc-700 text-sm font-medium"
            >
              Annuler
            </button>
            <button
              type="submit"
              disabled={submitting || extracting || analyzingAi}
              className="px-4 py-2 rounded-lg bg-[#1C1B18] dark:bg-zinc-100 hover:bg-[#32302B] dark:hover:bg-white disabled:opacity-50 text-white text-sm font-medium flex items-center gap-1.5"
            >
              {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
              {submitting ? 'Import & génération...' : 'Importer le chapitre'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
