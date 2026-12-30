# STREET FURY '91

Un jeu de combat d'arcade 1v1 style 1991 (CPS-1 / Neo Geo) en pixel-art procédural, HTML5 Canvas 16:9 (`640×360`), modules ES et synthèse Web Audio — zéro asset externe, zéro étape de build.

## Fonctionnalités

- **4 combattants équilibrés** : `RYUJI` (`KARATÉ` · `ONDE`), `VOLT` (`BOXE` · `ÉLAN`), `KIRA` (`KICKBOX` · `VORTEX`) et `IRON` (`COLOSSE` · `SÉISME`), chacun avec sa pose, sa palette, ses statistiques (`FOR`, `VIT`, `PV`) et son coup spécial renforcé à 100 % de jauge.
- **3 arènes d'arcade** : `PORT DE NUIT`, `TOIT CRÉPUSCULE` et `DOJO LANTERNE`, enchaînées en échelle Arcade (`1J vs CPU`) avec 3 niveaux de difficulté (`FACILE`, `NORMAL`, `DIF.`).
- **Mode 2 joueurs local** : affrontement direct (`2J LOCAL`) sur le même clavier.
- **Sensations d'arcade 1991** : rounds au meilleur des 3 (`99` s), garde arrière avec dégâts de blocage, balayette basse, *hitstop*, secousse d'écran, barres de vie avec jauge fantôme, compteur de combos et combat démo IA vs IA sur l'écran titre. Les tenues gagnent des bandes de combat puis des traces d'usure au fil des arènes de l'échelle Arcade.
- **Audio Web Audio FM/CPS-1** : effets de coups, parades, spéciaux, grognements et cris synthétisés à l'impact, gong de round, K.O. et 3 musiques rythmées propres à chaque arène.
- **Statistiques locales** : suivi persistant (`localStorage`) des victoires, défaites, meilleur combo et titres d'arcade.

## Commandes

| Action | Joueur 1 (`1J vs CPU` / `2J LOCAL`) | Joueur 2 (`2J LOCAL`) | Tactile / Mobile |
| --- | --- | --- | --- |
| Déplacement | `A` / `D` (ou `←` / `→` en solo) | `←` / `→` | `◀` / `▶` |
| Sauter | `W` (ou `↑` en solo) | `↑` | `▲` |
| S'accroupir / Garde basse | `S` (ou `↓` en solo) | `↓` | `▼` |
| Poing | `F` (ou `Z` en solo) | `J` ou `1` (pavé num.) | `P` |
| Pied / Balayette basse | `G` (ou `X` en solo) | `K` ou `2` (pavé num.) | `K` |
| Coup spécial | `H` (ou `C` en solo) | `L` ou `3` (pavé num.) | `SP` |
| Pause / Reprendre | `P` ou `Échap` (ou bouton `PAUSE`) | `P` ou `Échap` | `PAUSE` |
| Couper / Activer le son | Bouton `SON ON` / `SON OFF` | Bouton `SON ON` / `SON OFF` | `SON ON` / `SON OFF` |

> Astuce : maintenez la direction opposée à l'adversaire pour **bloquer**.

## Lancer en local

Nécessite Node.js (ou n'importe quel serveur HTTP statique) :

```bash
npm run dev
```

Puis ouvrez l'URL affichée (par défaut `http://localhost:3000`).

Avec Python 3 :

```bash
python3 -m http.server 3000
```

Vérifier la syntaxe des modules JavaScript :

```bash
npm run check
```

## Déployer sur Vercel

Le projet est 100 % statique et inclut `vercel.json` (`cleanUrls: true` et en-têtes de sécurité standards).

```bash
npx vercel --prod
```

Ou importez le dépôt sur [vercel.com/new](https://vercel.com/new) avec le preset **Other**, sans commande de build et avec `.` comme dossier de sortie.

## Structure du projet

```text
street-fury-91/
├── index.html        # Borne arcade, HUD, sélection, bandeaux et câblage ES module
├── styles.css        # Châssis CRT 16:9, scanlines, vignette et contrôles tactiles
├── vercel.json       # Configuration statique Vercel & en-têtes HTTP
├── package.json      # Manifeste ES module & scripts dev / check
└── src/
    ├── constants.js  # Palette, états, modes, combattants, arènes et frame data
    ├── fighters.js   # Rendu pixel-art articulé des combattants et portraits
    ├── game.js       # Boucle fixe, hitboxes, IA, combos, spéciaux et rounds
    ├── audio.js      # Synthétiseur Web Audio rétro et musiques d'arènes
    └── storage.js    # Persistance localStorage des statistiques et du son
```
