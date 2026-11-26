<template>
  <ion-page>
    <ion-header class="ion-no-border">
      <ion-toolbar>
        <ion-buttons slot="start">
          <ion-back-button :default-href="`/tabs/immersion/book/${bookId}`" :text="''" />
        </ion-buttons>
        <ion-title>
          <!-- Span dédié : le texte d'ion-title vit dans son shadow DOM, on ne
               peut donc pas y mesurer le débordement. Ce span est à nous. -->
          <span ref="titleEl" class="chap-title">{{ shortBookName }} {{ chapter }}</span>
        </ion-title>
        <ion-buttons slot="end">
          <!-- Écouter le chapitre (streaming audio + surbrillance versets). -->
          <ion-button :aria-label="t('bible.audio.listen')" @click="onToggleAudio">
            <ion-icon slot="icon-only" :icon="isThisChapterPlaying ? pauseCircle : playCircle" />
          </ion-button>
          <!-- Badge version : ouvre le sélecteur, on reste au même chapitre. -->
          <button class="version-pill" @click="showVersions = true">
            {{ versionLabel }}
            <ion-icon :icon="chevronDown" />
          </button>
          <ion-button @click="showSettings = true" :aria-label="t('bible.readerSettings')">
            <ion-icon slot="icon-only" :icon="settingsOutline" />
          </ion-button>
        </ion-buttons>
      </ion-toolbar>
    </ion-header>

    <ion-content
      :fullscreen="true"
      :style="{ '--bible-font-size': prefs.bibleFontSize + 'px' }"
      @touchstart.passive="onTouchStart"
      @touchend.passive="onTouchEnd"
    >
      <!-- Quand le panneau d'actions est ouvert, on réserve de l'espace en bas
           pour que TOUS les versets restent atteignables au-dessus du panneau. -->
      <div ref="readerEl" class="reader" :class="{ 'sel-padding': selection.hasSelection, 'audio-active': audioReadingMode }">
        <!-- Le titre ouvre la grille des chapitres du livre (sauter à un autre chapitre). -->
        <button
          type="button"
          class="chap-head"
          :aria-label="t('bible.openChapters', { book: bookName })"
          @click="openChapterGrid"
        >
          <span class="chap-book">{{ bookName }} <ion-icon :icon="chevronDown" class="chap-chev" aria-hidden="true" /></span>
          <span class="chap-num">{{ chapter }}</span>
        </button>

        <div v-if="loading" class="state-msg">{{ t('bible.loading') }}</div>
        <div v-else-if="verses.length === 0" class="state-msg">{{ t('bible.empty') }}</div>

        <verse-item
          v-for="v in verses"
          :data-verse="v.verse"
          :key="v.verse"
          :verse="v.verse"
          :text="v.text"
          :is-selected="selection.isSelected(v.verse)"
          :selection-active="selection.active"
          :highlight-color="userData.highlightOf(v.verse)"
          :is-reading="(isThisChapterPlaying && audio.activeVerse === v.verse) || flashVerse === v.verse"
          @longpress="onLongPress"
          @tap="onVerseTap"
        />
      <!-- Actions du chapitre : POSÉES EN FIN DE TEXTE, pas dans une barre fixe.
           Elles se découvrent quand on a fini de lire, c'est le moment naturel
           où l'on marque comme lu, met un signet ou lance le quiz. Une banderole
           collée en bas mangeait de la hauteur de lecture en permanence. -->
      <div ref="chapEndEl" class="chap-actions">
        <button
          class="action-btn"
          :class="{ active: userData.currentBookmarked }"
          :aria-label="t('bible.bookmarkChapter')"
          @click="onToggleBookmark"
        >
          <ion-icon :icon="userData.currentBookmarked ? bookmark : bookmarkOutline" />
          <span>{{ userData.currentBookmarked ? t('bible.bookmarked') : t('bible.bookmark') }}</span>
        </button>

        <!-- Marquer explicitement ce chapitre comme lu (progression globale). -->
        <button
          class="action-btn"
          :class="{ active: isRead, 'just-read': justRead }"
          :aria-label="t('bible.markRead')"
          @click="toggleRead"
        >
          <span class="read-icon">
            <ion-icon :icon="isRead ? checkmarkCircle : checkmarkCircleOutline" />
          </span>
          <span>{{ isRead ? t('bible.readDone') : t('bible.markRead') }}</span>
        </button>

        <!-- Quiz du chapitre (IA, connexion requise). -->
        <button
          class="action-btn"
          :class="{ active: chapterStars > 0 }"
          :aria-label="t('quiz.button')"
          @click="onOpenQuiz"
        >
          <ion-icon :icon="chapterStars > 0 ? sparkles : sparklesOutline" />
          <span>{{ t('quiz.button') }}</span>
        </button>
      </div>
      </div>

      <!-- Barre d'actions sur la sélection (copier, surligner, IA, partager…) -->
      <verse-action-bar />

      <!-- Bulles flottantes préc./suiv. (façon YouVersion) : ne prennent pas de
           place dans le texte. Masquées quand une sélection est en cours. -->
      <button
        v-show="chapter > 1 && !selection.hasSelection"
        class="nav-bubble left"
        :aria-label="t('bible.previousChapter')"
        @click="goChapter(chapter - 1)"
      >
        <ion-icon :icon="chevronBack" />
      </button>
      <button
        v-show="chapter < chapterCount && !selection.hasSelection"
        class="nav-bubble right"
        :aria-label="t('bible.nextChapter')"
        @click="goChapter(chapter + 1)"
      >
        <ion-icon :icon="chevronForward" />
      </button>
    </ion-content>

    <!-- Panneau réglages lecture : taille + police + thème -->
    <reader-settings :open="showSettings" @close="showSettings = false" />

    <!-- Sélecteur de version : on change de version en gardant chapitre+versets -->
    <version-selector
      :open="showVersions"
      :versions="versionsStore.installed"
      :active-version="store.activeVersion"
      @select="onSelectVersion"
      @add="onAddVersion"
      @close="showVersions = false"
    />

    <!-- Quiz de fin de chapitre (généré par l'IA, connexion requise) -->
    <chapter-quiz-modal :open="showQuiz" @close="onQuizClose" />
  </ion-page>
</template>

<script setup>
import { ref, computed, watch, onMounted, nextTick } from 'vue'
import { Haptics, ImpactStyle } from '@capacitor/haptics'
import { useFitText } from '@/composables/useFitText'
import { versionShortLabel } from '@/lib/version-label'
import { displayBookName } from '@/lib/book-display-name'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import {
  IonPage, IonHeader, IonToolbar, IonTitle, IonButtons, IonButton, IonBackButton,
  IonContent, IonFooter, IonIcon, toastController
} from '@ionic/vue'
import {
  chevronBack, chevronForward, chevronDown, settingsOutline, playCircle, pauseCircle,
  bookmark, bookmarkOutline, checkmarkCircle, checkmarkCircleOutline, sparkles, sparklesOutline
} from 'ionicons/icons'
import { useBibleStore } from '@/stores/bible'
import { usePreferencesStore } from '@/stores/preferences'
import { useBibleVersionsStore } from '@/stores/bibleVersions'
import { useVerseSelectionStore } from '@/stores/verseSelection'
import { useUserDataStore } from '@/stores/userData'
import { usePlanStore } from '@/stores/plan'
import { useStreakStore } from '@/stores/streak'
import { useAudioStore } from '@/stores/audio'
import { useAudioPlayer } from '@/composables/useAudioPlayer'
import { useChapterEndReached } from '@/composables/useChapterEndReached'
import { getVerses, getBookName, getChapterCount } from '@/lib/bible-db'
import { isChapterRead, unmarkChapterRead, getQuizResult } from '@/lib/user-db'
import { isOnline } from '@/lib/network'
import { useQuizStore } from '@/stores/quiz'
import { useAdsStore } from '@/stores/ads'
import VerseItem from '@/components/bible/VerseItem.vue'
import VerseActionBar from '@/components/bible/VerseActionBar.vue'
import ReaderSettings from '@/components/bible/ReaderSettings.vue'
import VersionSelector from '@/components/bible/VersionSelector.vue'
import ChapterQuizModal from '@/components/bible/ChapterQuizModal.vue'

const { t, locale } = useI18n()
const route = useRoute()
const router = useRouter()
const store = useBibleStore()
const prefs = usePreferencesStore()
const versionsStore = useBibleVersionsStore()
const selection = useVerseSelectionStore()
const userData = useUserDataStore()
const plan = usePlanStore()
const streak = useStreakStore()
const audio = useAudioStore()
const player = useAudioPlayer()
const quiz = useQuizStore()
const ads = useAdsStore()

const bookId = route.params.bookId
const chapter = ref(Number(route.params.chapter) || 1)
const bookName = ref('')
const chapterCount = ref(0)

/**
 * Titre du chapitre : la taille s'adapte à la LONGUEUR du nom, pas à la largeur
 * d'écran. Sans ça, « Deutéronome 21 » était tronqué là où « Job 3 » tenait
 * largement, une taille unique ne peut pas convenir aux deux.
 * Re-mesuré quand le livre ou le chapitre change (on peut naviguer de chapitre
 * en chapitre sans quitter la vue).
 */
const titleEl = ref(null)
const readerEl = ref(null) // conteneur des versets de CETTE page (voir verseEl)

/**
 * Nom abrégé pour la BARRE uniquement (« Cantiques » au lieu de « Cantique des
 * Cantiques »). L'en-tête dans le corps du texte garde le nom complet : la
 * place n'y manque pas.
 */
const shortBookName = computed(() =>
  displayBookName(bookId, bookName.value, locale.value)
)

useFitText(titleEl, { max: 16, min: 11, watch: [shortBookName, chapter] })
const verses = ref([])
const loading = ref(true)
const showSettings = ref(false)
const showVersions = ref(false)
// Verset mis brièvement en évidence (arrivée depuis une source du Guide IA, ?v=N).
const flashVerse = ref(null)
// Ce chapitre est-il marqué comme lu ? (progression globale, choix explicite)
const isRead = ref(false)
// Quiz : modal ouvert ? + nb d'étoiles obtenues sur ce chapitre (pour l'icône).
const showQuiz = ref(false)
// Verrou anti double-clic sur le bouton Quiz (couvre AUSSI la durée de la pub).
const openingQuiz = ref(false)
const chapterStars = ref(0)

// Fin de chapitre atteinte → marqué comme lu automatiquement, avec une courte
// animation (< 1 s) sur le bouton « Lu ». Un « démarquer » explicite pendant la
// visite est respecté : on ne remarque pas derrière l'utilisateur.
const chapEndEl = ref(null)
const justRead = ref(false)
let userUnmarked = false
const endReached = useChapterEndReached(chapEndEl, {
  canTrigger: () => !loading.value && verses.value.length > 0 && !isRead.value && !userUnmarked,
  textLength: () => verses.value.reduce((n, v) => n + (v.text?.length ?? 0), 0),
  onReached: autoMarkRead
})

// Libellé court de la version active (ex : « BES_ES » → « BES »).
const versionLabel = computed(() => versionShortLabel(store.activeVersion))

// Le chapitre affiché est-il celui qui joue actuellement ?
const isThisChapterPlaying = computed(() =>
  audio.playingKey === `${store.activeVersion}:${bookId}:${chapter.value}`
)

// Mode lecture audio actif : on n'atténue les autres versets QUE s'il y a une
// synchro possible (timestamps présents). Sans timestamps (ex : AT LSG), l'audio
// joue mais le texte reste normal (rien à surligner). À la fermeture de l'audio,
// playingKey redevient null → tout revient à l'état normal.
const audioReadingMode = computed(
  () => isThisChapterPlaying.value && audio.timestamps.length > 0
)

/**
 * ▶️/⏸️ : lance la lecture du chapitre courant (et OUVRE le panneau complet,
 * style YouVersion), ou met en pause si déjà en lecture.
 */
async function onToggleAudio() {
  if (isThisChapterPlaying.value) {
    player.togglePlay()
    return
  }
  const ok = await player.playChapter({
    versionId: store.activeVersion,
    bookId,
    bookName: bookName.value,
    chapter: chapter.value
  })
  if (ok) audio.expanded = true
}

async function load() {
  loading.value = true
  endReached.stop()
  userUnmarked = false
  // Changer de chapitre annule la sélection en cours.
  selection.clear()
  store.setBook(bookId)
  store.setChapter(chapter.value)
  bookName.value = store.currentBookName || (await getBookName(store.activeVersion, bookId)) || bookId
  chapterCount.value = store.currentChapterCount || (await getChapterCount(store.activeVersion, bookId))
  verses.value = await getVerses(store.activeVersion, bookId, chapter.value)
  loading.value = false
  // Surlignages + signet persistés de ce chapitre (SQLite local).
  userData.loadChapter({
    versionId: store.activeVersion, bookId, bookName: bookName.value, chapter: chapter.value
  })
  // Mémorise la position pour la reprise au prochain lancement de l'app.
  prefs.setLastReadPath(`/tabs/immersion/book/${bookId}/${chapter.value}`)
  // Le streak avance dès qu'on ouvre un chapitre (règle permissive assumée).
  // En revanche « chapitre lu » est désormais un choix EXPLICITE de l'utilisateur
  // (bouton dans le footer) → voir toggleRead().
  streak.registerReadToday()
  isRead.value = await isChapterRead(bookId, chapter.value)
  // Étoiles déjà obtenues au quiz de ce chapitre (offline-safe, local).
  const qr = await getQuizResult(bookId, chapter.value)
  chapterStars.value = qr?.stars ?? 0
  endReached.start()
}

/**
 * Ouvre le quiz du chapitre. Nécessite une connexion (la génération passe par
 * l'Edge Function). Hors ligne → toast informatif, on n'ouvre pas le modal.
 */
async function onOpenQuiz() {
  // ⚠️ Verrou pris AVANT la pub. La pub est un `await` de plusieurs secondes
  // pendant lequel l'écran semble figé → l'utilisateur reclique, et chaque clic
  // lançait sa propre génération. Les réponses revenaient en décalé et un quiz
  // s'écrasait sur celui déjà en cours. Le garde de generateQuiz() ne suffit pas :
  // `loading` n'est levé qu'APRÈS la pub, donc trop tard.
  if (openingQuiz.value || quiz.loading) return
  openingQuiz.value = true
  try {
    await runOpenQuiz()
  } finally {
    openingQuiz.value = false
  }
}

async function runOpenQuiz() {
  if (!(await isOnline())) {
    const tt = await toastController.create({
      message: t('quiz.offline'), duration: 2500, position: 'bottom'
    })
    await tt.present()
    return
  }
  // Modal ouvert TOUT DE SUITE (il affiche « Préparation de ton quiz… ») : sans ça
  // rien ne bouge pendant la pub et l'utilisateur croit que son clic n'a pas pris.
  showQuiz.value = true
  // Pub vidéo avant le quiz (à chaque fois, sauf premium). Attend sa fermeture
  // puis génère, l'échec de la pub ne bloque jamais l'accès.
  await ads.onStartQuiz()
  try {
    await quiz.generateQuiz({
      versionId: store.activeVersion, bookId, bookName: bookName.value, chapter: chapter.value
    })
  } catch (e) {
    showQuiz.value = false
    // Quota atteint et hors-ligne ne sont pas des pannes : ton neutre/chaleureux,
    // rouge réservé aux vraies erreurs de génération.
    const kind = e?.message === 'quota' ? 'quota' : e?.message === 'offline' ? 'offline' : 'error'
    const tt = await toastController.create({
      message: kind === 'quota' ? t('quiz.quotaReached')
        : kind === 'offline' ? t('quiz.offline')
        : t('quiz.error'),
      duration: kind === 'quota' ? 9000 : 2500,
      position: 'bottom',
      color: kind === 'quota' ? 'warning' : kind === 'offline' ? undefined : 'danger',
      // Quota → raccourci vers Abide Plus (quiz sans limite).
      buttons: kind === 'quota'
        ? [{ text: t('quiz.quotaCta'), handler: () => { router.push('/premium') } }]
        : []
    })
    await tt.present()
  }
}

/** Fermeture du modal quiz : rafraîchir les étoiles (un record a pu tomber). */
async function onQuizClose() {
  showQuiz.value = false
  const qr = await getQuizResult(bookId, chapter.value)
  chapterStars.value = qr?.stars ?? 0
}

/** Marque / démarque explicitement ce chapitre comme lu (progression globale). */
async function toggleRead() {
  if (isRead.value) {
    await unmarkChapterRead(bookId, chapter.value)
    isRead.value = false
    userUnmarked = true
  } else {
    await plan.markRead(store.activeVersion, bookId, chapter.value)
    isRead.value = true
  }
}

/** Fin du chapitre atteinte : marque comme lu et joue l'animation. */
async function autoMarkRead() {
  const markedChapter = chapter.value
  await plan.markRead(store.activeVersion, bookId, chapter.value)
  // Le lecteur a pu changer de chapitre pendant l'écriture.
  if (markedChapter !== chapter.value) return
  isRead.value = true
  justRead.value = true
  setTimeout(() => { justRead.value = false }, 900)
  try { await Haptics.impact({ style: ImpactStyle.Light }) } catch { /* web */ }
}

/**
 * Change de version EN RESTANT au même livre/chapitre (ids canoniques partagés).
 * On recharge juste les versets de la nouvelle version pour ce chapitre.
 */
async function onSelectVersion(versionId) {
  showVersions.value = false
  if (versionId === store.activeVersion) return
  loading.value = true
  try {
    await store.setVersion(versionId)
    bookName.value = (await getBookName(versionId, bookId)) || bookName.value
    chapterCount.value = (await getChapterCount(versionId, bookId)) || chapterCount.value
    verses.value = await getVerses(versionId, bookId, chapter.value)
  } catch {
    const tt = await toastController.create({
      message: t('bible.store.switchError'), duration: 2000, position: 'bottom', color: 'danger'
    })
    await tt.present()
  } finally {
    loading.value = false
  }
}

function onAddVersion() {
  showVersions.value = false
  router.push('/tabs/immersion/store')
}

/** Pose/retire le signet du chapitre (aperçu = 1er verset, comme YouVersion). */
function onToggleBookmark() {
  const snippet = verses.value[0]?.text ?? ''
  userData.toggleCurrentBookmark(snippet)
}

/** Contexte courant pour la sélection (version + livre + chapitre). */
function selectionContext() {
  return {
    versionId: store.activeVersion,
    bookId,
    bookName: bookName.value,
    chapter: chapter.value
  }
}

function onLongPress({ verse, text }) {
  selection.start(selectionContext(), verse, text)
}

function onVerseTap({ verse, text }) {
  selection.toggle(verse, text)
}

/**
 * Arrivée depuis une source du Guide IA (?v=N) : on défile jusqu'au verset et on
 * le met en évidence brièvement (~2,5 s), sans surbrillance permanente.
 */
async function flashTargetVerse() {
  const n = Number(route.query.v)
  if (!n) return

  // Surbrillance tout de suite (réactif, ne dépend pas du DOM).
  flashVerse.value = n
  setTimeout(() => { flashVerse.value = null }, 2500)

  // Un seul nextTick() ne suffit PAS : Ionic monte la vue avec une transition,
  // et pendant ce temps l'ion-content n'est pas encore scrollable. On réessaie
  // jusqu'à ce que le verset soit réellement à l'écran (4 s maximum).
  await nextTick()
  const deadline = Date.now() + 4000
  let first = true
  while (Date.now() < deadline) {
    if (Number(route.query.v) !== n) return // une autre cible a pris le relais
    const el = verseEl(n)
    if (el && isInViewport(el)) return
    if (el) {
      // 1re tentative instantanée, les suivantes animées.
      el.scrollIntoView({ block: 'center', behavior: first ? 'auto' : 'smooth' })
      first = false
      await new Promise((r) => setTimeout(r, 160))
    } else {
      await new Promise((r) => setTimeout(r, 120))
    }
  }
}

/**
 * Verset de CE chapitre. Ionic garde les chapitres déjà ouverts dans le DOM
 * (pages cachées) : un document.getElementById('verse-16') renvoyait le verset
 * 16 d'un AUTRE chapitre caché, d'où un verset surligné mais jamais atteint.
 * On cherche donc uniquement dans le lecteur de cette page.
 */
function verseEl(n) {
  return readerEl.value?.querySelector(`[data-verse="${n}"]`) ?? null
}

/**
 * L'élément est-il réellement visible ? Une page cachée a un rectangle vide
 * (0 x 0), qui passait auparavant pour « visible ».
 */
function isInViewport(el) {
  const r = el.getBoundingClientRect()
  if (r.height === 0 && r.width === 0) return false
  return r.top >= 0 && r.bottom <= (window.innerHeight || document.documentElement.clientHeight)
}

/** L'URL courante désigne-t-elle CE chapitre (et pas une autre page en cache) ? */
function routeIsThisBook() {
  return route.params.bookId === bookId
}

onMounted(async () => {
  await load()
  flashTargetVerse()
  // Versions installées (pour le sélecteur du header), offline-safe.
  await versionsStore.loadInstalled()
})

// Réagir au changement de chapitre dans l'URL (prev/next, swipe).
// useRoute() est global : les chapitres cachés en cache reçoivent aussi chaque
// navigation. Sans ce garde-fou, un Jean 3 caché devenait « Jean 8 » quand on
// ouvrait Romains 8 (et écrasait le dernier chapitre lu).
watch(() => route.params.chapter, async (c) => {
  if (!routeIsThisBook()) return
  const n = Number(c)
  if (n && n !== chapter.value) {
    chapter.value = n
    await load()
    flashTargetVerse() // source IA vers un AUTRE chapitre : onMounted ne rejoue pas
  }
})

// Source IA vers un autre verset du chapitre DÉJÀ ouvert : seul ?v= change,
// donc ni onMounted ni le watch du chapitre ne se déclenchent.
watch(() => route.query.v, (v) => {
  if (v && routeIsThisBook() && Number(route.params.chapter) === chapter.value) flashTargetVerse()
})

// Auto-scroll vers le verset en cours de lecture audio (sync timestamps).
// On ne défile que si CE chapitre est celui qui joue.
watch(() => audio.activeVerse, (verse) => {
  if (!verse || !isThisChapterPlaying.value) return
  const el = verseEl(verse)
  if (el) el.scrollIntoView({ block: 'center', behavior: 'smooth' })
})

/** Grille des chapitres du livre courant. */
function openChapterGrid() {
  if (selection.hasSelection) return // la sélection de versets a la main
  router.push(`/tabs/immersion/book/${bookId}`)
}

function goChapter(n) {
  if (n < 1 || n > chapterCount.value) return
  // replace pour ne pas empiler 50 entrées d'historique en lecture continue.
  router.replace(`/tabs/immersion/book/${bookId}/${n}`)
}

/* Swipe horizontal = chapitre précédent / suivant. */
let startX = 0
let startY = 0
function onTouchStart(e) {
  startX = e.touches[0].clientX
  startY = e.touches[0].clientY
}
function onTouchEnd(e) {
  // En mode sélection, le swipe ne change pas de chapitre (gestes réservés
  // à la sélection de versets).
  if (selection.active) return
  const dx = e.changedTouches[0].clientX - startX
  const dy = e.changedTouches[0].clientY - startY
  // Ignorer si geste majoritairement vertical (scroll).
  if (Math.abs(dx) < 70 || Math.abs(dx) < Math.abs(dy)) return
  if (dx < 0) goChapter(chapter.value + 1)
  else goChapter(chapter.value - 1)
}
</script>

<style scoped>
ion-toolbar { --background: var(--navy2); }
/* Titre du chapitre, DOIT tenir en entier.
   Ionic réserve par défaut ~90px de marge de chaque côté d'un ion-title pour
   ses boutons, ce qui tronquait « Proverbes 21 » en « Proverb… » alors que la
   place existait. On reprend la main : le titre part juste après la flèche de
   retour et s'étend jusqu'aux boutons de droite.
   `clamp()` réduit la police proportionnellement à la largeur d'écran plutôt
   que de couper le texte, un nom long reste lisible en entier. */
ion-title {
  font-family: var(--font-app);
  font-weight: 600;
  /* padding-inline plutôt que padding : respecte le sens de lecture (RTL). */
  padding-inline: 0;
  text-align: start;
}

/* La taille est calculée en JS (useFitText) : elle dépend de la LONGUEUR du nom,
   pas de la largeur d'écran. « Deutéronome 21 » rétrécit, « Job 3 » non. */
.chap-title {
  display: block;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  font-size: 16px; /* valeur de départ, ajustée au montage */
  line-height: 1.25;
}

/* La marge par défaut d'Ionic vit dans le shadow DOM : seul ::part y accède. */
ion-title::part(container) {
  padding-inline: 0;
}

/* Le back-button garde une zone tactile confortable mais ne pousse plus le
   titre : on ne retire que la marge décorative à sa droite. */
ion-buttons[slot='start'] { margin-inline-end: 0; }
ion-back-button { --padding-end: 2px; }
ion-content { --background: var(--navy); }

/* top | right (réduite) | bottom | left */
.reader { padding: var(--space-4) var(--space-3) var(--space-8) var(--space-4); }
/* Espace réservé sous le texte tant que le panneau d'actions est ouvert. */
.reader.sel-padding { padding-bottom: 280px; }

/* Mode lecture audio : tous les versets sont atténués SAUF celui qui est lu
   (carte jaune, gérée dans VerseItem). Concentre l'attention sur le verset en
   cours. Désactivé automatiquement à la fermeture de l'audio. */
.reader.audio-active :deep(.verse:not(.reading)) {
  opacity: 0.32;
}

/* display: contents → le header ne crée pas de boîte : le libellé et le chiffre
   deviennent frères directs des versets, ce qui permet au chiffre de FLOTTER et
   au texte des versets de s'enrouler autour (effet journal). */
/* display: contents garde la mise en page éditoriale (le gros chiffre flotte
   à côté du 1er verset) tout en rendant le titre cliquable : le clic sur ses
   enfants remonte jusqu'au bouton. */
.chap-head {
  display: contents;
  font: inherit;
  color: inherit;
  text-align: inherit;
  cursor: pointer;
}
.chap-chev {
  font-size: 12px;
  vertical-align: -1px;
  margin-left: 2px;
}
.chap-book {
  display: block;
  text-align: left;
  font-family: var(--font-app);
  font-size: 12px;
  letter-spacing: 0.18em;
  text-transform: uppercase;
  color: var(--gold);
  margin-bottom: var(--space-2);
}
/* Le gros chiffre flotte à gauche : le texte du 1er verset coule à sa droite
   puis passe dessous (façon éditoriale, comme l'image du Psaume 35). */
.chap-num {
  float: left;
  font-family: var(--font-app);
  font-size: 76px;
  font-weight: 300;
  color: var(--cream);
  line-height: 0.82;
  margin: 4px var(--space-4) 2px 0;
}

.state-msg {
  text-align: center;
  color: var(--muted);
  padding: var(--space-10) 0;
  font-family: var(--font-app);
}

/* Bulles flottantes préc./suiv. (mi-hauteur, semi-transparentes). */
.nav-bubble {
  position: fixed;
  /* Plus bas, au niveau du footer (le bouton signet est centré → les bulles
     latérales ne le recouvrent pas), donc plus accessibles au pouce. */
  bottom: calc(env(safe-area-inset-bottom, 0px) + 66px);
  z-index: 20;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 42px;
  height: 42px;
  border-radius: 50%;
  background: color-mix(in srgb, var(--navy2) 82%, transparent);
  border: 1px solid var(--gold-border-md);
  color: var(--gold);
  cursor: pointer;
  backdrop-filter: blur(3px);
  box-shadow: 0 2px 10px rgba(0, 0, 0, 0.35);
}
.nav-bubble.left { left: 12px; }
.nav-bubble.right { right: 12px; }
.nav-bubble ion-icon { font-size: 22px; }
.nav-bubble:active { background: var(--card-bg); }

/* Actions du chapitre, posées EN FIN DE TEXTE (plus de barre fixe en bas).
   Aucun fond ni bordure pleine largeur : elles reposent sur le fond du chapitre.
   Un simple filet court les sépare du dernier verset. */
.chap-actions {
  display: flex;
  justify-content: center;
  gap: var(--space-6);
  margin-top: var(--space-8);
  padding-top: var(--space-6);
  /* Filet discret et centré (30 % de la largeur) plutôt qu'une ligne d'un bord
     à l'autre : marque la fin du texte sans découper la page. */
  border-top: 1px solid var(--gold-border);
  border-image: linear-gradient(
      to right,
      transparent 0%,
      var(--gold-border) 35%,
      var(--gold-border) 65%,
      transparent 100%
    ) 1;
}
.action-btn {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
  padding: 6px 16px;
  background: none;
  border: none;
  color: var(--muted);
  font-family: var(--font-app);
  font-size: 11px;
  cursor: pointer;
  transition: color var(--duration-fast);
}
.action-btn ion-icon { font-size: 22px; }
.action-btn.active { color: var(--gold); }

/* Chapitre marqué comme lu en arrivant à la fin : l'icône rebondit et une
   onde dorée s'en échappe. Moins d'une seconde, puis tout redevient calme. */
.read-icon {
  position: relative;
  display: inline-flex;
}
.read-icon::after {
  content: '';
  position: absolute;
  inset: -4px;
  border-radius: 50%;
  border: 2px solid var(--gold);
  opacity: 0;
  pointer-events: none;
}
.action-btn.just-read .read-icon ion-icon {
  animation: read-pop 520ms cubic-bezier(0.34, 1.56, 0.64, 1);
}
.action-btn.just-read .read-icon::after {
  animation: read-ring 800ms ease-out;
}
@keyframes read-pop {
  0% { transform: scale(0.6); }
  55% { transform: scale(1.3); }
  100% { transform: scale(1); }
}
@keyframes read-ring {
  0% { transform: scale(0.6); opacity: 0.9; }
  100% { transform: scale(2.2); opacity: 0; }
}
@media (prefers-reduced-motion: reduce) {
  .action-btn.just-read .read-icon ion-icon,
  .action-btn.just-read .read-icon::after { animation: none; }
}

/* Badge version dans le header */
.version-pill {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  height: 30px;
  padding: 0 10px;
  margin-right: 2px;
  background: var(--card-bg);
  border: 1px solid var(--gold-border-md);
  border-radius: var(--radius-full);
  color: var(--gold);
  font-family: var(--font-app);
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
}
.version-pill ion-icon { font-size: 14px; }
.version-pill:active { background: var(--gold-border); }
</style>
