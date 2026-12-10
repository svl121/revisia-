import React from 'react';
import {
  AlertCircle,
  ArrowRight,
  BookCheck,
  Calendar,
  Check,
  Clock,
  FilePlus2,
  Flame,
  GraduationCap,
  Play,
  Target,
  TrendingDown,
  Zap,
} from 'lucide-react';
import type { Course, PlannedSession, StudyPreferences, StudyStats, Subject } from '../types';
import { addDays, computeSubjectProgress, toDateKey } from '../lib/scheduler';

interface DashboardViewProps {
  subjects: Subject[];
  courses: Course[];
  schedule: PlannedSession[];
  preferences: StudyPreferences;
  stats: StudyStats;
  onOpenCourse: (courseId: string) => void;
  onOpenSubjectExam: (subjectId: string) => void;
  onStartDailySession: () => void;
  onOpenImport: () => void;
  onOpenPlanner: () => void;
  onToggleDoneToday?: (courseId: string) => void;
}

const MODE_LABELS: Record<StudyPreferences['revisionMode'], string> = {
  balanced: 'Équilibré (SM-2)',
  intensive: 'Intensif (Examen)',
  gentle: 'Consolidation',
};

function formatTodayFrench(): string {
  return new Intl.DateTimeFormat('fr-FR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  }).format(new Date());
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  subjects,
  courses,
  schedule,
  preferences,
  stats,
  onOpenCourse,
  onOpenSubjectExam,
  onStartDailySession,
  onOpenImport,
  onOpenPlanner,
  onToggleDoneToday,
}) => {
  const todayKey = toDateKey(new Date());
  const allTodaySessions = schedule.filter((s) => s.date === todayKey);
  const todaySessions = allTodaySessions.filter((s) => !s.isCompleted);
  const completedTodayInPlan = allTodaySessions.filter((s) => s.isCompleted).length;
  const totalTodayPlan = allTodaySessions.length;
  const todayPct = totalTodayPlan > 0 ? Math.round((completedTodayInPlan / totalTodayPlan) * 100) : 100;

  const masteredCount = courses.filter((c) => c.reviewState.status === 'mastered').length;
  const masteryPct = courses.length > 0 ? Math.round((masteredCount / courses.length) * 100) : 0;

  // Classement des matières de la plus difficile (score le plus bas) à la plus maîtrisée
  const subjectStats = subjects
    .map((s) => ({
      subject: s,
      ...computeSubjectProgress(s, courses),
    }))
    .filter((x) => x.totalCount > 0)
    .sort((a, b) => a.progressPct - b.progressPct);

  const hardestSubject = subjectStats[0];
  const getSubject = (subjectId: string) => subjects.find((s) => s.id === subjectId);

  // Chapitre le plus urgent pour la Révision Express
  const expressCourse = courses
    .slice()
    .sort((a, b) => (a.reviewState.lastScore ?? 0) - (b.reviewState.lastScore ?? 0))[0];

  // Activité des 56 derniers jours (8 semaines) pour la heatmap
  const activityMap = new Map<string, number>();
  for (const c of courses) {
    for (const d of c.reviewState.completedDates ?? []) {
      activityMap.set(d, (activityMap.get(d) ?? 0) + 1);
    }
    if (c.reviewState.lastReviewDate) {
      activityMap.set(
        c.reviewState.lastReviewDate,
        (activityMap.get(c.reviewState.lastReviewDate) ?? 0) + 1
      );
    }
  }
  const heatmapDays = Array.from({ length: 56 }, (_, idx) => {
    const key = addDays(todayKey, idx - 55);
    return { key, count: activityMap.get(key) ?? 0 };
  });

  return (
    <div className="max-w-5xl mx-auto px-6 sm:px-8 py-8 space-y-8">
      {/* En-tête éditorial sobre */}
      <div className="pb-6 border-b border-[#E6E4DD] dark:border-zinc-800 flex flex-wrap items-end justify-between gap-5">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2 text-xs text-[#78756E] dark:text-zinc-400">
            <span className="uppercase tracking-wider font-semibold text-[#1E40AF] dark:text-blue-400">
              {formatTodayFrench()}
            </span>
            <span>•</span>
            <span>{MODE_LABELS[preferences.revisionMode]}</span>
            <span>•</span>
            <span className="tabular-nums">{preferences.maxSessionsPerDay} chapitres max/jour</span>
          </div>

          <h1 className="font-editorial text-3xl sm:text-4xl font-semibold tracking-tight text-[#1C1B18] dark:text-zinc-100">
            {todaySessions.length > 0
              ? `${todaySessions.length} chapitre${todaySessions.length > 1 ? 's' : ''} au programme`
              : 'Programme du jour à jour'}
          </h1>

          <div className="flex items-center gap-3 text-xs text-[#5C5952] dark:text-zinc-400">
            {totalTodayPlan > 0 ? (
              <>
                <div className="w-36 h-1.5 rounded-full bg-[#EAE7DF] dark:bg-zinc-800 overflow-hidden">
                  <div
                    className="h-full bg-[#1E40AF] dark:bg-blue-500 transition-all duration-300"
                    style={{ width: `${todayPct}%` }}
                  />
                </div>
                <span className="tabular-nums font-medium">
                  {completedTodayInPlan}/{totalTodayPlan} terminé(s) aujourd&apos;hui
                </span>
              </>
            ) : (
              <span>
                {stats.todayCompletedCount > 0
                  ? `${stats.todayCompletedCount} session(s) validée(s) aujourd'hui.`
                  : 'Importe tes polycopiés PDF pour générer tes fiches, flashcards et planning SM-2.'}
              </span>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            onClick={onOpenImport}
            className="px-3.5 py-2 rounded-lg bg-white dark:bg-zinc-900 border border-[#D8D5CD] dark:border-zinc-700 hover:bg-[#F1EFE9] dark:hover:bg-zinc-800 text-[#1C1B18] dark:text-zinc-100 text-xs sm:text-sm font-medium flex items-center gap-2 transition-colors"
          >
            <FilePlus2 className="w-4 h-4 text-[#5C5952] dark:text-zinc-400" />
            Importer un PDF
          </button>

          {todaySessions.length > 0 && (
            <button
              onClick={onStartDailySession}
              className="px-4 py-2 rounded-lg bg-[#1C1B18] dark:bg-zinc-100 hover:bg-[#32302B] dark:hover:bg-white text-white dark:text-zinc-900 text-xs sm:text-sm font-semibold flex items-center gap-2 transition-colors"
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              Démarrer la session
            </button>
          )}

          {expressCourse && (
            <button
              onClick={() => onOpenCourse(expressCourse.id)}
              title={`Ouvrir le chapitre prioritaire : ${expressCourse.title}`}
              className="px-3.5 py-2 rounded-lg border border-[#1E40AF]/30 dark:border-blue-500/40 bg-[#DCE7F9]/50 dark:bg-blue-950/40 hover:bg-[#DCE7F9] text-[#1E40AF] dark:text-blue-300 text-xs sm:text-sm font-semibold flex items-center gap-1.5 transition-colors"
            >
              <Zap className="w-3.5 h-3.5" />
              Révision express
            </button>
          )}
        </div>
      </div>

      {/* Indicateurs clés compacts */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="p-4 rounded-xl bg-white dark:bg-zinc-900 border border-[#E6E4DD] dark:border-zinc-800">
          <div className="text-[11px] font-medium text-[#78756E] dark:text-zinc-400 flex items-center gap-1.5 uppercase tracking-wide">
            <Flame className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
            Régularité
          </div>
          <div className="text-2xl font-bold text-[#1C1B18] dark:text-zinc-100 mt-1.5 tabular-nums">
            {stats.streakDays}{' '}
            <span className="text-xs font-normal text-[#78756E] dark:text-zinc-400">
              jour{stats.streakDays > 1 ? 's' : ''}
            </span>
          </div>
        </div>

        <div className="p-4 rounded-xl bg-white dark:bg-zinc-900 border border-[#E6E4DD] dark:border-zinc-800">
          <div className="text-[11px] font-medium text-[#78756E] dark:text-zinc-400 uppercase tracking-wide">
            Reste aujourd&apos;hui
          </div>
          <div className="text-2xl font-bold text-[#1E40AF] dark:text-blue-400 mt-1.5 tabular-nums">
            {todaySessions.length}
          </div>
        </div>

        <div className="p-4 rounded-xl bg-white dark:bg-zinc-900 border border-[#E6E4DD] dark:border-zinc-800">
          <div className="text-[11px] font-medium text-[#78756E] dark:text-zinc-400 flex items-center gap-1 uppercase tracking-wide">
            <TrendingDown className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" />
            Priorité
          </div>
          <div className="text-sm font-semibold text-[#1C1B18] dark:text-zinc-100 mt-2 truncate tabular-nums">
            {hardestSubject ? `${hardestSubject.subject.name} (${hardestSubject.progressPct}%)` : '—'}
          </div>
        </div>

        <div className="p-4 rounded-xl bg-white dark:bg-zinc-900 border border-[#E6E4DD] dark:border-zinc-800 space-y-2">
          <div className="flex items-center justify-between text-[11px] font-medium text-[#78756E] dark:text-zinc-400 uppercase tracking-wide">
            <span>Maîtrise</span>
            <span className="text-emerald-700 dark:text-emerald-400 font-semibold tabular-nums">
              {masteryPct}%
            </span>
          </div>
          <div className="w-full h-1.5 rounded-full bg-[#EFECE5] dark:bg-zinc-800 overflow-hidden">
            <div
              className="h-full bg-emerald-600 dark:bg-emerald-500 transition-all duration-300"
              style={{ width: `${masteryPct}%` }}
            />
          </div>
          <div className="text-[11px] text-[#78756E] dark:text-zinc-400 tabular-nums">
            {masteredCount}/{courses.length} chapitres maîtrisés
          </div>
        </div>
      </div>

      {/* Sessions du jour (remontées avant la vue matières pour aller droit au but) */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-[#5C5952] dark:text-zinc-400 flex items-center gap-2">
            <Target className="w-4 h-4 text-[#1E40AF] dark:text-blue-400" />
            Feuille de route du jour
          </h2>
          <button
            onClick={onOpenPlanner}
            className="text-xs font-medium text-[#1E40AF] dark:text-blue-400 hover:underline flex items-center gap-1"
          >
            <Calendar className="w-3.5 h-3.5" />
            Calendrier semaine
          </button>
        </div>

        {courses.length === 0 ? (
          <div className="p-10 rounded-xl border border-dashed border-[#D8D5CD] dark:border-zinc-700 bg-white dark:bg-zinc-900 text-center space-y-3">
            <FilePlus2 className="w-7 h-7 text-[#5C5952] dark:text-zinc-400 mx-auto" />
            <div className="text-base font-semibold text-[#1C1B18] dark:text-zinc-100">
              Importe ton premier polycopié PDF
            </div>
            <p className="text-sm text-[#78756E] dark:text-zinc-400 max-w-md mx-auto">
              Revisia classe automatiquement le cours dans sa matière, estime la charge de travail,
              génère fiches &amp; flashcards et planifie tes rappels espacés.
            </p>
            <button
              onClick={onOpenImport}
              className="px-4 py-2 rounded-lg bg-[#1C1B18] dark:bg-zinc-100 hover:bg-[#32302B] dark:hover:bg-white text-white dark:text-zinc-900 text-sm font-medium inline-flex items-center gap-2"
            >
              <FilePlus2 className="w-4 h-4" />
              Importer un cours PDF
            </button>
          </div>
        ) : todaySessions.length === 0 ? (
          <div className="p-5 rounded-xl bg-white dark:bg-zinc-900 border border-[#E6E4DD] dark:border-zinc-800 flex items-center gap-3.5">
            <div className="w-9 h-9 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 flex items-center justify-center shrink-0">
              <BookCheck className="w-5 h-5 text-emerald-700 dark:text-emerald-400" />
            </div>
            <div>
              <div className="text-sm font-semibold text-[#1C1B18] dark:text-zinc-100">
                Aucune révision en attente aujourd&apos;hui
              </div>
              <div className="text-xs text-[#78756E] dark:text-zinc-400 mt-0.5">
                Consulte le calendrier semaine pour anticiper un chapitre ou ajuster tes disponibilités.
              </div>
            </div>
          </div>
        ) : (
          <div className="divide-y divide-[#EFECE5] dark:divide-zinc-800 rounded-xl bg-white dark:bg-zinc-900 border border-[#E6E4DD] dark:border-zinc-800 overflow-hidden">
            {todaySessions.map((session) => {
              const course = courses.find((c) => c.id === session.courseId);
              if (!course) return null;
              const subject = getSubject(session.subjectId);
              return (
                <div
                  key={session.courseId}
                  className="px-4 py-3.5 flex items-center justify-between gap-3 hover:bg-[#FAF9F6] dark:hover:bg-zinc-800/40 transition-colors group"
                >
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    {onToggleDoneToday && (
                      <button
                        type="button"
                        onClick={() => onToggleDoneToday(session.courseId)}
                        title="Marquer comme révisé aujourd'hui"
                        className="w-5 h-5 rounded border border-[#C9C5BA] dark:border-zinc-600 hover:border-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950/50 flex items-center justify-center shrink-0 transition-colors"
                      >
                        <Check className="w-3 h-3 text-transparent group-hover:text-emerald-600/60" />
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => onOpenCourse(session.courseId)}
                      className="min-w-0 flex-1 text-left space-y-1"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#5C5952] dark:text-zinc-300">
                          <span
                            className="w-2 h-2 rounded-full shrink-0"
                            style={{ backgroundColor: subject?.color || '#1E40AF' }}
                          />
                          {subject?.name ?? 'Sans matière'}
                        </span>
                        <span className="text-[11px] font-medium text-[#78756E] dark:text-zinc-400 flex items-center gap-1 tabular-nums">
                          <Clock className="w-3 h-3" />
                          {session.timeSlot}
                        </span>
                        {session.isOverdue && (
                          <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-amber-100/80 dark:bg-amber-950 text-amber-800 dark:text-amber-300 flex items-center gap-1">
                            <AlertCircle className="w-3 h-3" />
                            Reporté
                          </span>
                        )}
                      </div>
                      <div className="text-sm sm:text-base font-semibold text-[#1C1B18] dark:text-zinc-100 group-hover:text-[#1E40AF] dark:group-hover:text-blue-400 truncate transition-colors">
                        {course.title}
                      </div>
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => onOpenCourse(session.courseId)}
                    className="px-3 py-1.5 rounded-lg border border-[#E6E4DD] dark:border-zinc-700 bg-[#FAF9F6] dark:bg-zinc-800/80 hover:border-[#1E40AF] dark:hover:border-blue-500 text-xs font-medium text-[#1C1B18] dark:text-zinc-200 flex items-center gap-1.5 shrink-0 transition-colors"
                  >
                    Ouvrir
                    <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Progression par matière */}
      {subjectStats.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-[#5C5952] dark:text-zinc-400">
            Maîtrise par matière
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {subjectStats.map((st, idx) => (
              <div
                key={st.subjectId}
                className="p-4 rounded-xl bg-white dark:bg-zinc-900 border border-[#E6E4DD] dark:border-zinc-800 space-y-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 truncate">
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: st.subject.color || '#1E40AF' }}
                    />
                    <span className="text-sm font-semibold text-[#1C1B18] dark:text-zinc-100 truncate">
                      {st.subject.name}
                    </span>
                    {idx === 0 && st.progressPct < 75 && (
                      <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-rose-50 dark:bg-rose-950/70 text-rose-700 dark:text-rose-300 border border-rose-200/70 dark:border-rose-900">
                        Prioritaire
                      </span>
                    )}
                  </div>
                  <button
                    onClick={() => onOpenSubjectExam(st.subjectId)}
                    className="px-2.5 py-1 rounded-lg border border-[#E6E4DD] dark:border-zinc-700 hover:bg-[#F1EFE9] dark:hover:bg-zinc-800 text-[#1C1B18] dark:text-zinc-200 text-[11px] font-medium flex items-center gap-1.5 shrink-0 transition-colors"
                  >
                    <GraduationCap className="w-3.5 h-3.5 text-[#1E40AF] dark:text-blue-400" />
                    Partiel
                  </button>
                </div>

                <div className="w-full h-1.5 rounded-full bg-[#EFECE5] dark:bg-zinc-800 overflow-hidden">
                  <div
                    className={`h-full transition-all duration-300 ${
                      st.progressPct < 55
                        ? 'bg-rose-600'
                        : st.progressPct < 75
                          ? 'bg-amber-500'
                          : 'bg-emerald-600'
                    }`}
                    style={{ width: `${Math.max(4, st.progressPct)}%` }}
                  />
                </div>

                <div className="flex items-center justify-between text-[11px] text-[#78756E] dark:text-zinc-400 tabular-nums">
                  <span>
                    {st.masteredCount}/{st.totalCount} chapitre{st.totalCount > 1 ? 's' : ''} maîtrisé(s)
                    {st.subject.examDate ? ` • Partiel le ${st.subject.examDate}` : ''}
                  </span>
                  <span className="font-semibold text-[#1C1B18] dark:text-zinc-200">
                    {st.progressPct}%
                  </span>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Heatmap d'activité (8 dernières semaines) */}
      {courses.length > 0 && (
        <section className="p-4 rounded-xl bg-white dark:bg-zinc-900 border border-[#E6E4DD] dark:border-zinc-800 flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-0.5">
            <div className="text-xs font-semibold text-[#1C1B18] dark:text-zinc-100">
              Régularité sur les 8 dernières semaines
            </div>
            <div className="text-[11px] text-[#78756E] dark:text-zinc-400 tabular-nums">
              {stats.totalReviewsCompleted} session(s) complétée(s) au total
            </div>
          </div>
          <div className="grid grid-cols-14 gap-1">
            {heatmapDays.map((d) => (
              <div
                key={d.key}
                title={`${d.key} : ${d.count} révision(s)`}
                className={`w-3 h-3 rounded-[3px] ${
                  d.count === 0
                    ? 'bg-[#EFECE5] dark:bg-zinc-800'
                    : d.count === 1
                      ? 'bg-[#93C5FD] dark:bg-blue-900'
                      : d.count === 2
                        ? 'bg-[#3B82F6] dark:bg-blue-700'
                        : 'bg-[#1E40AF] dark:bg-blue-500'
                }`}
              />
            ))}
          </div>
        </section>
      )}
    </div>
  );
};
