/* Suivi muscu - appli mobile (V1)
   Donnees : Google Sheet via le moteur Apps Script. Hors ligne : file d'attente locale. */
(function () {
'use strict';

/* ================================================================== */
/* Utilitaires                                                         */
/* ================================================================== */
const LS = {
  get: function (k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
  set: function (k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* quota */ } }
};
const uid = function () { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); };
const $ = function (id) { return document.getElementById(id); };
function num(v) {
  if (v === null || v === undefined || v === '') return null;
  const n = parseFloat(String(v).replace(',', '.').replace(/\s/g, ''));
  return isNaN(n) ? null : n;
}
function r1(x) { return Math.round(x * 10) / 10; }
function fmtN(x) { return x === null || x === undefined || x === '' ? '' : String(r1(x)).replace('.', ','); }
function e1rm(c, r) { return r <= 1 ? c : c * (1 + r / 30); }
function p2(n) { return String(n).padStart(2, '0'); }
function todayStr(d) { d = d || new Date(); return d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate()); }
function hhmm(ms) { const d = new Date(ms); return p2(d.getHours()) + ':' + p2(d.getMinutes()); }
function mmss(ms) {
  const t = Math.max(0, Math.floor(ms / 1000)), h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), s = t % 60;
  return h > 0 ? h + ':' + p2(m) + ':' + p2(s) : m + ':' + p2(s);
}
function daysAgo(iso) {
  const t = Date.parse(iso);
  if (isNaN(t)) return '';
  const d = Math.floor((Date.now() - t) / 864e5);
  return d <= 0 ? "aujourd'hui" : d === 1 ? 'hier' : 'il y a ' + d + ' j';
}
function weekStart() {
  const d = new Date(); d.setHours(0, 0, 0, 0);
  const dow = (d.getDay() + 6) % 7;
  d.setDate(d.getDate() - dow);
  return d.getTime();
}
function slug(s) {
  return String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 30) || 'x';
}
function norm(s) { return String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim(); }
function dayKey(s) { return String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').slice(0, 3); }
const DAYS = ['dim', 'lun', 'mar', 'mer', 'jeu', 'ven', 'sam'];
const DAY_NAMES = { lun: 'Lundi', mar: 'Mardi', mer: 'Mercredi', jeu: 'Jeudi', ven: 'Vendredi', sam: 'Samedi', dim: 'Dimanche' };
const GROUPES = ['Pectoraux', 'Dos', 'Épaules', 'Biceps', 'Triceps', 'Quadriceps', 'Ischios', 'Fessiers', 'Mollets', 'Abdos', 'Avant-bras', 'Autre'];
const VERSION = '1.16.2', VERSION_DATE = '29/11/2026';
const GROUP_COLORS = { 'Pectoraux': '#ef6f6c', 'Dos': '#5b9dff', 'Épaules': '#f5a35b', 'Biceps': '#3ddc97', 'Triceps': '#b18cff', 'Quadriceps': '#4fd1d9', 'Ischios': '#e4c44f', 'Fessiers': '#ff8fc2', 'Mollets': '#8fbf5b', 'Abdos': '#a8b3c7', 'Avant-bras': '#7fd0b8', 'Autre': '#7d8596' };
function gcolor(g) { return GROUP_COLORS[g] || GROUP_COLORS['Autre']; }
const THEMES = [['vert', 'Vert', '#3ddc97'], ['bleu', 'Bleu', '#5b9dff'], ['orange', 'Orange', '#ffa24d'], ['violet', 'Violet', '#b18cff'], ['rose', 'Rose', '#ff7eb6'], ['jaune', 'Jaune', '#f2cf4a']];
const MODES = [['sombre', 'Sombre'], ['clair', 'Clair'], ['auto', 'Auto']];
function isLight() { const m = LS.get('mode', 'sombre'); return m === 'clair' || (m === 'auto' && !!window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches); }
function applyTheme(id) {
  const t = THEMES.find(function (x) { return x[0] === id; }) || THEMES[0], lt = isLight();
  const c0 = [1, 3, 5].map(function (i) { return parseInt(t[2].slice(i, i + 2), 16); }), c = lt ? c0.map(function (v) { return Math.round(v * .62); }) : c0;
  const hex = '#' + c.map(function (v) { return (v < 16 ? '0' : '') + v.toString(16); }).join('');
  const st = document.documentElement.style;
  st.setProperty('--accent', hex);
  st.setProperty('--accent-ink', lt ? '#ffffff' : '#0b0f14');
  st.setProperty('--accent-soft', 'rgba(' + c.join(',') + ',' + (lt ? .12 : .14) + ')');
  st.setProperty('--accent-line', 'rgba(' + c.join(',') + ',' + (lt ? .5 : .45) + ')');
  st.setProperty('--accent-glow', 'rgba(' + c.join(',') + ',' + (lt ? .2 : .28) + ')');
}
function applyMode() {
  const lt = isLight();
  document.documentElement.setAttribute('data-mode', lt ? 'light' : 'dark');
  const mt = document.querySelector('meta[name=theme-color]'); if (mt) mt.setAttribute('content', lt ? '#ffffff' : '#0f1115');
  applyTheme(LS.get('theme', 'vert'));
}
if (window.matchMedia) { try { window.matchMedia('(prefers-color-scheme: light)').addEventListener('change', function () { if (LS.get('mode', 'sombre') === 'auto') { applyMode(); render(); } }); } catch (e) { /* ancien navigateur */ } }
const BGS = [['degrade', 'Dégradé + points'], ['points', 'Points'], ['grille', 'Grille'], ['diagonales', 'Diagonales'], ['emojis', 'Emojis'], ['uni', 'Uni']];
function applyBg(id) { document.documentElement.setAttribute('data-bg', BGS.some(function (b) { return b[0] === id; }) ? id : 'degrade'); }
/* Nom d'exercice : le mouvement, puis le materiel entre parentheses en petit */
function exLabel(nom) {
  const m = /^(.*?)\s*\(([^()]*)\)\s*$/.exec(String(nom || ''));
  if (!m) return [String(nom || '')];
  return [h('span', { class: 'exn', text: m[1] }), ' ', h('span', { class: 'eq', text: '(' + m[2] + ')' })];
}
function fmtDateFr(iso) { const d = new Date(iso); return p2(d.getDate()) + '/' + p2(d.getMonth() + 1) + '/' + d.getFullYear(); }
const EVENTS = ['Malade', 'Blessure', 'Resto', 'Mauvaise nuit', 'Voyage', 'Autre'];

/* Catalogue de base : charge automatiquement une fois, sans doublons. [id, nom, groupe, type, principal, repos (s), pas (kg)] */
const CATALOG = [
  ['dc-barre', 'DC (Barre libre)', 'Pectoraux', 'charge', 'oui', 150, 2.5],
  ['dc-halteres', 'DC (Haltères)', 'Pectoraux', 'charge', 'non', 120, 2],
  ['dc-smith-machine', 'DC (Smith machine)', 'Pectoraux', 'charge', 'non', 120, 2.5],
  ['dc-machine', 'DC (Machine convergente)', 'Pectoraux', 'charge', 'non', 90, 5],
  ['dc-incline-barre', 'DC incliné (Barre libre)', 'Pectoraux', 'charge', 'non', 120, 2.5],
  ['dc-incline-halteres', 'DC incliné (Haltères)', 'Pectoraux', 'charge', 'non', 120, 2],
  ['dc-incline-smith-machine', 'DC incliné (Smith machine)', 'Pectoraux', 'charge', 'non', 120, 2.5],
  ['dc-incline-machine', 'DC incliné (Machine)', 'Pectoraux', 'charge', 'non', 90, 5],
  ['dc-decline', 'DC décliné (Barre libre)', 'Pectoraux', 'charge', 'non', 120, 2.5],
  ['dc-decline-halteres', 'DC décliné (Haltères)', 'Pectoraux', 'charge', 'non', 120, 2],
  ['dc-decline-smith-machine', 'DC décliné (Smith machine)', 'Pectoraux', 'charge', 'non', 120, 2.5],
  ['ecarte-halteres', 'Écarté (Haltères)', 'Pectoraux', 'charge', 'non', 75, 1],
  ['ecarte-incline-halteres', 'Écarté incliné (Haltères)', 'Pectoraux', 'charge', 'non', 75, 1],
  ['ecarte-poulie', 'Écarté (Poulie vis-à-vis)', 'Pectoraux', 'charge', 'non', 75, 2.5],
  ['pec-deck', 'Pec deck (Machine)', 'Pectoraux', 'charge', 'non', 75, 5],
  ['pompes', 'Pompes (Poids du corps)', 'Pectoraux', 'poids_du_corps', 'non', 75, 2.5],
  ['pompes-lestees-poids-du-corps', 'Pompes lestées (Poids du corps)', 'Pectoraux', 'poids_du_corps', 'non', 90, 2.5],
  ['tractions', 'Tractions (Poids du corps)', 'Dos', 'poids_du_corps', 'non', 120, 2.5],
  ['tractions-neutre', 'Tractions prise neutre (Poids du corps)', 'Dos', 'poids_du_corps', 'non', 120, 2.5],
  ['tractions-assistees-machine', 'Tractions assistées (Machine)', 'Dos', 'charge', 'non', 90, 5],
  ['tirage-vertical', 'Tirage vertical (Poulie)', 'Dos', 'charge', 'non', 90, 5],
  ['tirage-vertical-serre', 'Tirage vertical prise serrée (Poulie)', 'Dos', 'charge', 'non', 90, 5],
  ['tirage-vertical-prise-neutre-poulie', 'Tirage vertical prise neutre (Poulie)', 'Dos', 'charge', 'non', 90, 5],
  ['tirage-vertical-machine', 'Tirage vertical (Machine)', 'Dos', 'charge', 'non', 90, 5],
  ['rowing-barre', 'Rowing (Barre libre)', 'Dos', 'charge', 'oui', 120, 2.5],
  ['rowing-smith-machine', 'Rowing (Smith machine)', 'Dos', 'charge', 'non', 120, 2.5],
  ['rowing-halteres', 'Rowing (Haltères)', 'Dos', 'charge', 'non', 90, 2],
  ['rowing-haltere', 'Rowing unilatéral (Haltère)', 'Dos', 'charge', 'non', 90, 2],
  ['rowing-buste-appuye-halteres', 'Rowing buste appuyé (Haltères)', 'Dos', 'charge', 'non', 90, 2],
  ['rowing-poulie', 'Rowing (Poulie basse)', 'Dos', 'charge', 'non', 90, 5],
  ['rowing-machine', 'Rowing (Machine)', 'Dos', 'charge', 'non', 90, 5],
  ['rowing-t-bar', 'Rowing T-bar (Machine)', 'Dos', 'charge', 'non', 90, 2.5],
  ['souleve-de-terre', 'Soulevé de terre (Barre libre)', 'Dos', 'charge', 'oui', 180, 2.5],
  ['pull-over-poulie', 'Pull-over (Poulie)', 'Dos', 'charge', 'non', 75, 2.5],
  ['pull-over-haltere', 'Pull-over (Haltère)', 'Dos', 'charge', 'non', 75, 1],
  ['shrugs', 'Shrugs (Barre libre)', 'Dos', 'charge', 'non', 75, 2.5],
  ['shrugs-halteres', 'Shrugs (Haltères)', 'Dos', 'charge', 'non', 75, 2],
  ['shrugs-smith-machine', 'Shrugs (Smith machine)', 'Dos', 'charge', 'non', 75, 2.5],
  ['lombaires', 'Extensions lombaires (Banc à lombaires)', 'Dos', 'poids_du_corps', 'non', 75, 2.5],
  ['dev-militaire', 'Militaire (Barre libre)', 'Épaules', 'charge', 'oui', 150, 2.5],
  ['dev-epaules-halteres', 'Militaire (Haltères)', 'Épaules', 'charge', 'non', 120, 2],
  ['militaire-smith-machine', 'Militaire (Smith machine)', 'Épaules', 'charge', 'non', 120, 2.5],
  ['dev-epaules-machine', 'Militaire (Machine)', 'Épaules', 'charge', 'non', 90, 5],
  ['arnold-press', 'Arnold press (Haltères)', 'Épaules', 'charge', 'non', 90, 2],
  ['elevations-laterales', 'Élévations latérales (Haltères)', 'Épaules', 'charge', 'non', 60, 1],
  ['elevations-laterales-poulie', 'Élévations latérales (Poulie)', 'Épaules', 'charge', 'non', 60, 2.5],
  ['elevations-laterales-machine', 'Élévations latérales (Machine)', 'Épaules', 'charge', 'non', 60, 5],
  ['elevations-frontales', 'Élévations frontales (Haltères)', 'Épaules', 'charge', 'non', 60, 1],
  ['elevations-frontales-barre-libre', 'Élévations frontales (Barre libre)', 'Épaules', 'charge', 'non', 60, 2.5],
  ['elevations-frontales-poulie', 'Élévations frontales (Poulie)', 'Épaules', 'charge', 'non', 60, 2.5],
  ['oiseau-halteres', 'Oiseau (Haltères)', 'Épaules', 'charge', 'non', 60, 1],
  ['oiseau-machine', 'Oiseau (Machine)', 'Épaules', 'charge', 'non', 60, 5],
  ['oiseau-poulie-vis-a-vis', 'Oiseau (Poulie vis-à-vis)', 'Épaules', 'charge', 'non', 60, 2.5],
  ['face-pull', 'Face pull (Poulie)', 'Épaules', 'charge', 'non', 60, 2.5],
  ['tirage-menton-barre-libre', 'Tirage menton (Barre libre)', 'Épaules', 'charge', 'non', 75, 2.5],
  ['curl-barre', 'Curl (Barre libre)', 'Biceps', 'charge', 'non', 75, 2.5],
  ['curl-barre-ez', 'Curl (Barre EZ)', 'Biceps', 'charge', 'non', 75, 2.5],
  ['curl-halteres', 'Curl (Haltères)', 'Biceps', 'charge', 'non', 60, 1],
  ['curl-marteau', 'Curl marteau (Haltères)', 'Biceps', 'charge', 'non', 60, 1],
  ['curl-marteau-poulie-corde', 'Curl marteau (Poulie corde)', 'Biceps', 'charge', 'non', 60, 2.5],
  ['curl-pupitre', 'Curl pupitre (Barre EZ)', 'Biceps', 'charge', 'non', 60, 2.5],
  ['curl-pupitre-machine', 'Curl pupitre (Machine)', 'Biceps', 'charge', 'non', 60, 5],
  ['curl-pupitre-haltere', 'Curl pupitre (Haltère)', 'Biceps', 'charge', 'non', 60, 1],
  ['curl-incline', 'Curl incliné (Haltères)', 'Biceps', 'charge', 'non', 60, 1],
  ['curl-poulie-basse', 'Curl (Poulie basse)', 'Biceps', 'charge', 'non', 60, 2.5],
  ['curl-concentre', 'Curl concentré (Haltère)', 'Biceps', 'charge', 'non', 60, 1],
  ['dips', 'Dips (Poids du corps)', 'Triceps', 'poids_du_corps', 'non', 120, 2.5],
  ['dips-machine', 'Dips (Machine)', 'Triceps', 'charge', 'non', 90, 5],
  ['extension-triceps-poulie', 'Extension triceps (Poulie barre)', 'Triceps', 'charge', 'non', 60, 2.5],
  ['extension-triceps-corde', 'Extension triceps (Poulie corde)', 'Triceps', 'charge', 'non', 60, 2.5],
  ['extension-triceps-machine', 'Extension triceps (Machine)', 'Triceps', 'charge', 'non', 60, 5],
  ['barre-au-front', 'Barre au front (Barre EZ)', 'Triceps', 'charge', 'non', 90, 2.5],
  ['barre-au-front-halteres', 'Barre au front (Haltères)', 'Triceps', 'charge', 'non', 90, 1],
  ['extension-nuque', 'Extension nuque (Haltère)', 'Triceps', 'charge', 'non', 60, 1],
  ['extension-nuque-poulie-corde', 'Extension nuque (Poulie corde)', 'Triceps', 'charge', 'non', 60, 2.5],
  ['kickback-triceps', 'Kickback triceps (Haltère)', 'Triceps', 'charge', 'non', 60, 1],
  ['kickback-triceps-poulie', 'Kickback triceps (Poulie)', 'Triceps', 'charge', 'non', 60, 2.5],
  ['dc-serre', 'DC prise serrée (Barre libre)', 'Triceps', 'charge', 'non', 120, 2.5],
  ['dc-prise-serree-smith-machine', 'DC prise serrée (Smith machine)', 'Triceps', 'charge', 'non', 120, 2.5],
  ['squat', 'Squat (Barre libre)', 'Quadriceps', 'charge', 'oui', 180, 2.5],
  ['squat-smith-machine', 'Squat (Smith machine)', 'Quadriceps', 'charge', 'non', 150, 2.5],
  ['squat-avant', 'Squat avant (Barre libre)', 'Quadriceps', 'charge', 'non', 150, 2.5],
  ['presse', 'Presse à cuisses (Machine)', 'Quadriceps', 'charge', 'oui', 150, 5],
  ['hack-squat', 'Hack squat (Machine)', 'Quadriceps', 'charge', 'non', 120, 5],
  ['leg-extension', 'Leg extension (Machine)', 'Quadriceps', 'charge', 'non', 75, 5],
  ['fentes-marchees', 'Fentes marchées (Haltères)', 'Quadriceps', 'charge', 'non', 90, 2],
  ['fentes-barre-libre', 'Fentes (Barre libre)', 'Quadriceps', 'charge', 'non', 90, 2.5],
  ['fentes-smith-machine', 'Fentes (Smith machine)', 'Quadriceps', 'charge', 'non', 90, 2.5],
  ['fentes-bulgares', 'Fentes bulgares (Haltères)', 'Quadriceps', 'charge', 'non', 90, 2],
  ['fentes-bulgares-smith-machine', 'Fentes bulgares (Smith machine)', 'Quadriceps', 'charge', 'non', 90, 2.5],
  ['goblet-squat', 'Goblet squat (Haltère)', 'Quadriceps', 'charge', 'non', 90, 2],
  ['step-up-halteres', 'Step-up (Haltères)', 'Quadriceps', 'charge', 'non', 90, 2],
  ['souleve-roumain', 'Soulevé de terre roumain (Barre libre)', 'Ischios', 'charge', 'non', 120, 2.5],
  ['souleve-de-terre-roumain-halteres', 'Soulevé de terre roumain (Haltères)', 'Ischios', 'charge', 'non', 120, 2],
  ['souleve-de-terre-roumain-smith-machine', 'Soulevé de terre roumain (Smith machine)', 'Ischios', 'charge', 'non', 120, 2.5],
  ['leg-curl', 'Leg curl assis (Machine)', 'Ischios', 'charge', 'non', 75, 5],
  ['leg-curl-allonge', 'Leg curl allongé (Machine)', 'Ischios', 'charge', 'non', 75, 5],
  ['good-morning', 'Good morning (Barre libre)', 'Ischios', 'charge', 'non', 90, 2.5],
  ['hip-thrust', 'Hip thrust (Barre libre)', 'Fessiers', 'charge', 'non', 120, 5],
  ['hip-thrust-smith-machine', 'Hip thrust (Smith machine)', 'Fessiers', 'charge', 'non', 120, 5],
  ['hip-thrust-machine', 'Hip thrust (Machine)', 'Fessiers', 'charge', 'non', 120, 5],
  ['abduction-machine', 'Abduction (Machine)', 'Fessiers', 'charge', 'non', 60, 5],
  ['adduction-machine', 'Adduction (Machine)', 'Fessiers', 'charge', 'non', 60, 5],
  ['kickback-poulie', 'Kickback fessiers (Poulie)', 'Fessiers', 'charge', 'non', 60, 2.5],
  ['kickback-fessiers-machine', 'Kickback fessiers (Machine)', 'Fessiers', 'charge', 'non', 60, 5],
  ['mollets-debout', 'Mollets debout (Machine)', 'Mollets', 'charge', 'non', 60, 5],
  ['mollets-debout-smith-machine', 'Mollets debout (Smith machine)', 'Mollets', 'charge', 'non', 60, 5],
  ['mollets-assis', 'Mollets assis (Machine)', 'Mollets', 'charge', 'non', 60, 5],
  ['mollets-presse', 'Mollets (Presse)', 'Mollets', 'charge', 'non', 60, 5],
  ['mollets-unilateral-haltere', 'Mollets unilatéral (Haltère)', 'Mollets', 'charge', 'non', 60, 2],
  ['crunch', 'Crunch (Poids du corps)', 'Abdos', 'poids_du_corps', 'non', 60, 2.5],
  ['crunch-poulie', 'Crunch (Poulie)', 'Abdos', 'charge', 'non', 60, 2.5],
  ['crunch-machine', 'Crunch (Machine)', 'Abdos', 'charge', 'non', 60, 5],
  ['crunch-decline-banc-decline', 'Crunch décliné (Banc décliné)', 'Abdos', 'poids_du_corps', 'non', 60, 2.5],
  ['releve-jambes', 'Relevé de jambes (Chaise romaine)', 'Abdos', 'poids_du_corps', 'non', 60, 2.5],
  ['roue-abdominale', 'Roue abdominale (Poids du corps)', 'Abdos', 'poids_du_corps', 'non', 60, 2.5]
];

/* Anciens identifiants (catalogue v1), pour la mise a jour automatique */
const OLD_CATALOG_IDS = ['dc-barre', 'dc-halteres', 'dc-incline-barre', 'dc-incline-halteres', 'dc-decline', 'dc-machine', 'ecarte-halteres', 'ecarte-poulie', 'pec-deck', 'pompes', 'tractions', 'tractions-neutre', 'tirage-vertical', 'tirage-vertical-serre', 'rowing-barre', 'rowing-haltere', 'rowing-poulie', 'rowing-machine', 'rowing-t-bar', 'souleve-de-terre', 'pull-over-poulie', 'shrugs', 'lombaires', 'dev-militaire', 'dev-epaules-halteres', 'dev-epaules-machine', 'arnold-press', 'elevations-laterales', 'elevations-laterales-poulie', 'elevations-frontales', 'oiseau-halteres', 'oiseau-machine', 'face-pull', 'curl-barre', 'curl-barre-ez', 'curl-halteres', 'curl-marteau', 'curl-pupitre', 'curl-incline', 'curl-poulie-basse', 'curl-concentre', 'dips', 'extension-triceps-poulie', 'extension-triceps-corde', 'barre-au-front', 'extension-nuque', 'kickback-triceps', 'dc-serre', 'squat', 'squat-avant', 'presse', 'hack-squat', 'leg-extension', 'fentes-marchees', 'fentes-bulgares', 'goblet-squat', 'souleve-roumain', 'leg-curl', 'leg-curl-allonge', 'good-morning', 'hip-thrust', 'abduction-machine', 'kickback-poulie', 'mollets-debout', 'mollets-assis', 'mollets-presse', 'crunch', 'crunch-poulie', 'releve-jambes', 'roue-abdominale'];
const CATALOG_VER = 2;

function h(tag, a) {
  const e = document.createElement(tag);
  let val;
  if (a) {
    Object.keys(a).forEach(function (k) {
      const v = a[k];
      if (v === null || v === undefined || v === false) return;
      if (k === 'class') e.className = v;
      else if (k === 'text') e.textContent = v;
      else if (k === 'value') val = v;
      else if (k === 'checked') e.checked = !!v;
      else if (k.slice(0, 2) === 'on') e.addEventListener(k.slice(2), v);
      else e.setAttribute(k, v === true ? '' : v);
    });
  }
  const kids = Array.prototype.slice.call(arguments, 2);
  (function add(list) {
    list.forEach(function (c) {
      if (Array.isArray(c)) return add(c);
      if (c === null || c === undefined || c === false) return;
      e.append(c.nodeType ? c : document.createTextNode(String(c)));
    });
  })(kids);
  if (val !== undefined) e.value = val;
  return e;
}

/* ================================================================== */
/* Etat                                                                */
/* ================================================================== */
function emptyData() {
  return {
    config: { programmes: [], modeles: [], plan: [], exercices: [], objectifs: [], reglages: [] },
    history: { lastByModel: {}, lastAny: {}, best: {}, stagn: [], prs: [], n: {} },
    sessions: [], measures: [], activities: [], events: []
  };
}
const S = {
  cfg: LS.get('cfg', { url: '', key: '' }),
  data: LS.get('data', null) || emptyData(),
  outbox: LS.get('outbox', []),
  active: LS.get('active', null),
  drafts: {},
  view: 'home',
  tab: 'ex',
  syncErr: '',
  online: true
};
if (!S.data.config || !S.data.history) S.data = emptyData();
S.view = S.cfg.url && S.cfg.key ? 'home' : 'setup';
let inflight = null, flushing = false;

function setting(k, d) {
  const r = (S.data.config.reglages || []).find(function (x) { return x.cle === k; });
  if (!r || r.valeur === '' || r.valeur === null || r.valeur === undefined) return d;
  const n = num(r.valeur);
  return n === null ? d : n;
}
function EX(id) { return (S.data.config.exercices || []).find(function (e) { return e.id === id; }); }
function exName(id) { const e = EX(id); return e ? e.nom : id; }
function MOD(id) { return (S.data.config.modeles || []).find(function (m) { return m.id === id; }); }
function planFor(modele, ex) {
  return (S.data.config.plan || []).find(function (p) { return p.modele === modele && p.exercice === ex; });
}
function planRows(modele) {
  return (S.data.config.plan || []).filter(function (p) { return p.modele === modele; })
    .sort(function (a, b) { return (num(a.ordre) || 0) - (num(b.ordre) || 0); });
}
function latestWeight() {
  const m = (S.data.measures || []).filter(function (x) { return num(x.poids) !== null; });
  return m.length ? num(m[m.length - 1].poids) : null;
}
function parsePile(s) {
  return String(s || '').split(/[;\s]+/).map(num).filter(function (x) { return x !== null; });
}
function stepRound(ex, v) {
  const pile = parsePile(ex && ex.pile);
  if (pile.length) {
    let best = pile[0];
    pile.forEach(function (p) { if (Math.abs(p - v) < Math.abs(best - v)) best = p; });
    return best;
  }
  const step = num(ex && ex.pas) || 2.5;
  return Math.max(0, Math.round(v / step) * step);
}

/* ================================================================== */
/* Synchronisation (file d'attente hors ligne)                          */
/* ================================================================== */
async function api(body) {
  const res = await fetch(S.cfg.url, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify(Object.assign({ key: S.cfg.key }, body)),
    redirect: 'follow'
  });
  const j = await res.json();
  if (!j.ok) throw new Error(j.error || 'Erreur du moteur');
  return j;
}
function saveOutbox() { LS.set('outbox', S.outbox); }
function enqueue(item) {
  S.outbox = S.outbox.filter(function (o) {
    if (o === inflight) return true;
    if (item.action === 'saveTable' && o.action === 'saveTable' && o.table === item.table) return false;
    if (item.action === 'upsertSession' && o.action === 'upsertSession' && o.session.id === item.session.id) return false;
    return true;
  });
  S.outbox.push(item);
  saveOutbox();
  renderBadge();
  flush();
}
async function flush() {
  if (flushing || !S.cfg.url || !S.outbox.length) { renderBadge(); return; }
  flushing = true;
  try {
    while (S.outbox.length) {
      inflight = S.outbox[0];
      await api(inflight);
      const i = S.outbox.indexOf(inflight);
      if (i >= 0) S.outbox.splice(i, 1);
      inflight = null;
      saveOutbox();
    }
    S.syncErr = '';
  } catch (e) {
    S.syncErr = e && e.message ? e.message : 'hors ligne';
  } finally {
    inflight = null;
    flushing = false;
    renderBadge();
  }
}
/* Ancien moteur sans activites/evenements : on garde ce qui a ete saisi sur ce telephone */
function keepLocal(d) {
  if (!d.activities) d.activities = (S.data && S.data.activities) || [];
  if (!d.events) d.events = (S.data && S.data.events) || [];
}
/* Profondeur d'historique chargee dans l'appli : tout par defaut (reglage propre au telephone) */
const HIST_DEPTHS = [['all', 'Tout', 0], ['24', '2 ans', 24], ['12', '1 an', 12], ['6', '6 mois', 6]];
function histSince() {
  const d = HIST_DEPTHS.find(function (x) { return x[0] === LS.get('histDepth', 'all'); });
  if (!d || !d[2]) return '';
  const t = new Date(); t.setMonth(t.getMonth() - d[2]);
  return todayStr(t);
}
async function refresh() {
  if (!S.cfg.url || !S.cfg.key) return;
  await flush();
  if (S.outbox.length) return;
  try {
    const j = await api({ action: 'bootstrap', since: histSince() });
    keepLocal(j.data);
    S.data = j.data;
    LS.set('data', S.data);
    maybeSeedCatalog();
    S.syncErr = '';
    if (S.view === 'home') render();
  } catch (e) {
    S.syncErr = e && e.message ? e.message : 'hors ligne';
  }
  renderBadge();
}
/* Catalogue : ajoute les exercices de base absents (par id), sans toucher aux autres */
function seedCatalog() {
  const C = S.data.config, have = {};
  (C.exercices || []).forEach(function (e) { have[e.id] = true; });
  const add = CATALOG.filter(function (x) { return !have[x[0]]; }).map(function (x) {
    return { id: x[0], nom: x[1], groupe: x[2], type: x[3], principal: x[4], repos: x[5], pas: x[6], pile: '' };
  });
  if (!add.length) return 0;
  C.exercices = (C.exercices || []).concat(add);
  saveConfig('exercices');
  return add.length;
}
/* Premiere connexion : catalogue vide -> charge une fois. Ancien catalogue v1 -> renomme, retire les anciens inutilises, complete. */
function maybeSeedCatalog() {
  if (LS.get('catalogVer', 0) >= CATALOG_VER) return;
  const C = S.data.config, ex = C.exercices || [];
  if (!ex.length) {
    if (LS.get('catalogSeeded', false)) { LS.set('catalogVer', CATALOG_VER); return; }
    if (seedCatalog()) { LS.set('catalogSeeded', true); LS.set('catalogVer', CATALOG_VER); toast('Catalogue d\'exercices ajouté'); }
    return;
  }
  if (!ex.some(function (e) { return OLD_CATALOG_IDS.indexOf(e.id) >= 0; })) { LS.set('catalogVer', CATALOG_VER); return; }
  const byId = {};
  CATALOG.forEach(function (x) { byId[x[0]] = x; });
  const used = JSON.stringify([C.plan || [], C.objectifs || [], S.data.history || {}]);
  C.exercices = ex.filter(function (e) {
    return !(OLD_CATALOG_IDS.indexOf(e.id) >= 0 && !byId[e.id] && used.indexOf('"' + e.id + '"') < 0);
  });
  C.exercices.forEach(function (e) { if (byId[e.id] && OLD_CATALOG_IDS.indexOf(e.id) >= 0) { e.nom = byId[e.id][1]; e.groupe = byId[e.id][2]; } });
  seedCatalog();
  saveConfig('exercices');
  LS.set('catalogSeeded', true); LS.set('catalogVer', CATALOG_VER);
  toast('Catalogue d\'exercices mis à jour');
}
/* Exercices tries par groupe musculaire puis par nom */
function exList() {
  return (S.data.config.exercices || []).slice().sort(function (a, b) {
    const ga = GROUPES.indexOf(a.groupe), gb = GROUPES.indexOf(b.groupe);
    return (ga < 0 ? 99 : ga) - (gb < 0 ? 99 : gb) || String(a.nom).localeCompare(String(b.nom), 'fr');
  });
}

