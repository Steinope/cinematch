// Ohana : envoie les notifications (lettres, cœurs, poubelles, météo…). Lancé toutes les 5 min par GitHub Actions.
import admin from 'firebase-admin';
import { readFileSync } from 'node:fs';

const SA = process.env.FIREBASE_SA;
if (!SA) { console.log('Secret FIREBASE_SA absent : rien à faire.'); process.exit(0); }
admin.initializeApp({ credential: admin.credential.cert(JSON.parse(SA)) });
const db = admin.firestore(), fcm = admin.messaging();

const NAMES = { valentin: 'Valentin', elisa: 'Elisa' }, WHO = Object.keys(NAMES);
const de = n => (/^[AEIOUÉ]/.test(n) ? "d'" + n : 'de ' + n);
const OTH = w => (w === 'valentin' ? 'elisa' : 'valentin');
const BASE = 'https://steinope.github.io/cinematch/ohana.html';
const POUB = JSON.parse(readFileSync(new URL('../poubelles.json', import.meta.url)));
const FN = { P: 'PMC', C: 'Papiers-cartons', O: 'Organiques', R: 'Ordures' };
const MOIS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];

// Heure de Bruxelles
const bx = (d = new Date()) => {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Brussels', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', weekday: 'short', hourCycle: 'h23' }).formatToParts(d).map(x => [x.type, x.value]));
  return { day: `${p.year}-${p.month}-${p.day}`, h: +p.hour, m: +p.minute, wd: p.weekday };
};
const addDays = (iso, n) => { const d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const fdate = iso => { const [, m, d] = iso.split('-'); return `${+d} ${MOIS[+m - 1]}`; };
const euro = c => (c / 100).toLocaleString('fr-BE', { style: 'currency', currency: 'EUR' });

function wmo(c) {
  if (c === 0) return 'Grand soleil'; if (c <= 2) return 'Éclaircies'; if (c === 3) return 'Ciel couvert'; if (c === 45 || c === 48) return 'Brouillard';
  if (c >= 51 && c <= 57) return 'Bruine'; if (c >= 61 && c <= 67) return 'Pluie'; if ((c >= 71 && c <= 77) || c === 85 || c === 86) return 'Neige';
  if (c >= 80 && c <= 82) return 'Averses'; if (c >= 95) return 'Orage'; return 'Météo';
}
async function meteo() {
  try {
    const r = await fetch('https://api.open-meteo.com/v1/forecast?latitude=50.4674&longitude=4.8720&daily=weather_code,temperature_2m_max,temperature_2m_min,apparent_temperature_max,precipitation_probability_max&timezone=Europe%2FBrussels&forecast_days=1');
    const D = (await r.json()).daily; const c = D.weather_code[0], t = Math.round(D.apparent_temperature_max[0]), p = D.precipitation_probability_max[0] || 0;
    const rain = p >= 50 || (c >= 51 && c <= 67) || (c >= 80 && c <= 82) || c >= 95, snow = (c >= 71 && c <= 77) || c === 85 || c === 86;
    const tip = snow ? 'Bonnet et bottes ❄️' : rain ? (t <= 8 ? 'Gros pull et parapluie ☂️' : 'Prends ton parapluie ☂️') : t <= 3 ? 'Gants et écharpe 🧣' : t <= 9 ? 'Gros pull et manteau 🧥' : t <= 14 ? 'Une veste et un pull 🍂' : t <= 19 ? 'T-shirt et petite veste 👕' : t <= 24 ? 'T-shirt, il fait doux 🌺' : 'Short et lunettes de soleil 😎';
    return `${wmo(c)}, ${Math.round(D.temperature_2m_min[0])}° → ${Math.round(D.temperature_2m_max[0])}°${p >= 30 ? `, pluie ${p}%` : ''}. ${tip}`;
  } catch (e) { return null; }
}

const runStart = Date.now(), T = bx();
const couples = await db.collection('couples').listDocuments();
for (const cRef of couples) {
  const P = cRef.path, stRef = db.doc(P + '/maison/notifstate');
  const st = (await stRef.get()).data() || {};
  if (!st.last) { await stRef.set({ last: runStart, sent: {} }); console.log(P, ': premier passage, on commence maintenant'); continue; }
  const since = st.last - 10 * 60e3, sent = st.sent || {};
  const tok = {}; (await db.collection(P + '/votes').get()).docs.forEach(d => { const x = d.data(); if (NAMES[d.id] && x && x.pt) tok[d.id] = x.pt; });
  if (!Object.keys(tok).length) { await stRef.set({ last: runStart }, { merge: true }); continue; }
  const prefs = (await db.doc(P + '/maison/notifs').get()).data() || {};
  const out = [];
  const push = (key, w, kind, title, body, hash) => {
    if (sent[key]) return; sent[key] = runStart;
    if (!tok[w] || (prefs[w] && prefs[w][kind] === false)) return;
    out.push({ w, title, body, url: BASE + '#' + hash, tag: kind });
  };
  const recent = async c => (await db.collection(P + '/' + c).where('at', '>', since).get()).docs.map(d => ({ id: d.id, ...d.data() }));
  const mdoc = async n => (await db.doc(P + '/maison/' + n).get()).data() || {};

  for (const x of await recent('letters')) if (NAMES[x.to] && !x.read) push('l-' + x.id, x.to, 'lettres', `💌 Une lettre ${de(NAMES[x.from] || 'ton amour')}`, 'Elle t\'attend dans ta boîte aux lettres sur l\'île 🌺', 'lettres');
  for (const x of await recent('pings')) if (NAMES[x.to] && !x.seen) push('p-' + x.id, x.to, 'pings', `💗 ${NAMES[x.from] || "L'autre"} pense à toi`, 'Un petit cœur vient d\'arriver sur Ohana', 'nous');
  for (const x of await recent('agenda')) if (NAMES[x.by]) push('a-' + x.id, OTH(x.by), 'agenda', `📅 ${NAMES[x.by]} a ajouté un événement`, `${x.t} · ${fdate(x.d)}${x.h ? ' à ' + x.h : ''}`, 'agenda');
  for (const x of await recent('depenses')) if (NAMES[x.by]) push('d-' + x.id, OTH(x.by), 'depenses', x.kind === 'remb' ? '🤝 Remboursement enregistré' : `💸 ${NAMES[x.by]} a ajouté une dépense`, x.kind === 'remb' ? `${euro(x.amt)} · vous êtes quittes` : `${x.t} : ${euro(x.amt)}`, 'tricount');

  // Question du jour : prévenir quand l'autre a répondu
  const q = (await mdoc('questions'))[T.day] || {};
  for (const w of WHO) if (q[w]) push(`q-${T.day}-${w}`, OTH(w), 'question', `💬 ${NAMES[w]} a répondu à la question du jour`, q[OTH(w)] ? 'Vos deux réponses sont révélées 👀' : 'Réponds pour découvrir sa réponse !', 'nous');

  // Poubelles : la veille à 19h, puis rappel à 21h30 si personne ne les a sorties
  const tmr = addDays(T.day, 1), codes = POUB[tmr];
  if (codes) {
    const sorti = ((await mdoc('poubelles')).sorti || {})[tmr], what = [...codes].map(k => FN[k]).join(', ');
    if (!sorti && T.h >= 19) for (const w of WHO) push(`pb-${tmr}-${w}`, w, 'poub', '🗑️ Ce soir, on sort les poubelles', `Demain : ${what}`, 'poubelles');
    if (!sorti && (T.h > 21 || (T.h === 21 && T.m >= 30))) for (const w of WHO) push(`pb2-${tmr}-${w}`, w, 'poub', '🗑️ Les poubelles sont toujours dedans !', `${what} · touche « On les a sorties » une fois fait`, 'poubelles');
  }

  // Le matin : météo de Spritz (7h30) et agenda du jour (8h)
  if (T.h > 7 || (T.h === 7 && T.m >= 30)) {
    if (WHO.some(w => !sent[`wx-${T.day}-${w}`])) { const m = await meteo(); if (m) for (const w of WHO) push(`wx-${T.day}-${w}`, w, 'meteo', '🐱 Spritz annonce la météo', m, 'meteo'); }
  }
  if (T.h >= 8) {
    const ag = (await db.collection(P + '/agenda').where('d', '==', T.day).get()).docs.map(d => d.data());
    for (const w of WHO) { const mine = ag.filter(e => e.who === w || e.who === 'both'); if (mine.length) push(`ag-${T.day}-${w}`, w, 'agenda', '📅 Aujourd\'hui', mine.map(e => (e.h ? e.h + ' ' : '') + e.t).join(' · '), 'agenda'); }
  }

  // Dates importantes : J-7 et le jour J, à 9h
  if (T.h >= 9) {
    const items = (await mdoc('dates')).items || {};
    for (const [id, x] of Object.entries(items)) {
      if (!x || !x.md) continue;
      for (const [k, lbl] of [[0, "C'est aujourd'hui ! 🎉"], [7, 'Dans 7 jours']]) if (addDays(T.day, k).slice(5) === x.md) for (const w of WHO) push(`dt-${id}-${T.day}-${k}-${w}`, w, 'dates', `${x.e || '🎂'} ${x.t}`, lbl, 'souvenirs');
    }
  }

  // Bilan de la semaine : dimanche à 19h
  if (T.wd === 'Sun' && T.h >= 19) {
    const mon = addDays(T.day, -6), start = new Date(mon + 'T00:00:00+01:00').getTime(), n = { valentin: 0, elisa: 0 }, byT = {};
    (await db.collection(P + '/taches').get()).docs.forEach(d => { const x = d.data(); (x.log || []).forEach(l => { if (l.at >= start && n[l.by] !== undefined) { n[l.by]++; byT[x.t] = (byT[x.t] || 0) + 1; } }); });
    const top = Object.entries(byT).sort((a, b) => b[1] - a[1])[0];
    const head = n.valentin + n.elisa === 0 ? 'Semaine tranquille à la maison 🌴' : n.valentin === n.elisa ? 'Égalité parfaite 🤝' : `${n.valentin > n.elisa ? NAMES.valentin : NAMES.elisa} remporte la semaine 🏆`;
    for (const w of WHO) push(`bl-${T.day}-${w}`, w, 'bilan', '🏆 Bilan de la semaine', `${head} · Valentin ${n.valentin} ✓, Elisa ${n.elisa} ✓${top ? ` · Tâche star : ${top[0]}` : ''}`, 'maison');
  }

  // Envoi
  for (const o of out) {
    try {
      await fcm.send({ token: tok[o.w], data: { title: o.title, body: o.body, url: o.url, tag: o.tag, icon: 'ohana-icon-192.png' }, webpush: { headers: { Urgency: 'high', TTL: '86400' } } });
      console.log('✓', o.w, o.title);
    } catch (e) { console.log('✗', o.w, o.title, e.code || e.message); }
  }
  // Ménage : on oublie ce qui a plus de 4 jours
  for (const k of Object.keys(sent)) if (runStart - sent[k] > 4 * 864e5) delete sent[k];
  await stRef.set({ last: runStart, sent });
}
console.log('Terminé', T);
