/**
 * Script : ota-keys.js
 * Crée la paire de clés RSA-2048 qui signe les mises à jour à distance (OTA).
 *
 *  - Clé PRIVÉE : .ota-keys/ota_private.pem (ignorée par git). Elle signe chaque
 *    mise à jour. La perdre = plus aucune mise à jour à distance possible avant
 *    une nouvelle version Play Store avec une nouvelle clé. La FUITE = n'importe
 *    qui peut pousser du code dans l'app. Sauvegarde hors du dépôt obligatoire.
 *  - Clé PUBLIQUE (format PKCS#1, « BEGIN RSA PUBLIC KEY », exigé par le plugin
 *    @capgo/capacitor-updater) : à copier dans capacitor.config.json,
 *    plugins.CapacitorUpdater.publicKey. Elle n'a rien de secret.
 *
 * Usage : node scripts/ota-keys.js   (refuse d'écraser une clé existante)
 */

import { generateKeyPairSync } from 'crypto'
import { existsSync, mkdirSync, writeFileSync } from 'fs'
import { join, dirname } from 'path'
import { fileURLToPath } from 'url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const DIR = join(ROOT, '.ota-keys')
const PRIVATE = join(DIR, 'ota_private.pem')
const PUBLIC = join(DIR, 'ota_public.pem')

if (existsSync(PRIVATE)) {
  console.error(`Une clé existe déjà (${PRIVATE}). Refus d'écraser : toutes les apps installées en dépendent.`)
  process.exit(1)
}

const { publicKey, privateKey } = generateKeyPairSync('rsa', {
  modulusLength: 2048,
  publicKeyEncoding: { type: 'pkcs1', format: 'pem' },
  privateKeyEncoding: { type: 'pkcs1', format: 'pem' }
})

mkdirSync(DIR, { recursive: true })
writeFileSync(PRIVATE, privateKey, { mode: 0o600 })
writeFileSync(PUBLIC, publicKey)

console.log(`Clé privée : ${PRIVATE}  (À SAUVEGARDER hors du dépôt, ne jamais partager)`)
console.log(`Clé publique : ${PUBLIC}`)
console.log('\nÀ mettre dans capacitor.config.json > plugins.CapacitorUpdater.publicKey :\n')
console.log(JSON.stringify(publicKey))