function saveConfig(table) {
  LS.set('data', S.data);
  enqueue({ action: 'saveTable', table: table, rows: S.data.config[table] });
}
function renderBadge() {
  const b = $('badge');
  if (!b) return;
  b.className = 'badge';
  if (S.syncErr) {
    const offline = /fetch|network|load failed|hors ligne/i.test(S.syncErr);
    if (offline) { b.classList.add(S.outbox.length ? 'wait' : 'ok'); b.textContent = S.outbox.length ? '● ' + S.outbox.length + ' en attente' : '● hors ligne'; }
    else { b.classList.add('err'); b.textContent = '● erreur : ' + S.syncErr.slice(0, 40); }
  } else if (S.outbox.length) { b.classList.add('wait'); b.textContent = '● ' + S.outbox.length + ' en attente'; }
  else { b.classList.add('ok'); b.textContent = '● à jour'; }
}

/* ================================================================== */
/* Fenetres et messages                                                */
/* ================================================================== */
function openModal(node) {
  const m = $('modal');
  m.innerHTML = '';
  m.append(h('div', { class: 'sheet' }, node));
  m.hidden = false;
  m.onclick = function (e) { if (e.target === m) closeModal(); };
}
function closeModal() { const m = $('modal'); m.hidden = true; m.innerHTML = ''; }
let toastTimer = null;
function toast(msg) {
  const t = $('toast');
  t.textContent = msg; t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(function () { t.hidden = true; }, 2400);
}
function field(label, input, cls) { return h('div', { class: 'field ' + (cls || '') }, h('label', { text: label }), input); }
function opts(list, sel) {
  return list.map(function (o) {
    const v = Array.isArray(o) ? o[0] : o, l = Array.isArray(o) ? o[1] : o;
    return h('option', { value: v, selected: String(v) === String(sel) }, l);
  });
}

/* ================================================================== */
/* Historique et calculs cote appli                                    */
/* ================================================================== */
function groupSets(sets) {
  const g = {};
  (sets || []).forEach(function (s) { (g[s.n] = g[s.n] || []).push(s); });
  return Object.keys(g).map(Number).sort(function (a, b) { return a - b; }).map(function (k) {
    return g[k].slice().sort(function (a, b) { return a.o - b.o; });
  });
}
function fmtSet(ex, c, r, type) {
  const bw = ex && ex.type === 'poids_du_corps';
  if (type === 'test_1RM') return '1RM ' + fmtN(c) + ' kg';
  const load = bw ? (c === 0 ? 'PdC' : (c > 0 ? 'PdC+' + fmtN(c) : 'PdC' + fmtN(c))) : fmtN(c);
  return load + '×' + r;
}
function fmtGroup(ex, grp) { return grp.map(function (s) { return fmtSet(ex, s.c, s.r, s.t); }).join(' → '); }
function lastRec(modele, exId) {
  const H = S.data.history;
  return (modele && H.lastByModel[modele] && H.lastByModel[modele][exId]) || H.lastAny[exId] || null;
}
function bestOf(ex, sets, dateIso) {
  const bw = ex && ex.type === 'poids_du_corps';
  const weight = bw ? latestWeight() : null;
  let best = null, bv = -1;
  sets.forEach(function (x) {
    if (x.o > 1) return;
    let eff = x.c;
    if (bw) { if (weight === null) return; eff = weight + x.c; }
    if (!(eff > 0)) return;
    let v;
    if (x.t === 'test_1RM') v = eff;
    else if (x.r >= 1 && x.r <= 12) v = e1rm(eff, x.r);
    else return;
    if (v > bv) { bv = v; best = { c: x.c, r: x.r, e: v, t: x.t }; }
  });
  return best;
}
function applyToHistory(A) {
  const H = S.data.history;
  const byEx = {};
  A.sets.forEach(function (s) { (byEx[s.ex] = byEx[s.ex] || []).push(s); });
  Object.keys(byEx).forEach(function (exId) {
    const sets = byEx[exId].slice().sort(function (a, b) { return a.numero - b.numero || a.ordre - b.ordre; })
      .map(function (x) { return { n: x.numero, c: x.charge, r: x.reps, o: x.ordre, t: x.type }; });
    const rec = { sid: A.id, date: A.start, sets: sets };
    const newer = function (cur) { return !cur || Date.parse(cur.date) <= Date.parse(rec.date); };
    if (A.modele) { H.lastByModel[A.modele] = H.lastByModel[A.modele] || {}; if (newer(H.lastByModel[A.modele][exId])) H.lastByModel[A.modele][exId] = rec; }
    if (newer(H.lastAny[exId])) H.lastAny[exId] = rec;
    H.n[exId] = (H.n[exId] || 0) + 1;
    const b = bestOf(EX(exId), sets, A.start);
    if (b && (!H.best[exId] || b.e > H.best[exId].e + 1e-9)) {
      H.best[exId] = { sid: A.id, date: A.start, c: b.c, r: b.r, e: r1(b.e), t: b.t };
      H.stagn = H.stagn.filter(function (x) { return x !== exId; });
    }
  });
  LS.set('data', S.data);
}

/* ================================================================== */
/* Rendu general                                                       */
/* ================================================================== */
function render() {
  const root = $('app');
  root.innerHTML = '';
  let node;
  if (S.view === 'setup') node = renderSetup();
  else if (S.view === 'session' && S.active) node = renderSession();
  else if (S.view === 'manage') node = renderManage();
  else if (S.view === 'stats') node = renderStats();
  else { S.view = 'home'; node = renderHome(); }
  root.append(node);
  syncHistory();
  renderBadge();
  tick();
}
function topbar(title, left) {
  return h('div', { class: 'topbar' },
    left || null,
    h('h1', { class: 'grow', text: title }),
    h('span', { id: 'badge', class: 'badge', onclick: function () { refresh(); } }, '…'));
}
function go(view) { S.view = view; render(); window.scrollTo(0, 0); if (view === 'stats') loadStats(); }
/* Bouton maison (toutes les pages sauf l'accueil) */
function homeBtn() {
  const b = h('button', { class: 'btn small ghost iconbtn homebtn', 'aria-label': 'Accueil', title: 'Accueil', onclick: goHome });
  b.innerHTML = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.5 11.2 12 4l8.5 7.2"/><path d="M5.8 9.8V20h12.4V9.8"/><path d="M10 20v-5.5h4V20"/></svg>';
  return b;
}
function goHome() {
  if (window.history.state && window.history.state.sub) { window.history.back(); return; }
  go('home');
}
/* Geste retour : le retour du telephone (ou un glissement vers la droite) ramene a l'accueil */
function syncHistory() {
  try {
    const sub = S.view !== 'home' && S.view !== 'setup';
    const has = !!(window.history.state && window.history.state.sub);
    if (sub && !has) window.history.pushState({ sub: 1 }, '');
    else if (!sub && has) window.history.back();
  } catch (e) {}
}
window.addEventListener('popstate', function () {
  if (S.view !== 'home' && S.view !== 'setup') { closeModal(); S.view = 'home'; render(); window.scrollTo(0, 0); }
});
(function () {
  let x0 = 0, y0 = 0, t0 = 0, ok = false;
  document.addEventListener('touchstart', function (e) {
    const t = e.touches[0]; x0 = t.clientX; y0 = t.clientY; t0 = Date.now();
    ok = (S.view === 'stats' || S.view === 'manage') && $('modal').hidden && !(e.target.closest && e.target.closest('.tabs,.wbars,input,select,textarea,.chips'));
  }, { passive: true });
  document.addEventListener('touchend', function (e) {
    if (!ok) return; ok = false;
    const t = e.changedTouches[0], dx = t.clientX - x0, dy = Math.abs(t.clientY - y0);
    if (dx > 80 && dy < 55 && dx > dy * 2 && Date.now() - t0 < 700) goHome();
  }, { passive: true });
})();

/* ------------------------------------------------------------------ */
/* Connexion au moteur                                                 */
/* ------------------------------------------------------------------ */
function renderSetup() {
  const url = h('input', { type: 'text', placeholder: 'https://script.google.com/macros/s/…/exec', value: S.cfg.url });
  const key = h('input', { type: 'text', placeholder: 'ta clé secrète', value: S.cfg.key });
  const msg = h('p', { class: 'small muted' });
  return h('div', { class: 'screen' },
    h('h1', { text: 'Connexion au moteur' }),
    h('p', { class: 'muted', text: "Colle l'adresse de l'application web Apps Script et la clé secrète définie dans Code.gs. Ces deux informations restent sur ce téléphone." }),
    field('Adresse du moteur', url),
    field('Clé secrète', key),
    msg,
    h('button', {
      class: 'btn primary', text: 'Tester et enregistrer',
      onclick: async function () {
        const u = url.value.trim(), k = key.value.trim();
        if (!u || !k) { msg.textContent = 'Les deux champs sont requis.'; return; }
        msg.textContent = 'Test en cours…';
        const prev = S.cfg;
        S.cfg = { url: u, key: k };
        try {
          const j = await api({ action: 'bootstrap' });
          keepLocal(j.data); S.data = j.data; LS.set('data', S.data); LS.set('cfg', S.cfg); maybeSeedCatalog();
          S.syncErr = ''; S.view = 'home'; render(); toast('Connecté');
        } catch (e) {
          S.cfg = prev;
          msg.textContent = 'Échec : ' + (e && e.message ? e.message : e) + '. Vérifie l\'adresse (elle finit par /exec) et la clé.';
        }
      }
    }));
}

