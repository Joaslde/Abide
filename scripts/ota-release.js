/**
 * Script : ota-release.js
 * Prépare (et, sur demande, publie) une mise à jour à distance (OTA) du code
 * web de l'app, au format attendu par @capgo/capacitor-updater (mode manuel,
 * auto-hébergé sur Cloudflare R2, sans compte Capgo).
 *
 * Ce qui part en OTA : uniquement le contenu de dist/ (Vue, styles, textes).
 * Ce qui n'y part JAMAIS : plugins natifs, versions de Capacitor, permissions,
 * capacitor.config.json. Pour ça, il faut une version Play Store.
 *
 * Une mise à jour vise UNE version native précise (versionCode) : elle est
 * rangée sous ota/android/<versionCode>/ et l'app ne lit que le dossier de sa
 * propre version native. Une mise à jour ne peut donc jamais tomber sur une
 * app dont le code natif ne correspond pas.
 *
 * Sécurité (format vérifié dans CryptoCipher.java du plugin) :
 *  - le zip est chiffré en AES-128-CBC avec une clé de session aléatoire ;
 *  - la clé de session et l'empreinte SHA-256 du zip EN CLAIR sont chiffrées
 *    avec la clé PRIVÉE RSA (.ota-keys/ota_private.pem) ;
 *  - l'app les déchiffre avec la clé PUBLIQUE embarquée (publicKey) : une
 *    mise à jour non signée par nous est refusée.
 *
 * Usage :
 *   node scripts/ota-release.js                 prépare dans dist-ota/ (rien n'est envoyé)
 *   node scripts/ota-release.js --upload        prépare PUIS envoie sur R2
 *   node scripts/ota-release.js --seq 3         impose le numéro de mise à jour
 *   node scripts/ota-release.js --skip-build    réutilise dist/ tel quel
 *
 * Prérequis (.env.local) : CLOUDFLARE_R2_ACCESS_KEY, CLOUDFLARE_R2_SECRET_KEY,
 * CLOUDFLARE_R2_ENDPOINT, CLOUDFLARE_R2_BUCKET, R2_PUBLIC_BASE_URL.
 */

import { S3Client, PutObjectCommand } from '@aws-sdk/client-s3'
import {
  createHash, createCipheriv, createDecipheriv, randomBytes,
  privateEncrypt, publicDecrypt, createPublicKey, constants
} from 'crypto'
import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync, statSync } from 'fs'
import { join, dirname, relative, sep } from 'path'
import { fileURLToPath } from 'url'
import { execSync } from 'child_process'
import JSZip from 'jszip'
import dotenv from 'dotenv'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
dotenv.config({ path: join(ROOT, '.env.local') })

const args = process.argv.slice(2)
const UPLOAD = args.includes('--upload')
const SKIP_BUILD = args.includes('--skip-build')
const seqArg = args.includes('--seq') ? Number(args[args.indexOf('--seq') + 1]) : null

const DIST = join(ROOT, 'dist')
const OUT = join(ROOT, 'dist-ota')
const PRIVATE_KEY_PATH = join(ROOT, '.ota-keys', 'ota_private.pem')

