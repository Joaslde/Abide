/* Abide, site vitrine : menu mobile, onglets et bandeau du temps liturgique. */

// En-tête : transparent sur la photo, plein dès que l'on descend.
const entete = document.querySelector('.entete')
const poser = () => entete.classList.toggle('pose', window.scrollY > 60)
poser()
window.addEventListener('scroll', poser, { passive: true })

// Menu mobile
const burger = document.querySelector('.burger')
const menu = document.querySelector('.menu')
const ouvrirMenu = (ouvert) => {
  menu.classList.toggle('ouvert', ouvert)
  burger.setAttribute('aria-expanded', String(ouvert))
  burger.setAttribute('aria-label', ouvert ? 'Fermer le menu' : 'Ouvrir le menu')
  if (ouvert) entete.classList.add('pose')
  else poser()
}
burger.addEventListener('click', () => ouvrirMenu(!menu.classList.contains('ouvert')))
menu.addEventListener('click', (e) => { if (e.target.closest('a')) ouvrirMenu(false) })
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && menu.classList.contains('ouvert')) { ouvrirMenu(false); burger.focus() }
})

// Onglets (clic et flèches du clavier)
document.querySelectorAll('[role=tablist]').forEach((liste) => {
  const onglets = [...liste.querySelectorAll('[role=tab]')]
  const choisir = (onglet) => onglets.forEach((o) => {
    const actif = o === onglet
    o.setAttribute('aria-selected', String(actif))
    o.tabIndex = actif ? 0 : -1
    document.getElementById(o.getAttribute('aria-controls')).hidden = !actif
  })
  onglets.forEach((o, i) => {
    o.addEventListener('click', () => choisir(o))
    o.addEventListener('keydown', (e) => {
      const pas = { ArrowRight: 1, ArrowLeft: -1 }[e.key]
      if (!pas) return
      const suivant = onglets[(i + pas + onglets.length) % onglets.length]
      choisir(suivant)
      suivant.focus()
    })
  })
})

// Bandeau : temps de jeûne en cours ou proche. Mêmes règles que l'app
// (src/data/fastingCalendar.js) : les dates mobiles partent de Pâques.
function paques(annee) {
  const a = annee % 19, b = Math.floor(annee / 100), c = annee % 100
  const d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25)
  const g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30
  const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7
  const m = Math.floor((a + 11 * h + 22 * l) / 451), n = h + l - 7 * m + 114
  return new Date(annee, Math.floor(n / 31) - 1, (n % 31) + 1)
}
const decaler = (date, jours) => new Date(date.getFullYear(), date.getMonth(), date.getDate() + jours)

function tempsDeLAnnee(annee) {
  const p = paques(annee)
  const noel = new Date(annee, 11, 25)
  return [
    { debut: new Date(annee, 0, 1), fin: new Date(annee, 0, 21), encours: 'Le jeûne de janvier est en cours\u00a0: 21 jours pour chercher Dieu.', bientot: 'Le jeûne de janvier commence le {date}.' },
    { debut: decaler(p, -2), fin: decaler(p, -2), encours: 'Vendredi saint\u00a0: prends un temps à part avec Dieu.' },
    { debut: decaler(p, -46), fin: decaler(p, -1), encours: 'Le Carême est en cours\u00a0: avance jour après jour vers Pâques.', bientot: 'Le Carême commence le {date}.' },
    { debut: decaler(noel, -(noel.getDay() || 7) - 21), fin: new Date(annee, 11, 24), encours: 'L’Avent est en cours\u00a0: prépare ton cœur pour Noël.', bientot: 'L’Avent commence le {date}.' }
  ]
}

const message = document.querySelector('[data-temps]')
if (message) {
  const n = new Date()
  const jour = new Date(n.getFullYear(), n.getMonth(), n.getDate())
  const temps = [...tempsDeLAnnee(jour.getFullYear()), ...tempsDeLAnnee(jour.getFullYear() + 1)]
  const actuel = temps.find((t) => t.debut <= jour && jour <= t.fin)
  const proche = temps.find((t) => t.bientot && t.debut > jour && t.debut <= decaler(jour, 14))
  if (actuel) message.textContent = actuel.encours
  else if (proche) {
    const quantieme = proche.debut.getDate() === 1 ? '1er' : proche.debut.getDate()
    const mois = proche.debut.toLocaleDateString('fr-FR', { month: 'long' })
    message.textContent = proche.bientot.replace('{date}', `${quantieme} ${mois}`)
  }
}