/* ------------------------------------------------------------------ */
/* Accueil                                                             */
/* ------------------------------------------------------------------ */
function activeModels() {
  const progs = S.data.config.programmes || [];
  const act = progs.filter(function (p) { return String(p.actif).toLowerCase() === 'oui'; }).map(function (p) { return p.id; });
  const all = S.data.config.modeles || [];
  const ms = act.length ? all.filter(function (m) { return act.indexOf(m.programme) >= 0; }) : all;
  return ms.slice().sort(function (a, b) { return (num(a.ordre) || 0) - (num(b.ordre) || 0); });
}
function suggestModel() {
  const ms = activeModels();
  if (!ms.length) return null;
  const today = DAYS[new Date().getDay()];
  const byDay = ms.find(function (m) { return dayKey(m.jour) === today; });
  if (byDay) return { m: byDay, why: 'prévue aujourd\'hui' };
  const lastS = S.data.sessions.slice().reverse().find(function (s) { return ms.some(function (m) { return m.id === s.modele; }); });
  if (!lastS) return { m: ms[0], why: 'début du programme' };
  const i = ms.findIndex(function (m) { return m.id === lastS.modele; });
  return { m: ms[(i + 1) % ms.length], why: 'suite de ta rotation' };
}
/* Icones au trait (une seule couleur : la couleur principale choisie) */
const ICONS = {
  poids: '<circle cx="12" cy="5.8" r="2.3"/><path d="M6.7 20.5h10.6l1.6-9.8a1.2 1.2 0 0 0-1.2-1.4H6.3a1.2 1.2 0 0 0-1.2 1.4z"/>',
  sport: '<path d="M3 12h4l2.2-6 4.2 12 2.4-6H21"/>',
  evenement: '<path d="M6 21V4"/><path d="M6 4.5h11.5l-2.3 3.8 2.3 3.8H6"/>',
  stats: '<path d="M4 20V10"/><path d="M10 20V4"/><path d="M16 20v-7"/><path d="M21 20H3"/>',
  infos: '<circle cx="12" cy="8" r="3.6"/><path d="M4.5 20.5c.6-3.9 3.6-6 7.5-6s6.9 2.1 7.5 6"/>',
  passee: '<path d="M3.5 12a8.5 8.5 0 1 0 2.7-6.2L3.5 8.5"/><path d="M3.5 3.8v4.7h4.7"/><path d="M12 7.5V12l3 2"/>',
  musique: '<path d="M9 18V5.5l11-2V16"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="17.5" cy="16" r="2.5"/>'
};
function icoSvg(name, size) { return '<svg viewBox="0 0 24 24" width="' + size + '" height="' + size + '" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + ICONS[name] + '</svg>'; }

/* ------------------------------------------------------------------ */
/* Raccourci vers une appli de musique (choisie dans Reglages)         */
/* ------------------------------------------------------------------ */
const MUSIC_APPS = [
  ['ytmusic', 'YouTube Music', 'com.google.android.apps.youtube.music', 'music.youtube.com', '/'],
  ['spotify', 'Spotify', 'com.spotify.music', 'open.spotify.com', '/'],
  ['deezer', 'Deezer', 'deezer.android.app', 'www.deezer.com', '/'],
  ['amazon', 'Amazon Music', 'com.amazon.mp3', 'music.amazon.fr', '/'],
  ['apple', 'Apple Music', 'com.apple.android.music', 'music.apple.com', '/fr'],
  ['tidal', 'Tidal', 'com.aspiro.tidal', 'tidal.com', '/'],
  ['soundcloud', 'SoundCloud', 'com.soundcloud.android', 'soundcloud.com', '/']
];
function musicApp() { const id = LS.get('music', ''); return MUSIC_APPS.find(function (a) { return a[0] === id; }) || null; }
function musicWeb(a) { return 'https://' + a[3] + a[4]; }
/* Android : lien "intent" qui ouvre l'appli installee, sinon la version web */
function musicIntent(a) { return 'intent://' + a[3] + a[4] + '#Intent;scheme=https;package=' + a[2] + ';S.browser_fallback_url=' + encodeURIComponent(musicWeb(a)) + ';end'; }
function openMusic() {
  const a = musicApp(); if (!a) return;
  if (/Android/i.test(navigator.userAgent || '')) location.href = musicIntent(a);
  else window.open(musicWeb(a), '_blank', 'noopener');
}
/* Logo : si le fichier music/<id>.png existe dans le depot (ajoute par toi), il remplace la note */
function musicLogo(a, size) {
  const box = h('span', { class: 'mlogo' });
  box.innerHTML = icoSvg('musique', size);
  try {
    const img = new Image(); img.alt = '';
    img.onload = function () { box.innerHTML = ''; box.classList.add('has'); img.style.width = img.style.height = size + 'px'; box.append(img); };
    img.src = 'music/' + a[0] + '.png';
  } catch (e) { /* pas d'image : on garde la note */ }
  return box;
}
function musicBtn() {
  const a = musicApp(); if (!a) return null;
  return h('button', { class: 'btn ghost musicbtn', onclick: openMusic }, h('span', { class: 'qi' }, musicLogo(a, 26)), h('span', { class: 'ql', text: 'Ouvrir ' + a[1] }));
}
function musicIconBtn() {
  const a = musicApp(); if (!a) return null;
  return h('button', { class: 'btn small ghost iconbtn', title: 'Ouvrir ' + a[1], 'aria-label': 'Ouvrir ' + a[1], onclick: openMusic }, musicLogo(a, 24));
}

/* ------------------------------------------------------------------ */
/* Export CSV (zip) : toutes les donnees, lisibles avec Excel          */
/* ------------------------------------------------------------------ */
function crc32(u8) {
  if (!crc32.t) { crc32.t = []; for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; crc32.t[n] = c >>> 0; } }
  let crc = 0xFFFFFFFF;
  for (let i = 0; i < u8.length; i++) crc = crc32.t[(crc ^ u8[i]) & 255] ^ (crc >>> 8);
  return (crc ^ 0xFFFFFFFF) >>> 0;
}
function zipStore(files) {
  const enc = new TextEncoder(), parts = [], central = [], d = new Date();
  let offset = 0;
  const dt = ((d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1)) & 0xFFFF;
  const dd = (((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate()) & 0xFFFF;
  files.forEach(function (f) {
    const name = enc.encode(f.name), data = enc.encode(f.text), crc = crc32(data);
    const lh = new DataView(new ArrayBuffer(30));
    lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0x0800, true); lh.setUint16(8, 0, true);
    lh.setUint16(10, dt, true); lh.setUint16(12, dd, true); lh.setUint32(14, crc, true); lh.setUint32(18, data.length, true); lh.setUint32(22, data.length, true);
    lh.setUint16(26, name.length, true); lh.setUint16(28, 0, true);
    parts.push(new Uint8Array(lh.buffer), name, data);
    const ch = new DataView(new ArrayBuffer(46));
    ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true); ch.setUint16(8, 0x0800, true); ch.setUint16(10, 0, true);
    ch.setUint16(12, dt, true); ch.setUint16(14, dd, true); ch.setUint32(16, crc, true); ch.setUint32(20, data.length, true); ch.setUint32(24, data.length, true);
    ch.setUint16(28, name.length, true); ch.setUint32(42, offset, true);
    central.push(new Uint8Array(ch.buffer), name);
    offset += 30 + name.length + data.length;
  });
  let csize = 0; central.forEach(function (x) { csize += x.length; });
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true); end.setUint32(12, csize, true); end.setUint32(16, offset, true);
  const all = parts.concat(central, [new Uint8Array(end.buffer)]);
  let total = 0; all.forEach(function (x) { total += x.length; });
  const out = new Uint8Array(total); let pos = 0;
  all.forEach(function (x) { out.set(x, pos); pos += x.length; });
  return out;
}
function csvCell(v) {
  if (v === null || v === undefined) return '';
  if (typeof v === 'number') return String(Math.round(v * 100) / 100).replace('.', ',');
  const t = String(v);
  return /[;"\n\r]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t;
}
function toCsv(head, rows) { return '\ufeff' + [head].concat(rows).map(function (r) { return r.map(csvCell).join(';'); }).join('\r\n') + '\r\n'; }
function buildExport(raw) {
  const cfg = raw.config || {}, exs = {}, mods = {}, progs = {}, bySes = {};
  (cfg.exercices || []).forEach(function (e) { exs[e.id] = e; });
  (cfg.modeles || []).forEach(function (m) { mods[m.id] = m; });
  (cfg.programmes || []).forEach(function (p) { progs[p.id] = p; });
  const dFr = function (v) { v = String(v || ''); if (/^\d{4}-\d\d-\d\d$/.test(v)) return v.slice(8, 10) + '/' + v.slice(5, 7) + '/' + v.slice(0, 4); const d = new Date(v); return isNaN(d) ? v : fmtDateFr(d); };
  const tFr = function (v) { const d = new Date(v); return !v || isNaN(d) || !/\d:\d/.test(String(v)) ? '' : hhmm(d.getTime()); };
  const warm = function (t) { return t === 'echauffement' || t === 'échauffement'; };
  const modName = function (id) { return mods[id] ? mods[id].nom : (id || ''); };
  const progName = function (id) { const m = mods[id]; return m && progs[m.programme] ? progs[m.programme].nom : ''; };
  (raw.sessions || []).forEach(function (x) { bySes[x.id] = x; });
  const sets = (raw.sets || []).slice().sort(function (a, b) { const sa = bySes[a.s], sb = bySes[b.s]; return (sa ? Date.parse(sa.debut) : 0) - (sb ? Date.parse(sb.debut) : 0) || String(a.ts).localeCompare(String(b.ts)); });
  const agg = {};
  const serRows = sets.map(function (r) {
    const x = bySes[r.s], e = exs[r.e] || {}, w = warm(r.t);
    if (!agg[r.s]) agg[r.s] = { n: 0, vol: 0 };
    if (!w) { agg[r.s].n++; agg[r.s].vol += r.c * r.r; }
    return [x ? dFr(x.debut) : '', x ? modName(x.modele) : '', e.nom || r.e, e.groupe || '', r.n, r.t === 'travail' ? 'travail' : (w ? 'échauffement' : r.t), r.o > 1 ? r.o : '', r.c, r.r, w ? '' : Math.round(r.c * r.r * 100) / 100];
  });
  const sesRows = (raw.sessions || []).map(function (x) {
    const a = agg[x.id] || { n: 0, vol: 0 };
    return [dFr(x.debut), tFr(x.debut), tFr(x.fin), x.duree || '', modName(x.modele), progName(x.modele), a.n, Math.round(a.vol), x.note || ''];
  });
  const day = new Date().toISOString().slice(0, 10);
  return [
    { name: 'series.csv', text: toCsv(['Date', 'Séance', 'Exercice', 'Groupe musculaire', 'Série n°', 'Type', 'Palier (dropset)', 'Charge (kg)', 'Répétitions', 'Volume (kg)'], serRows) },
    { name: 'seances.csv', text: toCsv(['Date', 'Début', 'Fin', 'Durée (min)', 'Séance', 'Programme', 'Séries de travail', 'Volume (kg)', 'Commentaire'], sesRows) },
    { name: 'mesures.csv', text: toCsv(['Date', 'Poids (kg)', 'Masse grasse (%)'], (raw.measures || []).map(function (m) { return [dFr(m.date), m.poids, m.mg]; })) },
    { name: 'autres_sports.csv', text: toCsv(['Date', 'Sport', 'Durée (min)', 'Commentaire'], (raw.activities || []).map(function (a) { return [dFr(a.date), a.sport, a.duree || '', a.note]; })) },
    { name: 'evenements.csv', text: toCsv(['Début', 'Fin', 'Type', 'Commentaire'], (raw.events || []).map(function (e) { return [dFr(e.debut), dFr(e.fin), e.type, e.note]; })) },
    { name: 'exercices.csv', text: toCsv(['Exercice', 'Groupe musculaire', 'Type', 'Principal'], (cfg.exercices || []).map(function (e) { return [e.nom, e.groupe, e.type, e.principal]; })) },
    { name: 'LISEZMOI.txt', text: 'Export du ' + dFr(day) + '\r\nFichiers CSV (séparateur « ; », accents UTF-8) : à ouvrir avec Excel ou Google Sheets.\r\nseries.csv : une ligne par série. seances.csv : une ligne par séance terminée.\r\n' }
  ];
}
async function exportCsv(btn) {
  if (!S.cfg.url || !S.cfg.key) { toast('Connexion au moteur nécessaire'); return; }
  if (btn) { btn.disabled = true; btn.textContent = 'Export en cours…'; }
  try {
    await flush();
    const j = await api({ action: 'dashboard' });
    const files = buildExport(j.data);
    const blob = new Blob([zipStore(files)], { type: 'application/zip' });
    const a = h('a', { href: URL.createObjectURL(blob), download: 'muscu-export-' + new Date().toISOString().slice(0, 10) + '.zip' });
    document.body.append(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 4000);
    toast('Export téléchargé');
  } catch (e) {
    toast(/inconnue/i.test(e.message || '') ? 'Moteur Google pas à jour : recolle le dernier Code.gs' : 'Export impossible (' + (e.message || 'hors ligne') + ')');
  }
  if (btn) { btn.disabled = false; btn.textContent = 'Exporter mes données (.zip de CSV)'; }
}
function renderHome() {
  const root = h('div', { class: 'screen' });
  root.append(topbar('Outil de suivi', h('button', { class: 'btn small ghost iconbtn', 'aria-label': 'Paramétrage', text: '⚙', onclick: function () { go('manage'); } })));
  const empty = !(S.data.config.modeles || []).length;
  if (S.active) {
    root.append(h('div', { class: 'card' },
      h('h2', { text: 'Séance en cours' }),
      h('p', { class: 'muted', text: S.active.past ? S.active.nom + ' · séance passée du ' + fmtDateFr(S.active.start) : S.active.nom + ' · démarrée à ' + hhmm(Date.parse(S.active.start)) }),
      h('button', { class: 'btn primary', text: 'Reprendre la séance', onclick: function () { go('session'); } })));
  } else if (empty) {
    root.append(h('div', { class: 'card' },
      h('h2', { text: 'Bienvenue' }),
      h('p', { class: 'muted', text: 'Ton catalogue d\'exercices est prêt. Crée ta première séance, ou charge l\'exemple Push / Pull / Legs pour démarrer vite et l\'adapter ensuite.' }),
      h('div', { class: 'row' },
        h('button', { class: 'btn primary', text: 'Charger l\'exemple', onclick: seedExample }),
        h('button', { class: 'btn ghost', text: 'Créer mes séances', onclick: function () { S.tab = 'seances'; go('manage'); } }))));
  } else {
    root.append(h('button', { class: 'go', onclick: openGo }, 'GO!', h('small', { text: 'Lancer une séance' })));
  }
  const mb = musicBtn();
  if (mb) root.append(mb);
  const qb = function (ico, label, fn) {
    const i = h('span', { class: 'qi' }); i.innerHTML = '<svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + ICONS[ico] + '</svg>';
    return h('button', { class: 'btn qbtn', onclick: fn }, i, h('span', { class: 'ql', text: label }));
  };
  root.append(h('div', { class: 'grid2 quick' },
    qb('poids', 'Poids', openWeigh), qb('sport', 'Autre sport', openSport),
    qb('evenement', 'Événement', openEvent), qb('passee', 'Séance passée', openPast),
    qb('stats', 'Statistiques', function () { go('stats'); }), qb('infos', 'Infos perso', openInfos)));
  if (!empty) root.append(renderCalendar());
  root.append(renderKpis());
  return root;
}

/* ------------------------------------------------------------------ */
/* Calendrier du mois                                                  */
/* ------------------------------------------------------------------ */
const MONTHS = ['Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin', 'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre'];
const EV_COLORS = { 'Malade': '#e4c44f', 'Blessure': '#ff4fa3', 'Resto': '#b18cff', 'Mauvaise nuit': '#7f93b8', 'Voyage': '#4fd1d9', 'Autre': '#a8b3c7' };
function dayOf(iso) { return todayStr(new Date(iso)); }
function addDays(k, n) { const d = new Date(k + 'T12:00:00'); d.setDate(d.getDate() + n); return todayStr(d); }
function calModel(y, m) {
  const sess = {}, acts = {}, evs = {};
  (S.data.sessions || []).forEach(function (x) { const k = dayOf(x.debut); (sess[k] = sess[k] || []).push(x); });
  (S.data.activities || []).forEach(function (x) { const k = String(x.date).slice(0, 10); (acts[k] = acts[k] || []).push(x); });
  (S.data.events || []).forEach(function (x) {
    let k = String(x.debut).slice(0, 10); const end = String(x.fin || x.debut).slice(0, 10);
    for (let i = 0; i < 90 && k <= end; i++) { (evs[k] = evs[k] || []).push(x); k = addDays(k, 1); }
  });
  const planned = {};
  activeModels().forEach(function (mo) { const dk = dayKey(mo.jour); if (dk) (planned[dk] = planned[dk] || []).push(mo.nom); });
  const first = new Date(y, m, 1), last = new Date(y, m + 1, 0);
  const offset = (first.getDay() + 6) % 7;
  const gridStart = addDays(todayStr(first), -offset);
  const total = Math.ceil((offset + last.getDate()) / 7) * 7;
  const today = todayStr();
  const sessKeys = Object.keys(sess).sort();
  const firstDay = sessKeys.length && sessKeys[0] < today ? sessKeys[0] : today;
  const DK = ['dim', 'lun', 'mar', 'mer', 'jeu', 'ven', 'sam'];
  const days = [];
  for (let i = 0; i < total; i++) {
    const k = addDays(gridStart, i), d = new Date(k + 'T12:00:00');
    days.push({ k: k, num: d.getDate(), inMonth: d.getMonth() === m, sess: sess[k] || [], acts: acts[k] || [], evs: evs[k] || [], plan: k >= firstDay ? (planned[DK[d.getDay()]] || []) : [], cls: '', sportDot: false });
  }
  for (let w = 0; w < total; w += 7) {
    const week = days.slice(w, w + 7), missed = [];
    let extra = 0;
    week.forEach(function (d) {
      const hasS = d.sess.length > 0, hasA = d.acts.length > 0, plan = d.plan.length > 0;
      if (hasS) { d.cls = 'done'; d.sportDot = hasA; if (!plan) extra++; }
      else if (hasA && plan) d.cls = 'stripe';
      else if (hasA) { d.cls = ''; d.sportDot = true; }
      else if (plan) { if (d.k >= today) d.cls = 'ring'; else missed.push(d); }
    });
    missed.forEach(function (d, i) { d.cls = i < extra ? 'moved' : 'missed'; });
  }
  return days;
}
function deleteEntry(table, id, listKey, label) {
  if (!confirm('Supprimer ' + label + ' ?')) return;
  S.data[listKey] = (S.data[listKey] || []).filter(function (x) { return x.id !== id; });
  LS.set('data', S.data);
  enqueue({ action: 'deleteRow', table: table, id: id });
  closeModal(); toast('Supprimé');
  if (S.view === 'home') render();
  setTimeout(refresh, 1500);
}
function deleteSession(x) {
  if (!confirm('Supprimer cette séance et toutes ses séries ? Les records et statistiques seront recalculés.')) return;
  S.data.sessions = (S.data.sessions || []).filter(function (y) { return y.id !== x.id; });
  if (S.active && S.active.id === x.id) { S.active = null; LS.set('active', null); S.drafts = {}; }
  LS.set('data', S.data);
  enqueue({ action: 'deleteRow', table: 'seances', id: x.id });
  closeModal(); toast('Séance supprimée');
  render();
  setTimeout(refresh, 1500);
}
/* Rouvre une seance terminee pour corriger ses series, sa date, sa duree ou son commentaire */
async function editSession(id) {
  if (S.active) { toast('Termine d\'abord la séance en cours'); return; }
  let j;
  try { await flush(); j = await api({ action: 'getSession', id: id }); }
  catch (e) { toast(/inconnue/i.test(e.message || '') ? 'Moteur Google pas à jour : recolle le dernier Code.gs' : 'Connexion nécessaire pour modifier'); return; }
  const ss = j.data.session, m = MOD(ss.modele);
  const sets = j.data.sets.map(function (r) { return { id: r.id, ex: r.exercice, numero: r.numero, type: r.type, groupe: r.groupe, ordre: r.ordre, charge: r.charge, reps: r.reps, ts: r.ts, note: r.note }; });
  const exs = [];
  (m ? planRows(m.id).map(function (p) { return p.exercice; }) : []).concat(sets.map(function (x) { return x.ex; })).forEach(function (e) { if (exs.indexOf(e) < 0) exs.push(e); });
  S.active = { id: ss.id, modele: ss.modele, nom: m ? m.nom : 'Séance libre', start: ss.debut, exercises: exs, sets: sets, restStart: null, restTarget: 0, past: true, pastDur: ss.duree || 60, edit: true, origNote: ss.note || '' };
  S.drafts = {};
  LS.set('active', S.active);
  go('session');
}
function openDay(d) {
  const dt = new Date(d.k + 'T12:00:00');
  const rows = [];
  const acts = function (x, edit, del) {
    if (!x.id) return null;
    return h('div', { class: 'ract' }, h('button', { class: 'btn small ghost', text: 'Modifier', onclick: function () { closeModal(); edit(); } }), h('button', { class: 'btn small ghost', text: 'Supprimer', onclick: del }));
  };
  d.sess.forEach(function (x) { const mo = MOD(x.modele); rows.push(h('div', { class: 'dayrow' }, h('p', {}, h('b', { text: '🏋 ' + (mo ? mo.nom : 'Séance') }), ' · ' + hhmm(Date.parse(x.debut)) + (x.duree ? ' · ' + x.duree + ' min' : '')), acts(x, function () { editSession(x.id); }, function () { deleteSession(x); }))); });
  d.acts.forEach(function (x) { rows.push(h('div', { class: 'dayrow' }, h('p', {}, h('b', { text: '🏃 ' + x.sport }), x.duree !== '' && x.duree !== undefined && x.duree !== null ? ' · ' + x.duree + ' min' : ''), acts(x, function () { openSport(x); }, function () { deleteEntry('activites', x.id, 'activities', 'cette activité'); }))); });
  d.evs.forEach(function (x) { rows.push(h('div', { class: 'dayrow' }, h('p', {}, h('b', { text: '📌 ' + x.type }), x.note ? ' · ' + x.note : ''), acts(x, function () { openEvent(x); }, function () { deleteEntry('journal', x.id, 'events', 'cet événement'); }))); });
  if (!rows.length) rows.push(h('p', { class: 'muted', text: d.plan.length ? 'Prévu : ' + d.plan.join(', ') + ' · rien enregistré' : 'Rien d\'enregistré.' }));
  else if (d.plan.length && !d.sess.length) rows.push(h('p', { class: 'small muted', text: 'Prévu : ' + d.plan.join(', ') }));
  openModal(h('div', {}, h('h2', { text: dt.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }) }),
    h('div', {}, rows), h('div', { class: 'row' }, h('button', { class: 'btn primary grow', text: 'Fermer', onclick: closeModal }))));
}
function renderCalendar() {
  const card = h('div', { class: 'card' });
  const now = new Date();
  S.cal = S.cal || { y: now.getFullYear(), m: now.getMonth() };
  function draw() {
    card.innerHTML = '';
    const y = S.cal.y, m = S.cal.m, days = calModel(y, m), today = todayStr();
    const move = function (n) { const d = new Date(y, m + n, 1); S.cal = { y: d.getFullYear(), m: d.getMonth() }; draw(); };
    card.append(h('div', { class: 'calnav' },
      h('button', { class: 'btn small calarrow', text: '‹', onclick: function () { move(-1); } }),
      h('h2', { class: 'grow', text: MONTHS[m] + ' ' + y }),
      h('button', { class: 'btn small calarrow', text: '›', onclick: function () { move(1); } })));
    const box = h('div', { class: 'calbox' });
    const head = h('div', { class: 'calhead' });
    ['L', 'M', 'M', 'J', 'V', 'S', 'D'].forEach(function (l, i) { head.append(h('span', { class: 'calh' + (i >= 5 ? ' we' : ''), text: l })); });
    box.append(head);
    const grid = h('div', { class: 'cal' });
    days.forEach(function (d) {
      if (!d.inMonth) { grid.append(h('span', { class: 'cday blank' })); return; }
      const evTypes = []; d.evs.forEach(function (e) { if (evTypes.indexOf(e.type) < 0) evTypes.push(e.type); });
      const dots = h('span', { class: 'cdots' });
      if (d.sportDot) dots.append(h('i', { class: 'sd' }));
      evTypes.slice(0, 2).forEach(function (t) { dots.append(h('i', { style: 'background:' + (EV_COLORS[t] || EV_COLORS.Autre) })); });
      grid.append(h('button', { class: 'cday', onclick: function () { openDay(d); } },
        h('span', { class: 'cn ' + d.cls + (d.k === today ? ' today' : ''), text: String(d.num) }), dots));
    });
    box.append(grid);
    card.append(box);
    const inM = days.filter(function (d) { return d.inMonth; });
    const ns = inM.reduce(function (a, d) { return a + d.sess.length; }, 0), na = inM.reduce(function (a, d) { return a + d.acts.length; }, 0);
    const sum = ns + ' séance' + (ns > 1 ? 's' : '') + (na ? ' · ' + na + ' autre' + (na > 1 ? 's' : '') + ' sport' + (na > 1 ? 's' : '') : '') + ' ce mois-ci';
    const panel = h('div', { class: 'legpanel' + (S.calLegend ? ' open' : '') });
    const inner = h('div', { class: 'leginner' });
    const lg = h('div', { class: 'legend' });
    [['done', 'Séance'], ['stripe', 'Autre sport à la place'], ['ring', 'Prévue'], ['moved', 'Déplacée'], ['missed', 'Manquée']].forEach(function (x) {
      lg.append(h('span', { class: 'lg' }, h('i', { class: 'cn mini ' + x[0] }), x[1]));
    });
    lg.append(h('span', { class: 'lg' }, h('i', { class: 'sd' }), 'Autre sport'));
    inner.append(lg);
    const evl = h('div', { class: 'legend' });
    Object.keys(EV_COLORS).forEach(function (t) { evl.append(h('span', { class: 'lg' }, h('i', { class: 'edot', style: 'background:' + EV_COLORS[t] }), t)); });
    inner.append(evl);
    panel.append(inner);
    const chev = h('span', { class: 'legchev', text: S.calLegend ? '▴' : '▾' });
    card.append(h('div', { class: 'calfoot' },
      h('span', { class: 'small muted', text: sum }),
      h('button', { class: 'legtoggle', onclick: function () { S.calLegend = !S.calLegend; panel.classList.toggle('open', S.calLegend); chev.textContent = S.calLegend ? '▴' : '▾'; } }, 'Légende ', chev)));
    card.append(panel);
  }
  draw();
  return card;
}

