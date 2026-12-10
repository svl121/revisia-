import { GoogleGenAI, Type } from '@google/genai';
import type {
  ChatMessage,
  Course,
  FlashcardItem,
  FlashSheet,
  LearningActivityType,
  LearningBundle,
  QuizQuestion,
  Subject,
} from '../types';

export const DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash-lite';
const FALLBACK_MODELS = ['gemini-3.5-flash-lite', 'gemini-3.5-flash', 'gemini-3.5-pro'];

function getClient(apiKey: string): GoogleGenAI {
  const cleanKey = apiKey.trim();
  if (!cleanKey) {
    throw new Error('Clé API Gemini manquante. Configure-la dans Paramètres ou dans .env.');
  }
  return new GoogleGenAI({ apiKey: cleanKey });
}

function isTransientError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return (
    msg.includes('503') ||
    msg.includes('429') ||
    msg.includes('UNAVAILABLE') ||
    msg.includes('high demand') ||
    msg.includes('RESOURCE_EXHAUSTED')
  );
}

/**
 * Appelle Gemini avec retry automatique (backoff) et fallback de modèle en cas de 503/429.
 */
async function generateWithRetry(
  ai: GoogleGenAI,
  preferredModel: string,
  params: Omit<Parameters<GoogleGenAI['models']['generateContent']>[0], 'model'>
) {
  const primary = preferredModel || DEFAULT_GEMINI_MODEL;
  const candidates = [primary, ...FALLBACK_MODELS.filter((m) => m !== primary)];
  let lastError: unknown;

  for (let attempt = 0; attempt < 4; attempt++) {
    const modelToUse = candidates[Math.min(attempt, candidates.length - 1)];
    try {
      return await ai.models.generateContent({
        model: modelToUse,
        ...params,
      });
    } catch (err) {
      lastError = err;
      if (!isTransientError(err) || attempt === 3) break;
      const delayMs = 1200 * (attempt + 1);
      await new Promise((res) => setTimeout(res, delayMs));
    }
  }

  if (isTransientError(lastError)) {
    throw new Error(
      'Serveurs Google Gemini temporairement saturés (503). Réessaie dans quelques secondes.'
    );
  }
  throw lastError;
}

function makeId(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * Détection locale rapide d'une matière (ex: "UE2", "UE 2", nom exact) dans le titre ou le début du PDF.
 */
export function matchSubjectLocally(
  fileName: string,
  rawText: string,
  existingSubjects: Subject[]
): string | null {
  const normalize = (s: string) =>
    s
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]/g, '');

  const normFile = normalize(fileName);
  const normHead = normalize(rawText.slice(0, 4000));

  // Trier par nom le plus long d'abord pour éviter qu'un nom court matche avant un nom précis
  const sorted = [...existingSubjects].sort((a, b) => b.name.length - a.name.length);
  for (const sub of sorted) {
    const normSub = normalize(sub.name);
    if (!normSub) continue;
    if (normFile.includes(normSub) || normHead.includes(normSub)) {
      return sub.id;
    }
  }
  return null;
}

/**
 * Analyse un PDF importé pour proposer automatiquement la bonne matière,
 * estimer la difficulté et la durée optimale de révision (en minutes).
 */
