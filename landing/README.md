# Site vitrine d'Abide

Site statique (HTML, CSS, un petit fichier JavaScript), sans build ni dépendance.
Refonte complète du 2026-12-23.

En ligne : `https://www.toabide.online/` (Vercel, dossier `landing/` du dépôt).

## Fichiers

- `index.html` : accueil
- `faq.html` : questions fréquentes (liée depuis les Réglages de l'app)
- `privacy.html`, `terms.html`, `delete-account.html` : pages légales. **Leur texte ne change
  jamais sans décision de l'utilisateur**, seul l'habillage a été refait.
- `styles.css` : tout le style ; `site.js` : menu mobile, onglets, bandeau des jeûnes
- `assets/fonts` : Outfit (titres), DM Sans (textes), Lora italique (versets seulement),
  licence libre OFL, hébergées ici : aucun appel à Google Fonts
- `assets/app` : vraies captures de l'app (données de démonstration, mode invité)
- `assets/img` : photos, logo, favicon, image de partage, QR code
- `_reference/modele-style.jpg` : modèle de style, exclu du déploiement (`.vercelignore`)
- `app-ads.txt` : AdMob, ne pas toucher ; `vercel.json` : voir tasks/lessons.md (2026-07-27)

L'en-tête, le pied de page et les icônes sont recopiés dans les cinq pages : une
modification du menu se fait dans les cinq fichiers.

## Voir le site en local

`npx vite landing --port 5211` depuis la racine du projet, puis http://localhost:5211/.
Un double-clic sur `index.html` ne suffit pas : les bords déchirés ne s'affichent pas.

## Le bandeau du haut

Il annonce le jeûne en cours, ou celui qui commence dans les 14 jours, avec les mêmes règles
que `src/data/fastingCalendar.js`. Sinon il affiche le texte par défaut.

## Chiffres à tenir à jour dans `index.html` et `faq.html`

23 versions de la Bible (5 en français, 13 en anglais, 5 en espagnol), 14 parcours,
3 langues, 7 polices, Guide à 50 messages par jour avec le premium, paliers de parrainage
10, 25 et 50.

## Photos

Toutes viennent de Pexels (licence gratuite, usage commercial permis, crédit facultatif).
Ne jamais présenter ces personnes comme des utilisateurs d'Abide ni leur prêter un
témoignage. Page d'origine : `https://www.pexels.com/photo/<numéro>/`

| Fichier | Numéro | Fichier | Numéro |
|---|---|---|---|
| choeur, partage | 30550589 | cercle-priere | 6860385 |
| trois-amies | 30689318 | etude-groupe | 6860826 |
| lecture-herbe | 34221789 | duo-bible | 6860458 |
| femme-bible | 6860853 | famille | 7951660 |
| priere-homme | 7468222 | assemblee | 8815020 |
| banc-telephone | 6146929 | ecoute | 3767420 |
| bougies | 30696770 | bible-matin | 22711045 |