/* ------------------------------------------------------------------ */
/* Repères (accueil)                                                   */
/* ------------------------------------------------------------------ */
function renderKpis() {
  const H = S.data.history;
  const wrap = h('div', { class: 'card' }, h('h2', { text: 'Repères' }));
  const ms = (S.data.measures || []).filter(function (m) { return num(m.poids) !== null; });
  if (ms.length) {
    const lw = ms[ms.length - 1];
    const ref = ms.slice().reverse().find(function (m) { return (Date.parse(lw.date) - Date.parse(m.date)) / 864e5 >= 5; });
    let trend = '';
    if (ref) { const d = num(lw.poids) - num(ref.poids); trend = (d > 0 ? '+' : '') + fmtN(d) + ' kg sur ' + Math.round((Date.parse(lw.date) - Date.parse(ref.date)) / 864e5) + ' j'; }
    const mgv = num(lw.mg);
    wrap.append(h('div', { class: 'rep', onclick: function () { S.stTab = 'corps'; go('stats'); } },
      h('div', { class: 'rl' }, h('span', { class: 'rk', text: 'Corps' }), h('span', { class: 'small muted', text: 'pesée du ' + fmtDateFr(lw.date) })),
      h('div', { class: 'rv' },
        h('span', { class: 'big', text: fmtN(num(lw.poids)) + ' kg' }),
        mgv !== null ? h('span', { class: 'mid', text: fmtN(mgv) + ' % MG' }) : null,
        trend ? h('span', { class: 'small muted', text: trend }) : null)));
  } else {
    wrap.append(h('div', { class: 'rep', onclick: openWeigh }, h('div', { class: 'rl' }, h('span', { class: 'rk', text: 'Corps' })), h('p', { class: 'small muted', text: 'Aucune pesée : touche pour en ajouter une.' })));
  }
  const gg = goalGroups(S.data.config.objectifs || []);
  if (gg.length) {
    wrap.append(h('h3', { class: 'rk2', text: 'Objectifs' }));
    gg.forEach(function (grp) {
      if (gg.length > 1) wrap.append(h('div', { class: 'gcat', text: grp.cat }));
      grp.items.forEach(function (g) { wrap.append(goalRow(g)); });
    });
  }
  if (H.prs && H.prs.length) {
    wrap.append(h('h3', { class: 'rk2', text: 'Derniers records' }));
    H.prs.slice(0, 2).forEach(function (p) {
      wrap.append(h('div', { class: 'recline' }, h('span', { text: exName(p.ex) }), h('span', { class: 'muted', text: fmtN(p.c) + ' kg × ' + p.r + ' · ' + daysAgo(p.date) })));
    });
  }
  if (H.stagn && H.stagn.length) {
    wrap.append(h('div', { class: 'warnbox', style: 'margin-top:12px' }, h('b', { text: 'Stagnation : ' }), H.stagn.slice(0, 3).map(exName).join(', ') + (H.stagn.length > 3 ? ' +' + (H.stagn.length - 3) : '')));
  }
  return wrap;
}
function goalStats(o) {
  const dep = num(o.depart), cib = num(o.cible);
  if (dep === null || cib === null || dep === cib) return null;
  let cur = null, label = '', unit = '', cat = '';
  const lastM = (S.data.measures || []).slice().reverse();
  if (o.type === '1RM') { const b = S.data.history.best[o.exercice]; cur = b ? b.e : null; label = '1RM ' + exName(o.exercice); unit = ' kg'; cat = 'Performances'; }
  else if (o.type === 'poids') { const m = lastM.find(function (x) { return num(x.poids) !== null; }); cur = m ? num(m.poids) : null; label = 'Poids'; unit = ' kg'; cat = 'Poids'; }
  else if (o.type === 'mg') { const m = lastM.find(function (x) { return num(x.mg) !== null; }); cur = m ? num(m.mg) : null; label = 'Masse grasse'; unit = ' %'; cat = 'Masse grasse'; }
  else return null;
  if (cur === null) cur = dep;
  const pct = Math.max(0, Math.min(1, (cur - dep) / (cib - dep)));
  const left = Math.max(0, (cib - cur) * (cib > dep ? 1 : -1));
  const days = o.dcible ? Math.ceil((Date.parse(o.dcible) - Date.now()) / 864e5) : null;
  return { o: o, cur: cur, cib: cib, pct: pct, left: left, label: label, unit: unit, cat: cat, days: isNaN(days) ? null : days };
}
const GOAL_CATS = ['Poids', 'Masse grasse', 'Performances'];
/* Objectifs ranges par categorie, puis par echeance la plus proche, puis par avancement */
function goalGroups(list) {
  const items = list.map(goalStats).filter(Boolean), out = [];
  GOAL_CATS.forEach(function (c) {
    const g = items.filter(function (x) { return x.cat === c; });
    if (!g.length) return;
    g.sort(function (a, b) {
      const da = a.days === null ? 1e9 : a.days, db = b.days === null ? 1e9 : b.days;
      return da - db || b.pct - a.pct;
    });
    out.push({ cat: c, items: g });
  });
  return out;
}
function goalRow(g) {
  let when = '';
  if (g.days !== null) when = g.days >= 0 ? ' · J-' + g.days : ' · échéance dépassée';
  return h('div', { class: 'goal' },
    h('div', { class: 't' }, h('span', { text: g.label }), h('span', { text: fmtN(g.cur) + ' / ' + fmtN(g.cib) + g.unit })),
    h('div', { class: 'bar' }, h('i', { style: 'width:' + Math.round(g.pct * 100) + '%' })),
    h('div', { class: 'small muted', text: Math.round(g.pct * 100) + ' % · encore ' + fmtN(g.left) + g.unit + when }));
}
function goalView(o) { const g = goalStats(o); return g ? goalRow(g) : null; }

/* ------------------------------------------------------------------ */
/* Infos perso                                                         */
/* ------------------------------------------------------------------ */
function weightGoal() { return (S.data.config.objectifs || []).find(function (o) { return o.type === 'poids'; }) || null; }
function openInfos() {
  const g = weightGoal();
  const taille = h('input', { type: 'text', inputmode: 'decimal', value: fmtN(setting('taille_cm', null)), placeholder: 'ex. 178' });
  const dep = h('input', { type: 'text', inputmode: 'decimal', value: g ? fmtN(num(g.depart)) : fmtN(latestWeight()), placeholder: 'ex. 82' });
  const cib = h('input', { type: 'text', inputmode: 'decimal', value: g ? fmtN(num(g.cible)) : '', placeholder: 'ex. 78' });
  const dt = h('input', { type: 'date', value: g ? String(g.dcible || '').slice(0, 10) : '' });
  openModal(h('div', {}, h('h2', { text: 'Infos perso' }),
    field('Taille (cm)', taille), field('Poids de départ (kg)', dep), field('Objectif de poids (kg)', cib), field('Date cible (optionnel)', dt),
    h('p', { class: 'hint', text: 'Le poids de départ et l\'objectif servent à tracer ta trajectoire idéale sur la courbe de poids.' }),
    h('div', { class: 'row' },
      h('button', { class: 'btn ghost grow', text: 'Annuler', onclick: closeModal }),
      h('button', { class: 'btn primary grow', text: 'Enregistrer', onclick: function () {
        const C = S.data.config;
        const t = num(taille.value);
        C.reglages = (C.reglages || []).filter(function (r) { return r.cle !== 'taille_cm'; });
        if (t !== null && t > 0) C.reglages.push({ cle: 'taille_cm', valeur: t });
        saveConfig('reglages');
        const d = num(dep.value), c = num(cib.value);
        if (d !== null && c !== null && d !== c) {
          C.objectifs = (C.objectifs || []).filter(function (o) { return o.type !== 'poids'; });
          C.objectifs.push({ id: uid(), type: 'poids', exercice: '', depart: d, cible: c, ddebut: todayStr(), dcible: dt.value || '' });
          saveConfig('objectifs');
        } else if (dep.value === '' && cib.value === '' && g) {
          C.objectifs = (C.objectifs || []).filter(function (o) { return o.type !== 'poids'; });
          saveConfig('objectifs');
        }
        closeModal(); toast('Infos enregistrées'); render();
      } }))));
}

/* ------------------------------------------------------------------ */
/* Statistiques                                                        */
/* ------------------------------------------------------------------ */
function openFromMonth() {
  const cur = todayStr().slice(0, 7);
  const inp = h('input', { type: 'month', value: LS.get('stFrom', '') || todayStr(new Date(Date.now() - 365 * 864e5)).slice(0, 7), max: cur });
  openModal(h('div', {}, h('h2', { text: 'Voir depuis…' }),
    h('p', { class: 'small muted', text: 'Choisis le mois de départ : les statistiques partent du 1er de ce mois.' }), field('Mois', inp),
    h('div', { class: 'row' },
      h('button', { class: 'btn ghost grow', text: 'Annuler', onclick: closeModal }),
      h('button', { class: 'btn primary grow', text: 'Appliquer', onclick: function () {
        if (!/^\d{4}-\d{2}$/.test(inp.value)) { toast('Choisis un mois'); return; }
        LS.set('stFrom', inp.value); S.stPer = 'custom'; LS.set('stPer', 'custom'); closeModal(); render();
      } }))));
}
const PERIODS = [['1m', '1 mois', 30], ['3m', '3 mois', 91], ['6m', '6 mois', 182], ['1a', '1 an', 365], ['2a', '2 ans', 730], ['all', 'Tout', 0]];
S.stats = LS.get('stats', null);
S.stTab = S.stTab || 'corps';
S.stPer = LS.get('stPer', '3m');
S.stEx = S.stEx || '';
S.stMod = S.stMod || '';
S.statsErr = '';
async function loadStats() {
  if (!S.cfg.url || !S.cfg.key) return;
  try {
    await flush();
    const j = await api({ action: 'stats' });
    S.stats = j.data; LS.set('stats', S.stats); S.statsErr = '';
  } catch (e) {
    S.statsErr = /inconnue/i.test(e.message || '') ? 'maj' : (e.message || 'hors ligne');
  }
  if (S.view === 'stats') render();
}
function periodStart() {
  if (S.stPer === 'custom') { const t = Date.parse(LS.get('stFrom', '') + '-01T00:00:00'); if (!isNaN(t)) return t; }
  const p = PERIODS.find(function (x) { return x[0] === S.stPer; });
  return !p || !p[2] ? 0 : Date.now() - p[2] * 864e5;
}
function fmtShort(t) { const d = new Date(t); return p2(d.getDate()) + '/' + p2(d.getMonth() + 1); }
function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

/* Courbe SVG : o.lines [{pts:[[t,v]], cls}], o.bands [{a,b,color,type}], o.goal [[t,v],[t,v]] ou null, o.unit */
function lineChart(o) {
  const W = 340, Hh = 180, L = 38, R = 10, T = 10, B = 24;
  const all = [];
  o.lines.forEach(function (l) { l.pts.forEach(function (p) { all.push(p); }); });
  if (o.goal) o.goal.forEach(function (p) { all.push(p); });
  if (!all.length) return h('p', { class: 'muted', text: 'Pas encore de données sur cette période.' });
  let t0 = o.t0 !== undefined ? o.t0 : Math.min.apply(null, all.map(function (p) { return p[0]; }));
  let t1 = o.t1 !== undefined ? o.t1 : Math.max.apply(null, all.map(function (p) { return p[0]; }));
  if (t1 - t0 < 864e5) { t0 -= 864e5 * 3; t1 += 864e5 * 3; }
  const vs = all.filter(function (p) { return p[0] >= t0 && p[0] <= t1; }).map(function (p) { return p[1]; });
  let lo = Math.min.apply(null, vs), hi = Math.max.apply(null, vs);
  if (!isFinite(lo)) { lo = 0; hi = 1; }
  if (hi - lo < 1) { hi += 0.5; lo -= 0.5; }
  const pad = (hi - lo) * 0.12; lo -= pad; hi += pad;
  const X = function (t) { return L + (t - t0) / (t1 - t0) * (W - L - R); };
  const Y = function (v) { return T + (hi - v) / (hi - lo) * (Hh - T - B); };
  let s = '<svg viewBox="0 0 ' + W + ' ' + Hh + '" class="lc" role="img">';
  s += '<line x1="' + L + '" x2="' + L + '" y1="' + T + '" y2="' + (Hh - B) + '" class="axl"/><line x1="' + L + '" x2="' + (W - R) + '" y1="' + (Hh - B) + '" y2="' + (Hh - B) + '" class="axl"/>';
  for (let i = 0; i <= 3; i++) {
    const v = lo + (hi - lo) * i / 3, y = Y(v);
    s += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + y.toFixed(1) + '" y2="' + y.toFixed(1) + '" class="gl"/><text x="' + (L - 5) + '" y="' + (y + 3.5).toFixed(1) + '" class="ax" text-anchor="end">' + esc(fmtN(v)) + '</text>';
  }
  for (let i = 0; i <= 3; i++) {
    const t = t0 + (t1 - t0) * i / 3;
    s += '<text x="' + X(t).toFixed(1) + '" y="' + (Hh - 7) + '" class="ax" text-anchor="' + (i === 0 ? 'start' : i === 3 ? 'end' : 'middle') + '">' + fmtShort(t) + '</text>';
  }
  (o.bands || []).forEach(function (b) {
    const a = Math.max(b.a, t0), z = Math.min(b.b, t1);
    if (z < a) return;
    const x = X(a), w = Math.max(2, X(z) - X(a));
    s += '<rect x="' + x.toFixed(1) + '" y="' + T + '" width="' + w.toFixed(1) + '" height="' + (Hh - T - B) + '" fill="' + b.color + '" opacity=".22"/>';
  });
  if (o.goal) s += '<line x1="' + X(o.goal[0][0]).toFixed(1) + '" y1="' + Y(o.goal[0][1]).toFixed(1) + '" x2="' + X(o.goal[1][0]).toFixed(1) + '" y2="' + Y(o.goal[1][1]).toFixed(1) + '" class="goalln"/>';
  o.lines.forEach(function (l) {
    const pts = l.pts.filter(function (p) { return p[0] >= t0 && p[0] <= t1; });
    if (!pts.length) return;
    s += '<polyline fill="none" class="ln ' + (l.cls || '') + '" points="' + pts.map(function (p) { return X(p[0]).toFixed(1) + ',' + Y(p[1]).toFixed(1); }).join(' ') + '"/>';
    pts.forEach(function (p, i) {
      s += '<circle cx="' + X(p[0]).toFixed(1) + '" cy="' + Y(p[1]).toFixed(1) + '" r="' + (i === pts.length - 1 ? 3.6 : 2.2) + '" class="dt ' + (l.cls || '') + '"/>';
    });
  });
  s += '</svg>';
  const box = h('div', { class: 'chart chartbox' });
  box.innerHTML = s;
  return box;
}
function eventBands(from, to) {
  return (S.data.events || []).map(function (e) {
    const a = Date.parse(String(e.debut).slice(0, 10) + 'T00:00:00'), b = Date.parse(String(e.fin || e.debut).slice(0, 10) + 'T23:59:59');
    return { a: a, b: b, color: EV_COLORS[e.type] || EV_COLORS.Autre, type: e.type };
  }).filter(function (b) { return !isNaN(b.a) && b.b >= from && b.a <= to; });
}
function bandLegend(bands) {
  const seen = {}, row = h('div', { class: 'bleg' });
  bands.forEach(function (b) { if (!seen[b.type]) { seen[b.type] = 1; row.append(h('span', {}, h('i', { style: 'background:' + b.color }), b.type)); } });
  return bands.length ? row : null;
}
function exProgress(list, from) {
  const pts = list.filter(function (x) { return Date.parse(x.d) >= from; });
  if (pts.length < 2) return null;
  const a = pts[0].e, z = pts[pts.length - 1].e;
  return a > 0 ? (z - a) / a * 100 : null;
}
function pctTxt(v) { return (v > 0 ? '+' : '') + fmtN(v).replace(/^-/, '−') + ' %'; }
function scoreBlock() {
  const ser = (S.stats && S.stats.series) || {};
  const from = periodStart();
  const vals = [];
  Object.keys(ser).forEach(function (id) { const p = exProgress(ser[id], from); if (p !== null) vals.push(p); });
  const per = h('div', { class: 'chips' });
  PERIODS.forEach(function (p) {
    per.append(h('button', { class: 'btn small ' + (S.stPer === p[0] ? 'primary' : 'ghost'), text: p[1], onclick: function () { S.stPer = p[0]; LS.set('stPer', p[0]); render(); } }));
  });
  const sf = LS.get('stFrom', '');
  per.append(h('button', { class: 'btn small ' + (S.stPer === 'custom' ? 'primary' : 'ghost'), text: S.stPer === 'custom' && sf ? 'Depuis ' + sf.slice(5, 7) + '/' + sf.slice(0, 4) : 'Depuis…', onclick: openFromMonth }));
  const avg = vals.length ? vals.reduce(function (a, b) { return a + b; }, 0) / vals.length : null;
  const up = vals.filter(function (v) { return v > 0.05; }).length;
  return h('div', { class: 'card' }, h('h2', { text: 'Score global' }),
    h('div', { class: 'score' },
      h('span', { class: 'big' + (avg !== null && avg < 0 ? ' neg' : ''), text: avg === null ? '–' : pctTxt(avg) }),
      h('span', { class: 'small muted', text: avg === null ? 'Il faut au moins 2 séances d\'un même exercice sur la période.' : 'de force moyenne · ' + up + ' exercice' + (up > 1 ? 's' : '') + ' sur ' + vals.length + ' en progrès' })),
    per);
}
function renderStats() {
  const root = h('div', { class: 'screen' });
  root.append(topbar('Statistiques', homeBtn()));
  if (S.statsErr === 'maj') root.append(h('div', { class: 'warnbox', text: 'Le moteur Google n\'a pas encore la mise à jour des statistiques : colle la nouvelle version de Code.gs et redéploie (voir le guide). Les courbes de poids fonctionnent déjà.' }));
  else if (S.statsErr) root.append(h('p', { class: 'small muted', text: 'Hors ligne : dernières données connues.' }));
  root.append(scoreBlock());
  const tabs = h('div', { class: 'tabs' });
  [['corps', 'Corps'], ['exos', 'Exercices'], ['muscles', 'Muscles'], ['regul', 'Régularité']].forEach(function (t) {
    tabs.append(h('button', { class: 'btn ' + (S.stTab === t[0] ? 'on' : 'ghost'), text: t[1], onclick: function () { S.stTab = t[0]; render(); } }));
  });
  root.append(tabs);
  const body = S.stTab === 'exos' ? statsExos() : S.stTab === 'muscles' ? statsMuscles() : S.stTab === 'regul' ? statsRegul() : statsCorps();
  root.append(body);
  return root;
}
function statsCorps() {
  const wrap = h('div', {});
  const from = periodStart(), now = Date.now();
  const ms = (S.data.measures || []).filter(function (m) { return num(m.poids) !== null; });
  const inPer = ms.filter(function (m) { return Date.parse(m.date) >= from; });
  const g = weightGoal();
  const card = h('div', { class: 'card sc' }, h('h2', { text: 'Poids (kg)' }));
  if (!ms.length) card.append(h('p', { class: 'muted', text: 'Aucune pesée. Utilise « Poids » sur l\'accueil.' }));
  else {
    const t0 = from || Math.min.apply(null, ms.map(function (m) { return Date.parse(m.date); }));
    const bands = eventBands(t0, now);
    let goal = null;
    if (g && num(g.depart) !== null && num(g.cible) !== null) {
      const a = Date.parse(String(g.ddebut || todayStr()).slice(0, 10) + 'T12:00:00');
      const z = g.dcible ? Date.parse(String(g.dcible).slice(0, 10) + 'T12:00:00') : null;
      goal = z && z > a ? [[a, num(g.depart)], [z, num(g.cible)]] : [[t0, num(g.cible)], [now, num(g.cible)]];
    }
    card.append(lineChart({ lines: [{ pts: inPer.map(function (m) { return [Date.parse(m.date), num(m.poids)]; }), cls: 'c1' }], bands: bands, goal: goal, t0: t0, t1: goal && g.dcible && goal[1][0] > now ? goal[1][0] : now }));
    const lw = ms[ms.length - 1], th = setting('taille_cm', null);
    const info = h('div', { class: 'infobox' });
    info.append(h('div', { class: 'irow' }, h('span', { class: 'ik', text: 'Dernier poids' }), h('span', { class: 'iv', text: fmtN(num(lw.poids)) + ' kg' })));
    info.append(h('div', { class: 'irow' }, h('span', { class: 'ik', text: 'IMC actuel' }), h('span', { class: 'iv', text: th ? fmtN(num(lw.poids) / Math.pow(th / 100, 2)) : 'ajoute ta taille dans « Infos perso »' })));
    const leg = h('div', { class: 'ileg' });
    leg.append(h('span', {}, h('i', { class: 'sw line' }), 'Poids'));
    if (goal) leg.append(h('span', {}, h('i', { class: 'sw dash' }), 'Trajectoire idéale'));
    const seen = {};
    bands.forEach(function (bd) { if (!seen[bd.type]) { seen[bd.type] = 1; leg.append(h('span', {}, h('i', { class: 'sw box', style: 'background:' + bd.color }), bd.type)); } });
    info.append(leg);
    card.append(info);
  }
  wrap.append(card);
  const fat = (S.data.measures || []).filter(function (m) { return num(m.mg) !== null && Date.parse(m.date) >= from; });
  if (fat.length) {
    const c2 = h('div', { class: 'card sc' }, h('h2', { text: 'Masse grasse (%)' }));
    const t0 = from || Math.min.apply(null, fat.map(function (m) { return Date.parse(m.date); }));
    const bands = eventBands(t0, now);
    c2.append(lineChart({ lines: [{ pts: fat.map(function (m) { return [Date.parse(m.date), num(m.mg)]; }), cls: 'c2' }], bands: bands, t0: t0, t1: now }));
    wrap.append(c2);
  }
  wrap.append(h('button', { class: 'btn ghost', text: 'Infos perso', onclick: openInfos }));
  return wrap;
}
function statsExos() {
  const wrap = h('div', {});
  const ser = (S.stats && S.stats.series) || {};
  const ids = Object.keys(ser).filter(function (id) { return EX(id); });
  if (!ids.length) { wrap.append(h('div', { class: 'card' }, h('p', { class: 'muted', text: S.statsErr === 'maj' ? 'Mets à jour le moteur Google pour voir les courbes d\'exercices.' : 'Pas encore de séance enregistrée.' }))); return wrap; }
  const groups = GROUPES.filter(function (g) { return ids.some(function (id) { return EX(id).groupe === g; }); });
  if (!S.stEx || ids.indexOf(S.stEx) < 0) S.stEx = ids.slice().sort(function (a, b) { return ser[b].length - ser[a].length; })[0];
  const cur = EX(S.stEx);
  const gsel = h('select', {}, opts(groups, cur.groupe));
  const esel = h('select', {}, opts(ids.filter(function (id) { return EX(id).groupe === cur.groupe; }).map(function (id) { return [id, EX(id).nom]; }), S.stEx));
  gsel.addEventListener('change', function () {
    S.stEx = ids.filter(function (id) { return EX(id).groupe === gsel.value; })[0]; S.stMod = ''; render();
  });
  esel.addEventListener('change', function () { S.stEx = esel.value; S.stMod = ''; render(); });
  const mods = {};
  ser[S.stEx].forEach(function (x) { if (x.m) mods[x.m] = 1; });
  const msel = h('select', {}, opts([['', 'Toutes les séances']].concat(Object.keys(mods).map(function (m) { const mm = MOD(m); return [m, mm ? mm.nom : m]; })), S.stMod));
  msel.addEventListener('change', function () { S.stMod = msel.value; render(); });
  const from = periodStart();
  const rows = ser[S.stEx].filter(function (x) { return (!S.stMod || x.m === S.stMod) && Date.parse(x.d) >= from; });
  const card = h('div', { class: 'card sc' }, h('h2', { text: '1RM estimé (kg)' }),
    field('Groupe', gsel), field('Exercice', esel), Object.keys(mods).length > 1 ? field('Séance', msel) : null);
  const t0 = from || (rows.length ? Date.parse(rows[0].d) : Date.now());
  const bands = eventBands(t0, Date.now());
  card.append(lineChart({ lines: [{ pts: rows.map(function (x) { return [Date.parse(x.d), x.e]; }), cls: 'c1' }], bands: bands, t0: t0, t1: Date.now() }));
  const info = h('div', { class: 'infobox' });
  if (rows.length >= 2) { const p = (rows[rows.length - 1].e - rows[0].e) / rows[0].e * 100; info.append(h('div', { class: 'irow' }, h('span', { class: 'ik', text: 'Progression sur la période' }), h('span', { class: 'iv', text: pctTxt(p) }))); }
  const ileg = h('div', { class: 'ileg' }, h('span', {}, h('i', { class: 'sw line' }), '1RM estimé'));
  const seen2 = {};
  bands.forEach(function (bd) { if (!seen2[bd.type]) { seen2[bd.type] = 1; ileg.append(h('span', {}, h('i', { class: 'sw box', style: 'background:' + bd.color }), bd.type)); } });
  info.append(ileg); card.append(info);
  wrap.append(card);
  const tb = h('div', { class: 'card sc' }, h('h2', { text: 'Dernières séances' }));
  rows.slice(-8).reverse().forEach(function (x) {
    tb.append(h('div', { class: 'recline' }, h('span', { text: fmtDateFr(x.d) }), h('span', { class: 'muted', text: fmtN(x.c) + ' kg × ' + x.r + ' · 1RM ' + fmtN(x.e) + ' · vol. ' + x.v })));
  });
  if (!rows.length) tb.append(h('p', { class: 'muted', text: 'Rien sur cette période.' }));
  wrap.append(tb);
  return wrap;
}
function statsMuscles() {
  const ser = (S.stats && S.stats.series) || {};
  const from = periodStart(), by = {};
  Object.keys(ser).forEach(function (id) {
    const e = EX(id); if (!e) return;
    const p = exProgress(ser[id], from); if (p === null) return;
    (by[e.groupe] = by[e.groupe] || []).push(p);
  });
  const list = Object.keys(by).map(function (g) { return { g: g, p: by[g].reduce(function (a, b) { return a + b; }, 0) / by[g].length, n: by[g].length }; }).sort(function (a, b) { return b.p - a.p; });
  const card = h('div', { class: 'card sc' }, h('h2', { text: 'Progression par muscle' }));
  if (!list.length) { card.append(h('p', { class: 'muted', text: 'Pas assez de séances sur cette période.' })); return card; }
  const mx = Math.max.apply(null, list.map(function (x) { return Math.abs(x.p); })) || 1;
  list.forEach(function (x) {
    card.append(h('div', { class: 'mrow' }, h('span', { class: 'mn', text: x.g }),
      h('span', { class: 'mbar' }, h('i', { class: x.p < 0 ? 'neg' : '', style: 'width:' + Math.max(3, Math.abs(x.p) / mx * 100) + '%' })),
      h('span', { class: 'mv', text: pctTxt(x.p) })));
  });
  card.append(h('p', { class: 'small muted', style: 'margin-top:10px', text: 'Meilleur : ' + list[0].g + ' · Le plus à la traîne : ' + list[list.length - 1].g }));
  return card;
}
function statsRegul() {
  const sess = (S.data.sessions || []).slice();
  const target = setting('cible_seances_semaine', 0);
  const card = h('div', { class: 'card sc' }, h('h2', { text: 'Régularité' }));
  if (!sess.length) { card.append(h('p', { class: 'muted', text: 'Pas encore de séance.' })); return card; }
  const ws0 = weekStart(), N = 12, counts = [];
  for (let i = N - 1; i >= 0; i--) {
    const a = ws0 - i * 7 * 864e5, b = a + 7 * 864e5;
    counts.push({ a: a, n: sess.filter(function (s) { const t = Date.parse(s.debut); return t >= a && t < b; }).length });
  }
  const mx = Math.max(target || 0, Math.max.apply(null, counts.map(function (c) { return c.n; })), 1);
  const bars = h('div', { class: 'wbars' });
  counts.forEach(function (c, i) {
    bars.append(h('div', { class: 'wb' }, h('span', { class: 'wv', text: c.n || '' }), h('i', { class: target && c.n >= target ? 'ok' : '', style: 'height:' + Math.round(c.n / mx * 100) + '%' }), h('span', { class: 'wl', text: i % 3 === 0 ? fmtShort(c.a) : '' })));
  });
  card.append(h('p', { class: 'small muted', text: 'Séances par semaine (12 dernières semaines)' + (target ? ' · objectif ' + target : '') }), bars);
  const last12 = counts.slice(0, N - 1).concat([counts[N - 1]]);
  const avgW = last12.reduce(function (a, c) { return a + c.n; }, 0) / N;
  const durs = sess.filter(function (s) { return num(s.duree) > 0; }).slice(-30).map(function (s) { return num(s.duree); });
  const avgD = durs.length ? durs.reduce(function (a, b) { return a + b; }, 0) / durs.length : null;
  const need = Math.max(1, target || 1);
  let streak = 0;
  for (let i = N - 1; i >= 0; i--) {
    if (counts[i].n >= need) streak++;
    else if (i === N - 1) continue;
    else break;
  }
  const tiles = h('div', { class: 'grid2', style: 'margin-top:12px' });
  tiles.append(h('div', { class: 'tile' }, h('div', { class: 'v', text: fmtN(avgW) }), h('div', { class: 'l', text: 'séances / semaine' })));
  tiles.append(h('div', { class: 'tile' }, h('div', { class: 'v', text: avgD === null ? '–' : Math.round(avgD) + ' min' }), h('div', { class: 'l', text: 'durée moyenne' })));
  tiles.append(h('div', { class: 'tile' }, h('div', { class: 'v', text: streak + (streak > 1 ? ' sem.' : ' sem.') }), h('div', { class: 'l', text: 'série en cours (≥ ' + need + ' séance' + (need > 1 ? 's' : '') + ')' })));
  tiles.append(h('div', { class: 'tile' }, h('div', { class: 'v', text: String(sess.length) }), h('div', { class: 'l', text: 'séances enregistrées' })));
  card.append(tiles);
  return card;
}

