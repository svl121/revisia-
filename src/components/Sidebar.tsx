import React, { useMemo, useState } from 'react';
import {
  BookOpen,
  CalendarDays,
  ChevronDown,
  ChevronRight,
  FilePlus2,
  FolderPlus,
  GraduationCap,
  Layers,
  LayoutDashboard,
  Moon,
  Search,
  Settings,
  Sparkles,
  Sun,
  Trash2,
} from 'lucide-react';
import type { Course, Semester, Subject } from '../types';
import { computeSubjectProgress } from '../lib/scheduler';

export type ActiveRoute =
  | { type: 'dashboard' }
  | { type: 'planner' }
  | { type: 'course'; courseId: string };

interface SidebarProps {
  semesters: Semester[];
  subjects: Subject[];
  courses: Course[];
  route: ActiveRoute;
  darkMode: boolean;
  onSelectRoute: (route: ActiveRoute) => void;
  onCreateSemester: (name: string) => void;
  onCreateSubject: (name: string, semesterId: string) => void;
  onDeleteSubject: (subjectId: string) => void;
  onOpenSubjectExam: (subjectId: string) => void;
  onOpenImportModal: (subjectId?: string) => void;
  onOpenSettings: () => void;
  onOpenCommandPalette: () => void;
  onToggleDarkMode: () => void;
  onToggleAiPanel: () => void;
  aiPanelOpen: boolean;
  dueTodayCount: number;
  cloudStatus: 'local' | 'connected' | 'syncing';
}

