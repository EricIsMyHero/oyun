/* ═══════════════════════════════════════════════════════
   js/core/navigation.js
   Section routing, portal control, nav buttons
═══════════════════════════════════════════════════════ */

const introScreen = document.getElementById('intro-screen');
const mainPortal  = document.getElementById('main-portal');

const sections = {
  lore:   document.getElementById('lore-section'),
  battle: document.getElementById('battle-section'),
  survival: document.getElementById('survival-section'),
  cards:  document.getElementById('cards-section'),
  spells: document.getElementById('spells-section'),
  towerguns: document.getElementById('towerguns-section'),
  info:   document.getElementById('info-section'),
  powerups: document.getElementById('powerups-section'),
  shop:     document.getElementById('shop-section'),
  chests:   document.getElementById('shop-section'),
  manapass: document.getElementById('manapass-section'),
  charms: document.getElementById('charms-section'),
  trophyroad: document.getElementById('trophyroad-section'),
};

let currentSection = null;

/* ── Show the main portal and switch to a section ── */
function showPortal(section, entry) {
  introScreen.style.display = 'none';
  mainPortal.style.display  = 'block';
  switchSection(section, entry);
}

/* ── Switch between sections ── */
function switchSection(name, entry) {
  currentSection = name;
  const route = entry === 'groups' ? 'factions' : entry || name;
  if (location.hash && location.hash !== '#' + route) history.replaceState(null, '', '#' + route);
  collapseNavigation();
  if (typeof survivalSetVisible === 'function') survivalSetVisible(name === 'survival');

  Object.values(sections).forEach(s => s.style.display = 'none');
  if (sections[name]) sections[name].style.display = 'block';

  document.querySelectorAll('.nav-btn').forEach(b => {
    b.classList.toggle('active', b.dataset.section === (name === 'chests' ? 'shop' : name) && (b.dataset.entry || '') === (entry === 'arrivals' ? '' : entry || ''));
  });
  updateNavGroups();
  closeNavGroups();

  /* Lazy-load section data */
  if (name === 'battle') initBattle();
  if (name === 'survival') initSurvival();
  if (name === 'cards')  initCards();
  if (name === 'spells') initSpells();
  if (name === 'towerguns') initTowerGuns();
  if (name === 'info')   initInfo(entry || '0');
  if (name === 'lore')   initLore(entry);
  if (name === 'powerups') initPowerUps();
  if (name === 'shop' || name === 'chests') initShop();
  if (name === 'chests') document.querySelector('[data-shop-tab="chests"]').click();
  if (name === 'manapass') initManaPass();
  if (name === 'charms') charmHall();
  if (name === 'trophyroad') initTrophyRoad();

  if (entry !== 'arrivals') window.scrollTo({ top: 0, behavior: 'instant' });
  initReveal();
}

/* ── Hero CTA buttons ── */
document.getElementById('explore-btn').addEventListener('click', () => showPortal('cards'));
document.getElementById('lore-btn').addEventListener('click',    () => showPortal('lore'));

/* ── Nav logo → back to intro ── */
document.getElementById('nav-logo').addEventListener('click', () => {
  if (typeof survivalSetVisible === 'function') survivalSetVisible(false);
  currentSection = null;
  collapseNavigation();
  closeNavGroups();
  document.querySelectorAll('.nav-btn.active').forEach(b => b.classList.remove('active'));
  updateNavGroups();
  if (location.hash) history.replaceState(null, '', location.pathname + location.search);
  mainPortal.style.display  = 'none';
  introScreen.style.display = 'flex';
  window.scrollTo({ top: 0 });
});

/* ── Sticky nav buttons ── */
document.querySelectorAll('.nav-btn[data-section]').forEach(btn => {
  btn.addEventListener('click', () => showPortal(btn.dataset.section, btn.dataset.entry));
});

/* ═══════════════════════════════════════════════════════
   NAV PACKAGES (dropdown groups: Archive / Game)
═══════════════════════════════════════════════════════ */
const menuToggle = document.getElementById('menu-toggle');
const links = document.getElementById('nav-links');
function collapseNavigation() {
  menuToggle.setAttribute('aria-expanded', 'false');
  links.classList.remove('expanded');
}
menuToggle.addEventListener('click', () => {
  const opened = links.classList.toggle('expanded');
  menuToggle.setAttribute('aria-expanded', String(opened));
  closeNavGroups();
  if (opened) links.querySelector('button').focus({preventScroll:true});
});
const navGroups = document.querySelectorAll('.nav-group');

