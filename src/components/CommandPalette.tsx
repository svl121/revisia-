import React, { useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  CalendarDays,
  FilePlus2,
  LayoutDashboard,
  Moon,
  Search,
  Settings,
  Sun,
} from 'lucide-react';
import type { Course, Subject } from '../types';

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  courses: Course[];
  subjects: Subject[];
  darkMode: boolean;
  onSelectCourse: (courseId: string) => void;
  onGoDashboard: () => void;
  onGoPlanner: () => void;
  onOpenImport: () => void;
  onOpenSettings: () => void;
  onToggleDarkMode: () => void;
}

export const CommandPalette: React.FC<CommandPaletteProps> = ({
  open,
  onClose,
  courses,
  subjects,
  darkMode,
  onSelectCourse,
  onGoDashboard,
  onGoPlanner,
  onOpenImport,
  onOpenSettings,
  onToggleDarkMode,
}) => {
  const [query, setQuery] = useState('');

  useEffect(() => {
    if (open) setQuery('');
  }, [open]);

  const filteredCourses = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return courses.slice(0, 8).map((c) => ({ course: c, snippet: '' }));

    const results: Array<{ course: Course; snippet: string }> = [];
    for (const c of courses) {
      const subName = subjects.find((s) => s.id === c.subjectId)?.name ?? '';
      if (c.title.toLowerCase().includes(q) || subName.toLowerCase().includes(q)) {
        results.push({ course: c, snippet: '' });
        continue;
      }

      let foundSnippet = '';
      for (const s of c.sheets) {
        if (s.title.toLowerCase().includes(q) || s.summary.toLowerCase().includes(q)) {
          foundSnippet = `Fiche : ${s.title}`;
          break;
        }
        const kc = s.keyConcepts.find(
          (k) => k.term.toLowerCase().includes(q) || k.definition.toLowerCase().includes(q)
        );
        if (kc) {
          foundSnippet = `Concept : ${kc.term}`;
          break;
        }
        const pit = s.pitfalls.find((p) => p.toLowerCase().includes(q));
        if (pit) {
          foundSnippet = `Piège : ${pit.slice(0, 70)}${pit.length > 70 ? '…' : ''}`;
          break;
        }
      }

      if (!foundSnippet && c.flashcards) {
        const fc = c.flashcards.find(
          (f) => f.front.toLowerCase().includes(q) || f.back.toLowerCase().includes(q)
        );
        if (fc) foundSnippet = `Flashcard : ${fc.front.slice(0, 65)}`;
      }

      if (!foundSnippet && c.notesMarkdown.toLowerCase().includes(q)) {
        foundSnippet = 'Trouvé dans vos notes personnelles';
      }

      if (foundSnippet) {
        results.push({ course: c, snippet: foundSnippet });
      }
      if (results.length >= 10) break;
    }
    return results;
  }, [query, courses, subjects]);

  if (!open) return null;

  const getSubjectName = (id: string) => subjects.find((s) => s.id === id)?.name ?? 'Cours';

  const runAndClose = (fn: () => void) => {
    fn();
    onClose();
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 bg-black/45 backdrop-blur-xs flex items-start justify-center pt-[14vh] p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xl rounded-2xl bg-white dark:bg-zinc-900 border border-[#E6E4DD] dark:border-zinc-700 shadow-2xl overflow-hidden"
      >
        <div className="px-4 py-3 border-b border-[#E6E4DD] dark:border-zinc-800 flex items-center gap-2.5">
          <Search className="w-4 h-4 text-[#787774]" />
          <input
            autoFocus
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') onClose();
              if (e.key === 'Enter' && filteredCourses.length > 0) {
                runAndClose(() => onSelectCourse(filteredCourses[0].course.id));
              }
            }}
            placeholder="Rechercher un cours, concept, piège, flashcard..."
            className="flex-1 bg-transparent text-sm text-[#1f1f1f] dark:text-zinc-100 focus:outline-none"
          />
          <kbd className="px-1.5 py-0.5 text-[10px] rounded bg-[#f1f1ef] dark:bg-zinc-800 text-[#787774]">
            ESC
          </kbd>
        </div>

        <div className="max-h-96 overflow-y-auto p-2 space-y-3">
          {/* Actions rapides */}
          <div className="space-y-0.5">
            <div className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-[#787774]">
              Actions rapides
            </div>
            <button
              onClick={() => runAndClose(onOpenImport)}
              className="w-full px-3 py-2 rounded-lg hover:bg-[#DCE7F9]/50 dark:hover:bg-zinc-800 flex items-center gap-2.5 text-sm text-[#1f1f1f] dark:text-zinc-200 text-left"
            >
              <FilePlus2 className="w-4 h-4 text-[#1E40AF]" />
              Importer un nouveau cours PDF
            </button>
            <button
              onClick={() => runAndClose(onGoDashboard)}
              className="w-full px-3 py-2 rounded-lg hover:bg-[#f5f5f3] dark:hover:bg-zinc-800 flex items-center gap-2.5 text-sm text-[#1f1f1f] dark:text-zinc-200 text-left"
            >
              <LayoutDashboard className="w-4 h-4 text-[#1E40AF]" />
              Aller au Tableau de bord (Aujourd&apos;hui)
            </button>
            <button
              onClick={() => runAndClose(onGoPlanner)}
              className="w-full px-3 py-2 rounded-lg hover:bg-[#f5f5f3] dark:hover:bg-zinc-800 flex items-center gap-2.5 text-sm text-[#1f1f1f] dark:text-zinc-200 text-left"
            >
              <CalendarDays className="w-4 h-4 text-emerald-600" />
              Ouvrir le Planning Automatique
            </button>
            <button
              onClick={() => runAndClose(onToggleDarkMode)}
              className="w-full px-3 py-2 rounded-lg hover:bg-[#f5f5f3] dark:hover:bg-zinc-800 flex items-center gap-2.5 text-sm text-[#1f1f1f] dark:text-zinc-200 text-left"
            >
              {darkMode ? <Sun className="w-4 h-4 text-amber-500" /> : <Moon className="w-4 h-4 text-[#1E40AF]" />}
              {darkMode ? 'Passer en thème clair' : 'Passer en thème sombre'}
            </button>
            <button
              onClick={() => runAndClose(onOpenSettings)}
              className="w-full px-3 py-2 rounded-lg hover:bg-[#f5f5f3] dark:hover:bg-zinc-800 flex items-center gap-2.5 text-sm text-[#1f1f1f] dark:text-zinc-200 text-left"
            >
              <Settings className="w-4 h-4 text-[#787774]" />
              Paramètres &amp; Clés API
            </button>
          </div>

          {/* Cours */}
          {filteredCourses.length > 0 && (
            <div className="space-y-0.5">
              <div className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-[#787774]">
                Cours ({filteredCourses.length})
              </div>
              {filteredCourses.map(({ course: c, snippet }) => (
                <button
                  key={c.id}
                  onClick={() => runAndClose(() => onSelectCourse(c.id))}
                  className="w-full px-3 py-2 rounded-lg hover:bg-[#f5f5f3] dark:hover:bg-zinc-800 flex items-center justify-between gap-2 text-left"
                >
                  <span className="flex items-center gap-2.5 text-sm text-[#1f1f1f] dark:text-zinc-100 min-w-0">
                    <BookOpen className="w-4 h-4 text-[#787774] shrink-0" />
                    <span className="min-w-0">
                      <span className="block truncate font-medium">{c.title}</span>
                      {snippet && (
                        <span className="block text-[11px] text-[#1E40AF] dark:text-blue-400 truncate">
                          {snippet}
                        </span>
                      )}
                    </span>
                  </span>
                  <span className="text-[11px] px-2 py-0.5 rounded bg-[#f1f1ef] dark:bg-zinc-800 text-[#787774] shrink-0">
                    {getSubjectName(c.subjectId)}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