export const Sidebar: React.FC<SidebarProps> = ({
  semesters,
  subjects,
  courses,
  route,
  darkMode,
  onSelectRoute,
  onCreateSemester,
  onCreateSubject,
  onDeleteSubject,
  onOpenSubjectExam,
  onOpenImportModal,
  onOpenSettings,
  onOpenCommandPalette,
  onToggleDarkMode,
  onToggleAiPanel,
  aiPanelOpen,
  dueTodayCount,
  cloudStatus,
}) => {
  const [expandedSem, setExpandedSem] = useState<Record<string, boolean>>({});
  const [expandedSub, setExpandedSub] = useState<Record<string, boolean>>({});
  const [creatingSem, setCreatingSem] = useState(false);
  const [newSemName, setNewSemName] = useState('');
  const [creatingSubForSem, setCreatingSubForSem] = useState<string | null>(null);
  const [newSubjectName, setNewSubjectName] = useState('');
  const [filterText, setFilterText] = useState('');

  const filteredCourses = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    if (!q) return courses;
    return courses.filter((c) => c.title.toLowerCase().includes(q));
  }, [courses, filterText]);

  const handleCreateSem = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSemName.trim()) return;
    onCreateSemester(newSemName.trim());
    setNewSemName('');
    setCreatingSem(false);
  };

  const handleCreateSub = (e: React.FormEvent, semesterId: string) => {
    e.preventDefault();
    if (!newSubjectName.trim()) return;
    onCreateSubject(newSubjectName.trim(), semesterId);
    setNewSubjectName('');
    setCreatingSubForSem(null);
  };

  return (
    <aside className="w-72 shrink-0 bg-[#F3F1EC] dark:bg-zinc-900 border-r border-[#E6E4DD] dark:border-zinc-800 flex flex-col h-screen select-none transition-colors">
      {/* Header */}
      <div className="px-4 py-3.5 flex items-center justify-between border-b border-[#E6E4DD] dark:border-zinc-800">
        <div className="flex items-center gap-2.5">
          <div className="w-7 h-7 rounded-lg bg-[#1C1B18] dark:bg-zinc-100 text-white dark:text-zinc-900 flex items-center justify-center font-editorial font-bold text-base">
            R
          </div>
          <div>
            <div className="text-sm font-semibold text-[#1C1B18] dark:text-zinc-100 leading-tight tracking-tight">
              Revisia
            </div>
            <div className="text-[11px] text-[#787774] dark:text-zinc-400 flex items-center gap-1">
              <span
                className={`inline-block w-1.5 h-1.5 rounded-full ${
                  cloudStatus === 'connected'
                    ? 'bg-emerald-500'
                    : cloudStatus === 'syncing'
                      ? 'bg-amber-500 animate-pulse'
                      : 'bg-zinc-400'
                }`}
              />
              {cloudStatus === 'connected'
                ? 'Cloud sync'
                : cloudStatus === 'syncing'
                  ? 'Synchro...'
                  : 'Mode local'}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1">
          <button
            onClick={onToggleDarkMode}
            title={darkMode ? 'Thème clair' : 'Thème sombre'}
            className="p-1.5 rounded-md text-[#787774] dark:text-zinc-400 hover:bg-[#ebebea] dark:hover:bg-zinc-800"
          >
            {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
          <button
            onClick={onToggleAiPanel}
            title="Assistant IA sur tes cours"
            className={`p-1.5 rounded-md transition-colors ${
              aiPanelOpen
                ? 'bg-[#1C1B18] dark:bg-zinc-100 text-white dark:text-zinc-900'
                : 'text-[#78756E] dark:text-zinc-400 hover:bg-[#E7E4DC] dark:hover:bg-zinc-800'
            }`}
          >
            <Sparkles className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Ctrl+K */}
      <div className="px-2.5 pt-2.5">
        <button
          onClick={onOpenCommandPalette}
          className="w-full px-2.5 py-1.5 rounded-lg bg-white dark:bg-zinc-800/80 border border-[#e4e4e0] dark:border-zinc-700 text-xs text-[#787774] dark:text-zinc-400 flex items-center justify-between hover:border-indigo-300"
        >
          <span className="flex items-center gap-1.5">
            <Search className="w-3.5 h-3.5" />
            Recherche rapide...
          </span>
          <kbd className="px-1.5 py-0.5 text-[10px] rounded bg-[#f1f1ef] dark:bg-zinc-700 font-mono">
            Ctrl+K
          </kbd>
        </button>
      </div>

      {/* Navigation principale */}
      <div className="p-2 space-y-0.5">
        <button
          onClick={() => onSelectRoute({ type: 'dashboard' })}
          className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-md text-sm transition-colors ${
            route.type === 'dashboard'
              ? 'bg-[#ebebea] dark:bg-zinc-800 text-[#1f1f1f] dark:text-zinc-100 font-medium'
              : 'text-[#5c5b57] dark:text-zinc-400 hover:bg-[#efefed] dark:hover:bg-zinc-800/60'
          }`}
        >
          <span className="flex items-center gap-2">
            <LayoutDashboard className="w-4 h-4 text-[#1E40AF] dark:text-blue-400" />
            Aujourd&apos;hui
          </span>
          {dueTodayCount > 0 && (
            <span className="text-[11px] font-semibold px-1.5 py-0.5 rounded-full bg-[#DCE7F9] dark:bg-blue-950 text-[#1E40AF] dark:text-blue-300 tabular-nums">
              {dueTodayCount}
            </span>
          )}
        </button>

        <button
          onClick={() => onSelectRoute({ type: 'planner' })}
          className={`w-full flex items-center gap-2 px-2.5 py-1.5 rounded-md text-sm transition-colors ${
            route.type === 'planner'
              ? 'bg-[#ebebea] dark:bg-zinc-800 text-[#1f1f1f] dark:text-zinc-100 font-medium'
              : 'text-[#5c5b57] dark:text-zinc-400 hover:bg-[#efefed] dark:hover:bg-zinc-800/60'
          }`}
        >
          <CalendarDays className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
          Calendrier Semaine
        </button>

        <button
          onClick={() => onOpenImportModal()}
          className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-md text-sm text-[#1C1B18] dark:text-zinc-100 bg-white dark:bg-zinc-800 border border-[#E6E4DD] dark:border-zinc-700 hover:border-[#1E40AF] dark:hover:border-blue-500 font-medium mt-1.5 transition-colors"
        >
          <FilePlus2 className="w-4 h-4 text-[#1E40AF] dark:text-blue-400" />
          Importer un PDF / Chapitre
        </button>
      </div>

      {/* Semestres -> Matières -> Chapitres */}
      <div className="px-3 pt-2 pb-1 flex items-center justify-between">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-[#787774] dark:text-zinc-400">
          Années / Semestres
        </span>
        <button
          onClick={() => setCreatingSem((v) => !v)}
          title="Ajouter un semestre / une année"
          className="p-1 rounded hover:bg-[#ebebea] dark:hover:bg-zinc-800 text-[#787774]"
        >
          <Layers className="w-3.5 h-3.5" />
        </button>
      </div>

      {creatingSem && (
        <form onSubmit={handleCreateSem} className="px-3 pb-2">
          <input
            autoFocus
            type="text"
            value={newSemName}
            onChange={(e) => setNewSemName(e.target.value)}
            placeholder="Ex: Année 2 — Semestre 3..."
            className="w-full px-2.5 py-1 text-xs rounded border border-indigo-300 bg-white dark:bg-zinc-800"
          />
        </form>
      )}

      {courses.length > 3 && (
        <div className="px-3 pb-1.5">
          <input
            type="text"
            value={filterText}
            onChange={(e) => setFilterText(e.target.value)}
            placeholder="Filtrer les chapitres..."
            className="w-full px-2 py-1 text-xs rounded border border-[#e4e4e0] dark:border-zinc-700 bg-white dark:bg-zinc-800"
          />
        </div>
      )}

      <div className="flex-1 overflow-y-auto px-2 pb-4 space-y-2">
        {semesters.map((sem) => {
          const semOpen = expandedSem[sem.id] ?? true;
          const semSubjects = subjects.filter((s) => s.semesterId === sem.id);

          return (
            <div key={sem.id} className="space-y-1">
              <div className="group flex items-center justify-between px-1.5 py-1 rounded-md hover:bg-[#efefed] dark:hover:bg-zinc-800/60">
                <button
                  onClick={() =>
                    setExpandedSem((prev) => ({ ...prev, [sem.id]: !(prev[sem.id] ?? true) }))
                  }
                  className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-[#5c5b57] dark:text-zinc-300 truncate flex-1 text-left"
                >
                  {semOpen ? (
                    <ChevronDown className="w-3.5 h-3.5 shrink-0" />
                  ) : (
                    <ChevronRight className="w-3.5 h-3.5 shrink-0" />
                  )}
                  <span className="truncate">{sem.name}</span>
                </button>
                <button
                  onClick={() =>
                    setCreatingSubForSem((cur) => (cur === sem.id ? null : sem.id))
                  }
                  title="Ajouter une matière dans ce semestre"
                  className="opacity-0 group-hover:opacity-100 p-1 rounded hover:bg-[#e3e3e0] dark:hover:bg-zinc-700 text-[#787774]"
                >
                  <FolderPlus className="w-3.5 h-3.5" />
                </button>
              </div>

              {creatingSubForSem === sem.id && (
                <form onSubmit={(e) => handleCreateSub(e, sem.id)} className="px-3 pb-1">
                  <input
                    autoFocus
                    type="text"
                    value={newSubjectName}
                    onChange={(e) => setNewSubjectName(e.target.value)}
                    placeholder="Nom de la matière..."
                    className="w-full px-2 py-1 text-xs rounded border border-indigo-300 bg-white dark:bg-zinc-800"
                  />
                </form>
              )}

              {semOpen && (
                <div className="pl-2 space-y-1">
                  {semSubjects.map((subject) => {
                    const subOpen = expandedSub[subject.id] ?? true;
                    const subCourses = filteredCourses.filter((c) => c.subjectId === subject.id);
                    const prog = computeSubjectProgress(subject, courses);

                    return (
                      <div key={subject.id} className="space-y-0.5">
                        <div className="group flex items-center justify-between px-1.5 py-1 rounded-md hover:bg-[#efefed] dark:hover:bg-zinc-800/60">
                          <button
                            onClick={() =>
                              setExpandedSub((prev) => ({
                                ...prev,
                                [subject.id]: !(prev[subject.id] ?? true),
                              }))
                            }
                            className="flex items-center gap-1.5 text-sm font-medium text-[#37352f] dark:text-zinc-200 truncate flex-1 text-left"
                          >
                            {subOpen ? (
                              <ChevronDown className="w-3.5 h-3.5 text-[#787774] shrink-0" />
                            ) : (
                              <ChevronRight className="w-3.5 h-3.5 text-[#787774] shrink-0" />
                            )}
                            <span className="truncate">{subject.name}</span>
                            {prog.averageScore !== null && (
                              <span
                                className={`text-[10px] font-semibold px-1.5 py-0.2 rounded ${
                                  prog.averageScore < 55
                                    ? 'bg-rose-100 dark:bg-rose-950 text-rose-700 dark:text-rose-300'
                                    : prog.averageScore >= 75
                                      ? 'bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300'
                                      : 'bg-amber-100 dark:bg-amber-950 text-amber-700 dark:text-amber-300'
                                }`}
                              >
                                {prog.averageScore}%
                              </span>
                            )}
                          </button>

                          <div className="opacity-0 group-hover:opacity-100 flex items-center gap-0.5">
                            <button
                              onClick={() => onOpenSubjectExam(subject.id)}
                              title="Mode Partiel & Ordre de repassage IA"
                              className="p-1 rounded hover:bg-indigo-100 dark:hover:bg-indigo-950 text-indigo-600"
                            >
                              <GraduationCap className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() => onOpenImportModal(subject.id)}
                              title="Ajouter un chapitre"
                              className="p-1 rounded hover:bg-[#e3e3e0] dark:hover:bg-zinc-700 text-[#787774]"
                            >
                              <FilePlus2 className="w-3 h-3" />
                            </button>
                            <button
                              onClick={() => onDeleteSubject(subject.id)}
                              title="Supprimer la matière"
                              className="p-1 rounded hover:bg-rose-100 text-[#787774] hover:text-rose-600"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                        </div>

                        {subOpen && (
                          <div className="pl-4 space-y-0.5">
                            {subCourses.map((course) => {
                              const active =
                                route.type === 'course' && route.courseId === course.id;
                              return (
                                <button
                                  key={course.id}
                                  onClick={() =>
                                    onSelectRoute({ type: 'course', courseId: course.id })
                                  }
                                  className={`w-full flex items-center justify-between gap-2 px-2 py-1 rounded-md text-[12px] truncate text-left transition-colors ${
                                    active
                                      ? 'bg-[#ebebea] dark:bg-zinc-800 text-[#1f1f1f] dark:text-zinc-100 font-medium'
                                      : 'text-[#5c5b57] dark:text-zinc-400 hover:bg-[#efefed] dark:hover:bg-zinc-800/60'
                                  }`}
                                >
                                  <span className="flex items-center gap-1.5 truncate">
                                    <BookOpen className="w-3 h-3 text-[#9b9a97] shrink-0" />
                                    <span className="truncate">{course.title}</span>
                                  </span>
                                  {course.reviewState.lastScore !== undefined && (
                                    <span className="text-[10px] text-[#787774] shrink-0">
                                      {course.reviewState.lastScore}%
                                    </span>
                                  )}
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Footer Actions rapides & Paramètres */}
      <div className="p-2 border-t border-[#E6E4DD] dark:border-zinc-800 space-y-1">
        <button
          onClick={() => setCreatingSem((v) => !v)}
          className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-md text-xs font-medium text-[#4A4843] dark:text-zinc-300 hover:bg-[#E7E4DC] dark:hover:bg-zinc-800 transition-colors"
        >
          <FolderPlus className="w-4 h-4" />
          Créer Semestre / Matière
        </button>

        {creatingSem && (
          <div className="p-2 rounded-lg bg-white dark:bg-zinc-800 border border-[#e0e0dc] dark:border-zinc-700 space-y-2">
            <form onSubmit={handleCreateSem} className="space-y-1">
              <div className="text-[10px] font-semibold text-[#787774]">Nouveau Semestre / Année</div>
              <div className="flex gap-1">
                <input
                  type="text"
                  value={newSemName}
                  onChange={(e) => setNewSemName(e.target.value)}
                  placeholder="Ex: Semestre 2..."
                  className="flex-1 px-2 py-1 text-xs rounded border border-[#e0e0dc] dark:border-zinc-700 bg-transparent"
                />
                <button
                  type="submit"
                  className="px-2 py-1 rounded bg-indigo-600 text-white text-xs font-medium"
                >
                  +
                </button>
              </div>
            </form>

            {semesters.length > 0 && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const targetSem = creatingSubForSem || semesters[0].id;
                  handleCreateSub(e, targetSem);
                }}
                className="space-y-1 pt-1 border-t border-[#f0f0ec] dark:border-zinc-700"
              >
                <div className="text-[10px] font-semibold text-[#787774]">Nouvelle Matière</div>
                <select
                  value={creatingSubForSem || semesters[0].id}
                  onChange={(e) => setCreatingSubForSem(e.target.value)}
                  className="w-full px-2 py-1 text-xs rounded border border-[#e0e0dc] dark:border-zinc-700 bg-white dark:bg-zinc-900"
                >
                  {semesters.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
                <div className="flex gap-1">
                  <input
                    type="text"
                    value={newSubjectName}
                    onChange={(e) => setNewSubjectName(e.target.value)}
                    placeholder="Ex: Anatomie, Droit..."
                    className="flex-1 px-2 py-1 text-xs rounded border border-[#e0e0dc] dark:border-zinc-700 bg-transparent"
                  />
                  <button
                    type="submit"
                    className="px-2 py-1 rounded bg-emerald-600 text-white text-xs font-medium"
                  >
                    +
                  </button>
                </div>
              </form>
            )}
          </div>
        )}

        <button
          onClick={onOpenSettings}
          className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-md text-sm text-[#5c5b57] dark:text-zinc-400 hover:bg-[#efefed] dark:hover:bg-zinc-800"
        >
          <Settings className="w-4 h-4" />
          Paramètres &amp; Clés API
        </button>
      </div>
    </aside>
  );
};
