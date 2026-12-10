# Revisia — Application de révisions pour études de médecine

Application desktop Windows (Electron, React, TypeScript) conçue pour centraliser l'import de polycopiés PDF, l'annotation et l'occlusion de schémas, la répétition espacée (SM-2) et la préparation aux partiels.

## Fonctionnalités principales
- **Import & Annotation PDF** : extraction de texte (`pdfjs-dist`), stockage binaire local (`IndexedDB`), glisser-déposer global, surlignage, post-it et caches d'occlusion sur schémas avec compteur de révélation.
- **Vue partagée PDF | Fiche** : lecture du polycopié à gauche et révision des fiches, flashcards ou exercices à droite.
- **Fiches & Rétention** : fiches de synthèse éditables, mode « Fiche Bristol » paginé, impression propre, lecture vocale (`fr-FR`), estimation de rétention (courbe 14 jours) et checklist des pièges clés.
- **Flashcards SM-2 & Anki** : répétition espacée évolutive par carte, mode saisie active, raccourcis clavier (`Espace`, `1/2/3`), import/export compatible Anki (`.txt` tabulé).
- **Entraînement & Partiels** : QCM, Vrai/Faux, Texte à trous, Paires, Cas pratiques, mode « Rejouer mes erreurs », chrono concours `30s/question`, méthode Feynman, partiel blanc chronométré configurable, glossaire A–Z par matière et checklist anti-pièges transversale.
- **Planification & Ergonomie** : calendrier hebdomadaire automatique, rééquilibrage des retards, timer Pomodoro (anneau SVG + notifications Windows), recherche plein texte (`Ctrl+K`), mode Focus Zen (`Ctrl+Shift+F`), 3 thèmes (*Papier Clair*, *Parchemin Sépia*, *Encre Sombre*), sauvegarde complète `.revisia.json` et corbeille 30 jours.

## Stack technique
- **Desktop** : Electron 45 + `electron-builder`
- **Frontend** : React 19, TypeScript, Tailwind CSS v4, Vite 8, `lucide-react`
- **PDF & Stockage** : `pdfjs-dist`, `IndexedDB`, `localStorage`, Firebase (optionnel)
- **IA** : Google Gemini API (`@google/genai`)

## Installation & lancement
```bash
npm install
cp .env.example .env
npm run electron:dev
```

Pour compiler l'exécutable Windows :
```bash
npm run electron:build
```

## Confidentialité
Les clés API (Gemini, Firebase) sont stockées uniquement en local (`.env` ou paramètres de l'application) et ne sont jamais incluses dans le dépôt Git.
