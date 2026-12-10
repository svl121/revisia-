export type RevisionMode = 'balanced' | 'intensive' | 'gentle';

export interface BlockedInterval {
  id: string;
  start: string; // HH:MM
  end: string;   // HH:MM
  label?: string;
}

export interface DayAvailability {
  enabled: boolean;
  startTime: string; // ex: "09:00"
  endTime: string;   // ex: "20:00"
  blockedIntervals: BlockedInterval[];
}

export interface StudyPreferences {
  /** Jours libres de la semaine : 0 = Dimanche, 1 = Lundi, ..., 6 = Samedi */
  freeDays: number[];
  /** Configuration horaire par jour (clé 0..6) */
  dayAvailability: Record<number, DayAvailability>;
  /** Nombre maximum de cours à réviser par jour libre */
  maxSessionsPerDay: number;
  /** Type de révision */
  revisionMode: RevisionMode;
  /** Date d'examen cible globale (optionnelle) */
  targetExamDate?: string;
}

export interface FirebaseSettings {
  apiKey: string;
  authDomain: string;
  projectId: string;
  storageBucket: string;
  messagingSenderId: string;
  appId: string;
}

export interface AppSettings {
  geminiApiKey: string;
  geminiModel: string;
  darkMode: boolean;
  theme?: 'light' | 'sepia' | 'dark';
  firebase: FirebaseSettings;
  preferences: StudyPreferences;
}

export interface StudyStats {
  streakDays: number;
  lastStudyDate?: string;
  totalReviewsCompleted: number;
  todayCompletedCount: number;
  todayDateKey: string;
}

export interface Semester {
  id: string;
  name: string; // ex: "Année 1 — Semestre 1"
  createdAt: number;
}

export interface Subject {
  id: string;
  semesterId: string;
  name: string;
  color: string;
  icon: string;
  examDate?: string;
  examHistory?: Array<{ date: string; scorePct: number; questionCount: number }>;
  createdAt: number;
}

export interface KeyConcept {
  term: string;
  definition: string;
}

export interface FlashcardItem {
  id: string;
  front: string;
  back: string;
  isCustom?: boolean;
  /** Timestamp (ms) à partir duquel la carte doit être reproposée */
  nextDueAt: number;
  lastRating?: 'hard' | 'medium' | 'easy';
  intervalDays?: number;
  easeFactor?: number;
  repetitions?: number;
}

export interface FlashSheet {
  id: string;
  title: string;
  summary: string;
  keyConcepts: KeyConcept[];
  pitfalls: string[];
  outline: string[];
  customNotes: string;
  updatedAt: number;
}

export interface QuizQuestion {
  id: string;
  question: string;
  options: string[];
  correctIndices: number[];
  isMultipleChoice: boolean;
  explanation: string;
  courseCitation: string;
  difficulty: 'easy' | 'medium' | 'hard';
}

export type LearningActivityType =
  | 'qcm'
  | 'true_false'
  | 'fill_blank'
  | 'matching'
  | 'open_case';

export interface TrueFalseItem {
  id: string;
  statement: string;
  isTrue: boolean;
  explanation: string;
}

export interface FillBlankItem {
  id: string;
  sentenceWithBlank: string; // utilise "____" pour le trou
  answer: string;
  hint?: string;
  explanation: string;
}

export interface MatchingGame {
  id: string;
  title: string;
  pairs: Array<{ left: string; right: string }>;
}

export interface OpenCaseItem {
  id: string;
  prompt: string;
  expectedKeyPoints: string[];
  modelAnswer: string;
}

export interface LearningBundle {
  trueFalse: TrueFalseItem[];
  fillBlanks: FillBlankItem[];
  matchingGames: MatchingGame[];
  openCases: OpenCaseItem[];
}

export interface PdfAnnotation {
  id: string;
  page: number;
  type: 'highlight' | 'hide' | 'note';
  /** Coordonnées normalisées 0..1 */
  x: number;
  y: number;
  width: number;
  height: number;
  color: string;
  note?: string;
}

export type ReviewStatus = 'new' | 'learning' | 'review' | 'mastered';

export interface ReviewState {
  easeFactor: number;
  intervalDays: number;
  repetitions: number;
  /** Format YYYY-MM-DD */
  nextReviewDate: string;
  lastReviewDate?: string;
  lastScore?: number;
  status: ReviewStatus;
  /** Si l'utilisateur a déplacé manuellement ce cours dans le calendrier */
  manualScheduledDate?: string;
  manualTimeSlot?: string; // ex: "14:00"
  manualDurationMinutes?: number;
  /** Jours (YYYY-MM-DD) où ce cours a été coché comme fait */
  completedDates?: string[];
  /** Si true, le cours a été retiré manuellement du calendrier */
  unscheduled?: boolean;
}

export interface Course {
  id: string;
  subjectId: string;
  title: string;
  sourceFileName?: string;
  sourceType: 'pdf' | 'manual';
  hasStoredPdf?: boolean;
  pdfAnnotations?: PdfAnnotation[];
  rawText: string;
  notesMarkdown: string;
  sheets: FlashSheet[];
  flashcards?: FlashcardItem[];
  quiz: QuizQuestion[];
  learning?: LearningBundle;
  estimatedMinutes?: number;
  estimatedDifficulty?: 'easy' | 'medium' | 'hard';
  difficultyReason?: string;
  reviewState: ReviewState;
  createdAt: number;
  updatedAt: number;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: number;
  scope?: 'course' | 'subject' | 'all';
}

export interface PlannedSession {
  date: string; // YYYY-MM-DD
  timeSlot: string; // ex: "14:00 - 16:00"
  durationMinutes: number;
  courseId: string;
  courseTitle: string;
  subjectId: string;
  isOverdue: boolean;
  isCompleted: boolean;
  isManual: boolean;
  priorityScore: number;
}

export interface ElectronAPI {
  openPdfDialog: () => Promise<Array<{ name: string; path: string; data: string }>>;
  minimizeWindow?: () => Promise<void>;
  maximizeWindow?: () => Promise<void>;
  closeWindow?: () => Promise<void>;
  isElectron: boolean;
}

declare global {
  interface Window {
    electronAPI?: ElectronAPI;
  }
}