export async function analyzePdfForImport(
  apiKey: string,
  model: string,
  fileName: string,
  rawText: string,
  existingSubjects: Subject[]
): Promise<{
  suggestedTitle: string;
  matchedSubjectId: string | null;
  suggestedSubjectName: string;
  estimatedDifficulty: 'easy' | 'medium' | 'hard';
  estimatedMinutes: number;
  difficultyReason: string;
}> {
  const localMatchId = matchSubjectLocally(fileName, rawText, existingSubjects);
  const ai = getClient(apiKey);
  const sample = rawText.slice(0, 30000);
  const subjectList = existingSubjects.map((s) => `${s.id}: ${s.name}`).join('\n');

  const response = await generateWithRetry(ai, model, {
    contents: `Nom du fichier : "${fileName}"\n\nMatières existantes :\n${subjectList || '(Aucune matière encore créée)'}\n\nDébut du contenu du PDF :\n${sample}`,
    config: {
      systemInstruction:
        "Tu analyses un cours universitaire (médecine, droit, sciences humaines, UE1/UE2/UE3...). LIS ATTENTIVEMENT le nom du fichier et le début du PDF pour identifier la matière exacte (attention aux numéros d'UE comme UE1 vs UE2 vs UE3). Choisis l'ID exact de la matière existante qui correspond le mieux (ou null si aucune ne convient, auquel cas propose un nom de nouvelle matière). Estime aussi librement la difficulté ('easy', 'medium', 'hard') et la durée de révision adaptée en minutes (ex: 60, 90, 120, 180).",
      maxOutputTokens: 2048,
      responseMimeType: 'application/json',
      responseJsonSchema: {
        type: Type.OBJECT,
        properties: {
          suggestedTitle: { type: Type.STRING },
          matchedSubjectId: { type: Type.STRING, nullable: true },
          suggestedSubjectName: { type: Type.STRING },
          estimatedDifficulty: { type: Type.STRING },
          estimatedMinutes: { type: Type.INTEGER },
          difficultyReason: { type: Type.STRING },
        },
        propertyOrdering: [
          'suggestedTitle',
          'matchedSubjectId',
          'suggestedSubjectName',
          'estimatedDifficulty',
          'estimatedMinutes',
          'difficultyReason',
        ],
      },
    },
  });

  const parsed = JSON.parse(response.text || '{}') as {
    suggestedTitle?: string;
    matchedSubjectId?: string | null;
    suggestedSubjectName?: string;
    estimatedDifficulty?: string;
    estimatedMinutes?: number;
    difficultyReason?: string;
  };

  const aiMatchedId = existingSubjects.find((s) => s.id === parsed.matchedSubjectId)?.id ?? null;
  const validSubject = localMatchId ?? aiMatchedId;
  const diff =
    parsed.estimatedDifficulty === 'easy' || parsed.estimatedDifficulty === 'hard'
      ? parsed.estimatedDifficulty
      : 'medium';

  return {
    suggestedTitle: parsed.suggestedTitle || fileName.replace(/\.pdf$/i, ''),
    matchedSubjectId: validSubject,
    suggestedSubjectName: parsed.suggestedSubjectName || 'Nouvelle matière',
    estimatedDifficulty: diff,
    estimatedMinutes: Math.max(30, Math.min(300, parsed.estimatedMinutes || 90)),
    difficultyReason: parsed.difficultyReason || '',
  };
}

/**
 * Génère des fiches de révision structurées uniquement à partir du cours fourni.
 */
export async function generateFlashSheets(
  apiKey: string,
  model: string,
  courseTitle: string,
  rawText: string
): Promise<FlashSheet[]> {
  const ai = getClient(apiKey);
  const fullText = rawText.slice(0, 500000);

  const response = await generateWithRetry(ai, model, {
    contents: `Cours : "${courseTitle}"\n\nContenu complet du cours :\n${fullText}\n\nGénère 1 à 4 fiches de révision structurées couvrant l'ensemble des notions importantes de ce cours.`,
    config: {
      systemInstruction:
        "Tu es un professeur expert en Médecine, Droit et Sciences humaines. Tu crées des fiches de révision synthétiques, rigoureuses et fidèles UNIQUEMENT au texte du cours fourni. N'invente aucune information absente du cours. Rédige en français clair.",
      maxOutputTokens: 8192,
      responseMimeType: 'application/json',
      responseJsonSchema: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            title: { type: Type.STRING },
            summary: { type: Type.STRING },
            outline: { type: Type.ARRAY, items: { type: Type.STRING } },
            keyConcepts: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  term: { type: Type.STRING },
                  definition: { type: Type.STRING },
                },
                propertyOrdering: ['term', 'definition'],
              },
            },
            pitfalls: { type: Type.ARRAY, items: { type: Type.STRING } },
          },
          propertyOrdering: ['title', 'summary', 'outline', 'keyConcepts', 'pitfalls'],
        },
      },
    },
  });

  const parsed = JSON.parse(response.text || '[]') as Array<{
    title: string;
    summary: string;
    outline: string[];
    keyConcepts: Array<{ term: string; definition: string }>;
    pitfalls: string[];
  }>;

  const now = Date.now();
  return parsed.map((item) => ({
    id: makeId('sheet'),
    title: item.title,
    summary: item.summary,
    outline: item.outline ?? [],
    keyConcepts: item.keyConcepts ?? [],
    pitfalls: item.pitfalls ?? [],
    customNotes: '',
    updatedAt: now,
  }));
}

/**
 * Génère exactement `count` flashcards Recto/Verso ciblées sur le cours.
 */
