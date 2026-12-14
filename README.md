# Formation IA avec Claude

Application web installable (PWA), en ligne et hors ligne, sans dépendance ni compilation.

## Contenu
- 6 modules / 16 leçons (≈ 2 h 30) : bases, prompting avancé, skills/MCP/connecteurs, Claude Code et agents, API et automatisation, projet final.
- 16 quiz (réponses mélangées), 8 ateliers d'écriture, 7 missions terrain.
- Labo de prompts, révisions espacées, mémo (glossaire + modèles), XP, niveaux, badges.
- Correction par Claude (optionnelle) avec ta clé API : Opus 5.5 par défaut, Sonnet 5.5 ou Haiku 5.5 au choix.

## Lancer en local
Il faut passer par un petit serveur web (le mode hors ligne ne marche pas en ouvrant directement le fichier) :
    python3 -m http.server 8000
puis ouvrir http://localhost:8000

## Héberger gratuitement (GitHub Pages)
1. Créer un dépôt GitHub, y mettre le contenu de ce dossier.
2. Settings → Pages → Source : « Deploy from a branch », branche main, dossier / (root).
3. Ouvrir l'adresse donnée, puis « Installer l'application » (Android/PC) ou Partager → « Sur l'écran d'accueil » (iPhone).

## Mettre à jour
Modifier les fichiers, puis changer `VERSION` dans sw.js : l'appli proposera « Mettre à jour ».

## Sécurité
- CSP stricte (aucun script externe, connexions limitées à api.anthropic.com).
- Tout texte saisi ou renvoyé par l'API est échappé avant affichage.
- Clé API stockée uniquement sur l'appareil, jamais exportée ; option « ne pas mémoriser ».
- Import de sauvegarde validé et assaini (types, tailles, clés dangereuses).
