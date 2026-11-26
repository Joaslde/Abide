# Mises à jour à distance (OTA)

Mise en place le 26 novembre 2026, active à partir de la version Play Store 1.7.

## Ce qui peut partir en OTA, et ce qui ne le peut pas

| En OTA (sans Play Store) | Toujours par le Play Store |
|---|---|
| Écrans, composants Vue, styles | Ajout ou mise à jour d'un plugin Capacitor |
| Textes et traductions | Passage à une nouvelle version de Capacitor |
| Logique JavaScript (stores, corrections de bugs) | Permissions Android, icône, nom de l'app |
| Images et sons inclus dans `dist/` | Toute modification de `capacitor.config.json` |
| | Tout ce qui est dans `android/` |

Règle Google Play (Device and Network Abuse) : le JavaScript exécuté dans la WebView
peut être mis à jour hors du Play Store, à condition de ne pas permettre d'enfreindre
les règles Google Play. Une mise à jour OTA ne doit donc jamais ajouter de collecte de
données, de publicité ou de fonction de paiement non déclarée.

## Comment ça marche

- Plugin `@capgo/capacitor-updater` en mode manuel, auto-hébergé : aucune adresse
  Capgo n'est configurée, rien n'est envoyé chez Capgo (`updateUrl`, `channelUrl` et
  `statsUrl` sont vides dans `capacitor.config.json`).
- Chaque mise à jour vise une seule version native (`versionCode`) et vit dans
  `ota/android/<versionCode>/` sur R2. Une app en 1.7 (versionCode 9) ne lit que
  `ota/android/9/manifest.json`.
- Numérotation : `<versionCode>.<n>`, par exemple `9.1`, `9.2`. La version d'origine
  (celle du Play Store) compte comme `9.0`.
- L'app vérifie au démarrage (après 15 s) puis à chaque retour au premier plan, au
  plus une fois par heure, **en Wi-Fi seulement** (une mise à jour pèse environ 12 Mo).
- La mise à jour s'applique **au prochain lancement** de l'app, jamais en cours
  d'utilisation.
- Si la nouvelle version plante au démarrage (pas de `notifyAppReady` en 10 s), le
  plugin revient tout seul à la version précédente.
- Quand une nouvelle version Play Store est installée, les mises à jour OTA
  précédentes sont effacées (`resetWhenUpdate`).

## Sécurité

- Chaque mise à jour est chiffrée (AES-128) et signée avec la clé privée RSA-2048
  `.ota-keys/ota_private.pem`. L'app embarque la clé publique et refuse toute mise à
  jour qui n'est pas signée par cette clé.
- **La clé privée n'est pas dans git.** Elle doit être sauvegardée hors du dépôt
  (gestionnaire de mots de passe ou coffre). Si elle est perdue, aucune mise à jour
  OTA n'est possible avant une nouvelle version Play Store avec une nouvelle clé. Si
  elle fuite, quelqu'un pourrait pousser du code dans l'app : il faut alors publier
  une version Play Store avec une nouvelle clé.
- Le chiffrement n'empêche pas de lire le code (la clé publique est dans l'app) : il
  garantit seulement que la mise à jour vient de nous.

## Publier une mise à jour

1. Faire les corrections, les tester sur téléphone, les commiter.
2. Préparer sans rien envoyer :
   ```
   node scripts/ota-release.js
   ```
   Le script compile, assemble `dist/` (sans la Bible intégrée ni les fichiers web
   seuls), chiffre, signe, puis **revérifie localement** comme le fera le téléphone.
   Résultat dans `dist-ota/`.
3. Publier (envoie le zip puis le manifeste sur R2) :
   ```
   node scripts/ota-release.js --skip-build --upload --seq <n>
   ```
4. Sur un téléphone en Wi-Fi : ouvrir l'app, attendre 15 s, la fermer complètement,
   la rouvrir. La mise à jour est appliquée.

## Revenir en arrière

Publier une nouvelle mise à jour avec un numéro supérieur, construite depuis le commit
précédent (`git checkout <commit>`, puis `node scripts/ota-release.js`). Le numéro ne
redescend jamais : une app n'installe que des numéros plus grands que le sien.