export async function generateFlashcards(
  apiKey: string,
  model: string,
  courseTitle: string,
  rawText: string,
  count = 10
): Promise<FlashcardItem[]> {
  const ai = getClient(apiKey);
  const fullText = rawText.slice(0, 500000);

  const response = await generateWithRetry(ai, model, {
    contents: `Cours : "${courseTitle}"\n\nContenu du cours :\n${fullText}\n\nGénère exactement ${count} flashcards Recto/Verso (terme ou question précise au recto, réponse/définition claire et exacte au verso) basées uniquement sur ce cours.`,
    config: {
      systemInstruction:
        "Tu crées des flashcards de mémorisation active (style Anki) fidèles UNIQUEMENT au cours fourni. En français.",
      maxOutputTokens: 8192,
      responseMimeType: 'application/json',
      responseJsonSchema: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            front: { type: Type.STRING },
            back: { type: Type.STRING },
          },
          propertyOrdering: ['front', 'back'],
        },
      },
    },
  });

  const parsed = JSON.parse(response.text || '[]') as Array<{ front: string; back: string }>;
  const now = Date.now();
  return parsed.slice(0, count).map((c) => ({
    id: makeId('fc'),
    front: c.front,
    back: c.back,
    isCustom: false,
    nextDueAt: now,
  }));
}

/**
 * Génère des QCM détaillés avec justification et citation du cours.
 */
export async function generateQuizQuestions(
  apiKey: string,
  model: string,
  courseTitle: string,
  rawText: string,
  count = 8,
  difficulty: 'easy' | 'medium' | 'hard' = 'medium'
): Promise<QuizQuestion[]> {
  const ai = getClient(apiKey);
  const fullText = rawText.slice(0, 500000);
  const diffLabel =
    difficulty === 'easy'
      ? 'FACILE (bases et définitions directes)'
      : difficulty === 'hard'
        ? 'DIFFICILE (pièges subtils, détails précis, niveau concours)'
        : 'MOYEN (compréhension et application)';

  const response = await generateWithRetry(ai, model, {
    contents: `Cours : "${courseTitle}"\nNiveau demandé : ${diffLabel}\n\nContenu du cours :\n${fullText}\n\nGénère exactement ${count} questions QCM de niveau ${difficulty} basées uniquement sur ce cours.`,
    config: {
      systemInstruction:
        "Tu crées des QCM d'examen exigeants UNIQUEMENT à partir du cours fourni. Chaque question a 4 propositions plausibles. Indique si elle est à choix unique ou multiple, les indices corrects (0 à 3), une explication détaillée et une citation du cours.",
      maxOutputTokens: 8192,
      responseMimeType: 'application/json',
      responseJsonSchema: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            question: { type: Type.STRING },
            options: { type: Type.ARRAY, items: { type: Type.STRING } },
            correctIndices: { type: Type.ARRAY, items: { type: Type.INTEGER } },
            isMultipleChoice: { type: Type.BOOLEAN },
            explanation: { type: Type.STRING },
            courseCitation: { type: Type.STRING },
            difficulty: { type: Type.STRING },
          },
          propertyOrdering: [
            'question',
            'options',
            'correctIndices',
            'isMultipleChoice',
            'explanation',
            'courseCitation',
            'difficulty',
          ],
        },
      },
    },
  });

  const parsed = JSON.parse(response.text || '[]') as Array<{
    question: string;
    options: string[];
    correctIndices: number[];
    isMultipleChoice: boolean;
    explanation: string;
    courseCitation: string;
    difficulty: string;
  }>;

  return parsed.map((q) => ({
    id: makeId('qcm'),
    question: q.question,
    options: q.options.slice(0, 5),
    correctIndices: q.correctIndices.filter((i) => i >= 0 && i < q.options.length),
    isMultipleChoice: Boolean(q.isMultipleChoice || q.correctIndices.length > 1),
    explanation: q.explanation,
    courseCitation: q.courseCitation,
    difficulty: q.difficulty === 'easy' || q.difficulty === 'hard' ? q.difficulty : 'medium',
  }));
}

/**
 * Génère un pack complet d'activités d'apprentissage variées (Vrai/Faux, Texte à trous,
 * Mini-jeu d'association, Cas pratique) + QCM si demandé.
 */
