/**
 * Mises à jour à distance (OTA) du code web, auto-hébergées sur R2.
 *
 * Plugin : @capgo/capacitor-updater en mode MANUEL (autoUpdate « off », aucune
 * adresse Capgo configurée : rien n'est envoyé chez Capgo). C'est ce module qui
 * décide quand vérifier, télécharger et appliquer.
 *
 * Cycle :
 *  1. Au démarrage, notifyAppReady() confirme que la version en cours marche.
 *     Si une nouvelle version plante avant cet appel (10 s), le plugin revient
 *     tout seul à la précédente.
 *  2. Au démarrage puis au retour dans l'app (au plus une fois par heure), on
 *     lit ota/android/<versionCode>/manifest.json : uniquement les mises à jour
 *     faites pour CETTE version native.
 *  3. En Wi-Fi seulement (~12 Mo, on ne consomme pas le forfait mobile), on
 *     télécharge. Le plugin vérifie la signature (clé publique embarquée) et
 *     refuse toute mise à jour qui ne vient pas de nous.
 *  4. next() : la mise à jour s'applique au PROCHAIN lancement de l'app, jamais
 *     en pleine utilisation (lecture audio, conversation, achat…).
 */

import { Capacitor, CapacitorHttp } from '@capacitor/core'

const BASE_URL = (import.meta.env.VITE_OTA_BASE_URL || '').replace(/\/$/, '')
const CHECK_INTERVAL_MS = 60 * 60 * 1000

let lastCheck = 0
let checking = false

const isNative = Capacitor.isNativePlatform()

async function updater() {
  const { CapacitorUpdater } = await import('@capgo/capacitor-updater')
  return CapacitorUpdater
}

/**
 * À appeler une fois l'app montée : confirme au plugin que cette version
 * démarre correctement (sinon retour automatique à la précédente).
 */
export async function otaAppReady() {
  if (!isNative) return
  try {
    await (await updater()).notifyAppReady()
  } catch (e) {
    console.warn('[ota] notifyAppReady :', e?.message)
  }
}

/** Numéro de mise à jour d'une version « <versionCode>.<n> » ; 0 = version d'origine. */
function seqOf(version) {
  const n = Number(String(version ?? '').split('.')[1])
  return Number.isInteger(n) ? n : 0
}

async function onWifi() {
  try {
    const { Network } = await import('@capacitor/network')
    const s = await Network.getStatus()
    return s.connected && s.connectionType === 'wifi'
  } catch {
    return false
  }
}

/**
 * Vérifie et prépare une mise à jour. Silencieux : une erreur ne doit jamais
 * gêner l'utilisateur (la version installée continue de fonctionner).
 */
export async function checkForOtaUpdate() {
  if (!isNative || !BASE_URL || checking) return
  if (Date.now() - lastCheck < CHECK_INTERVAL_MS) return
  if (!(await onWifi())) return

  checking = true
  lastCheck = Date.now()
  try {
    const { App } = await import('@capacitor/app')
    const build = Number((await App.getInfo()).build)
    if (!build) return

    const res = await CapacitorHttp.get({
      url: `${BASE_URL}/ota/android/${build}/manifest.json`,
      headers: { 'Cache-Control': 'no-cache' }
    })
    if (res.status !== 200) return // aucune mise à jour pour cette version native
    const m = typeof res.data === 'string' ? JSON.parse(res.data) : res.data

    // Garde-fous : le manifeste doit viser exactement notre version native.
    if (Number(m?.nativeBuild) !== build || !m.url || !m.checksum || !m.sessionKey) return
    if (!String(m.version).startsWith(`${build}.`)) return

    const U = await updater()
    const { bundle } = await U.current()
    if (seqOf(m.version) <= seqOf(bundle?.version)) return // déjà à jour

    // Déjà téléchargée (prête pour le prochain lancement) ? Rien à refaire.
    const { bundles } = await U.list()
    const existing = bundles.find((b) => b.version === m.version && b.status !== 'error')
    const target = existing ?? await U.download({
      url: m.url,
      version: m.version,
      checksum: m.checksum,
      sessionKey: m.sessionKey
    })
    await U.next({ id: target.id })
    console.log(`[ota] Mise à jour ${m.version} prête, appliquée au prochain lancement.`)
  } catch (e) {
    console.warn('[ota] Vérification impossible :', e?.message)
  } finally {
    checking = false
  }
}
