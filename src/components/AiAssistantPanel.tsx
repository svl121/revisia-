import React, { useState } from 'react';
import { Loader2, Send, Sparkles, Wand2, X } from 'lucide-react';
import type { ChatMessage, Course } from '../types';

interface AiAssistantPanelProps {
  activeCourse: Course | null;
  allCourses: Course[];
  onClose: () => void;
  onAskQuestion: (
    question: string,
    scope: 'course' | 'subject' | 'all',
    history: ChatMessage[]
  ) => Promise<string>;
  onAdjustCourseMaterial: (
    course: Course,
    target: 'sheets' | 'quiz',
    instruction: string
  ) => Promise<void>;
}

export const AiAssistantPanel: React.FC<AiAssistantPanelProps> = ({
  activeCourse,
  allCourses,
  onClose,
  onAskQuestion,
  onAdjustCourseMaterial,
}) => {
  const [mode, setMode] = useState<'chat' | 'adjust'>('chat');
  const [scope, setScope] = useState<'course' | 'subject' | 'all'>(activeCourse ? 'course' : 'all');
  const [adjustTarget, setAdjustTarget] = useState<'sheets' | 'quiz'>('sheets');
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome',
      role: 'assistant',
      content:
        "Pose-moi n'importe quelle question : je réponds uniquement à partir de tes cours importés. Tu peux aussi passer en mode « Ajuster » pour modifier tes fiches ou QCM.",
      timestamp: Date.now(),
    },
  ]);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    const prompt = input.trim();
    if (!prompt || loading) return;

    setInput('');
    const userMsg: ChatMessage = {
      id: `u_${Date.now()}`,
      role: 'user',
      content: prompt,
      timestamp: Date.now(),
      scope,
    };
    setMessages((prev) => [...prev, userMsg]);
    setLoading(true);

    try {
      if (mode === 'adjust' && activeCourse) {
        await onAdjustCourseMaterial(activeCourse, adjustTarget, prompt);
        setMessages((prev) => [
          ...prev,
          {
            id: `a_${Date.now()}`,
            role: 'assistant',
            content: `${adjustTarget === 'sheets' ? 'Fiches' : 'QCM'} du cours « ${activeCourse.title} » mis à jour selon ta demande.`,
            timestamp: Date.now(),
          },
        ]);
      } else {
        const effectiveScope = activeCourse ? scope : 'all';
        const answer = await onAskQuestion(prompt, effectiveScope, messages);
        setMessages((prev) => [
          ...prev,
          {
            id: `a_${Date.now()}`,
            role: 'assistant',
            content: answer,
            timestamp: Date.now(),
          },
        ]);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erreur IA inconnue';
      setMessages((prev) => [
        ...prev,
        {
          id: `err_${Date.now()}`,
          role: 'assistant',
          content: `Erreur : ${msg}`,
          timestamp: Date.now(),
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <aside className="w-92 shrink-0 bg-white dark:bg-zinc-900 border-l border-[#E6E4DD] dark:border-zinc-800 flex flex-col h-screen transition-colors">
      {/* Header */}
      <div className="px-4 py-3 border-b border-[#E6E4DD] dark:border-zinc-800 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-[#1E40AF] dark:text-blue-400" />
          <span className="text-sm font-semibold text-[#1C1B18] dark:text-zinc-100">Assistant Cours</span>
        </div>
        <button
          onClick={onClose}
          className="p-1 rounded hover:bg-[#F1EFE9] dark:hover:bg-zinc-800 text-[#78756E] dark:text-zinc-400"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Mode & Scope */}
      <div className="px-3 py-2.5 bg-[#F8F7F4] dark:bg-zinc-950/50 border-b border-[#E6E4DD] dark:border-zinc-800 space-y-2">
        <div className="grid grid-cols-2 gap-1 p-0.5 rounded-lg bg-[#EAE7DF] dark:bg-zinc-800">
          <button
            onClick={() => setMode('chat')}
            className={`py-1 rounded-md text-xs font-medium transition-colors ${
              mode === 'chat'
                ? 'bg-white dark:bg-zinc-900 text-[#1C1B18] dark:text-zinc-100 shadow-2xs'
                : 'text-[#5C5952] dark:text-zinc-400'
            }`}
          >
            Questions (Cours)
          </button>
          <button
            disabled={!activeCourse}
            onClick={() => setMode('adjust')}
            className={`py-1 rounded-md text-xs font-medium transition-colors flex items-center justify-center gap-1 disabled:opacity-40 ${
              mode === 'adjust'
                ? 'bg-white dark:bg-zinc-900 text-[#1C1B18] dark:text-zinc-100 shadow-2xs'
                : 'text-[#5C5952] dark:text-zinc-400'
            }`}
          >
            <Wand2 className="w-3 h-3" />
            Ajuster
          </button>
        </div>

        {mode === 'chat' ? (
          <select
            value={activeCourse ? scope : 'all'}
            onChange={(e) => setScope(e.target.value as 'course' | 'subject' | 'all')}
            className="w-full px-2.5 py-1.5 rounded-md border border-[#E6E4DD] dark:border-zinc-700 bg-white dark:bg-zinc-800 text-xs text-[#1C1B18] dark:text-zinc-200"
          >
            {activeCourse && <option value="course">Cours actif : {activeCourse.title}</option>}
            {activeCourse && <option value="subject">Toute la matière</option>}
            <option value="all">Tous mes cours ({allCourses.length})</option>
          </select>
        ) : (
          <select
            value={adjustTarget}
            onChange={(e) => setAdjustTarget(e.target.value as 'sheets' | 'quiz')}
            className="w-full px-2.5 py-1.5 rounded-md border border-[#E6E4DD] dark:border-zinc-700 bg-white dark:bg-zinc-800 text-xs text-[#1C1B18] dark:text-zinc-200"
          >
            <option value="sheets">Ajuster les Fiches de ce cours</option>
            <option value="quiz">Ajuster les QCM de ce cours</option>
          </select>
        )}
      </div>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto p-3.5 space-y-3">
        {messages.map((m) => (
          <div
            key={m.id}
            className={`p-3 rounded-xl text-xs leading-relaxed whitespace-pre-wrap ${
              m.role === 'user'
                ? 'bg-[#1C1B18] dark:bg-zinc-100 text-white dark:text-zinc-900 ml-6'
                : 'bg-[#FAF9F6] dark:bg-zinc-800 text-[#1C1B18] dark:text-zinc-200 border border-[#E6E4DD] dark:border-zinc-700 mr-4'
            }`}
          >
            {m.content}
          </div>
        ))}
        {loading && (
          <div className="p-3 rounded-xl bg-[#FAF9F6] dark:bg-zinc-800 border border-[#E6E4DD] dark:border-zinc-700 mr-4 flex items-center gap-2 text-xs text-[#78756E] dark:text-zinc-400">
            <Loader2 className="w-3.5 h-3.5 animate-spin text-[#1E40AF] dark:text-blue-400" />
            {mode === 'adjust' ? 'Modification en cours...' : 'Analyse de tes cours...'}
          </div>
        )}
      </div>

      {/* Actions rapides 1 clic */}
      {mode === 'chat' && !loading && (
        <div className="px-3 pt-2 flex flex-wrap gap-1.5 border-t border-[#E6E4DD] dark:border-zinc-800 bg-[#FAF9F6] dark:bg-zinc-950/30">
          {[
            { label: 'Simplifier', prompt: 'Explique-moi ce cours simplement avec une analogie concrète.' },
            { label: 'Mnémotechnique', prompt: 'Donne-moi des moyens mnémotechniques efficaces pour retenir les notions clés de ce cours.' },
            { label: '5 pièges', prompt: 'Liste les 5 pièges ou confusions les plus fréquents en examen sur ce cours.' },
          ].map((chip) => (
            <button
              key={chip.label}
              type="button"
              onClick={() => setInput(chip.prompt)}
              className="px-2 py-1 rounded-md border border-[#E6E4DD] dark:border-zinc-700 bg-white dark:bg-zinc-900 hover:border-[#1E40AF] text-[11px] font-medium text-[#4A4843] dark:text-zinc-300 transition-colors"
            >
              {chip.label}
            </button>
          ))}
        </div>
      )}

      {/* Input */}
      <form onSubmit={handleSend} className="p-3 border-t border-[#E6E4DD] dark:border-zinc-800 flex items-center gap-2">
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder={
            mode === 'adjust'
              ? 'Ex: Rends les QCM plus durs sur la partie 2...'
              : 'Pose une question sur tes cours...'
          }
          className="flex-1 px-3 py-2 rounded-lg border border-[#E6E4DD] dark:border-zinc-700 bg-[#FAF9F6] dark:bg-zinc-800 text-xs text-[#1C1B18] dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-[#1E40AF]/20"
        />
        <button
          type="submit"
          disabled={loading || !input.trim()}
          className="p-2 rounded-lg bg-[#1C1B18] dark:bg-zinc-100 hover:bg-[#32302B] dark:hover:bg-white disabled:opacity-50 text-white dark:text-zinc-900"
        >
          <Send className="w-4 h-4" />
        </button>
      </form>
    </aside>
  );
};