export async function generateLearningActivities(
  apiKey: string,
  model: string,
  courseTitle: string,
  rawText: string,
  activities: LearningActivityType[],
  countPerType = 5,
  difficulty: 'easy' | 'medium' | 'hard' = 'medium'
): Promise<{ quiz?: QuizQuestion[]; learning: Partial<LearningBundle> }> {
  const ai = getClient(apiKey);
  const fullText = rawText.slice(0, 500000);

  let quiz: QuizQuestion[] | undefined;
  if (activities.includes('qcm')) {
    quiz = await generateQuizQuestions(apiKey, model, courseTitle, rawText, countPerType, difficulty);
  }

  const nonQcm = activities.filter((a) => a !== 'qcm');
  if (nonQcm.length === 0) {
    return { quiz, learning: {} };
  }

  const requestedLabels = nonQcm.join(', ');
  const diffLabel =
    difficulty === 'easy'
      ? 'FACILE (notions essentielles)'
      : difficulty === 'hard'
        ? 'DIFFICILE (pièges, nuances, niveau concours)'
        : 'MOYEN (équilibré)';

  const response = await generateWithRetry(ai, model, {
    contents: `Cours : "${courseTitle}"\nDifficulté demandée : ${diffLabel}\n\nContenu :\n${fullText}\n\nGénère des exercices d'apprentissage variés de difficulté ${difficulty} UNIQUEMENT pour ces formats demandés : [${requestedLabels}] (${countPerType} éléments par format demandé, laisse les tableaux des formats non demandés vides).`,
    config: {
      systemInstruction:
        "Tu crées des exercices pédagogiques interactifs UNIQUEMENT à partir du cours fourni : 1) trueFalse (affirmations Vrai/Faux piégeuses), 2) fillBlanks (phrases du cours avec exactement '____' à la place du mot-clé à deviner), 3) matchingGames (mini-jeu de 5 paires terme <-> définition à relier), 4) openCases (mini cas pratique ou question de réflexion avec points clés attendus). En français.",
      maxOutputTokens: 8192,
      responseMimeType: 'application/json',
      responseJsonSchema: {
        type: Type.OBJECT,
        properties: {
          trueFalse: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                statement: { type: Type.STRING },
                isTrue: { type: Type.BOOLEAN },
                explanation: { type: Type.STRING },
              },
              propertyOrdering: ['statement', 'isTrue', 'explanation'],
            },
          },
          fillBlanks: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                sentenceWithBlank: { type: Type.STRING },
                answer: { type: Type.STRING },
                hint: { type: Type.STRING },
                explanation: { type: Type.STRING },
              },
              propertyOrdering: ['sentenceWithBlank', 'answer', 'hint', 'explanation'],
            },
          },
          matchingGames: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                title: { type: Type.STRING },
                pairs: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      left: { type: Type.STRING },
                      right: { type: Type.STRING },
                    },
                    propertyOrdering: ['left', 'right'],
                  },
                },
              },
              propertyOrdering: ['title', 'pairs'],
            },
          },
          openCases: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                prompt: { type: Type.STRING },
                expectedKeyPoints: { type: Type.ARRAY, items: { type: Type.STRING } },
                modelAnswer: { type: Type.STRING },
              },
              propertyOrdering: ['prompt', 'expectedKeyPoints', 'modelAnswer'],
            },
          },
        },
        propertyOrdering: ['trueFalse', 'fillBlanks', 'matchingGames', 'openCases'],
      },
    },
  });

  const parsed = JSON.parse(response.text || '{}') as {
    trueFalse?: Array<{ statement: string; isTrue: boolean; explanation: string }>;
    fillBlanks?: Array<{
      sentenceWithBlank: string;
      answer: string;
      hint?: string;
      explanation: string;
    }>;
    matchingGames?: Array<{ title: string; pairs: Array<{ left: string; right: string }> }>;
    openCases?: Array<{ prompt: string; expectedKeyPoints: string[]; modelAnswer: string }>;
  };

  return {
    quiz,
    learning: {
      ...(nonQcm.includes('true_false') && {
        trueFalse: (parsed.trueFalse ?? []).map((t) => ({ id: makeId('tf'), ...t })),
      }),
      ...(nonQcm.includes('fill_blank') && {
        fillBlanks: (parsed.fillBlanks ?? []).map((f) => ({ id: makeId('fb'), ...f })),
      }),
      ...(nonQcm.includes('matching') && {
        matchingGames: (parsed.matchingGames ?? []).map((m) => ({ id: makeId('mg'), ...m })),
      }),
      ...(nonQcm.includes('open_case') && {
        openCases: (parsed.openCases ?? []).map((o) => ({ id: makeId('oc'), ...o })),
      }),
    },
  };
}