// Fichiers inutiles dans l'app native : la Bible intégrée est copiée depuis
// les assets de l'APK (copyFromAssets), sql.js ne sert qu'à la version web.
const EXCLUDE = [/^assets\/databases\//, /^db\//, /^sql-wasm\.wasm$/]

function fail(msg) {
  console.error(`\n✗ ${msg}`)
  process.exit(1)
}

/** versionCode de la version native actuellement compilée (android/app/build.gradle). */
function nativeBuild() {
  const gradle = readFileSync(join(ROOT, 'android', 'app', 'build.gradle'), 'utf8')
  const m = gradle.match(/versionCode\s+(\d+)/)
  if (!m) fail('versionCode introuvable dans android/app/build.gradle')
  return Number(m[1])
}

/** Tous les fichiers de dist/, chemins en « / » (le plugin refuse les « \ »). */
function listFiles(dir) {
  const out = []
  for (const name of readdirSync(dir)) {
    const full = join(dir, name)
    if (statSync(full).isDirectory()) out.push(...listFiles(full))
    else out.push(relative(DIST, full).split(sep).join('/'))
  }
  return out
}

async function currentSeq(base, build) {
  try {
    const res = await fetch(`${base}/ota/android/${build}/manifest.json`, { cache: 'no-store' })
    if (!res.ok) return 0
    const m = await res.json()
    return Number(String(m.version).split('.')[1]) || 0
  } catch {
    return 0
  }
}

async function main() {
  if (!existsSync(PRIVATE_KEY_PATH)) fail('Clé privée absente : lancer d\'abord node scripts/ota-keys.js')
  const privateKey = readFileSync(PRIVATE_KEY_PATH, 'utf8')
  const publicKey = createPublicKey(privateKey)

  // La clé publique embarquée dans l'app doit être celle de notre clé privée.
  const cfg = JSON.parse(readFileSync(join(ROOT, 'capacitor.config.json'), 'utf8'))
  const embedded = cfg.plugins?.CapacitorUpdater?.publicKey
  const ours = publicKey.export({ type: 'pkcs1', format: 'pem' })
  if (!embedded || embedded.trim() !== ours.trim()) {
    fail('La clé publique de capacitor.config.json ne correspond pas à .ota-keys/ota_private.pem')
  }

  const { R2_PUBLIC_BASE_URL } = process.env
  if (!R2_PUBLIC_BASE_URL) fail('R2_PUBLIC_BASE_URL manquant dans .env.local')
  const base = R2_PUBLIC_BASE_URL.replace(/\/$/, '')

  const build = nativeBuild()
  const seq = seqArg ?? (await currentSeq(base, build)) + 1
  if (!Number.isInteger(seq) || seq < 1) fail('Numéro de mise à jour invalide')
  const version = `${build}.${seq}`

  // Avertissement : une mise à jour doit correspondre à du code commité.
  try {
    const dirty = execSync('git status --porcelain', { cwd: ROOT }).toString().trim()
    if (dirty) console.warn('⚠ Des fichiers ne sont pas commités : la mise à jour ne correspondra à aucun commit.')
  } catch { /* git absent */ }

  if (!SKIP_BUILD) {
    console.log('Compilation (vite build)…')
    execSync('npx vite build', { cwd: ROOT, stdio: 'inherit' })
  }
  if (!existsSync(join(DIST, 'index.html'))) fail('dist/index.html absent')

  // 1. Zip, index.html à la racine.
  const zip = new JSZip()
  let count = 0
  for (const file of listFiles(DIST)) {
    if (EXCLUDE.some((re) => re.test(file))) continue
    zip.file(file, readFileSync(join(DIST, file)))
    count++
  }
  const plain = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE', compressionOptions: { level: 9 } })

  // 2. Empreinte du zip EN CLAIR, signée avec la clé privée.
  const sha256 = createHash('sha256').update(plain).digest()
  const checksum = privateEncrypt({ key: privateKey, padding: constants.RSA_PKCS1_PADDING }, sha256).toString('hex')

  // 3. Chiffrement AES-128-CBC, clé de session chiffrée avec la clé privée.
  const aesKey = randomBytes(16)
  const iv = randomBytes(16)
  const cipher = createCipheriv('aes-128-cbc', aesKey, iv)
  const encrypted = Buffer.concat([cipher.update(plain), cipher.final()])
  const sessionKey = `${iv.toString('base64')}:${privateEncrypt({ key: privateKey, padding: constants.RSA_PKCS1_PADDING }, aesKey).toString('base64')}`

  // 4. Vérification locale : on refait exactement ce que fera le téléphone.
  const [ivB64, keyB64] = sessionKey.split(':')
  const key2 = publicDecrypt({ key: publicKey, padding: constants.RSA_PKCS1_PADDING }, Buffer.from(keyB64, 'base64'))
  const decipher = createDecipheriv('aes-128-cbc', key2, Buffer.from(ivB64, 'base64'))
  const roundTrip = Buffer.concat([decipher.update(encrypted), decipher.final()])
  const expected = publicDecrypt({ key: publicKey, padding: constants.RSA_PKCS1_PADDING }, Buffer.from(checksum, 'hex')).toString('hex')
  const actual = createHash('sha256').update(roundTrip).digest('hex')
  if (expected !== actual) fail('Vérification locale échouée : la mise à jour serait refusée par l\'app')

  const zipKey = `ota/android/${build}/${version}.zip`
  const manifest = {
    version,
    nativeBuild: build,
    url: `${base}/${zipKey}`,
    checksum,
    sessionKey,
    createdAt: new Date().toISOString()
  }

  mkdirSync(OUT, { recursive: true })
  writeFileSync(join(OUT, `${version}.zip`), encrypted)
  writeFileSync(join(OUT, 'manifest.json'), JSON.stringify(manifest, null, 2))
  console.log(`\n✓ Mise à jour ${version} prête : ${count} fichiers, ${(encrypted.length / 1e6).toFixed(1)} Mo (vérifiée)`)
  console.log(`  ${join(OUT, `${version}.zip`)}`)
  console.log(`  ${join(OUT, 'manifest.json')}`)

  if (!UPLOAD) {
    console.log('\nRien n\'a été envoyé. Pour publier : node scripts/ota-release.js --skip-build --upload --seq ' + seq)
    return
  }

  const { CLOUDFLARE_R2_ACCESS_KEY, CLOUDFLARE_R2_SECRET_KEY, CLOUDFLARE_R2_ENDPOINT, CLOUDFLARE_R2_BUCKET } = process.env
  if (!CLOUDFLARE_R2_ACCESS_KEY || !CLOUDFLARE_R2_SECRET_KEY || !CLOUDFLARE_R2_ENDPOINT || !CLOUDFLARE_R2_BUCKET) {
    fail('Clés R2 manquantes dans .env.local')
  }
  const s3 = new S3Client({
    region: 'auto',
    endpoint: CLOUDFLARE_R2_ENDPOINT,
    credentials: { accessKeyId: CLOUDFLARE_R2_ACCESS_KEY, secretAccessKey: CLOUDFLARE_R2_SECRET_KEY }
  })
  // Le zip d'abord : le manifeste ne doit jamais pointer vers un fichier absent.
  await s3.send(new PutObjectCommand({
    Bucket: CLOUDFLARE_R2_BUCKET, Key: zipKey, Body: encrypted,
    ContentType: 'application/zip', CacheControl: 'public, max-age=31536000, immutable'
  }))
  await s3.send(new PutObjectCommand({
    Bucket: CLOUDFLARE_R2_BUCKET, Key: `ota/android/${build}/manifest.json`,
    Body: JSON.stringify(manifest), ContentType: 'application/json', CacheControl: 'no-cache'
  }))
  console.log(`\n✓ Publiée : ${base}/ota/android/${build}/manifest.json`)
}

main().catch((e) => fail(e.message))