/* Highlight the group that owns the active section and show its name */
function updateNavGroups() {
  navGroups.forEach(g => {
    const active = g.querySelector('.nav-btn.active');
    g.classList.toggle('has-active', !!active);
    const cur = g.querySelector('.nav-group-current');
    if (cur) cur.textContent = active ? (active.dataset.label || active.textContent.trim()) : '';
  });
}

function closeNavGroups(except) {
  navGroups.forEach(g => {
    if (g === except) return;
    g.classList.remove('open');
    const t = g.querySelector('.nav-group-btn');
    if (t) t.setAttribute('aria-expanded', 'false');
  });
}

navGroups.forEach(g => {
  const trigger = g.querySelector('.nav-group-btn');
  trigger.addEventListener('click', e => {
    e.stopPropagation();
    const willOpen = !g.classList.contains('open');
    closeNavGroups(g);
    g.classList.toggle('open', willOpen);
    trigger.setAttribute('aria-expanded', String(willOpen));
  });
});

function dismissNavigation(event) {
  if (!event.target.closest('.nav-group')) closeNavGroups();
  if (!event.target.closest('#site-nav')) collapseNavigation();
}
document.addEventListener('click', dismissNavigation);
document.addEventListener('focusin', dismissNavigation);
document.addEventListener('keydown', e => {
  if (e.key !== 'Escape') return;
  const open = links.querySelector('.open .nav-group-btn');
  if (open) {
    closeNavGroups();
    open.focus();
  } else if (links.classList.contains('expanded')) {
    collapseNavigation();
    menuToggle.focus();
  }
});

const screenToggle = document.getElementById('screen-toggle');
screenToggle.hidden = !document.fullscreenEnabled;
screenToggle.onclick = async () => {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await document.documentElement.requestFullscreen();
  } catch {
    screenToggle.hidden = !document.fullscreenElement;
  }
};
document.addEventListener('fullscreenchange', () => {
  screenToggle.setAttribute('aria-pressed', String(Boolean(document.fullscreenElement)));
});

// UI chimes are opt-in and independent of sound inside the games.
const soundToggle = document.getElementById('sound-toggle');
soundToggle.hidden = !window.AudioContext;
let portalAudio;
try { soundToggle.setAttribute('aria-pressed', String(localStorage.getItem('courtSound') === 'on')); } catch {}
soundToggle.onclick = () => {
  const on = soundToggle.getAttribute('aria-pressed') !== 'true';
  soundToggle.setAttribute('aria-pressed', String(on));
  try { localStorage.setItem('courtSound', on ? 'on' : 'off'); } catch {}
};
document.addEventListener('click', event => {
  if (soundToggle.getAttribute('aria-pressed') !== 'true' || !event.target.closest('button, a, .card-item')) return;
  portalAudio ??= new AudioContext();
  const context = portalAudio;
  if (context.state === 'suspended') context.resume();
  const tone = context.createOscillator();
  const volume = context.createGain();
  tone.frequency.value = event.target.closest('.hero-action,.card-item') ? 659 : 880;
  volume.gain.setValueAtTime(.035, context.currentTime);
  volume.gain.exponentialRampToValueAtTime(.0001, context.currentTime + .19);
  tone.connect(volume).connect(context.destination);
  tone.start();
  tone.stop(context.currentTime + .2);
});

/* ═══════════════════════════════════════════════════════
   SCROLL REVEAL
═══════════════════════════════════════════════════════ */
let revealObserver;
function initReveal() {
  const els = document.querySelectorAll('.reveal:not(.visible)');
  const obs = revealObserver ??= new IntersectionObserver(entries => {
    entries.forEach(e => {
      if (e.isIntersecting) {
        e.target.classList.add('visible');
        obs.unobserve(e.target);
      }
    });
  }, { threshold: 0 });
  els.forEach(el => obs.observe(el));
}

/* Run once on page load for any already-visible elements */
initReveal();

// Direct links into the archives, after the section scripts have loaded.
function openArchiveLink() {
  const name = location.hash.slice(1);
  if (Object.hasOwn(sections, name)) showPortal(name);
  if (location.hash === '#arrivals') showPortal('lore', 'arrivals');
  if (location.hash === '#factions') showPortal('info', 'groups');
  if (location.hash === '#worlds') showPortal('info', 'worlds');
}
document.addEventListener('DOMContentLoaded', openArchiveLink);
window.addEventListener('hashchange', openArchiveLink);