/**
 * Mode Partiel : génère un examen complet multi-chapitres couvrant toute la matière.
 */
export async function generateSubjectExamQuiz(
  apiKey: string,
  model: string,
  subjectName: string,
  courses: Course[],
  questionCount = 15
): Promise<QuizQuestion[]> {
  const combined = courses
    .map((c) => `=== CHAPITRE : ${c.title} ===\n${(c.rawText || c.notesMarkdown).slice(0, 60000)}`)
    .join('\n\n')
    .slice(0, 500000);

  return generateQuizQuestions(
    apiKey,
    model,
    `PARTIEL GLOBAL — ${subjectName} (${courses.length} chapitres)`,
    combined,
    questionCount
  );
}

/**
 * Propose un ordre de repassage priorisé sur les chapitres d'une matière avant examen.
 */
export async function generateExamRepassageOrder(
  apiKey: string,
  model: string,
  subjectName: string,
  examDate: string,
  courses: Course[]
): Promise<
  Array<{
    courseId: string;
    courseTitle: string;
    priorityRank: number;
    recommendedMinutes: number;
    reason: string;
  }>
> {
  const ai = getClient(apiKey);
  const summary = courses.map((c) => ({
    courseId: c.id,
    title: c.title,
    status: c.reviewState.status,
    lastScore: c.reviewState.lastScore ?? null,
    repetitions: c.reviewState.repetitions,
    estimatedDifficulty: c.estimatedDifficulty ?? 'medium',
    estimatedMinutes: c.estimatedMinutes ?? 90,
  }));

  const response = await generateWithRetry(ai, model, {
    contents: `Matière : ${subjectName}\nDate d'examen : ${examDate}\nChapitres et état actuel :\n${JSON.stringify(summary, null, 2)}`,
    config: {
      systemInstruction:
        "Tu es un coach de révision stratégique. Classe les chapitres du plus prioritaire (rank 1) au moins urgent en fonction des scores faibles, chapitres non encore faits ('new'), difficulté estimée et date d'examen. Indique une durée de repassage conseillée en minutes et une explication concise.",
      maxOutputTokens: 4096,
      responseMimeType: 'application/json',
      responseJsonSchema: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            courseId: { type: Type.STRING },
            courseTitle: { type: Type.STRING },
            priorityRank: { type: Type.INTEGER },
            recommendedMinutes: { type: Type.INTEGER },
            reason: { type: Type.STRING },
          },
          propertyOrdering: [
            'courseId',
            'courseTitle',
            'priorityRank',
            'recommendedMinutes',
            'reason',
          ],
        },
      },
    },
  });

  return JSON.parse(response.text || '[]');
}

/**
 * Assistant IA strictement ancré sur les cours fournis.
 */
export async function askCourseAssistant(
  apiKey: string,
  model: string,
  question: string,
  coursesContext: Array<{ title: string; rawText: string; notesMarkdown: string }>,
  history: ChatMessage[]
): Promise<string> {
  const ai = getClient(apiKey);

  const contextBlock = coursesContext
    .map((c) => {
      const body = [c.rawText, c.notesMarkdown].filter(Boolean).join('\n').slice(0, 150000);
      return `=== COURS : ${c.title} ===\n${body}`;
    })
    .join('\n\n')
    .slice(0, 500000);

  const recentHistory = history
    .slice(-8)
    .map((m) => `${m.role === 'user' ? 'Étudiant' : 'Assistant'} : ${m.content}`)
    .join('\n');

  const prompt = [
    recentHistory ? `Historique récent :\n${recentHistory}\n` : '',
    `Question de l'étudiant : ${question}`,
  ]
    .filter(Boolean)
    .join('\n');

  const response = await generateWithRetry(ai, model, {
    contents: `CONTEXTE DES COURS AUTORISÉS :\n${contextBlock}\n\n${prompt}`,
    config: {
      systemInstruction:
        "Tu es l'assistant de révision intégré à Revisia. RÈGLE ABSOLUE : tu dois répondre UNIQUEMENT à partir du texte des cours fournis dans 'CONTEXTE DES COURS AUTORISÉS'. N'utilise JAMAIS de connaissances externes. Si l'information demandée n'apparaît pas dans les cours fournis, réponds clairement : 'Cette information ne figure pas dans tes cours sélectionnés.' Cite le titre du cours et les passages pertinents dans ta réponse. Réponds en français, de façon claire et structurée.",
      maxOutputTokens: 4096,
    },
  });

  return response.text || 'Aucune réponse générée.';
}

