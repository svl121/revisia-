import React, { useRef, useState } from 'react';
import { Cloud, Download, KeyRound, LogIn, LogOut, Palette, RotateCcw, Save, Trash2, Upload, X } from 'lucide-react';
import type { User } from 'firebase/auth';
import type { AppSettings, Course, Semester, StudyStats, Subject } from '../types';
import { loadTrashCourses, removeFromTrash, type TrashedCourse } from '../lib/storage';

interface SettingsModalProps {
  settings: AppSettings;
  firebaseUser: User | null;
  semesters?: Semester[];
  subjects?: Subject[];
  courses?: Course[];
  stats?: StudyStats;
  onImportBackup?: (backup: {
    semesters: Semester[];
    subjects: Subject[];
    courses: Course[];
    stats?: StudyStats;
  }) => void;
  onRestoreCourse?: (course: Course) => void;
  onSave: (next: AppSettings) => void;
  onFirebaseLogin: (email: string, password: string, register: boolean) => Promise<void>;
  onFirebaseLogout: () => Promise<void>;
  onClose: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  settings,
  firebaseUser,
  semesters = [],
  subjects = [],
  courses = [],
  stats,
  onImportBackup,
  onRestoreCourse,
  onSave,
  onFirebaseLogin,
  onFirebaseLogout,
  onClose,
}) => {
  const [draft, setDraft] = useState<AppSettings>(settings);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [authError, setAuthError] = useState('');
  const [authLoading, setAuthLoading] = useState(false);
  const [backupMsg, setBackupMsg] = useState<string | null>(null);
  const [trashList, setTrashList] = useState<TrashedCourse[]>(() => loadTrashCourses());
  const backupInputRef = useRef<HTMLInputElement | null>(null);

  const activeTheme = draft.theme ?? (draft.darkMode ? 'dark' : 'light');

  const handleExportBackup = () => {
    const payload = {
      version: 1,
      exportedAt: new Date().toISOString(),
      semesters,
      subjects,
      courses,
      stats,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `revisia-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setBackupMsg(`Sauvegarde exportée (${courses.length} chapitre(s)).`);
  };

  const handleRestoreBackup = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !onImportBackup) return;
    try {
      const parsed = JSON.parse(await file.text());
      if (!Array.isArray(parsed.courses) || !Array.isArray(parsed.subjects)) {
        throw new Error('Format de sauvegarde invalide.');
      }
      onImportBackup({
        semesters: Array.isArray(parsed.semesters) ? parsed.semesters : [],
        subjects: parsed.subjects,
        courses: parsed.courses,
        stats: parsed.stats,
      });
      setBackupMsg(`Sauvegarde restaurée (${parsed.courses.length} chapitre(s)).`);
    } catch (err) {
      setBackupMsg(err instanceof Error ? err.message : 'Impossible de lire le fichier.');
    }
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    onSave(draft);
    onClose();
  };

  const handleAuth = async (register: boolean) => {
    setAuthError('');
    setAuthLoading(true);
    try {
      onSave(draft);
      await onFirebaseLogin(email, password, register);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Erreur Firebase Auth');
    } finally {
      setAuthLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl border border-[#E6E4DD] w-full max-w-2xl max-h-[90vh] overflow-y-auto shadow-xl">
        <div className="px-6 py-4 border-b border-[#E6E4DD] flex items-center justify-between sticky top-0 bg-white">
          <h2 className="text-base font-bold text-[#1f1f1f]">Paramètres &amp; Clés API</h2>
          <button onClick={onClose} className="p-1 rounded hover:bg-[#f1f1ef] text-[#787774]">
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSave} className="p-6 space-y-6">
          {/* Gemini API */}
          <section className="space-y-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-[#1f1f1f]">
              <KeyRound className="w-4 h-4 text-[#1E40AF]" />
              Google Gemini API
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div className="md:col-span-2 space-y-1">
                <label className="text-xs font-medium text-[#5c5b57]">Clé API Gemini</label>
                <input
                  type="password"
                  value={draft.geminiApiKey}
                  onChange={(e) => setDraft({ ...draft, geminiApiKey: e.target.value })}
                  placeholder="AIza..."
                  className="w-full px-3 py-2 rounded-lg border border-[#E6E4DD] text-sm"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-[#5c5b57]">Modèle</label>
                <select
                  value={draft.geminiModel}
                  onChange={(e) => setDraft({ ...draft, geminiModel: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-[#E6E4DD] text-sm bg-white"
                >
                  <option value="gemini-3.5-flash-lite">Gemini 3.5 Flash Lite (Recommandé)</option>
                  <option value="gemini-3.5-flash">Gemini 3.5 Flash</option>
                  <option value="gemini-3.5-pro">Gemini 3.5 Pro</option>
                </select>
              </div>
            </div>
          </section>

          {/* Apparence : Clair / Sépia / Sombre */}
          <section className="space-y-2.5 pt-4 border-t border-[#E6E4DD]">
            <div className="flex items-center gap-2 text-sm font-semibold text-[#1f1f1f]">
              <Palette className="w-4 h-4 text-[#1E40AF]" />
              Thème de lecture
            </div>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { id: 'light', label: 'Papier Clair' },
                  { id: 'sepia', label: 'Parchemin Sépia' },
                  { id: 'dark', label: 'Encre Sombre' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() =>
                    setDraft({
                      ...draft,
                      theme: opt.id,
                      darkMode: opt.id === 'dark',
                    })
                  }
                  className={`py-2 px-3 rounded-lg border text-xs font-medium transition-colors ${
                    activeTheme === opt.id
                      ? 'bg-[#1C1B18] text-white border-[#1C1B18]'
                      : 'bg-[#FAF9F6] border-[#E6E4DD] text-[#5C5952] hover:bg-[#F1EFE9]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </section>

          {/* Sauvegarde complète JSON */}
          <section className="space-y-2.5 pt-4 border-t border-[#E6E4DD]">
            <div className="text-sm font-semibold text-[#1f1f1f]">
              Sauvegarde locale (.revisia.json)
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleExportBackup}
                className="px-3 py-1.5 rounded-lg border border-[#E6E4DD] bg-[#FAF9F6] hover:bg-[#F1EFE9] text-xs font-medium flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                Exporter toute la bibliothèque
              </button>
              <input
                ref={backupInputRef}
                type="file"
                accept=".json"
                onChange={handleRestoreBackup}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => backupInputRef.current?.click()}
                className="px-3 py-1.5 rounded-lg border border-[#E6E4DD] bg-[#FAF9F6] hover:bg-[#F1EFE9] text-xs font-medium flex items-center gap-1.5"
              >
                <Upload className="w-3.5 h-3.5" />
                Restaurer une sauvegarde
              </button>
            </div>
            {backupMsg && <div className="text-xs text-[#1E40AF] font-medium">{backupMsg}</div>}
          </section>

          {/* Corbeille 30 jours */}
          {trashList.length > 0 && onRestoreCourse && (
            <section className="space-y-2.5 pt-4 border-t border-[#E6E4DD]">
              <div className="flex items-center gap-2 text-sm font-semibold text-[#1f1f1f]">
                <Trash2 className="w-4 h-4 text-[#78756E]" />
                Corbeille (conservée 30 jours)
              </div>
              <div className="space-y-1.5 max-h-40 overflow-y-auto">
                {trashList.map((item) => (
                  <div
                    key={item.course.id}
                    className="px-3 py-2 rounded-lg bg-[#FAF9F6] border border-[#E6E4DD] flex items-center justify-between gap-2 text-xs"
                  >
                    <span className="truncate font-medium text-[#1C1B18]">{item.course.title}</span>
                    <button
                      type="button"
                      onClick={() => {
                        onRestoreCourse(item.course);
                        removeFromTrash(item.course.id);
                        setTrashList(loadTrashCourses());
                      }}
                      className="px-2.5 py-1 rounded-md bg-white border border-[#E6E4DD] hover:border-[#1E40AF] text-[#1E40AF] font-medium flex items-center gap-1 shrink-0"
                    >
                      <RotateCcw className="w-3 h-3" />
                      Restaurer
                    </button>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Firebase */}
          <section className="space-y-3 pt-4 border-t border-[#E6E4DD]">
            <div className="flex items-center gap-2 text-sm font-semibold text-[#1f1f1f]">
              <Cloud className="w-4 h-4 text-emerald-600" />
              Synchronisation Cloud Firebase (optionnelle)
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {(
                [
                  ['apiKey', 'API Key'],
                  ['authDomain', 'Auth Domain'],
                  ['projectId', 'Project ID'],
                  ['storageBucket', 'Storage Bucket'],
                  ['messagingSenderId', 'Messaging Sender ID'],
                  ['appId', 'App ID'],
                ] as const
              ).map(([field, label]) => (
                <div key={field} className="space-y-1">
                  <label className="text-xs font-medium text-[#5c5b57]">{label}</label>
                  <input
                    type="text"
                    value={draft.firebase[field]}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        firebase: { ...draft.firebase, [field]: e.target.value },
                      })
                    }
                    className="w-full px-3 py-1.5 rounded-lg border border-[#E6E4DD] text-xs"
                  />
                </div>
              ))}
            </div>

            {/* Connexion utilisateur Firebase */}
            <div className="p-4 rounded-xl bg-[#f7f7f5] border border-[#E6E4DD] space-y-3">
              {firebaseUser ? (
                <div className="flex items-center justify-between">
                  <div className="text-xs text-[#1f1f1f]">
                    Connecté en tant que <span className="font-semibold">{firebaseUser.email}</span>
                  </div>
                  <button
                    type="button"
                    onClick={onFirebaseLogout}
                    className="px-3 py-1.5 rounded-lg bg-white border border-[#E6E4DD] text-xs font-medium flex items-center gap-1.5 hover:bg-rose-50 hover:text-rose-700"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    Déconnexion
                  </button>
                </div>
              ) : (
                <div className="space-y-2.5">
                  <div className="text-xs font-medium text-[#5c5b57]">
                    Connexion compte Firebase (pour synchroniser tes cours multi-appareils)
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <input
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="Email"
                      className="px-3 py-1.5 rounded-lg border border-[#E6E4DD] bg-white text-xs"
                    />
                    <input
                      type="password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Mot de passe"
                      className="px-3 py-1.5 rounded-lg border border-[#E6E4DD] bg-white text-xs"
                    />
                  </div>
                  {authError && <div className="text-xs text-rose-600">{authError}</div>}
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={authLoading || !email || !password}
                      onClick={() => handleAuth(false)}
                      className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-medium flex items-center gap-1.5 disabled:opacity-50"
                    >
                      <LogIn className="w-3.5 h-3.5" />
                      Se connecter
                    </button>
                    <button
                      type="button"
                      disabled={authLoading || !email || !password}
                      onClick={() => handleAuth(true)}
                      className="px-3 py-1.5 rounded-lg bg-white border border-[#E6E4DD] text-xs font-medium disabled:opacity-50"
                    >
                      Créer un compte
                    </button>
                  </div>
                </div>
              )}
            </div>
          </section>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg border border-[#E6E4DD] text-sm font-medium text-[#5c5b57]"
            >
              Annuler
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-lg bg-[#1C1B18] dark:bg-zinc-100 hover:bg-[#32302B] dark:hover:bg-white text-white text-sm font-medium flex items-center gap-1.5"
            >
              <Save className="w-4 h-4" />
              Enregistrer
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
