import React, { Suspense, lazy, useEffect, useMemo, useState } from 'react';
import type { FirebaseApp } from 'firebase/app';
import type { User } from 'firebase/auth';
import { ArrowRight, CheckCircle2, FileUp, Maximize2, Minimize2, Minus, Square, StickyNote, X } from 'lucide-react';
import { Sidebar, type ActiveRoute } from './components/Sidebar';
import { DashboardView } from './components/DashboardView';
import { CourseView } from './components/CourseView';
import { AiAssistantPanel } from './components/AiAssistantPanel';
import { PomodoroWidget } from './components/PomodoroWidget';
import { CommandPalette } from './components/CommandPalette';

const CalendarWeekView = lazy(() =>
  import('./components/CalendarWeekView').then((m) => ({ default: m.CalendarWeekView }))
);
const SettingsModal = lazy(() =>
  import('./components/SettingsModal').then((m) => ({ default: m.SettingsModal }))
);
const ImportModal = lazy(() =>
  import('./components/ImportModal').then((m) => ({ default: m.ImportModal }))
);
const ExamModeModal = lazy(() =>
  import('./components/ExamModeModal').then((m) => ({ default: m.ExamModeModal }))
);
import {
  addDays,
  buildAutomaticSchedule,
  computeNextReviewState,
  computeRealisticChapterScore,
  createInitialReviewState,
  rescheduleCoursesForExam,
  toDateKey,
} from './lib/scheduler';
import {
  adjustCourseMaterialWithAI,
  askCourseAssistant,
  generateFlashcards,
  generateFlashSheets,
  generateLearningActivities,
  generateQuizQuestions,
} from './lib/gemini';
import { deletePdfBytes, savePdfBytes } from './lib/pdfStorage';
import {
  firebaseLogin,
  firebaseLogout,
  firebaseRegister,
  initFirebaseClient,
  isFirebaseConfigured,
  loadLocalWorkspace,
  loadSettings,
  loadStudyStats,
  loadWorkspaceFromCloud,
  moveToTrash,
  saveLocalWorkspace,
  saveSettings,
  saveStudyStats,
  subscribeFirebaseAuth,
  syncWorkspaceToCloud,
} from './lib/storage';
import type {
  AppSettings,
  ChatMessage,
  Course,
  LearningActivityType,
  Semester,
  StudyStats,
  Subject,
} from './types';

