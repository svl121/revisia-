import { initializeApp, getApps, deleteApp, type FirebaseApp } from 'firebase/app';
import {
  getAuth,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signOut,
  onAuthStateChanged,
  type User,
} from 'firebase/auth';
import { getFirestore, doc, getDoc, setDoc } from 'firebase/firestore';
import type {
  AppSettings,
  Course,
  DayAvailability,
  FirebaseSettings,
  Semester,
  StudyStats,
  Subject,
} from '../types';
import { DEFAULT_GEMINI_MODEL } from './gemini';
import { toDateKey } from './scheduler';

const STORAGE_KEYS = {
  SETTINGS: 'revisia_settings_v1',
  SEMESTERS: 'revisia_semesters_v1',
  SUBJECTS: 'revisia_subjects_v1',
  COURSES: 'revisia_courses_v1',
  STATS: 'revisia_stats_v1',
};

export const DEFAULT_SEMESTER_ID = 'sem_default';

export function getDefaultDayAvailability(freeDays: number[]): Record<number, DayAvailability> {
  const map: Record<number, DayAvailability> = {};
  for (let d = 0; d <= 6; d++) {
    map[d] = {
      enabled: freeDays.includes(d),
      startTime: '09:00',
      endTime: '20:00',
      blockedIntervals: [],
    };
  }
  return map;
}

export function getDefaultSettings(): AppSettings {
  const defaultFreeDays = [1, 3, 5, 6, 0];
  return {
    geminiApiKey: import.meta.env.VITE_GEMINI_API_KEY || '',
    geminiModel: DEFAULT_GEMINI_MODEL,
    darkMode: false,
    firebase: {
      apiKey: import.meta.env.VITE_FIREBASE_API_KEY || '',
      authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || '',
      projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || '',
      storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || '',
      messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || '',
      appId: import.meta.env.VITE_FIREBASE_APP_ID || '',
    },
    preferences: {
      freeDays: defaultFreeDays,
      dayAvailability: getDefaultDayAvailability(defaultFreeDays),
      maxSessionsPerDay: 3,
      revisionMode: 'balanced',
    },
  };
}

export function loadSettings(): AppSettings {
  const defaults = getDefaultSettings();
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.SETTINGS);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<AppSettings>;
    const legacyModels = new Set(['gemini-3-flash-preview', 'gemini-2.5-flash', '']);
    const resolvedModel =
      parsed.geminiModel && !legacyModels.has(parsed.geminiModel)
        ? parsed.geminiModel
        : defaults.geminiModel;

    const mergedPrefs = { ...defaults.preferences, ...(parsed.preferences || {}) };
    if (!mergedPrefs.dayAvailability) {
      mergedPrefs.dayAvailability = getDefaultDayAvailability(mergedPrefs.freeDays);
    }

    return {
      geminiApiKey: parsed.geminiApiKey || defaults.geminiApiKey,
      geminiModel: resolvedModel,
      darkMode: Boolean(parsed.darkMode),
      theme: parsed.theme ?? (parsed.darkMode ? 'dark' : 'light'),
      firebase: { ...defaults.firebase, ...(parsed.firebase || {}) },
      preferences: mergedPrefs,
    };
  } catch {
    return defaults;
  }
}

export function saveSettings(settings: AppSettings): void {
  localStorage.setItem(STORAGE_KEYS.SETTINGS, JSON.stringify(settings));
}

export function loadLocalWorkspace(): {
  semesters: Semester[];
  subjects: Subject[];
  courses: Course[];
} {
  const defaultSemester: Semester = {
    id: DEFAULT_SEMESTER_ID,
    name: 'Année 1 — Semestre 1',
    createdAt: Date.now(),
  };

  try {
    const semRaw = localStorage.getItem(STORAGE_KEYS.SEMESTERS);
    const sRaw = localStorage.getItem(STORAGE_KEYS.SUBJECTS);
    const cRaw = localStorage.getItem(STORAGE_KEYS.COURSES);

    const semesters: Semester[] = semRaw ? (JSON.parse(semRaw) as Semester[]) : [defaultSemester];
    if (semesters.length === 0) semesters.push(defaultSemester);

    const rawSubjects: Subject[] = sRaw ? (JSON.parse(sRaw) as Subject[]) : [];
    const subjects = rawSubjects.map((s) => ({
      ...s,
      semesterId: s.semesterId || semesters[0].id,
    }));

    const courses: Course[] = cRaw ? (JSON.parse(cRaw) as Course[]) : [];
    return { semesters, subjects, courses };
  } catch {
    return { semesters: [defaultSemester], subjects: [], courses: [] };
  }
}