/* ------------------------------------------------------------------ */
/* Lancer une seance (bouton GO!)                                      */
/* ------------------------------------------------------------------ */
function openGo() {
  const sug = suggestModel();
  if (!sug) { toast('Crée d\'abord une séance (⚙)'); go('manage'); return; }
  showLaunch(sug.m, sug.why);
}
function showLaunch(m, why) {
  const exIds = planRows(m.id).map(function (p) { return p.exercice; });
  const weeks = setting('stagnation_semaines', 4);
  const stag = (S.data.history.stagn || []).filter(function (x) { return exIds.indexOf(x) >= 0; });
  const box = h('div', {},
    h('h2', { text: 'Séance du jour' }),
    h('p', {}, h('b', { text: m.nom }), why ? h('span', { class: 'muted', text: ' · ' + why }) : null));
  if (exIds.length) box.append(h('p', { class: 'small muted', text: exIds.map(exName).join(' · ') }));
  if (stag.length) {
    box.append(h('div', { class: 'warnbox' },
      h('b', { text: 'Exercices qui stagnent (' + weeks + ' sem. sans progrès)' }),
      h('div', { text: stag.map(exName).join(', ') }),
      h('div', { class: 'small', text: 'Pistes : monter la charge, changer la fourchette de reps, ou alléger une semaine.' })));
  }
  const others = h('div', { class: 'list', hidden: true });
  activeModels().filter(function (x) { return x.id !== m.id; }).forEach(function (x) {
    others.append(h('div', { class: 'item', onclick: function () { showLaunch(x, ''); } }, h('span', { text: x.nom }), h('span', { class: 'muted', text: '›' })));
  });
  others.append(h('div', { class: 'item', onclick: function () { closeModal(); startSession(null); } }, h('span', { text: 'Séance libre (sans plan)' }), h('span', { class: 'muted', text: '›' })));
  box.append(
    h('div', { class: 'row' },
      h('button', { class: 'btn primary grow', text: 'Lancer', onclick: function () { closeModal(); startSession(m); } })),
    h('div', { class: 'row' },
      h('button', { class: 'btn ghost grow', text: 'Autre séance', onclick: function () { others.hidden = !others.hidden; } }),
      h('button', { class: 'btn ghost grow', text: 'Autre sport', onclick: openSport })),
    others);
  openModal(box);
}
/* Saisie d'une seance deja faite : date et heure au choix, series horodatees dans cette seance */
function openPast() {
  if (S.active) { toast('Termine d\'abord la séance en cours'); return; }
  const date = h('input', { type: 'date', value: todayStr(new Date(Date.now() - 86400000)), max: todayStr() });
  const time = h('input', { type: 'time', value: '18:00' });
  const dur = h('input', { type: 'text', inputmode: 'numeric', value: '60' });
  const ms = activeModels();
  const sel = h('select', {}, opts(ms.map(function (m) { return [m.id, m.nom]; }).concat([['', 'Séance libre (sans plan)']]), ms.length ? ms[0].id : ''));
  openModal(h('div', {}, h('h2', { text: 'Séance passée' }),
    h('p', { class: 'small muted', text: 'Pour reprendre une séance notée ailleurs. Elle compte dans l\'historique à la date choisie.' }),
    field('Séance', sel), field('Date', date), field('Heure de début', time), field('Durée estimée (min)', dur),
    h('div', { class: 'row' },
      h('button', { class: 'btn ghost grow', text: 'Annuler', onclick: closeModal }),
      h('button', { class: 'btn primary grow', text: 'Saisir les séries', onclick: function () {
        const t = Date.parse(date.value + 'T' + (time.value || '18:00'));
        if (isNaN(t) || t > Date.now()) { toast('Date invalide ou dans le futur'); return; }
        closeModal();
        startSession(MOD(sel.value) || null, { start: new Date(t).toISOString(), dur: Math.max(1, Math.round(num(dur.value) || 60)) });
      } }))));
}
function startSession(m, past) {
  const id = uid(), now = past ? past.start : new Date().toISOString();
  S.active = {
    id: id, modele: m ? m.id : '', nom: m ? m.nom : 'Séance libre', start: now,
    exercises: m ? planRows(m.id).map(function (p) { return p.exercice; }) : [],
    sets: [], restStart: null, restTarget: 0, past: !!past, pastDur: past ? past.dur : 0
  };
  S.drafts = {};
  LS.set('active', S.active);
  enqueue({ action: 'upsertSession', session: { id: id, modele: S.active.modele, debut: now, fin: '', duree: '', statut: 'en cours', note: '' } });
  go('session');
}

/* ================================================================== */
/* Seance en cours                                                     */
/* ================================================================== */
function persistActive() { LS.set('active', S.active); }
function renderSession() {
  const A = S.active;
  const root = h('div', { class: 'screen' });
  root.append(h('div', { class: 'sessionbar' },
    h('div', { class: 'row' }, homeBtn(), h('div', { class: 'sb-title grow', text: A.nom }), musicIconBtn(), h('span', { id: 'badge', class: 'badge', onclick: function () { flush(); } }, '…')),
    h('div', { class: 'sb-times' },
      h('span', { id: 't-global', class: 'pill', text: '⏱ 0:00' }),
      h('span', { id: 't-rest', class: 'pill rest', title: 'Toucher pour arrêter le repos', onclick: function () { A.restStart = null; persistActive(); tick(); } }))));
  if (A.edit) root.append(h('div', { class: 'warnbox editbanner' }, h('b', { text: 'Modification d\'une séance passée' }), h('span', { class: 'small', text: ' · chaque série est enregistrée immédiatement. ' }),
    h('button', { class: 'btn small ghost', text: 'Quitter', onclick: function () { S.active = null; LS.set('active', null); S.drafts = {}; go('home'); setTimeout(refresh, 800); } })));
  const list = h('div', { id: 'cards' });
  A.exercises.forEach(function (id) { list.append(card(id)); });
  root.append(list);
  if ((A.skips || []).length) {
    const sb = h('div', { class: 'skipped' }, h('div', { class: 'small muted', text: 'Passés dans cette séance' }));
    A.skips.forEach(function (k, i) { sb.append(h('div', { class: 'skrow' }, h('span', { class: 'grow', text: exName(k.ex) + ' · ' + k.reason.toLowerCase() + (k.sub ? ' → ' + exName(k.sub) : '') }), h('button', { class: 'btn small ghost', text: '↩ Remettre', onclick: function () { unskip(i); } }))); });
    root.append(sb);
  }
  root.append(h('div', { class: 'row' },
    h('button', { class: 'btn ghost grow', text: 'Ajouter exos', onclick: addExercisePicker }),
    h('button', { class: 'btn ghost grow', text: 'Accueil', onclick: function () { go('home'); } })));
  root.append(h('div', { class: 'row', style: 'margin-top:12px' },
    h('button', { class: 'btn primary grow', text: 'Terminer la séance', onclick: openFinish })));
  return root;
}
function nextNumero(exId) {
  let m = 0;
  S.active.sets.forEach(function (s) { if (s.ex === exId && s.numero > m) m = s.numero; });
  return m + 1;
}
function prefill(exId) {
  const A = S.active, ex = EX(exId) || {}, plan = planFor(A.modele, exId), last = lastRec(A.modele, exId);
  const numero = nextNumero(exId);
  const d = { charge: '', reps: '', numero: numero, ordre: 1, groupe: null, type: 'travail', hint: '' };
  const mine = A.sets.filter(function (s) { return s.ex === exId; });
  const groups = last ? groupSets(last.sets.filter(function (s) { return s.t !== 'test_1RM'; })) : [];
  const ref = groups.length ? (groups[numero - 1] || groups[groups.length - 1])[0] : null;
  if (ref) { d.charge = fmtN(ref.c); d.reps = ref.r; }
  else if (mine.length) { const l = mine[mine.length - 1]; d.charge = fmtN(l.charge); d.reps = l.reps; }
  if (plan && groups.length) {
    const rmax = num(plan.rmax), series = num(plan.series) || groups.length;
    const allTop = rmax && groups.length >= series && groups.every(function (g) { return g[0].r >= rmax; });
    if (allTop && ref && numero === 1) {
      const step = num(ex.pas) || 2.5;
      d.charge = fmtN(ref.c + step);
      d.hint = '↑ ' + fmtN(ref.c + step) + ' suggéré : tu as atteint ' + rmax + ' reps partout';
    }
  }
  return d;
}
function getDraft(exId) { if (!S.drafts[exId]) S.drafts[exId] = prefill(exId); return S.drafts[exId]; }
function replaceCard(exId) {
  const old = $('card-' + exId);
  if (old) old.replaceWith(card(exId)); else render();
}

function card(exId) {
  const A = S.active, ex = EX(exId) || { id: exId, nom: exId, type: 'charge' };
  const bw = ex.type === 'poids_du_corps';
  const plan = planFor(A.modele, exId), last = lastRec(A.modele, exId), best = S.data.history.best[exId];
  const sets = A.sets.filter(function (s) { return s.ex === exId; });
  const d = getDraft(exId);
  const el = h('div', { class: 'card gc', id: 'card-' + exId, style: '--gc:' + gcolor(ex.groupe) });
  if (ex.groupe) el.append(h('div', { class: 'gtag' }, muscleIcon(ex.groupe) || h('span', { class: 'gdot' }), h('span', { text: ex.groupe })));
  const ai = A.exercises.indexOf(exId);
  el.append(h('div', { class: 'ctools' },
    ai > 0 ? h('button', { class: 'ct', title: 'Monter', text: '▲', onclick: function () { moveEx(exId, -1); } }) : null,
    ai < A.exercises.length - 1 ? h('button', { class: 'ct', title: 'Descendre', text: '▼', onclick: function () { moveEx(exId, 1); } }) : null,
    h('button', { class: 'ct', title: 'Retirer de la séance', text: '×', onclick: function () { removeEx(exId); } })));
  let target = '';
  if (plan) { const a = num(plan.rmin), b = num(plan.rmax); target = plan.series + ' × ' + (a === b || !b ? a : a + '-' + b); }
  el.append(h('h2', {}, h('span', { text: ex.nom }), h('span', { class: 'small muted', text: target })));

  if ((S.data.history.stagn || []).indexOf(exId) >= 0) {
    const pas = num(ex.pas) || 2.5;
    el.append(h('div', { class: 'stagn', text: 'Stagne depuis ' + setting('stagnation_semaines', 4) + ' sem. · pistes : +' + fmtN(pas) + ' kg, +1 rép. sur chaque série, ou une série de plus.' }));
  }
  if (last) {
    const chips = h('div', { class: 'chips' });
    groupSets(last.sets).forEach(function (g) { chips.append(h('span', { class: 'chip', text: fmtGroup(ex, g) })); });
    el.append(h('div', { class: 'small muted', text: 'Dernière fois · ' + daysAgo(last.date) }), chips);
  }
  const lastBest = last ? bestOf(ex, last.sets, last.date) : null;
  if (best && (!last || (best.sid !== last.sid && (!lastBest || best.e > lastBest.e + 0.05)))) {
    el.append(h('div', { class: 'chips' }, h('span', { class: 'chip best', text: 'Record ' + fmtSet(ex, best.c, best.r, best.t) + ' · 1RM est. ' + fmtN(best.e) + ' kg' })));
  }
  if (ex.principal === 'oui') {
    const o = (S.data.config.objectifs || []).find(function (x) { return x.type === '1RM' && x.exercice === exId; });
    if (o) el.append(h('div', { class: 'small', text: 'Objectif 1RM : ' + fmtN(num(o.cible)) + ' kg' + (best ? ' · actuel ~' + fmtN(best.e) + ' kg' : '') }));
  }

  sets.forEach(function (s) {
    const ss = typeof s.groupe === 'string' && s.groupe.indexOf('ss_') === 0;
    const partner = ss ? A.sets.filter(function (x) { return x.id === s.groupe.slice(3); })[0] : null;
    const badge = s.type === 'test_1RM' ? '1RM' : s.ordre > 1 ? s.numero + 'abcdefgh'.charAt(s.ordre - 2) : String(s.numero);
    el.append(h('div', { class: 'setline' + (s.ordre > 1 ? ' drop' : '') + (ss ? ' ss' : '') },
      h('span', { class: 'sn' + (s.ordre > 1 ? ' dn' : '') + (badge.length > 2 ? ' w' : ''), text: badge }),
      h('span', { class: 'grow' }, fmtSet(ex, s.charge, s.reps, s.type) + (s.note ? ' 💬' : ''),
        ss ? h('span', { class: 'sslink', text: ' ⇄ ' + (partner ? exName(partner.ex) : 'superset') }) : null),
      h('button', { class: 'x', title: 'Note', text: '✎', onclick: function () { editSetNote(s); } }),
      h('button', { class: 'x', title: 'Supprimer', text: '✕', onclick: function () { deleteSet(s); } })));
  });

  if (d.hint) el.append(h('div', { class: 'hint', text: d.hint }));
  const isTest = d.type === 'test_1RM', isDrop = d.ordre > 1;
  const cIn = h('input', { type: 'text', inputmode: 'decimal', value: d.charge, oninput: function (e) { d.charge = e.target.value; } });
  const rIn = h('input', { type: 'text', inputmode: 'numeric', value: d.reps, disabled: isTest, oninput: function (e) { d.reps = e.target.value; } });
  const lbl = isTest ? 'Test 1RM' : isDrop ? 'Drop ' + (d.ordre - 1) : 'Série ' + d.numero;
  el.append(h('div', { class: 'nextrow' }, h('span', { class: 'sn next', text: isTest ? '1RM' : isDrop ? d.numero + 'abcdefgh'.charAt(d.ordre - 2) : String(d.numero) }), h('span', { class: 'small muted', text: 'en cours' })));
  const entry = h('div', { class: 'entry' },
    h('div', {}, h('label', { text: bw ? 'Charge ajoutée (kg)' : 'Charge (kg)' }), cIn),
    bw ? h('button', { class: 'btn small ghost', text: '±', onclick: function () { const v = num(cIn.value) || 0; d.charge = fmtN(-v); cIn.value = d.charge; } }) : null,
    h('div', {}, h('label', { text: 'Reps' }), rIn),
    h('button', { class: 'btn primary ok', text: 'Valider · ' + lbl, onclick: function () { validateSet(exId); } }));
  el.append(entry);

  const sub = h('div', { class: 'sub' });
  if (sets.length && !isTest && !isDrop) sub.append(h('button', { class: 'btn small ghost', text: '↧ Drop', onclick: function () { startDrop(exId); } }));
  if (sets.length && !isTest && !isDrop) sub.append(h('button', { class: 'btn small ghost', text: '⇄ Superset', onclick: function () { startSuperset(exId); } }));
  if (isDrop || isTest) sub.append(h('button', { class: 'btn small ghost', text: 'Annuler', onclick: function () { delete S.drafts[exId]; replaceCard(exId); } }));
  if (!isTest) sub.append(h('button', { class: 'btn small ghost', text: '1RM', onclick: function () { startTest(exId); } }));
  if (!sets.length) sub.append(h('button', { class: 'btn small ghost', text: '⤼ Passer', onclick: function () { openSkip(exId); } }));
  if (!S.active.past) sub.append(h('button', { class: 'btn small ghost', text: '⏱ Repos', onclick: function () { startRest(exId); } }));
  el.append(sub);
  return el;
}