export const App: React.FC = () => {
  const initialWorkspace = useMemo(() => loadLocalWorkspace(), []);
  const [settings, setSettings] = useState<AppSettings>(() => loadSettings());
  const [semesters, setSemesters] = useState<Semester[]>(initialWorkspace.semesters);
  const [subjects, setSubjects] = useState<Subject[]>(initialWorkspace.subjects);
  const [courses, setCourses] = useState<Course[]>(initialWorkspace.courses);
  const [stats, setStats] = useState<StudyStats>(() => loadStudyStats());

  const [route, setRoute] = useState<ActiveRoute>({ type: 'dashboard' });
  const [aiPanelOpen, setAiPanelOpen] = useState(true);
  const [zenMode, setZenMode] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);
  const [examSubjectId, setExamSubjectId] = useState<string | null>(null);
  const [importModalSubjectId, setImportModalSubjectId] = useState<string | undefined>();
  const [importOpen, setImportOpen] = useState(false);
  const [droppedPdfFile, setDroppedPdfFile] = useState<File | null>(null);
  const [dragOverApp, setDragOverApp] = useState(false);
  const [quickNoteOpen, setQuickNoteOpen] = useState(false);
  const [quickNoteText, setQuickNoteText] = useState('');
  const [focusQueue, setFocusQueue] = useState<string[]>([]);
  const [generatingTarget, setGeneratingTarget] = useState<
    'sheets' | 'flashcards' | 'learning' | null
  >(null);
  const [bannerError, setBannerError] = useState<string | null>(null);

  const [firebaseApp, setFirebaseApp] = useState<FirebaseApp | null>(null);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [cloudStatus, setCloudStatus] = useState<'local' | 'connected' | 'syncing'>('local');

  useEffect(() => {
    const preload = window.setTimeout(() => {
      import('./components/CalendarWeekView').catch(() => {});
    }, 1500);
    return () => window.clearTimeout(preload);
  }, []);

  useEffect(() => {
    const activeTheme = settings.theme ?? (settings.darkMode ? 'dark' : 'light');
    document.documentElement.classList.toggle('dark', activeTheme === 'dark');
    document.documentElement.classList.toggle('sepia', activeTheme === 'sepia');
  }, [settings.darkMode, settings.theme]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandOpen((o) => !o);
      } else if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        setZenMode((z) => !z);
      } else if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'n') {
        e.preventDefault();
        setQuickNoteOpen((q) => !q);
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'i') {
        e.preventDefault();
        setImportModalSubjectId(undefined);
        setImportOpen(true);
      } else if ((e.ctrlKey || e.metaKey) && e.key === '1') {
        e.preventDefault();
        setRoute({ type: 'dashboard' });
      } else if ((e.ctrlKey || e.metaKey) && e.key === '2') {
        e.preventDefault();
        setRoute({ type: 'planner' });
      } else if (e.key === 'Escape') {
        setCommandOpen(false);
        setSettingsOpen(false);
        setImportOpen(false);
        setExamSubjectId(null);
        setQuickNoteOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      saveLocalWorkspace(semesters, subjects, courses);
      if (firebaseApp && firebaseUser) {
        setCloudStatus('syncing');
        syncWorkspaceToCloud(firebaseApp, firebaseUser.uid, semesters, subjects, courses)
          .then(() => setCloudStatus('connected'))
          .catch(() => setCloudStatus('local'));
      }
    }, 400);
    return () => window.clearTimeout(timer);
  }, [semesters, subjects, courses, firebaseApp, firebaseUser]);

  useEffect(() => {
    let unsub: (() => void) | undefined;
    if (!isFirebaseConfigured(settings.firebase)) {
      setFirebaseApp(null);
      setFirebaseUser(null);
      setCloudStatus('local');
      return;
    }

    initFirebaseClient(settings.firebase)
      .then((app) => {
        if (!app) return;
        setFirebaseApp(app);
        unsub = subscribeFirebaseAuth(app, async (user) => {
          setFirebaseUser(user);
          if (user) {
            setCloudStatus('connected');
            const remote = await loadWorkspaceFromCloud(app, user.uid);
            if (remote && (remote.courses.length > 0 || remote.subjects.length > 0)) {
              if (remote.semesters.length > 0) setSemesters(remote.semesters);
              setSubjects(remote.subjects);
              setCourses(remote.courses);
            }
          } else {
            setCloudStatus('local');
          }
        });
      })
      .catch(() => setCloudStatus('local'));

    return () => {
      if (unsub) unsub();
    };
  }, [settings.firebase]);

  const schedule = useMemo(
    () => buildAutomaticSchedule(courses, settings.preferences, 28),
    [courses, settings.preferences]
  );

  const todayKey = toDateKey(new Date());
  const todaySessions = useMemo(
    () => schedule.filter((s) => s.date === todayKey && !s.isCompleted),
    [schedule, todayKey]
  );

  const activeCourse =
    route.type === 'course' ? courses.find((c) => c.id === route.courseId) ?? null : null;

  const examSubject = examSubjectId ? subjects.find((s) => s.id === examSubjectId) ?? null : null;

  const handleSaveSettings = (next: AppSettings) => {
    setSettings(next);
    saveSettings(next);
  };

  const toggleDarkMode = () => {
    const current = settings.theme ?? (settings.darkMode ? 'dark' : 'light');
    const nextTheme = current === 'light' ? 'sepia' : current === 'sepia' ? 'dark' : 'light';
    handleSaveSettings({ ...settings, theme: nextTheme, darkMode: nextTheme === 'dark' });
  };

  const handleCreateSemester = (name: string) => {
    setSemesters((prev) => [...prev, { id: `sem_${Date.now()}`, name, createdAt: Date.now() }]);
  };

  const handleCreateSubject = (name: string, semesterId: string) => {
    const newSubject: Subject = {
      id: `sub_${Date.now()}`,
      semesterId,
      name,
      color: '#4f46e5',
      icon: 'book',
      createdAt: Date.now(),
    };
    setSubjects((prev) => [...prev, newSubject]);
  };

  const handleUpdateSubject = (updated: Subject) => {
    setSubjects((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
  };

  const handleDeleteSubject = (subjectId: string) => {
    const toDelete = courses.filter((c) => c.subjectId === subjectId);
    toDelete.forEach((c) => deletePdfBytes(c.id).catch(() => {}));
    setSubjects((prev) => prev.filter((s) => s.id !== subjectId));
    setCourses((prev) => prev.filter((c) => c.subjectId !== subjectId));
    if (activeCourse?.subjectId === subjectId) {
      setRoute({ type: 'dashboard' });
    }
  };

  const handleUpdateCourse = (updated: Course) => {
    setCourses((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
  };

  const handleDeleteCourse = (courseId: string) => {
    const target = courses.find((c) => c.id === courseId);
    if (target) {
      moveToTrash(target);
    }
    deletePdfBytes(courseId).catch(() => {});
    setCourses((prev) => prev.filter((c) => c.id !== courseId));
    if (route.type === 'course' && route.courseId === courseId) {
      setRoute({ type: 'dashboard' });
    }
  };

  const handleImportComplete = async (payload: {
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
  }) => {
    let targetSubjectId = payload.subjectId;
    if (targetSubjectId === '__new__' && payload.newSubjectName) {
      const created: Subject = {
        id: `sub_${Date.now()}`,
        semesterId: payload.semesterId || semesters[0].id,
        name: payload.newSubjectName,
        color: '#4f46e5',
        icon: 'book',
        createdAt: Date.now(),
      };
      setSubjects((prev) => [...prev, created]);
      targetSubjectId = created.id;
    }

    const now = Date.now();
    const courseId = `crs_${now}`;

    if (payload.pdfBytes) {
      await savePdfBytes(courseId, payload.pdfBytes);
    }

    let sheets = [] as Course['sheets'];
    let quiz = [] as Course['quiz'];

    if (payload.autoGenerate && settings.geminiApiKey) {
      const [genSheets, genQuiz] = await Promise.all([
        generateFlashSheets(settings.geminiApiKey, settings.geminiModel, payload.title, payload.rawText),
        generateQuizQuestions(settings.geminiApiKey, settings.geminiModel, payload.title, payload.rawText, 8),
      ]);
      sheets = genSheets;
      quiz = genQuiz;
    }

    const newCourse: Course = {
      id: courseId,
      subjectId: targetSubjectId,
      title: payload.title,
      sourceFileName: payload.fileName,
      sourceType: payload.fileName ? 'pdf' : 'manual',
      hasStoredPdf: Boolean(payload.pdfBytes),
      pdfAnnotations: [],
      rawText: payload.rawText,
      notesMarkdown: '',
      sheets,
      quiz,
      estimatedMinutes: payload.estimatedMinutes,
      estimatedDifficulty: payload.estimatedDifficulty,
      difficultyReason: payload.difficultyReason,
      reviewState: createInitialReviewState(settings.preferences),
      createdAt: now,
      updatedAt: now,
    };

    setCourses((prev) => [...prev, newCourse]);
    setRoute({ type: 'course', courseId: newCourse.id });
  };

  const handleGenerateSheets = async (course: Course) => {
    setBannerError(null);
    setGeneratingTarget('sheets');
    try {
      const sheets = await generateFlashSheets(
        settings.geminiApiKey,
        settings.geminiModel,
        course.title,
        course.rawText || course.notesMarkdown
      );
      handleUpdateCourse({ ...course, sheets, updatedAt: Date.now() });
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Erreur génération fiches');
    } finally {
      setGeneratingTarget(null);
    }
  };

  const handleGenerateFlashcards = async (course: Course, count: number) => {
    setBannerError(null);
    setGeneratingTarget('flashcards');
    try {
      const flashcards = await generateFlashcards(
        settings.geminiApiKey,
        settings.geminiModel,
        course.title,
        course.rawText || course.notesMarkdown,
        count
      );
      handleUpdateCourse({ ...course, flashcards, updatedAt: Date.now() });
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Erreur génération flashcards');
    } finally {
      setGeneratingTarget(null);
    }
  };

  const handleGenerateActivities = async (
    course: Course,
    activities: LearningActivityType[],
    count: number,
    difficulty: 'easy' | 'medium' | 'hard' = 'medium'
  ) => {
    setBannerError(null);
    setGeneratingTarget('learning');
    try {
      const res = await generateLearningActivities(
        settings.geminiApiKey,
        settings.geminiModel,
        course.title,
        course.rawText || course.notesMarkdown,
        activities,
        count,
        difficulty
      );
      handleUpdateCourse({
        ...course,
        quiz: res.quiz ?? course.quiz,
        learning: {
          trueFalse: res.learning.trueFalse ?? course.learning?.trueFalse ?? [],
          fillBlanks: res.learning.fillBlanks ?? course.learning?.fillBlanks ?? [],
          matchingGames: res.learning.matchingGames ?? course.learning?.matchingGames ?? [],
          openCases: res.learning.openCases ?? course.learning?.openCases ?? [],
        },
        updatedAt: Date.now(),
      });
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Erreur génération exercices');
    } finally {
      setGeneratingTarget(null);
    }
  };

  const bumpStats = () => {
    const today = toDateKey(new Date());
    const yesterday = addDays(today, -1);
    const nextStreak =
      stats.lastStudyDate === today
        ? Math.max(1, stats.streakDays)
        : stats.lastStudyDate === yesterday
          ? stats.streakDays + 1
          : 1;

    const nextStats: StudyStats = {
      streakDays: nextStreak,
      lastStudyDate: today,
      totalReviewsCompleted: stats.totalReviewsCompleted + 1,
      todayCompletedCount: stats.todayDateKey === today ? stats.todayCompletedCount + 1 : 1,
      todayDateKey: today,
    };
    setStats(nextStats);
    saveStudyStats(nextStats);
  };

  const handleRecordEvaluation = (course: Course, rawEvalScore: number, questionCount: number) => {
    const realisticScore = computeRealisticChapterScore(
      course.reviewState.lastScore,
      rawEvalScore,
      questionCount
    );
    const nextReviewState = computeNextReviewState(
      course.reviewState,
      realisticScore,
      settings.preferences
    );
    handleUpdateCourse({
      ...course,
      reviewState: nextReviewState,
      updatedAt: Date.now(),
    });
    bumpStats();
  };

  const handleMoveCourseToDate = (courseId: string, targetDate: string) => {
    const course = courses.find((c) => c.id === courseId);
    if (!course) return;
    handleUpdateCourse({
      ...course,
      reviewState: {
        ...course.reviewState,
        manualScheduledDate: targetDate,
      },
      updatedAt: Date.now(),
    });
  };

  const handleEditCourseSlot = (
    courseId: string,
    targetDate: string,
    startTime: string,
    durationMinutes: number
  ) => {
    const course = courses.find((c) => c.id === courseId);
    if (!course) return;
    handleUpdateCourse({
      ...course,
      reviewState: {
        ...course.reviewState,
        manualScheduledDate: targetDate,
        manualTimeSlot: startTime,
        manualDurationMinutes: durationMinutes,
        unscheduled: false,
      },
      updatedAt: Date.now(),
    });
  };

  const handleRemoveCourseFromCalendar = (courseId: string) => {
    const course = courses.find((c) => c.id === courseId);
    if (!course) return;
    handleUpdateCourse({
      ...course,
      reviewState: {
        ...course.reviewState,
        unscheduled: true,
      },
      updatedAt: Date.now(),
    });
  };

  const handleRemoveSubjectExam = (subjectId: string) => {
    setSubjects((prev) =>
      prev.map((s) => (s.id === subjectId ? { ...s, examDate: undefined } : s))
    );
  };

  const handleToggleCourseDoneOnDate = (courseId: string, dateKey: string) => {
    const course = courses.find((c) => c.id === courseId);
    if (!course) return;
    const current = new Set(course.reviewState.completedDates ?? []);
    if (current.has(dateKey)) {
      current.delete(dateKey);
      handleUpdateCourse({
        ...course,
        reviewState: { ...course.reviewState, completedDates: Array.from(current) },
        updatedAt: Date.now(),
      });
    } else {
      const score = course.reviewState.lastScore ?? 75;
      const nextReviewState = computeNextReviewState(
        course.reviewState,
        score,
        settings.preferences,
        dateKey
      );
      current.add(dateKey);
      nextReviewState.completedDates = Array.from(current);

      const baseMinutes =
        course.estimatedMinutes ??
        (course.estimatedDifficulty === 'hard'
          ? 180
          : course.estimatedDifficulty === 'easy'
            ? 60
            : 90);
      const nextEstimatedMinutes =
        score >= 80
          ? Math.max(30, Math.round(baseMinutes * 0.65))
          : score < 55
            ? Math.min(240, Math.round(baseMinutes * 1.25))
            : baseMinutes;

      handleUpdateCourse({
        ...course,
        estimatedMinutes: nextEstimatedMinutes,
        reviewState: nextReviewState,
        updatedAt: Date.now(),
      });
      bumpStats();
    }
  };

  const handleResetManualDate = (courseId: string) => {
    const course = courses.find((c) => c.id === courseId);
    if (!course) return;
    handleUpdateCourse({
      ...course,
      reviewState: {
        ...course.reviewState,
        manualScheduledDate: undefined,
        manualTimeSlot: undefined,
      },
      updatedAt: Date.now(),
    });
  };

  const handleScheduleSubjectExam = (subjectId: string, examDate: string) => {
    setSubjects((prev) =>
      prev.map((s) => (s.id === subjectId ? { ...s, examDate } : s))
    );
    setCourses((prev) =>
      rescheduleCoursesForExam(prev, subjectId, examDate, settings.preferences)
    );
  };

  const handleStartDailySession = () => {
    const queue = todaySessions.map((s) => s.courseId);
    if (queue.length === 0) return;
    setFocusQueue(queue);
    setRoute({ type: 'course', courseId: queue[0] });
  };

  const handleNextFocusCourse = () => {
    if (!activeCourse || focusQueue.length === 0) return;
    const remaining = focusQueue.filter((id) => id !== activeCourse.id);
    setFocusQueue(remaining);
    if (remaining.length > 0) {
      setRoute({ type: 'course', courseId: remaining[0] });
    } else {
      setRoute({ type: 'dashboard' });
    }
  };

  const handleAskQuestion = async (
    question: string,
    scope: 'course' | 'subject' | 'all',
    history: ChatMessage[]
  ): Promise<string> => {
    let contextCourses = courses;
    if (scope === 'course' && activeCourse) {
      contextCourses = [activeCourse];
    } else if (scope === 'subject' && activeCourse) {
      contextCourses = courses.filter((c) => c.subjectId === activeCourse.subjectId);
    }

    if (contextCourses.length === 0) {
      return "Aucun cours n'est encore importé dans ce périmètre.";
    }

    return askCourseAssistant(
      settings.geminiApiKey,
      settings.geminiModel,
      question,
      contextCourses.map((c) => ({
        title: c.title,
        rawText: c.rawText,
        notesMarkdown: c.notesMarkdown,
      })),
      history
    );
  };

  const handleAdjustMaterial = async (
    course: Course,
    target: 'sheets' | 'quiz',
    instruction: string
  ) => {
    const result = await adjustCourseMaterialWithAI(
      settings.geminiApiKey,
      settings.geminiModel,
      target,
      instruction,
      course.title,
      course.rawText || course.notesMarkdown,
      course.sheets,
      course.quiz
    );
    handleUpdateCourse({
      ...course,
      sheets: result.sheets ?? course.sheets,
      quiz: result.quiz ?? course.quiz,
      updatedAt: Date.now(),
    });
  };

  return (
    <div
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('Files')) {
          e.preventDefault();
          setDragOverApp(true);
        }
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setDragOverApp(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setDragOverApp(false);
        const file = Array.from(e.dataTransfer.files).find((f) =>
          f.name.toLowerCase().endsWith('.pdf')
        );
        if (file) {
          setDroppedPdfFile(file);
          setImportModalSubjectId(undefined);
          setImportOpen(true);
        }
      }}
      className="relative flex h-screen overflow-hidden bg-[#F8F7F4] dark:bg-[#111113] text-[#1C1B18] dark:text-zinc-100"
    >
      {dragOverApp && (
        <div className="fixed inset-0 z-50 bg-[#1E40AF]/15 backdrop-blur-xs border-4 border-dashed border-[#1E40AF] flex items-center justify-center pointer-events-none">
          <div className="px-6 py-4 rounded-2xl bg-white dark:bg-zinc-900 border border-[#E6E4DD] shadow-xl flex items-center gap-3 text-sm font-semibold text-[#1E40AF]">
            <FileUp className="w-5 h-5" />
            Dépose ton PDF pour l&apos;importer dans Revisia
          </div>
        </div>
      )}
      {!zenMode && (
        <Sidebar
          semesters={semesters}
          subjects={subjects}
          courses={courses}
          route={route}
          darkMode={settings.darkMode}
          onSelectRoute={setRoute}
          onCreateSemester={handleCreateSemester}
          onCreateSubject={handleCreateSubject}
          onDeleteSubject={handleDeleteSubject}
          onOpenSubjectExam={(subId) => setExamSubjectId(subId)}
          onOpenImportModal={(subId) => {
            setImportModalSubjectId(subId);
            setImportOpen(true);
          }}
          onOpenSettings={() => setSettingsOpen(true)}
          onOpenCommandPalette={() => setCommandOpen(true)}
          onToggleDarkMode={toggleDarkMode}
          onToggleAiPanel={() => setAiPanelOpen((v) => !v)}
          aiPanelOpen={aiPanelOpen}
          dueTodayCount={todaySessions.length}
          cloudStatus={cloudStatus}
        />
      )}

      <div className="flex-1 flex flex-col overflow-hidden">
        <header className="app-drag h-12 shrink-0 px-5 border-b border-[#E6E4DD] dark:border-zinc-800 bg-[#F8F7F4] dark:bg-[#111113] flex items-center justify-between select-none">
          <div className="text-xs text-[#787774] dark:text-zinc-400 truncate">
            {route.type === 'dashboard' && "Vue d'ensemble • Aujourd'hui"}
            {route.type === 'planner' && 'Calendrier Semaine & Heures libres'}
            {route.type === 'course' && activeCourse && activeCourse.title}
          </div>

          <div className="app-no-drag flex items-center gap-2">
            {focusQueue.length > 0 && activeCourse && (
              <button
                onClick={handleNextFocusCourse}
                className="px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium flex items-center gap-1.5"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                {focusQueue.length > 1 ? 'Cours suivant' : 'Terminer la session'}
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )}
            <PomodoroWidget />
            <button
              type="button"
              onClick={() => setQuickNoteOpen((q) => !q)}
              title="Prise de note rapide (Ctrl+Shift+N)"
              className="p-1.5 rounded-lg border border-[#E6E4DD] dark:border-zinc-800 bg-white dark:bg-zinc-900 text-[#5C5952] dark:text-zinc-400 hover:bg-[#F1EFE9]"
            >
              <StickyNote className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setZenMode((z) => !z)}
              title={zenMode ? 'Quitter le mode Focus (Ctrl+Shift+F)' : 'Mode Focus Zen (Ctrl+Shift+F)'}
              className={`p-1.5 rounded-lg border text-xs transition-colors ${
                zenMode
                  ? 'bg-[#1C1B18] dark:bg-zinc-100 text-white dark:text-zinc-900 border-[#1C1B18]'
                  : 'bg-white dark:bg-zinc-900 border-[#E6E4DD] dark:border-zinc-800 text-[#5C5952] dark:text-zinc-400 hover:bg-[#F1EFE9]'
              }`}
            >
              {zenMode ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
            </button>

            {window.electronAPI?.isElectron && (
              <div className="flex items-center gap-0.5 pl-2 ml-1 border-l border-[#E6E4DD] dark:border-zinc-800">
                <button
                  type="button"
                  onClick={() => window.electronAPI?.minimizeWindow?.()}
                  title="Réduire"
                  className="p-1.5 rounded-md text-[#78756E] dark:text-zinc-400 hover:bg-[#EAE7DF] dark:hover:bg-zinc-800"
                >
                  <Minus className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => window.electronAPI?.maximizeWindow?.()}
                  title="Agrandir / Restaurer"
                  className="p-1.5 rounded-md text-[#78756E] dark:text-zinc-400 hover:bg-[#EAE7DF] dark:hover:bg-zinc-800"
                >
                  <Square className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  onClick={() => window.electronAPI?.closeWindow?.()}
                  title="Fermer"
                  className="p-1.5 rounded-md text-[#78756E] dark:text-zinc-400 hover:bg-rose-600 hover:text-white transition-colors"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>
        </header>

        <main className="flex-1 overflow-y-auto">
          {bannerError && (
            <div className="mx-8 mt-4 p-3 rounded-lg bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 text-xs text-rose-800 dark:text-rose-200 flex items-center justify-between">
              <span>{bannerError}</span>
              <button onClick={() => setBannerError(null)} className="font-semibold underline">
                Fermer
              </button>
            </div>
          )}

          {route.type === 'dashboard' && (
            <DashboardView
              subjects={subjects}
              courses={courses}
              schedule={schedule}
              preferences={settings.preferences}
              stats={stats}
              onOpenCourse={(courseId) => setRoute({ type: 'course', courseId })}
              onOpenSubjectExam={(subId) => setExamSubjectId(subId)}
              onStartDailySession={handleStartDailySession}
              onOpenImport={() => {
                setImportModalSubjectId(undefined);
                setImportOpen(true);
              }}
              onOpenPlanner={() => setRoute({ type: 'planner' })}
              onToggleDoneToday={(courseId) => handleToggleCourseDoneOnDate(courseId, todayKey)}
            />
          )}

          {route.type === 'planner' && (
            <Suspense
              fallback={
                <div className="p-8 text-xs text-[#78756E] dark:text-zinc-400">
                  Chargement du calendrier...
                </div>
              }
            >
              <CalendarWeekView
                subjects={subjects}
                courses={courses}
                schedule={schedule}
                preferences={settings.preferences}
                onUpdatePreferences={(preferences) =>
                  handleSaveSettings({ ...settings, preferences })
                }
                onOpenCourse={(courseId) => setRoute({ type: 'course', courseId })}
                onMoveCourseToDate={handleMoveCourseToDate}
                onEditCourseSlot={handleEditCourseSlot}
                onScheduleSubjectExam={handleScheduleSubjectExam}
                onRemoveSubjectExam={handleRemoveSubjectExam}
                onRemoveCourseFromCalendar={handleRemoveCourseFromCalendar}
                onDeleteCourse={handleDeleteCourse}
                onToggleCourseDoneOnDate={handleToggleCourseDoneOnDate}
                onResetManualDate={handleResetManualDate}
              />
            </Suspense>
          )}

          {route.type === 'course' && activeCourse && (
            <CourseView
              course={activeCourse}
              subjectName={
                subjects.find((s) => s.id === activeCourse.subjectId)?.name ?? 'Sans matière'
              }
              onUpdateCourse={handleUpdateCourse}
              onDeleteCourse={handleDeleteCourse}
              onGenerateSheets={handleGenerateSheets}
              onGenerateFlashcards={handleGenerateFlashcards}
              onGenerateActivities={handleGenerateActivities}
              onRecordEvaluation={handleRecordEvaluation}
              generatingTarget={generatingTarget}
            />
          )}
        </main>
      </div>

      {aiPanelOpen && !zenMode && (
        <AiAssistantPanel
          activeCourse={activeCourse}
          allCourses={courses}
          onClose={() => setAiPanelOpen(false)}
          onAskQuestion={handleAskQuestion}
          onAdjustCourseMaterial={handleAdjustMaterial}
        />
      )}

      <Suspense fallback={null}>
        {settingsOpen && (
          <SettingsModal
            settings={settings}
            firebaseUser={firebaseUser}
            semesters={semesters}
            subjects={subjects}
            courses={courses}
            stats={stats}
            onImportBackup={(b) => {
              if (b.semesters.length > 0) setSemesters(b.semesters);
              setSubjects(b.subjects);
              setCourses(b.courses);
              if (b.stats) {
                setStats(b.stats);
                saveStudyStats(b.stats);
              }
            }}
            onRestoreCourse={(restored) => {
              setCourses((prev) => [restored, ...prev]);
            }}
            onSave={handleSaveSettings}
            onFirebaseLogin={async (email, password, register) => {
              if (!firebaseApp) {
                throw new Error("Configure d'abord les clés Firebase ci-dessus et enregistre.");
              }
              if (register) {
                await firebaseRegister(firebaseApp, email, password);
              } else {
                await firebaseLogin(firebaseApp, email, password);
              }
            }}
            onFirebaseLogout={async () => {
              if (firebaseApp) await firebaseLogout(firebaseApp);
            }}
            onClose={() => setSettingsOpen(false)}
          />
        )}

        {importOpen && (
          <ImportModal
            semesters={semesters}
            subjects={subjects}
            courses={courses}
            defaultSubjectId={importModalSubjectId}
            initialFile={droppedPdfFile}
            geminiApiKey={settings.geminiApiKey}
            geminiModel={settings.geminiModel}
            onImportComplete={handleImportComplete}
            onClose={() => {
              setImportOpen(false);
              setDroppedPdfFile(null);
            }}
          />
        )}

        {examSubject && (
          <ExamModeModal
            subject={examSubject}
            courses={courses.filter((c) => c.subjectId === examSubject.id)}
            geminiApiKey={settings.geminiApiKey}
            geminiModel={settings.geminiModel}
            onUpdateSubject={handleUpdateSubject}
            onOpenCourse={(courseId) => setRoute({ type: 'course', courseId })}
            onClose={() => setExamSubjectId(null)}
          />
        )}
      </Suspense>

      <CommandPalette
        open={commandOpen}
        onClose={() => setCommandOpen(false)}
        courses={courses}
        subjects={subjects}
        darkMode={settings.darkMode}
        onSelectCourse={(courseId) => setRoute({ type: 'course', courseId })}
        onGoDashboard={() => setRoute({ type: 'dashboard' })}
        onGoPlanner={() => setRoute({ type: 'planner' })}
        onOpenImport={() => {
          setImportModalSubjectId(undefined);
          setImportOpen(true);
        }}
        onOpenSettings={() => setSettingsOpen(true)}
        onToggleDarkMode={toggleDarkMode}
      />

      {quickNoteOpen && (
        <div className="fixed bottom-5 right-5 z-50 w-80 rounded-2xl bg-white dark:bg-zinc-900 border border-[#E6E4DD] dark:border-zinc-700 shadow-2xl p-4 space-y-2.5 animate-fade-slide">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[#1C1B18] dark:text-zinc-100 flex items-center gap-1.5">
              <StickyNote className="w-3.5 h-3.5 text-[#1E40AF]" />
              Note rapide {activeCourse ? `→ ${activeCourse.title}` : ''}
            </span>
            <button onClick={() => setQuickNoteOpen(false)} className="text-[#78756E]">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <textarea
            autoFocus
            rows={3}
            value={quickNoteText}
            onChange={(e) => setQuickNoteText(e.target.value)}
            placeholder={
              activeCourse
                ? 'Note à ajouter au chapitre actif...'
                : 'Ouvre un chapitre pour y rattacher cette note...'
            }
            className="w-full p-2.5 rounded-lg border border-[#E6E4DD] dark:border-zinc-700 bg-[#FAF9F6] dark:bg-zinc-800 text-xs focus:outline-none focus:border-[#1E40AF]"
          />
          <div className="flex justify-end">
            <button
              type="button"
              disabled={!activeCourse || !quickNoteText.trim()}
              onClick={() => {
                if (!activeCourse || !quickNoteText.trim()) return;
                const sep = activeCourse.notesMarkdown.trim() ? '\n\n' : '';
                handleUpdateCourse({
                  ...activeCourse,
                  notesMarkdown: `${activeCourse.notesMarkdown}${sep}• ${quickNoteText.trim()}`,
                  updatedAt: Date.now(),
                });
                setQuickNoteText('');
                setQuickNoteOpen(false);
              }}
              className="px-3 py-1.5 rounded-lg bg-[#1C1B18] dark:bg-zinc-100 disabled:opacity-40 text-white dark:text-zinc-900 text-xs font-semibold"
            >
              Ajouter aux notes
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default App;