export function saveLocalWorkspace(
  semesters: Semester[],
  subjects: Subject[],
  courses: Course[]
): void {
  localStorage.setItem(STORAGE_KEYS.SEMESTERS, JSON.stringify(semesters));
  localStorage.setItem(STORAGE_KEYS.SUBJECTS, JSON.stringify(subjects));
  localStorage.setItem(STORAGE_KEYS.COURSES, JSON.stringify(courses));
}

export function loadStudyStats(): StudyStats {
  const today = toDateKey(new Date());
  const fallback: StudyStats = {
    streakDays: 0,
    totalReviewsCompleted: 0,
    todayCompletedCount: 0,
    todayDateKey: today,
  };
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.STATS);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as StudyStats;
    if (parsed.todayDateKey !== today) {
      return {
        ...parsed,
        todayCompletedCount: 0,
        todayDateKey: today,
      };
    }
    return parsed;
  } catch {
    return fallback;
  }
}

export function saveStudyStats(stats: StudyStats): void {
  localStorage.setItem(STORAGE_KEYS.STATS, JSON.stringify(stats));
}

export function isFirebaseConfigured(cfg: FirebaseSettings): boolean {
  return Boolean(cfg.apiKey && cfg.projectId && cfg.appId);
}

let activeApp: FirebaseApp | null = null;

export async function initFirebaseClient(cfg: FirebaseSettings): Promise<FirebaseApp | null> {
  if (!isFirebaseConfigured(cfg)) return null;
  if (activeApp) {
    await deleteApp(activeApp);
    activeApp = null;
  }
  const existing = getApps().find((a) => a.name === 'revisia');
  if (existing) {
    await deleteApp(existing);
  }
  activeApp = initializeApp(cfg, 'revisia');
  return activeApp;
}

export function subscribeFirebaseAuth(
  app: FirebaseApp,
  callback: (user: User | null) => void
): () => void {
  const auth = getAuth(app);
  return onAuthStateChanged(auth, callback);
}

export async function firebaseLogin(app: FirebaseApp, email: string, password: string): Promise<User> {
  const auth = getAuth(app);
  const cred = await signInWithEmailAndPassword(auth, email, password);
  return cred.user;
}

export async function firebaseRegister(app: FirebaseApp, email: string, password: string): Promise<User> {
  const auth = getAuth(app);
  const cred = await createUserWithEmailAndPassword(auth, email, password);
  return cred.user;
}

export async function firebaseLogout(app: FirebaseApp): Promise<void> {
  const auth = getAuth(app);
  await signOut(auth);
}

export async function syncWorkspaceToCloud(
  app: FirebaseApp,
  uid: string,
  semesters: Semester[],
  subjects: Subject[],
  courses: Course[]
): Promise<void> {
  const db = getFirestore(app);
  await setDoc(
    doc(db, 'users', uid, 'revisia', 'workspace'),
    {
      semesters,
      subjects,
      courses,
      updatedAt: Date.now(),
    },
    { merge: true }
  );
}

export async function loadWorkspaceFromCloud(
  app: FirebaseApp,
  uid: string
): Promise<{ semesters: Semester[]; subjects: Subject[]; courses: Course[] } | null> {
  const db = getFirestore(app);
  const snap = await getDoc(doc(db, 'users', uid, 'revisia', 'workspace'));
  if (!snap.exists()) return null;
  const data = snap.data() as {
    semesters?: Semester[];
    subjects?: Subject[];
    courses?: Course[];
  };
  return {
    semesters: data.semesters ?? [],
    subjects: data.subjects ?? [],
    courses: data.courses ?? [],
  };
}

const TRASH_KEY = 'revisia_trash_v1';
const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;

export interface TrashedCourse {
  course: Course;
  deletedAt: number;
}

export function loadTrashCourses(): TrashedCourse[] {
  try {
    const raw = localStorage.getItem(TRASH_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as TrashedCourse[];
    const now = Date.now();
    const valid = parsed.filter((t) => now - t.deletedAt < THIRTY_DAYS_MS);
    if (valid.length !== parsed.length) {
      localStorage.setItem(TRASH_KEY, JSON.stringify(valid));
    }
    return valid;
  } catch {
    return [];
  }
}

export function moveToTrash(course: Course): void {
  const list = loadTrashCourses().filter((t) => t.course.id !== course.id);
  list.unshift({ course, deletedAt: Date.now() });
  localStorage.setItem(TRASH_KEY, JSON.stringify(list.slice(0, 30)));
}

export function removeFromTrash(courseId: string): void {
  const list = loadTrashCourses().filter((t) => t.course.id !== courseId);
  localStorage.setItem(TRASH_KEY, JSON.stringify(list));
}