/* Chrono de repos manuel : demarre quand on le demande, monte, change de couleur au repos conseille */
function startRest(exId) {
  const A = S.active, ex = EX(exId) || {};
  A.restStart = Date.now(); A.restTarget = num(ex.repos) || setting('repos_defaut', 90); A.vibrated = false;
  persistActive(); tick();
}
function validateSet(exId) {
  const A = S.active, ex = EX(exId) || { type: 'charge' }, bw = ex.type === 'poids_du_corps', d = S.drafts[exId];
  if (!d) return;
  const c = num(d.charge), r = d.type === 'test_1RM' ? 1 : num(d.reps);
  if (c === null || r === null || r <= 0 || (!bw && !(c > 0))) { toast('Charge et reps requises'); return; }
  const id = uid();
  const set = { id: id, ex: exId, numero: d.numero, type: d.type, groupe: d.groupe || id, ordre: d.ordre, charge: c, reps: Math.round(r), ts: A.past ? new Date(Date.parse(A.start) + (A.sets.length + 1) * 180000).toISOString() : new Date().toISOString(), note: '' };
  A.sets.push(set);
  A.restStart = null;
  persistActive();
  enqueue({ action: 'addSets', sets: [setRow(set)] });
  delete S.drafts[exId];
  replaceCard(exId);
  tick();
  if (typeof set.groupe === 'string' && set.groupe.indexOf('ss_') === 0) {
    const pa = A.sets.filter(function (x) { return x.id === set.groupe.slice(3); })[0];
    const pc = pa && $('card-' + pa.ex);
    if (pc && pc.scrollIntoView) pc.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
}
function setRow(s) {
  return { id: s.id, seance: S.active ? S.active.id : s.seance, exercice: s.ex, numero: s.numero, type: s.type, groupe: s.groupe, ordre: s.ordre, charge: s.charge, reps: s.reps, ts: s.ts, note: s.note || '' };
}
function startDrop(exId) {
  const A = S.active, ex = EX(exId) || { type: 'charge' };
  const sets = A.sets.filter(function (s) { return s.ex === exId; });
  const l = sets[sets.length - 1];
  if (!l) return;
  A.restStart = null; persistActive();
  const pct = setting('drop_pct', 20) / 100;
  let target;
  if (ex.type === 'poids_du_corps') target = l.charge > 0 ? stepRound(ex, l.charge * (1 - pct)) : l.charge;
  else target = stepRound(ex, l.charge * (1 - pct));
  S.drafts[exId] = { charge: fmtN(target), reps: '', numero: l.numero, ordre: l.ordre + 1, groupe: l.groupe, type: 'travail', hint: 'Drop : charge réduite d\'environ ' + Math.round(pct * 100) + ' %' };
  replaceCard(exId); tick();
}
function redrawCards() {
  const A = S.active, list = $('cards');
  if (!list) { render(); return; }
  list.innerHTML = '';
  A.exercises.forEach(function (id) { list.append(card(id)); });
}
function moveEx(exId, dir) {
  const A = S.active, i = A.exercises.indexOf(exId), j = i + dir;
  if (i < 0 || j < 0 || j >= A.exercises.length) return;
  A.exercises[i] = A.exercises[j]; A.exercises[j] = exId;
  persistActive(); redrawCards();
  const c = $('card-' + exId); if (c && c.scrollIntoView) c.scrollIntoView({ block: 'center' });
}
function removeEx(exId) {
  const A = S.active, mine = A.sets.filter(function (x) { return x.ex === exId; });
  const msg = mine.length ? 'Retirer « ' + exName(exId) + ' » ? Ses ' + mine.length + ' série' + (mine.length > 1 ? 's' : '') + ' enregistrée' + (mine.length > 1 ? 's' : '') + ' seront supprimées.' : 'Retirer « ' + exName(exId) + ' » de la séance ?';
  if (!confirm(msg)) return;
  mine.forEach(function (x) { enqueue({ action: 'deleteSet', id: x.id }); });
  A.sets = A.sets.filter(function (x) { return x.ex !== exId; });
  A.exercises = A.exercises.filter(function (x) { return x !== exId; });
  delete S.drafts[exId];
  persistActive(); redrawCards(); tick();
}
function startSuperset(exId) {
  const A = S.active, mine = A.sets.filter(function (x) { return x.ex === exId; }), l = mine[mine.length - 1];
  if (!l) return;
  pickExercise('Superset avec ' + exName(exId), 'Choisis l\'exercice à enchaîner juste après. Sa série compte pour son propre exercice.', function (e) { return e.id !== exId; }, function (e) {
    A.exercises = A.exercises.filter(function (x) { return x !== e.id; });
    A.exercises.splice(A.exercises.indexOf(exId) + 1, 0, e.id);
    A.restStart = null;
    const d = prefill(e.id);
    d.groupe = 'ss_' + l.id;
    d.hint = '⇄ Superset avec ' + exName(exId) + ' : enchaîne sans repos, puis reviens à ' + exName(exId) + '.';
    S.drafts[e.id] = d;
    persistActive(); redrawCards(); tick();
    const c = $('card-' + e.id); if (c && c.scrollIntoView) c.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
}
function startTest(exId) {
  const b = S.data.history.best[exId];
  S.drafts[exId] = { charge: b ? fmtN(Math.round(b.e)) : '', reps: 1, numero: nextNumero(exId), ordre: 1, groupe: null, type: 'test_1RM', hint: 'Test 1RM : saisis la charge réellement soulevée' };
  replaceCard(exId);
}
function deleteSet(s) {
  if (!confirm('Supprimer cette série ?')) return;
  const A = S.active;
  A.sets = A.sets.filter(function (x) { return x.id !== s.id; });
  persistActive();
  enqueue({ action: 'deleteSet', id: s.id });
  delete S.drafts[s.ex];
  replaceCard(s.ex);
}
function editSetNote(s) {
  const v = prompt('Note sur cette série (laisser vide pour effacer)', s.note || '');
  if (v === null) return;
  s.note = v.trim();
  persistActive();
  enqueue({ action: 'addSets', sets: [setRow(s)] });
  replaceCard(s.ex);
}
/* Liste d'exercices avec un titre colore par groupe musculaire (selecteurs) */
/* Pictogrammes de groupes musculaires (corps stylise, muscle en couleur) */
const MICONS = {"sil":{"F":"M89,3L80,7L75,15L74,26L72,27L72,31L74,38L77,41L77,53L54,65L41,68L35,73L31,80L30,94L25,104L22,122L18,131L15,152L16,172L16,202L20,213L30,222L32,222L33,215L29,211L28,202L32,200L35,207L38,209L40,209L40,207L35,190L29,184L29,179L39,154L42,135L49,122L51,122L57,130L59,136L58,152L60,158L51,192L46,224L47,239L52,262L52,272L47,292L47,305L54,349L52,357L39,371L39,374L42,376L52,378L59,376L63,371L66,371L69,368L68,342L77,305L75,281L80,266L83,248L91,220L93,218L101,248L104,266L110,281L107,307L116,342L115,368L117,370L122,371L125,375L134,378L143,376L145,372L132,358L130,348L137,306L137,293L132,274L131,264L137,240L138,225L133,193L128,179L128,170L124,160L126,151L124,137L126,132L132,122L134,122L142,135L144,152L155,181L155,184L148,192L144,208L147,209L152,200L155,202L155,212L151,215L152,221L153,222L164,213L168,202L167,188L169,151L166,132L162,121L159,104L154,94L154,86L152,77L142,68L130,65L107,53L107,41L112,31L112,27L109,26L108,13L106,8L100,4Z","B":"M90,3L82,6L76,14L76,26L73,27L73,31L76,38L78,40L78,53L55,66L43,68L37,73L32,80L31,95L25,107L24,119L18,134L16,156L17,173L17,193L16,203L22,213L33,222L36,216L32,210L30,202L33,201L38,209L40,209L41,206L37,193L31,185L31,179L40,152L42,134L50,120L51,120L61,137L59,151L61,161L57,172L47,223L48,239L53,262L53,276L48,292L47,304L54,344L55,353L53,360L48,366L44,368L42,371L45,374L52,375L60,378L66,377L70,374L70,369L68,363L69,356L68,344L78,304L75,282L80,268L83,249L89,231L92,218L93,218L102,249L105,267L110,282L108,298L108,307L117,343L116,356L118,362L116,372L118,376L125,378L141,374L144,370L142,368L138,366L132,360L131,352L138,304L137,292L133,275L132,263L138,238L139,223L128,170L125,161L126,150L125,137L134,120L136,120L143,135L146,155L155,178L155,184L148,193L145,208L147,209L153,201L155,202L154,209L150,216L152,222L163,214L169,204L168,176L170,150L167,133L163,123L160,106L155,94L155,86L152,77L145,69L138,66L131,66L108,52L108,40L111,38L113,30L113,27L110,26L109,13L104,6L98,3Z"},"ic":{"Pectoraux":{"v":"F","vb":"28 16 129 148","d":"M135,93L132,85L127,78L116,69L114,69L106,69L99,71L95,74L93,79L91,78L89,74L85,71L78,69L68,69L61,75L52,85L49,92L54,103L59,107L64,110L73,111L86,106L91,100L93,100L96,105L101,108L110,111L119,110L123,108L130,103Z"},"Dos":{"v":"B","vb":"9 15 169 194","d":"M94,41L91,41L89,53L84,62L81,62L76,57L70,57L55,65L57,70L65,76L65,77L56,86L50,88L49,91L51,118L60,134L61,140L64,140L71,155L73,156L73,160L79,163L83,167L90,176L93,182L95,176L103,166L107,163L113,160L113,155L116,151L122,138L125,138L127,131L132,123L135,116L135,104L137,94L137,90L131,87L120,77L121,76L129,70L130,65L114,56L113,57L109,57L104,62L101,62L95,49Z"},"Épaules":{"v":"F","vb":"-1 -23 187 215","d":"M117,69L117,70L122,74L129,80L134,89L135,92L145,99L148,104L149,104L153,95L154,95L154,83L150,74L144,69L135,66L129,65L128,67ZM68,69L56,67L55,65L43,68L37,71L32,78L30,86L30,95L33,98L34,103L36,104L40,98L49,93L50,89L55,81L61,75Z"},"Biceps":{"v":"F","vb":"-1 11 185 213","d":"M135,93L130,102L134,120L142,135L143,141L151,143L151,139L154,131L152,130L152,122L148,104L145,99ZM49,93L40,98L37,102L35,106L32,123L32,130L30,131L33,138L34,142L41,141L42,135L47,127L50,120L54,102Z"},"Triceps":{"v":"B","vb":"-21 -7 228 262","d":"M137,89L136,101L135,104L135,119L139,128L143,135L144,148L147,159L150,156L152,156L151,152L152,152L149,146L149,142L151,142L162,146L169,147L168,135L162,119L160,106L156,96L150,92ZM49,89L37,92L32,94L31,94L28,98L25,107L23,122L18,134L17,147L24,146L36,142L39,142L39,141L42,141L42,134L46,128L50,119Z"},"Quadriceps":{"v":"F","vb":"23 148 138 158","d":"M120,179L111,216L110,217L105,234L104,244L104,252L106,258L110,263L115,265L116,275L125,275L131,271L132,258L136,243L138,231L138,221L135,204L133,204L129,198ZM64,178L56,197L54,199L52,203L49,204L46,220L46,233L47,242L52,257L52,272L59,275L68,276L69,265L75,263L78,258L80,250L80,245L78,231L74,217L73,215L72,211Z"},"Ischios":{"v":"B","vb":"24 161 137 158","d":"M50,203L47,223L47,235L53,260L53,273L55,273L58,270L65,259L68,252L69,252L71,269L74,275L75,280L76,280L80,268L83,249L89,231L92,218L93,218L96,230L102,249L105,267L110,279L111,279L112,275L115,269L116,252L118,252L120,259L127,270L132,273L133,261L137,242L139,233L138,220L136,206L133,206L130,208L126,208L126,220L124,220L119,212L107,211L96,204L93,200L88,206L78,211L66,212L62,220L60,221L59,207L56,207L52,203Z"},"Fessiers":{"v":"B","vb":"29 117 128 147","d":"M125,161L122,160L113,160L107,163L103,166L95,176L94,181L92,182L86,171L80,164L72,160L61,160L57,172L55,184L50,203L52,203L56,206L59,207L60,221L66,212L78,211L88,205L92,200L93,200L99,206L107,210L119,212L125,221L126,208L130,208L133,206L136,205L134,196L130,184L128,170Z"},"Mollets":{"v":"B","vb":"25 239 136 157","d":"M58,270L55,273L53,273L49,290L47,300L48,310L55,346L53,360L56,365L60,365L61,352L57,337L52,321L52,318L58,318L63,314L64,314L68,320L74,321L77,314L78,304L78,295L75,284L76,280L74,280L74,275L72,272L70,273L67,284L65,285L62,275ZM127,270L123,274L121,285L119,285L115,273L114,272L112,275L111,279L110,280L110,283L108,295L108,307L112,321L117,320L122,314L123,314L127,318L133,318L133,322L128,338L125,353L126,365L130,366L132,360L131,352L131,344L138,309L138,299L133,273L131,273Z"},"Abdos":{"v":"F","vb":"29 80 125 144","d":"M130,103L122,109L109,111L98,106L94,103L92,100L86,106L75,111L68,111L63,110L55,103L54,104L50,121L57,130L59,137L60,141L58,150L59,157L60,159L67,165L67,169L79,183L86,200L92,204L95,202L99,198L104,184L117,169L117,166L123,160L124,160L126,151L124,142L125,136L127,130L134,121Z"},"Avant-bras":{"v":"F","vb":"-24 42 232 267","d":"M143,141L145,154L152,172L155,181L155,184L148,191L154,196L154,199L168,199L167,191L168,184L167,172L169,160L169,151L168,144L153,144ZM41,141L28,144L16,145L15,152L15,161L16,172L16,185L17,190L16,202L18,210L22,209L21,202L26,197L28,197L34,190L29,185L29,181L31,174L39,157L40,149Z"}}};
function muscleIcon(g) {
  const ic = MICONS.ic[g]; if (!ic) return null;
  if (!document.getElementById('mico-sprite')) {
    const sp = document.createElement('div'); sp.id = 'mico-sprite'; sp.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden';
    sp.innerHTML = '<svg width="0" height="0"><defs><path id="mb-F" d="' + MICONS.sil.F + '"/><path id="mb-B" d="' + MICONS.sil.B + '"/></defs></svg>';
    document.body.appendChild(sp);
  }
  const e = h('span', { class: 'mico', style: '--gc:' + gcolor(g), 'aria-hidden': 'true' });
  e.innerHTML = '<svg viewBox="' + ic.vb + '"><use href="#mb-' + ic.v + '" class="msil"/><path d="' + ic.d + '" class="mzn"/></svg>';
  return e;
}
function pickerGroups(list, rows, onPick) {
  list.innerHTML = '';
  let last = null;
  rows.forEach(function (e) {
    const g = e.groupe || 'Autre';
    if (g !== last) { last = g; list.append(h('div', { class: 'gtitle', style: '--gc:' + gcolor(g) }, h('span', { class: 'gdot' }), h('span', { text: g }))); }
    list.append(h('div', { class: 'item exi', style: '--gc:' + gcolor(g), onclick: function () { onPick(e); } },
      h('span', { class: 'exn' }, muscleIcon(g), h('span', {}, exLabel(e.nom))), e.principal === 'oui' ? h('span', { class: 'small', style: 'color:var(--warn)', text: '★' }) : null));
  });
}
/* Selecteur d'exercice reutilisable : recherche + creation d'un nouvel exercice sans quitter la seance */
function pickExercise(title, intro, filter, onPick) {
  const search = h('input', { type: 'text', placeholder: 'Rechercher un exercice' });
  const list = h('div', { class: 'list exl' });
  function fill() {
    list.innerHTML = '';
    const q = norm(search.value);
    pickerGroups(list, exList().filter(function (e) { return filter(e) && (!q || norm(e.nom).indexOf(q) >= 0); }), function (e) { closeModal(); onPick(e); });
    if (!list.children.length) list.append(h('p', { class: 'muted', text: 'Aucun exercice trouvé.' }));
  }
  search.addEventListener('input', fill); fill();
  openModal(h('div', {}, h('h2', { text: title }), intro ? h('p', { class: 'small muted', text: intro }) : null,
    h('div', { class: 'row', style: 'margin-bottom:8px' }, h('div', { class: 'grow' }, search),
      h('button', { class: 'btn ghost', text: '+ Nouveau', onclick: function () { exerciseForm(null, function (row) { onPick(row); }); } })),
    list));
}
function addExercisePicker() {
  const A = S.active;
  pickExercise('Ajouter un exercice', '', function (e) { return A.exercises.indexOf(e.id) < 0; }, function (e) {
    A.exercises.push(e.id); persistActive();
    const c = card(e.id); $('cards').append(c); toast(e.nom + ' ajouté');
    if (c.scrollIntoView) c.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
}
/* Passer ou remplacer un exercice, avec la raison (notee dans le commentaire de la seance) */
const SKIP_REASONS = ['Machine indisponible', 'Variante à la place', 'Douleur / blessure', 'Pas en forme', 'Manque de temps', 'Autre'];
function openSkip(exId) {
  const A = S.active;
  const box = h('div', {}, h('h2', { text: 'Passer « ' + exName(exId) + ' »' }), h('p', { class: 'small muted', text: 'Pourquoi ? (noté dans le commentaire de la séance, sans fausser tes stats)' }));
  const list = h('div', { class: 'list' });
  SKIP_REASONS.forEach(function (r) { list.append(h('div', { class: 'item', onclick: function () { skipStep2(exId, r); } }, h('span', { text: r }), h('span', { class: 'muted', text: '›' }))); });
  box.append(list, h('div', { class: 'row' }, h('button', { class: 'btn ghost grow', text: 'Annuler', onclick: closeModal })));
  openModal(box);
}
function skipStep2(exId, reason) {
  const A = S.active, inj = reason === 'Douleur / blessure';
  const evChk = h('input', { type: 'checkbox', checked: true });
  const box = h('div', {}, h('h2', { text: reason }), h('p', { class: 'muted', text: 'Remplacer « ' + exName(exId) + ' » par un autre exercice, ou simplement le passer ?' }));
  if (inj) box.append(h('label', { class: 'field inline' }, evChk, h('span', { text: 'Noter une blessure aujourd\'hui (suspend les alertes de stagnation)' })));
  function done(sub) {
    const i = A.exercises.indexOf(exId);
    (A.skips = A.skips || []).push({ ex: exId, reason: reason, sub: sub ? sub.id : '', at: i });
    if (inj && evChk.checked) {
      const ev = { id: uid(), debut: todayStr(), fin: todayStr(), type: 'Blessure', note: 'Exercice passé : ' + exName(exId) };
      enqueue({ action: 'append', table: 'journal', rows: [ev] });
      S.data.events = (S.data.events || []).concat([ev]); LS.set('data', S.data);
    }
    if (sub && A.exercises.indexOf(sub.id) < 0) A.exercises.splice(i, 1, sub.id); else A.exercises = A.exercises.filter(function (x) { return x !== exId; });
    delete S.drafts[exId];
    persistActive(); closeModal(); render(); toast(sub ? exName(exId) + ' → ' + sub.nom : exName(exId) + ' passé');
  }
  box.append(
    h('div', { class: 'row' },
      h('button', { class: 'btn primary grow', text: 'Choisir un remplaçant', onclick: function () {
        closeModal(); pickExercise('Remplacer ' + exName(exId), 'Choisis l\'exercice à faire à la place.', function (e) { return e.id !== exId; }, done);
      } })),
    h('div', { class: 'row' }, h('button', { class: 'btn ghost grow', text: 'Passer sans remplacer', onclick: function () { done(null); } }),
      h('button', { class: 'btn ghost grow', text: 'Annuler', onclick: closeModal })));
  openModal(box);
}
function unskip(k) {
  const A = S.active, sk = (A.skips || [])[k]; if (!sk) return;
  A.skips.splice(k, 1);
  if (A.exercises.indexOf(sk.ex) < 0) A.exercises.splice(Math.min(sk.at, A.exercises.length), 0, sk.ex);
  persistActive(); render();
}
function skipNote(A) {
  return (A.skips || []).map(function (k) { return 'Passé : ' + exName(k.ex) + ' (' + k.reason.toLowerCase() + (k.sub ? ' → ' + exName(k.sub) : '') + ')'; }).join(' · ');
}

/* ------------------------------------------------------------------ */
/* Chronos                                                             */
/* ------------------------------------------------------------------ */
function tick() {
  if (S.view !== 'session' || !S.active) return;
  const A = S.active, g = $('t-global'), r = $('t-rest');
  if (A.past) { if (g) g.textContent = '🕘 ' + fmtDateFr(A.start); if (r) r.textContent = ''; return; }
  if (g) g.textContent = '⏱ ' + mmss(Date.now() - Date.parse(A.start));
  if (r) {
    if (A.restStart && Date.now() - A.restStart > 30 * 60000) A.restStart = null;
    if (A.restStart) {
      const el = Date.now() - A.restStart, reached = A.restTarget && el >= A.restTarget * 1000;
      r.textContent = 'Repos ' + mmss(el) + (A.restTarget ? ' / ' + mmss(A.restTarget * 1000) : '');
      r.classList.toggle('reached', !!reached);
      if (reached && !A.vibrated) {
        A.vibrated = true;
        if (setting('vibration', 0) && !document.hidden && navigator.vibrate) navigator.vibrate([200, 100, 200]);
      }
    } else { r.textContent = ''; r.classList.remove('reached'); }
  }
}

/* ------------------------------------------------------------------ */
/* Fin de seance                                                       */
/* ------------------------------------------------------------------ */
function openFinishEdit() {
  const A = S.active, sets = A.sets;
  if (!sets.length) {
    openModal(h('div', {}, h('h2', { text: 'Plus aucune série' }), h('p', { text: 'Supprimer cette séance ?' }),
      h('div', { class: 'row' },
        h('button', { class: 'btn ghost grow', text: 'Continuer', onclick: closeModal }),
        h('button', { class: 'btn danger grow', text: 'Supprimer la séance', onclick: function () { closeModal(); deleteSession({ id: A.id }); } }))));
    return;
  }
  const t0 = new Date(Date.parse(A.start));
  const date = h('input', { type: 'date', value: todayStr(t0), max: todayStr() });
  const time = h('input', { type: 'time', value: hhmm(t0.getTime()) });
  const dur = h('input', { type: 'text', inputmode: 'numeric', value: A.pastDur || 60 });
  const note = h('textarea', { placeholder: 'Commentaire (optionnel)', value: A.origNote || '' });
  openModal(h('div', {}, h('h2', { text: 'Enregistrer les modifications' }),
    h('p', { class: 'small muted', text: sets.length + ' séries. Les séries ajoutées, corrigées ou supprimées sont déjà enregistrées.' }),
    field('Date', date), field('Heure de début', time), field('Durée (min)', dur), field('Commentaire', note),
    h('div', { class: 'row' },
      h('button', { class: 'btn ghost grow', text: 'Continuer', onclick: closeModal }),
      h('button', { class: 'btn primary grow', text: 'Enregistrer', onclick: function () {
        const t = Date.parse(date.value + 'T' + (time.value || '18:00'));
        if (isNaN(t) || t > Date.now()) { toast('Date invalide ou dans le futur'); return; }
        closeModal();
        A.start = new Date(t).toISOString();
        finishSession(new Date(t + Math.max(1, num(dur.value) || 60) * 60000).toISOString(), note.value.trim());
      } }))));
}
function openFinish() {
  if (S.active && S.active.edit) { openFinishEdit(); return; }
  const A = S.active, sets = A.sets;
  if (!sets.length) {
    openModal(h('div', {},
      h('h2', { text: 'Aucune série enregistrée' }),
      h('p', { text: 'Annuler cette séance ?' }),
      h('div', { class: 'row' },
        h('button', { class: 'btn ghost grow', text: 'Continuer', onclick: closeModal }),
        h('button', { class: 'btn danger grow', text: 'Annuler la séance', onclick: function () { closeModal(); cancelSession(); } }))));
    return;
  }
  if (A.past) {
    const lt = Date.parse(sets[sets.length - 1].ts);
    const dur = h('input', { type: 'text', inputmode: 'numeric', value: A.pastDur || 60 });
    const pnote = h('textarea', { placeholder: 'Commentaire (optionnel)' });
    openModal(h('div', {}, h('h2', { text: 'Enregistrer la séance passée' }),
      h('p', { class: 'muted', text: 'Du ' + fmtDateFr(A.start) + ' à ' + hhmm(Date.parse(A.start)) + ' · ' + sets.length + ' séries' }),
      field('Durée (min)', dur), pnote,
      h('div', { class: 'row' },
        h('button', { class: 'btn ghost grow', text: 'Continuer', onclick: closeModal }),
        h('button', { class: 'btn primary grow', text: 'Enregistrer', onclick: function () {
          closeModal();
          const end = Math.max(Date.parse(A.start) + Math.max(1, num(dur.value) || 60) * 60000, lt + 60000);
          finishSession(new Date(end).toISOString(), pnote.value.trim());
        } }))));
    return;
  }
  const now = Date.now(), start = Date.parse(A.start), lastTs = Date.parse(sets[sets.length - 1].ts);
  const durNow = Math.max(1, Math.round((now - start) / 60000)), durLast = Math.max(1, Math.round((lastTs - start) / 60000));
  const thr = setting('seuil_oubli_h', 4) * 60;
  const prev = (S.data.sessions || []).filter(function (s) { return s.modele === A.modele && s.duree > 0; }).slice(-8).map(function (s) { return s.duree; });
  const avg = prev.length ? prev.reduce(function (a, b) { return a + b; }, 0) / prev.length : null;
  const suspicious = (durNow > thr || (avg && durNow > 1.5 * avg)) && durNow - durLast >= 10;
  let useLast = suspicious;
  const note = h('textarea', { placeholder: 'Commentaire (optionnel)' });
  const box = h('div', {}, h('h2', { text: 'Terminer la séance' }));
  if (suspicious) {
    const rNow = h('input', { type: 'radio', name: 'dur', onchange: function () { useLast = false; } });
    const rLast = h('input', { type: 'radio', name: 'dur', checked: true, onchange: function () { useLast = true; } });
    box.append(h('div', { class: 'warnbox' },
      h('div', { text: 'Cette séance semble longue (' + durNow + ' min' + (avg ? ', ta moyenne : ' + Math.round(avg) + ' min' : '') + '). Chrono oublié ?' }),
      h('label', { class: 'field inline', style: 'margin-top:8px' }, rLast, h('span', { text: 'Terminer à ' + hhmm(lastTs) + ' (dernière série) · ' + durLast + ' min' })),
      h('label', { class: 'field inline' }, rNow, h('span', { text: 'Garder ' + durNow + ' min' }))));
  } else {
    box.append(h('p', { class: 'muted', text: 'Durée : ' + durNow + ' min · ' + sets.length + ' séries enregistrées' }));
  }
  box.append(note, h('div', { class: 'row' },
    h('button', { class: 'btn ghost grow', text: 'Continuer', onclick: closeModal }),
    h('button', { class: 'btn primary grow', text: 'Terminer', onclick: function () {
      closeModal();
      finishSession(new Date(useLast ? lastTs : now).toISOString(), note.value.trim());
    } })));
  openModal(box);
}
function finishSession(endIso, note) {
  const A = S.active;
  const sn = skipNote(A); if (sn) note = (note ? note + ' · ' : '') + sn;
  const dur = Math.max(1, Math.round((Date.parse(endIso) - Date.parse(A.start)) / 60000));
  S.data.sessions = (S.data.sessions || []).filter(function (x) { return x.id !== A.id; });
  S.data.sessions.push({ id: A.id, modele: A.modele, debut: A.start, fin: endIso, duree: dur, note: note || '' });
  S.data.sessions.sort(function (a, b) { return Date.parse(a.debut) - Date.parse(b.debut); });
  if (!A.edit) applyToHistory(A);
  enqueue({ action: 'upsertSession', session: { id: A.id, modele: A.modele, debut: A.start, fin: endIso, duree: dur, statut: 'terminée', note: note || '' } });
  S.active = null; LS.set('active', null); S.drafts = {};
  S.view = 'home'; render(); toast(A.edit ? 'Séance modifiée' : 'Séance terminée · ' + dur + ' min');
  setTimeout(refresh, 1500);
}
function cancelSession() {
  const A = S.active;
  enqueue({ action: 'upsertSession', session: { id: A.id, modele: A.modele, debut: A.start, fin: new Date().toISOString(), duree: '', statut: 'annulée', note: '' } });
  S.active = null; LS.set('active', null); S.drafts = {};
  S.view = 'home'; render(); toast('Séance annulée');
}
function checkStale() {
  const A = S.active;
  if (!A || A.past) return;
  const lastTs = A.sets.length ? Date.parse(A.sets[A.sets.length - 1].ts) : Date.parse(A.start);
  const thr = setting('seuil_oubli_h', 4) * 3600e3;
  if (Date.now() - lastTs <= thr) return;
  openModal(h('div', {},
    h('h2', { text: 'Séance restée ouverte' }),
    h('p', { text: '« ' + A.nom + ' » est ouverte depuis ' + hhmm(Date.parse(A.start)) + '. Dernière série à ' + hhmm(lastTs) + '.' }),
    h('div', { class: 'row' },
      h('button', { class: 'btn ghost grow', text: 'Reprendre', onclick: closeModal }),
      h('button', { class: 'btn primary grow', text: 'Terminer à ' + hhmm(lastTs), onclick: function () {
        closeModal();
        if (A.sets.length) finishSession(new Date(lastTs).toISOString(), ''); else cancelSession();
      } }))));
}

/* ================================================================== */
/* Pesee, autre sport, evenement                                       */
/* ================================================================== */
function openWeigh(ed) {
  ed = ed && ed.id ? ed : null;
  const date = h('input', { type: 'date', value: ed ? String(ed.date).slice(0, 10) : todayStr() });
  const w = h('input', { type: 'text', inputmode: 'decimal', placeholder: 'ex. 78,4', value: ed ? fmtN(num(ed.poids)) : '' });
  const mg = h('input', { type: 'text', inputmode: 'decimal', placeholder: 'optionnel', value: ed && num(ed.mg) !== null ? fmtN(num(ed.mg)) : '' });
  const hist = [];
  if (!ed) (S.data.measures || []).slice(-8).reverse().forEach(function (m) {
    if (!m.id) return;
    hist.push(h('div', { class: 'dayrow wrow' }, h('span', { text: fmtDateFr(m.date) + ' · ' + fmtN(num(m.poids)) + ' kg' + (num(m.mg) !== null ? ' · ' + fmtN(num(m.mg)) + ' %' : '') }),
      h('span', { class: 'ract' }, h('button', { class: 'btn small ghost', text: 'Modifier', onclick: function () { closeModal(); openWeigh(m); } }), h('button', { class: 'btn small ghost', text: '✕', 'aria-label': 'Supprimer', onclick: function () { deleteEntry('mesures', m.id, 'measures', 'cette pesée'); } }))));
  });
  openModal(h('div', {}, h('h2', { text: ed ? 'Modifier la pesée' : 'Poids' }),
    field('Date', date), field('Poids (kg)', w), field('Masse grasse (%)', mg),
    h('div', { class: 'row' },
      h('button', { class: 'btn ghost grow', text: 'Annuler', onclick: closeModal }),
      h('button', { class: 'btn primary grow', text: 'Enregistrer', onclick: function () {
        const p = num(w.value);
        if (p === null || p <= 0) { toast('Poids requis'); return; }
        const row = { id: ed ? ed.id : uid(), date: date.value || todayStr(), poids: p, mg: num(mg.value) === null ? '' : num(mg.value) };
        if (ed) S.data.measures = S.data.measures.filter(function (x) { return x.id !== ed.id; });
        S.data.measures.push({ id: row.id, date: row.date, poids: p, mg: num(mg.value) });
        S.data.measures.sort(function (a, b) { return Date.parse(a.date) - Date.parse(b.date); });
        LS.set('data', S.data);
        enqueue({ action: 'append', table: 'mesures', rows: [row] });
        closeModal(); if (S.view === 'home') render(); toast(ed ? 'Pesée modifiée' : 'Poids enregistré');
      } })),
    hist.length ? h('div', { class: 'histbox' }, h('h3', { text: 'Dernières pesées' }), hist) : null));
}
const SPORTS_BASE = ['Course', 'Marche', 'Randonnée', 'Vélo', 'Natation', 'Football', 'Basketball', 'Volleyball', 'Handball', 'Rugby', 'Tennis', 'Badminton', 'Ping-pong', 'Padel', 'Boxe', 'Arts martiaux', 'Escalade', 'Yoga', 'Pilates', 'Danse', 'CrossFit', 'Fitness / cardio', 'Rameur', 'Ski', 'Golf', 'Équitation'];
function openSport(ed) {
  ed = ed && ed.id ? ed : null;
  const stored = LS.get('sports', []);
  const custom = (Array.isArray(stored) ? stored : []).filter(function (x) { return SPORTS_BASE.indexOf(x) < 0; });
  const list = SPORTS_BASE.concat(custom), OTHER = 'Autre…';
  const date = h('input', { type: 'date', value: ed ? String(ed.date).slice(0, 10) : todayStr() });
  const inList = ed && list.indexOf(ed.sport) >= 0;
  const sel = h('select', {}, opts(list.concat([OTHER]), ed ? (inList ? ed.sport : OTHER) : list[0]));
  const other = h('input', { type: 'text', placeholder: 'ex. Tir à l\'arc', value: ed && !inList ? ed.sport : '' });
  const ofield = field('Quel sport ?', other);
  const showOther = function () { ofield.style.display = sel.value === OTHER ? '' : 'none'; };
  sel.addEventListener('change', showOther); showOther();
  const dur = h('input', { type: 'text', inputmode: 'numeric', placeholder: 'minutes', value: ed && ed.duree !== '' && ed.duree !== null && ed.duree !== undefined ? ed.duree : '' });
  const note = h('textarea', { placeholder: 'Commentaire (optionnel)', value: ed ? ed.note || '' : '' });
  openModal(h('div', {}, h('h2', { text: ed ? 'Modifier l\'activité' : 'Autre sport' }),
    field('Date', date), field('Sport', sel), ofield, field('Durée (min)', dur), field('Commentaire', note),
    h('div', { class: 'row' },
      h('button', { class: 'btn ghost grow', text: 'Annuler', onclick: closeModal }),
      h('button', { class: 'btn primary grow', text: 'Enregistrer', onclick: function () {
        const name = sel.value === OTHER ? other.value.trim() : sel.value;
        if (!name) { toast('Sport requis'); return; }
        if (list.indexOf(name) < 0) { custom.push(name); LS.set('sports', custom); }
        const aid = ed ? ed.id : uid(), ad = { id: aid, date: date.value || todayStr(), sport: name, duree: num(dur.value) === null ? '' : num(dur.value), note: note.value.trim() };
        enqueue({ action: 'append', table: 'activites', rows: [ad] });
        S.data.activities = (S.data.activities || []).filter(function (x) { return x.id !== aid; }); S.data.activities.push(ad); LS.set('data', S.data);
        closeModal(); toast(ed ? 'Activité modifiée' : 'Activité enregistrée'); if (S.view === 'home') render();
      } }))));
}
function openEvent(ed) {
  ed = ed && ed.id ? ed : null;
  const type = h('select', {}, opts(EVENTS, ed ? ed.type : 'Malade'));
  const d1 = h('input', { type: 'date', value: ed ? String(ed.debut).slice(0, 10) : todayStr() });
  const d2 = h('input', { type: 'date', value: ed && String(ed.fin).slice(0, 10) !== String(ed.debut).slice(0, 10) ? String(ed.fin).slice(0, 10) : '' });
  const note = h('textarea', { placeholder: 'Note (optionnel)', value: ed ? ed.note || '' : '' });
  openModal(h('div', {}, h('h2', { text: ed ? 'Modifier l\'événement' : 'Événement' }),
    h('p', { class: 'small muted', text: 'Malade ou blessure : ces semaines ne comptent pas dans les alertes de stagnation.' }),
    field('Type', type), field('Du', d1), field('Au (optionnel)', d2), field('Note', note),
    h('div', { class: 'row' },
      h('button', { class: 'btn ghost grow', text: 'Annuler', onclick: closeModal }),
      h('button', { class: 'btn primary grow', text: 'Enregistrer', onclick: function () {
        const a = d1.value || todayStr();
        const eid = ed ? ed.id : uid(), ev = { id: eid, debut: a, fin: d2.value || a, type: type.value, note: note.value.trim() };
        enqueue({ action: 'append', table: 'journal', rows: [ev] });
        S.data.events = (S.data.events || []).filter(function (x) { return x.id !== eid; }); S.data.events.push(ev); LS.set('data', S.data);
        closeModal(); toast(ed ? 'Événement modifié' : 'Événement enregistré'); if (S.view === 'home') render();
      } }))));
}

/* ================================================================== */
/* Gestion : exercices, seances, objectifs, reglages                   */
/* ================================================================== */
function renderManage() {
  const root = h('div', { class: 'screen' });
  root.append(topbar('Paramétrage', homeBtn()));
  const tabs = [['ex', 'Exercices'], ['seances', 'Séances'], ['obj', 'Objectifs'], ['reg', 'Réglages']];
  root.append(h('div', { class: 'tabs' }, tabs.map(function (t) {
    return h('button', { class: 'btn' + (S.tab === t[0] ? ' on' : ''), text: t[1], onclick: function () { S.tab = t[0]; render(); } });
  })));
  if (S.tab === 'ex') root.append(tabExercises());
  else if (S.tab === 'seances') root.append(tabSessions());
  else if (S.tab === 'obj') root.append(tabGoals());
  else root.append(tabSettings());
  return root;
}

/* --- Exercices --- */
function tabExercises() {
  const wrap = h('div', {});
  const search = h('input', { type: 'text', placeholder: 'Rechercher' });
  const box = h('div', {});
  const openG = LS.get('openGroups', {});
  function fill() {
    box.innerHTML = '';
    const q = norm(search.value);
    const rows = exList().filter(function (e) { return !q || norm(e.nom).indexOf(q) >= 0; });
    const by = {};
    rows.forEach(function (e) { const g = e.groupe || 'Autre'; (by[g] = by[g] || []).push(e); });
    GROUPES.concat(Object.keys(by).filter(function (g) { return GROUPES.indexOf(g) < 0; })).forEach(function (g) {
      if (!by[g]) return;
      const open = q ? true : !!openG[g];
      const gc = h('div', { class: 'gcard' + (open ? ' open' : ''), style: '--gc:' + gcolor(g) });
      gc.append(h('button', { class: 'ghead', onclick: function () { openG[g] = !openG[g]; LS.set('openGroups', openG); fill(); } },
        h('span', { class: 'gdot' }), h('span', { class: 'gname', text: g }), h('span', { class: 'gcount', text: String(by[g].length) }), h('span', { class: 'gchev', text: open ? '▾' : '▸' })));
      if (open) {
        const body = h('div', { class: 'list exl gbody' });
        by[g].forEach(function (e) {
          body.append(h('div', { class: 'item exi', onclick: function () { exerciseForm(e); } },
            h('span', { class: 'exn' }, muscleIcon(g), h('span', {}, exLabel(e.nom), e.principal === 'oui' ? h('span', { style: 'color:var(--warn)', text: ' ★' }) : null)),
            h('span', { class: 'small muted', text: e.type === 'poids_du_corps' ? 'PdC' : '' })));
        });
        gc.append(body);
      }
      box.append(gc);
    });
    if (!rows.length) box.append(h('p', { class: 'muted', text: 'Aucun exercice.' }));
  }
  search.addEventListener('input', fill); fill();
  wrap.append(h('div', { class: 'row', style: 'margin-bottom:10px' }, h('div', { class: 'grow' }, search),
    h('button', { class: 'btn primary', text: '+ Exercice', onclick: function () { exerciseForm(null); } })), box);
  wrap.append(h('div', { style: 'margin-top:4px' },
    h('p', { class: 'small muted', text: (S.data.config.exercices || []).length + ' exercices · ★ = principal (objectif 1RM)' }),
    h('button', { class: 'btn small ghost', text: 'Compléter avec le catalogue de base', onclick: function () {
      const n = seedCatalog(); toast(n ? n + ' exercice(s) ajouté(s)' : 'Catalogue déjà complet'); render();
    } })));
  return wrap;
}
function exerciseForm(ex, onSaved) {
  const isNew = !ex;
  ex = ex || { id: '', nom: '', groupe: 'Pectoraux', type: 'charge', principal: 'non', repos: '', pas: '', pile: '' };
  const nom = h('input', { type: 'text', value: ex.nom });
  const gr = h('select', {}, opts(GROUPES, ex.groupe));
  const ty = h('select', {}, opts([['charge', 'Avec charge'], ['poids_du_corps', 'Poids du corps']], ex.type));
  const pr = h('input', { type: 'checkbox', checked: ex.principal === 'oui' });
  const rep = h('input', { type: 'text', inputmode: 'numeric', value: ex.repos === '' ? '' : ex.repos, placeholder: 'ex. 90' });
  const pas = h('input', { type: 'text', inputmode: 'decimal', value: ex.pas === '' ? '' : fmtN(num(ex.pas)), placeholder: 'ex. 2,5' });
  const pile = h('input', { type: 'text', value: ex.pile || '', placeholder: 'poulie/machine, ex. 5; 10; 15; 20' });
  openModal(h('div', {}, h('h2', { text: isNew ? 'Nouvel exercice' : 'Modifier l\'exercice' }),
    field('Nom', nom), field('Groupe musculaire', gr), field('Type', ty),
    field('Exercice principal (objectif 1RM)', pr, 'inline'),
    field('Repos par défaut (s)', rep), field('Pas de charge (kg)', pas), field('Valeurs de la pile (optionnel)', pile),
    h('div', { class: 'row' },
      h('button', { class: 'btn ghost grow', text: 'Annuler', onclick: closeModal }),
      h('button', { class: 'btn primary grow', text: 'Enregistrer', onclick: function () {
        if (!nom.value.trim()) { toast('Nom requis'); return; }
        if (isNew && (S.data.config.exercices || []).some(function (x) { return norm(x.nom) === norm(nom.value); })) { toast('Cet exercice existe déjà'); return; }
        const row = { id: ex.id || slug(nom.value) + '-' + uid().slice(-3), nom: nom.value.trim(), groupe: gr.value, type: ty.value,
          principal: pr.checked ? 'oui' : 'non', repos: num(rep.value) === null ? '' : num(rep.value), pas: num(pas.value) === null ? '' : num(pas.value), pile: pile.value.trim() };
        const list = S.data.config.exercices;
        const i = list.findIndex(function (x) { return x.id === row.id; });
        if (i >= 0) list[i] = row; else list.push(row);
        saveConfig('exercices'); closeModal();
        if (onSaved) onSaved(row); else render();
      } }))));
}

/* --- Seances et programmes --- */
const PROG_COLORS = ['#3ddc97', '#5b9dff', '#f5a35b', '#b18cff', '#ef6f6c', '#4fd1d9', '#e4c44f', '#ff8fc2'];
function tabSessions() {
  const wrap = h('div', {});
  const progs = S.data.config.programmes || [];
  wrap.append(h('div', { class: 'row', style: 'margin-bottom:10px' },
    h('button', { class: 'btn primary grow', text: '+ Programme', onclick: programForm })));
  if (!progs.length) wrap.append(h('p', { class: 'muted', text: 'Crée un programme (ex. « Prise de masse »), puis ses séances.' }));
  progs.forEach(function (p) {
    const isAct = String(p.actif).toLowerCase() === 'oui';
    const models = (S.data.config.modeles || []).filter(function (m) { return m.programme === p.id; })
      .sort(function (a, b) { return (num(a.ordre) || 0) - (num(b.ordre) || 0); });
    const pc = PROG_COLORS[progs.indexOf(p) % PROG_COLORS.length];
    const c = h('div', { class: 'card progcard' + (isAct ? ' act' : ''), style: '--pc:' + pc },
      h('div', { class: 'phead' }, h('span', { class: 'pname', text: p.nom }), h('button', { class: 'pbadge ' + (isAct ? 'on' : 'off'), 'aria-pressed': isAct ? 'true' : 'false', text: isAct ? 'Actif' : 'Inactif', onclick: function () {
        p.actif = isAct ? 'non' : 'oui'; saveConfig('programmes'); render();
      } })));
    const list = h('div', { class: 'list' });
    models.forEach(function (m, i) {
      list.append(h('div', { class: 'item' },
        h('span', { onclick: function () { planEditor(m); } }, h('b', { text: m.nom }), m.jour ? h('span', { class: 'small muted', text: ' · ' + (DAY_NAMES[dayKey(m.jour)] || m.jour) }) : null),
        h('span', { class: 'row' },
          h('button', { class: 'btn small ghost', text: '↑', onclick: function () { moveModel(models, i, -1); } }),
          h('button', { class: 'btn small ghost', text: '↓', onclick: function () { moveModel(models, i, 1); } }),
          h('button', { class: 'btn small', text: 'Plan', onclick: function () { planEditor(m); } }))));
    });
    c.append(list, h('div', { class: 'row' }, h('button', { class: 'btn small ghost', text: '+ Séance', onclick: function () { modelForm(p, null); } })));
    wrap.append(c);
  });
  return wrap;
}
function programForm() {
  const nom = h('input', { type: 'text', placeholder: 'ex. Prise de masse 2026' });
  openModal(h('div', {}, h('h2', { text: 'Nouveau programme' }), field('Nom', nom),
    h('div', { class: 'row' },
      h('button', { class: 'btn ghost grow', text: 'Annuler', onclick: closeModal }),
      h('button', { class: 'btn primary grow', text: 'Créer', onclick: function () {
        if (!nom.value.trim()) { toast('Nom requis'); return; }
        const progs = S.data.config.programmes;
        progs.push({ id: uid(), nom: nom.value.trim(), debut: todayStr(), actif: progs.some(function (x) { return String(x.actif).toLowerCase() === 'oui'; }) ? 'non' : 'oui' });
        saveConfig('programmes'); closeModal(); render();
      } }))));
}
function modelForm(prog, m) {
  const nom = h('input', { type: 'text', value: m ? m.nom : '', placeholder: 'ex. Push' });
  const jour = h('select', {}, opts([['', 'Aucun jour fixe']].concat(Object.keys(DAY_NAMES).map(function (k) { return [k, DAY_NAMES[k]]; })), m ? dayKey(m.jour) : ''));
  openModal(h('div', {}, h('h2', { text: m ? 'Modifier la séance' : 'Nouvelle séance' }),
    field('Nom', nom), field('Jour prévu (optionnel)', jour),
    h('div', { class: 'row' },
      h('button', { class: 'btn ghost grow', text: 'Annuler', onclick: closeModal }),
      h('button', { class: 'btn primary grow', text: 'Enregistrer', onclick: function () {
        if (!nom.value.trim()) { toast('Nom requis'); return; }
        const all = S.data.config.modeles;
        if (m) { m.nom = nom.value.trim(); m.jour = jour.value; }
        else {
          const n = all.filter(function (x) { return x.programme === prog.id; }).length;
          all.push({ id: uid(), programme: prog.id, nom: nom.value.trim(), ordre: n + 1, jour: jour.value });
        }
        saveConfig('modeles'); closeModal(); render();
      } }))));
}
function moveModel(models, i, dir) {
  const j = i + dir;
  if (j < 0 || j >= models.length) return;
  const t = models[i]; models[i] = models[j]; models[j] = t;
  models.forEach(function (x, k) { x.ordre = k + 1; });
  saveConfig('modeles'); render();
}
function planEditor(m) {
  function draw() {
    const rows = planRows(m.id);
    const list = h('div', {});
    rows.forEach(function (p, i) {
      const sIn = h('input', { type: 'text', inputmode: 'numeric', value: p.series, style: 'width:60px', onchange: function (e) { p.series = num(e.target.value) || 1; } });
      const aIn = h('input', { type: 'text', inputmode: 'numeric', value: p.rmin, style: 'width:60px', onchange: function (e) { p.rmin = num(e.target.value) || 1; } });
      const bIn = h('input', { type: 'text', inputmode: 'numeric', value: p.rmax, style: 'width:60px', onchange: function (e) { p.rmax = num(e.target.value) || 1; } });
      list.append(h('div', { class: 'card' },
        h('div', { class: 'row' }, h('b', { class: 'grow', text: exName(p.exercice) }),
          h('button', { class: 'btn small ghost', text: '↑', onclick: function () { movePlan(rows, i, -1); } }),
          h('button', { class: 'btn small ghost', text: '↓', onclick: function () { movePlan(rows, i, 1); } }),
          h('button', { class: 'btn small ghost', text: '✕', onclick: function () {
            S.data.config.plan = S.data.config.plan.filter(function (x) { return x !== p; }); renumber(); draw();
          } })),
        h('div', { class: 'row', style: 'margin-top:8px' }, sIn, h('span', { text: 'séries ×' }), aIn, h('span', { text: 'à' }), bIn, h('span', { text: 'reps' }))));
    });
    if (!rows.length) list.append(h('p', { class: 'muted', text: 'Aucun exercice dans cette séance.' }));
    const box = h('div', {}, h('h2', { text: 'Plan : ' + m.nom }), list,
      h('div', { class: 'row' },
        h('button', { class: 'btn ghost grow', text: 'Ajouter exos', onclick: function () { pickForPlan(m, draw); } }),
        h('button', { class: 'btn ghost grow', text: 'Renommer', onclick: function () { closeModal(); modelForm({ id: m.programme }, m); } })),
      h('div', { class: 'row' }, h('button', { class: 'btn primary grow', text: 'Enregistrer', onclick: function () { renumber(); saveConfig('plan'); closeModal(); toast('Plan enregistré'); } })));
    openModal(box);
  }
  function renumber() { planRows(m.id).forEach(function (p, k) { p.ordre = k + 1; }); }
  function movePlan(rows, i, dir) {
    const j = i + dir;
    if (j < 0 || j >= rows.length) return;
    const t = rows[i].ordre; rows[i].ordre = rows[j].ordre; rows[j].ordre = t;
    if (rows[i].ordre === rows[j].ordre) { rows[i].ordre = j + 1; rows[j].ordre = i + 1; }
    draw();
  }
  draw();
}
function pickForPlan(m, back) {
  const search = h('input', { type: 'text', placeholder: 'Rechercher un exercice' });
  const list = h('div', { class: 'list exl' });
  function fill() {
    list.innerHTML = '';
    const q = norm(search.value), used = planRows(m.id).map(function (p) { return p.exercice; });
    pickerGroups(list, exList().filter(function (e) { return used.indexOf(e.id) < 0 && (!q || norm(e.nom).indexOf(q) >= 0); }), function (e) {
      S.data.config.plan.push({ modele: m.id, exercice: e.id, ordre: used.length + 1, series: 3, rmin: 8, rmax: 12 });
      back();
    });
    if (!list.children.length) list.append(h('p', { class: 'muted', text: 'Aucun exercice disponible. Crée-en dans l\'onglet Exercices.' }));
  }
  search.addEventListener('input', fill); fill();
  openModal(h('div', {}, h('h2', { text: 'Ajouter à ' + m.nom }), search, list, h('div', { class: 'row' }, h('button', { class: 'btn ghost grow', text: 'Retour', onclick: back }))));
}

/* --- Objectifs --- */
function tabGoals() {
  const wrap = h('div', {});
  wrap.append(h('div', { class: 'row', style: 'margin-bottom:10px' }, h('button', { class: 'btn primary grow', text: '+ Objectif', onclick: function () { goalForm(); } })));
  const goals = S.data.config.objectifs || [];
  if (!goals.length) wrap.append(h('p', { class: 'muted', text: 'Fixe un objectif de 1RM, de poids ou de masse grasse : sa progression s\'affiche sur l\'accueil.' }));
  goalGroups(goals).forEach(function (grp) {
    wrap.append(h('div', { class: 'gcat', text: grp.cat }));
    grp.items.forEach(function (g) {
      wrap.append(h('div', { class: 'card' }, goalRow(g),
        h('div', { class: 'row' }, h('button', { class: 'btn small ghost', text: 'Supprimer', onclick: function () {
          if (!confirm('Supprimer cet objectif ?')) return;
          S.data.config.objectifs = goals.filter(function (x) { return x !== g.o; }); saveConfig('objectifs'); render();
        } }))));
    });
  });
  goals.filter(function (o) { return !goalStats(o); }).forEach(function (o) {
    wrap.append(h('div', { class: 'card' }, h('div', { text: 'Objectif incomplet' }),
      h('div', { class: 'row' }, h('button', { class: 'btn small ghost', text: 'Supprimer', onclick: function () { S.data.config.objectifs = goals.filter(function (x) { return x !== o; }); saveConfig('objectifs'); render(); } }))));
  });
  return wrap;
}
function goalForm() {
  const ty = h('select', {}, opts([['1RM', '1RM d\'un exercice'], ['poids', 'Poids'], ['mg', 'Masse grasse']], '1RM'));
  const mains = exList().filter(function (e) { return e.principal === 'oui'; });
  const exs = h('select', {}, opts(mains.map(function (e) { return [e.id, e.nom]; }), ''));
  const exField = field('Exercice (principaux uniquement)', exs);
  const dep = h('input', { type: 'text', inputmode: 'decimal', placeholder: 'valeur actuelle' });
  const cib = h('input', { type: 'text', inputmode: 'decimal', placeholder: 'objectif' });
  const dt = h('input', { type: 'date', value: '' });
  function sync() {
    exField.hidden = ty.value !== '1RM';
    let cur = null;
    if (ty.value === '1RM') { const b = S.data.history.best[exs.value]; cur = b ? b.e : null; }
    else if (ty.value === 'poids') cur = latestWeight();
    else { const m = (S.data.measures || []).slice().reverse().find(function (x) { return num(x.mg) !== null; }); cur = m ? num(m.mg) : null; }
    dep.value = cur === null ? '' : fmtN(cur);
  }
  ty.addEventListener('change', sync); exs.addEventListener('change', sync); sync();
  openModal(h('div', {}, h('h2', { text: 'Nouvel objectif' }),
    field('Type', ty), exField, field('Valeur de départ', dep), field('Objectif', cib), field('Date cible (optionnel)', dt),
    ty.value === '1RM' && !mains.length ? h('p', { class: 'hint', text: 'Marque d\'abord un exercice comme « principal » dans l\'onglet Exercices.' }) : null,
    h('div', { class: 'row' },
      h('button', { class: 'btn ghost grow', text: 'Annuler', onclick: closeModal }),
      h('button', { class: 'btn primary grow', text: 'Créer', onclick: function () {
        if (num(dep.value) === null || num(cib.value) === null) { toast('Départ et objectif requis'); return; }
        if (ty.value === '1RM' && !exs.value) { toast('Choisis un exercice principal'); return; }
        S.data.config.objectifs.push({ id: uid(), type: ty.value, exercice: ty.value === '1RM' ? exs.value : '', depart: num(dep.value), cible: num(cib.value), ddebut: todayStr(), dcible: dt.value || '' });
        saveConfig('objectifs'); closeModal(); render();
      } }))));
}

/* --- Reglages --- */
function tabSettings() {
  const wrap = h('div', {});
  const defs = [
    ['seuil_oubli_h', 'Séance considérée comme oubliée après (h)', 4],
    ['stagnation_semaines', 'Alerte de stagnation après (semaines)', 4],
    ['drop_pct', 'Réduction des dropsets (%)', 20],
    ['repos_defaut', 'Repos par défaut (s)', 90],
    ['cible_seances_semaine', 'Objectif de séances par semaine', '']
  ];
  const inputs = {};
  const card1 = h('div', { class: 'card' }, h('h2', { text: 'Réglages' }));
  defs.forEach(function (d) {
    inputs[d[0]] = h('input', { type: 'text', inputmode: 'decimal', value: fmtN(setting(d[0], d[2] === '' ? null : d[2])), placeholder: d[2] === '' ? 'optionnel' : '' });
    card1.append(field(d[1], inputs[d[0]]));
  });
  const vib = h('input', { type: 'checkbox', checked: setting('vibration', 0) === 1 });
  card1.append(field('Vibration quand le repos conseillé est atteint (écran allumé)', vib, 'inline'));
  card1.append(h('button', { class: 'btn primary', text: 'Enregistrer', onclick: function () {
    const rows = [];
    defs.forEach(function (d) { const v = num(inputs[d[0]].value); if (v !== null) rows.push({ cle: d[0], valeur: v }); });
    rows.push({ cle: 'vibration', valeur: vib.checked ? 1 : 0 });
    S.data.config.reglages = rows; saveConfig('reglages'); toast('Réglages enregistrés');
  } }));
  wrap.append(card1);

  const curTheme = LS.get('theme', 'vert');
  const sw = h('div', { class: 'swatches' });
  THEMES.forEach(function (t) {
    sw.append(h('button', { class: 'swatch' + (curTheme === t[0] ? ' on' : ''), style: 'background:' + t[2], title: t[1], 'aria-label': t[1], onclick: function () { LS.set('theme', t[0]); applyTheme(t[0]); render(); } }));
  });
  const curBg = LS.get('bg', 'degrade');
  const bgs = h('div', { class: 'chips' });
  BGS.forEach(function (b) {
    bgs.append(h('button', { class: 'btn small ' + (curBg === b[0] ? 'primary' : 'ghost'), text: b[1], onclick: function () { LS.set('bg', b[0]); applyBg(b[0]); render(); } }));
  });
  const curMode = LS.get('mode', 'sombre');
  const modes = h('div', { class: 'chips' });
  MODES.forEach(function (m) {
    modes.append(h('button', { class: 'btn small ' + (curMode === m[0] ? 'primary' : 'ghost'), text: m[1], onclick: function () { LS.set('mode', m[0]); applyMode(); render(); } }));
  });
  wrap.append(h('div', { class: 'card' }, h('h2', { text: 'Apparence' }),
    h('p', { class: 'small muted', text: 'Mode d\'affichage (réglage propre à ce téléphone ; Auto suit le réglage clair / sombre du téléphone).' }), modes,
    h('p', { class: 'small muted', style: 'margin-top:12px', text: 'Couleur principale' }), sw,
    h('p', { class: 'small muted', style: 'margin-top:12px', text: 'Fond de l\'écran' }), bgs));
  const curMusic = LS.get('music', '');
  const mus = h('div', { class: 'chips' });
  [['', 'Aucune']].concat(MUSIC_APPS.map(function (m) { return [m[0], m[1]]; })).forEach(function (m) {
    mus.append(h('button', { class: 'btn small ' + (curMusic === m[0] ? 'primary' : 'ghost'), text: m[1], onclick: function () { LS.set('music', m[0]); render(); } }));
  });
  wrap.append(h('div', { class: 'card' }, h('h2', { text: 'Musique' }),
    h('p', { class: 'small muted', text: 'Choisis ton appli : un bouton apparaît sous le calendrier et dans la barre de séance pour l\'ouvrir (réglage propre à ce téléphone). Si l\'appli n\'est pas installée, la version web s\'ouvre.' }), mus));
  const curDepth = LS.get('histDepth', 'all');
  const dep = h('div', { class: 'chips' });
  HIST_DEPTHS.forEach(function (d) {
    dep.append(h('button', { class: 'btn small ' + (curDepth === d[0] ? 'primary' : 'ghost'), text: d[1], onclick: function () { LS.set('histDepth', d[0]); toast('Historique : ' + d[1]); refresh().then(function () { render(); }); } }));
  });
  wrap.append(h('div', { class: 'card' }, h('h2', { text: 'Historique chargé' }),
    h('p', { class: 'small muted', text: 'Jusqu\'où l\'appli remonte dans le calendrier et les pesées. « Tout » va aussi loin que tes données (recommandé). Réduire accélère l\'ouverture si tu as des années d\'historique. Les statistiques, elles, regardent toujours tout.' }), dep));
  const exBtn = h('button', { class: 'btn ghost', text: 'Exporter mes données (.zip de CSV)' });
  exBtn.addEventListener('click', function () { exportCsv(exBtn); });
  wrap.append(h('div', { class: 'card' }, h('h2', { text: 'Sauvegarde et export' }),
    h('p', { class: 'small muted', text: 'Télécharge toutes tes données (séances, séries, poids, autres sports, événements) en fichiers CSV dans un zip, à ouvrir avec Excel. Tes données restent aussi dans ton Google Sheet.' }), exBtn));
  wrap.append(h('div', { class: 'card' }, h('h2', { text: 'Dashboard PC' }),
    h('p', { class: 'small muted', text: 'Page complète pour ordinateur (tous les graphiques et tableaux). Ouvre ce lien dans Chrome sur ton PC ; la première fois, colle l\'adresse du moteur et la clé.' }),
    h('button', { class: 'btn ghost', text: 'Copier le lien du dashboard', onclick: async function () {
      const u = location.href.split('#')[0].split('?')[0].replace(/[^/]*$/, '') + 'dashboard.html';
      try { await navigator.clipboard.writeText(u); toast('Lien copié'); } catch (e) { prompt('Copie ce lien', u); }
    } })));
  wrap.append(h('div', { class: 'card' }, h('h2', { text: 'Partager' }),
    h('p', { class: 'small muted', text: 'Envoie le lien de l\'appli (jamais ton moteur, ta clé ni tes données). Un ami aura besoin de son propre Google Sheet : envoie-lui aussi le guide de mise en place.' }),
    h('button', { class: 'btn ghost', text: '↗ Partager l\'appli', onclick: shareApp })));
  const card2 = h('div', { class: 'card' }, h('h2', { text: 'Connexion' }),
    h('p', { class: 'small muted', text: S.cfg.url ? 'Moteur : …' + S.cfg.url.slice(-28) : 'Non connecté' }),
    h('div', { class: 'row' },
      h('button', { class: 'btn ghost', text: 'Synchroniser', onclick: async function () { toast('Synchronisation…'); await refresh(); toast(S.syncErr ? 'Échec : ' + S.syncErr.slice(0, 40) : 'À jour'); } }),
      h('button', { class: 'btn ghost', text: 'Modifier', onclick: function () { go('setup'); } })));
  if (!(S.data.config.modeles || []).length) card2.append(h('div', { class: 'row', style: 'margin-top:10px' }, h('button', { class: 'btn ghost', text: 'Charger l\'exemple Push / Pull / Legs', onclick: seedExample })));
  wrap.append(card2);
  wrap.append(h('div', { class: 'card' }, h('h2', { text: 'À propos' }),
    h('p', { class: 'small muted', text: 'Outil de suivi · version ' + VERSION + ' · ' + VERSION_DATE }),
    h('button', { class: 'btn ghost', text: '↻ Rechercher une mise à jour', onclick: updateApp })));
  return wrap;
}

/* Vide le cache de l'appli puis la recharge (les series en attente restent sur le telephone) */
async function updateApp() {
  toast('Recherche de mise à jour…');
  try {
    if (navigator.serviceWorker && navigator.serviceWorker.getRegistrations) {
      const rs = await navigator.serviceWorker.getRegistrations();
      await Promise.all(rs.map(function (r) { return r.unregister(); }));
    }
    if (window.caches && caches.keys) {
      const ks = await caches.keys();
      await Promise.all(ks.map(function (k) { return caches.delete(k); }));
    }
    await Promise.all(['./', './index.html', './app.js', './style.css', './sw.js', './manifest.webmanifest'].map(function (u) { return fetch(u, { cache: 'reload' }).catch(function () { return null; }); }));
  } catch (e) { /* on recharge quand meme */ }
  location.reload();
}

async function shareApp() {
  const url = location.href.split('#')[0].split('?')[0].replace(/index\.html$/, '');
  const text = 'Suivi muscu : appli gratuite à installer depuis Chrome (⋮ puis Installer l\'application).';
  if (navigator.share) { try { await navigator.share({ title: 'Suivi muscu', text: text, url: url }); } catch (e) { /* annule */ } return; }
  try { await navigator.clipboard.writeText(url); toast('Lien copié'); } catch (e) { prompt('Copie ce lien', url); }
}

/* --- Exemple de depart --- */
function seedExample() {
  const C = S.data.config;
  seedCatalog();
  const pid = uid();
  const hasActive = (C.programmes || []).some(function (x) { return String(x.actif).toLowerCase() === 'oui'; });
  C.programmes = (C.programmes || []).concat([{ id: pid, nom: 'Programme ' + ((C.programmes || []).length + 1), debut: todayStr(), actif: hasActive ? 'non' : 'oui' }]);
  const mk = function (nom, ordre, ids) { const id = uid(); return { m: { id: id, programme: pid, nom: nom, ordre: ordre, jour: '' }, p: ids.map(function (e, i) { return { modele: id, exercice: e[0], ordre: i + 1, series: e[1], rmin: e[2], rmax: e[3] }; }) }; };
  const push = mk('Push', 1, [['dc-barre', 4, 6, 8], ['dev-militaire', 3, 8, 10], ['dc-incline-halteres', 3, 8, 12], ['elevations-laterales', 3, 12, 15], ['extension-triceps-poulie', 3, 10, 12]]);
  const pull = mk('Pull', 2, [['rowing-barre', 4, 6, 8], ['tractions', 3, 6, 10], ['tirage-vertical', 3, 8, 12], ['face-pull', 3, 12, 15], ['curl-barre', 3, 8, 10], ['curl-marteau', 3, 10, 12]]);
  const legs = mk('Legs', 3, [['squat', 4, 6, 8], ['presse', 3, 8, 12], ['souleve-roumain', 3, 8, 10], ['leg-curl', 3, 10, 12], ['mollets-debout', 4, 10, 15], ['crunch', 3, 12, 15]]);
  C.modeles = (C.modeles || []).concat([push.m, pull.m, legs.m]);
  C.plan = (C.plan || []).concat(push.p, pull.p, legs.p);
  ['exercices', 'programmes', 'modeles', 'plan'].forEach(saveConfig);
  render(); toast('Exemple chargé');
}

/* ================================================================== */
/* Demarrage                                                           */
/* ================================================================== */
function init() {
  applyMode();
  applyBg(LS.get('bg', 'degrade'));
  render();
  window.addEventListener('online', function () { flush().then(refresh); });
  document.addEventListener('visibilitychange', function () { if (!document.hidden) { flush(); tick(); } });
  setInterval(tick, 500);
  if (S.cfg.url) { flush().then(refresh); }
  checkStale();
  if ('serviceWorker' in navigator && location.protocol.indexOf('http') === 0) navigator.serviceWorker.register('sw.js').catch(function () {});
}
window.__muscu = { seedCatalog: seedCatalog, openPast: openPast, applyTheme: applyTheme, applyMode: applyMode, musicIntent: musicIntent, deleteEntry: deleteEntry, deleteSession: deleteSession, editSession: editSession, histSince: histSince, openDay: openDay, openSport: openSport, openEvent: openEvent, openWeigh: openWeigh, MUSIC_APPS: MUSIC_APPS, buildExport: buildExport, zipStore: zipStore, crc32: crc32, calModel: calModel, renderCalendar: renderCalendar, startRest: startRest, updateApp: updateApp, applyBg: applyBg, shareApp: shareApp, exList: exList, S: S, render: render, flush: flush, refresh: refresh, startSession: startSession, validateSet: validateSet, startDrop: startDrop, startTest: startTest, finishSession: finishSession, openFinish: openFinish, openGo: openGo, seedExample: seedExample, tick: tick, checkStale: checkStale, getDraft: getDraft, activeModels: activeModels, suggestModel: suggestModel };
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