/**
 * Ajuste les fiches ou les QCM d'un cours selon une instruction utilisateur.
 */
export async function adjustCourseMaterialWithAI(
  apiKey: string,
  model: string,
  target: 'sheets' | 'quiz',
  instruction: string,
  courseTitle: string,
  rawText: string,
  currentSheets: FlashSheet[],
  currentQuiz: QuizQuestion[]
): Promise<{ sheets?: FlashSheet[]; quiz?: QuizQuestion[] }> {
  const ai = getClient(apiKey);
  const fullText = rawText.slice(0, 400000);

  if (target === 'sheets') {
    const response = await ai.models.generateContent({
      model: model || DEFAULT_GEMINI_MODEL,
      contents: `Cours : "${courseTitle}"\n\nTexte source :\n${fullText}\n\nFiches actuelles (JSON) :\n${JSON.stringify(currentSheets)}\n\nInstruction : "${instruction}"`,
      config: {
        systemInstruction:
          "Tu modifies des fiches de révision selon l'instruction de l'étudiant, tout en restant 100% fidèle au texte source du cours.",
        maxOutputTokens: 8192,
        responseMimeType: 'application/json',
        responseJsonSchema: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING },
              summary: { type: Type.STRING },
              outline: { type: Type.ARRAY, items: { type: Type.STRING } },
              keyConcepts: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    term: { type: Type.STRING },
                    definition: { type: Type.STRING },
                  },
                  propertyOrdering: ['term', 'definition'],
                },
              },
              pitfalls: { type: Type.ARRAY, items: { type: Type.STRING } },
            },
            propertyOrdering: ['title', 'summary', 'outline', 'keyConcepts', 'pitfalls'],
          },
        },
      },
    });

    const parsed = JSON.parse(response.text || '[]') as Array<{
      title: string;
      summary: string;
      outline: string[];
      keyConcepts: Array<{ term: string; definition: string }>;
      pitfalls: string[];
    }>;

    const now = Date.now();
    return {
      sheets: parsed.map((item, idx) => ({
        id: currentSheets[idx]?.id ?? makeId('sheet'),
        title: item.title,
        summary: item.summary,
        outline: item.outline ?? [],
        keyConcepts: item.keyConcepts ?? [],
        pitfalls: item.pitfalls ?? [],
        customNotes: currentSheets[idx]?.customNotes ?? '',
        updatedAt: now,
      })),
    };
  }

  const response = await generateWithRetry(ai, model, {
    contents: `Cours : "${courseTitle}"\n\nTexte source :\n${fullText}\n\nQCM actuels (JSON) :\n${JSON.stringify(currentQuiz)}\n\nInstruction : "${instruction}"`,
    config: {
      systemInstruction:
        "Tu modifies ou complètes une série de QCM selon l'instruction de l'étudiant, uniquement à partir du texte source du cours.",
      maxOutputTokens: 8192,
      responseMimeType: 'application/json',
      responseJsonSchema: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            question: { type: Type.STRING },
            options: { type: Type.ARRAY, items: { type: Type.STRING } },
            correctIndices: { type: Type.ARRAY, items: { type: Type.INTEGER } },
            isMultipleChoice: { type: Type.BOOLEAN },
            explanation: { type: Type.STRING },
            courseCitation: { type: Type.STRING },
            difficulty: { type: Type.STRING },
          },
          propertyOrdering: [
            'question',
            'options',
            'correctIndices',
            'isMultipleChoice',
            'explanation',
            'courseCitation',
            'difficulty',
          ],
        },
      },
    },
  });

  const parsed = JSON.parse(response.text || '[]') as Array<{
    question: string;
    options: string[];
    correctIndices: number[];
    isMultipleChoice: boolean;
    explanation: string;
    courseCitation: string;
    difficulty: string;
  }>;

  return {
    quiz: parsed.map((q, idx) => ({
      id: currentQuiz[idx]?.id ?? makeId('qcm'),
      question: q.question,
      options: q.options.slice(0, 5),
      correctIndices: q.correctIndices.filter((i) => i >= 0 && i < q.options.length),
      isMultipleChoice: Boolean(q.isMultipleChoice || q.correctIndices.length > 1),
      explanation: q.explanation,
      courseCitation: q.courseCitation,
      difficulty: q.difficulty === 'easy' || q.difficulty === 'hard' ? q.difficulty : 'medium',
    })),
  };
}
