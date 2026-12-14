/* Stockage local de la progression. Tolérant aux données corrompues ou bricolées. */
'use strict';

window.Store = (function () {
  const KEY = 'fia.state.v1';
  const KEY_API = 'fia.apikey';
  const MODELS = ['claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5'];
  const THEMES = ['auto', 'light', 'dark'];
  const MAX_TEXT = 20000;

  function defaults() {
    return {
      v: 1,
      xp: 0,
      lessons: {},      // id -> { done, step, doneAt }
      quiz: {},         // key -> { tries, correct }
      review: {},       // key -> { box, due }
      ateliers: {},     // key -> { text, score, ai }
      missions: {},     // key -> true
      badges: {},       // id -> date ISO
      streak: { last: '', count: 0, best: 0 },
      stats: { apiCalls: 0, apiCost: 0, laboRuns: 0, reviewsOk: 0 },
      settings: { theme: 'auto', model: 'claude-opus-5-5', rememberKey: true, name: '' },
      labo: { draft: '' }
    };
  }

  const isObj = (o) => o !== null && typeof o === 'object' && !Array.isArray(o);
  const SAFE_ID = /^[a-z0-9][a-z0-9:_-]{0,63}$/i;
  const num = (n, min, max, d) => (typeof n === 'number' && Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : d);
  const str = (s, max) => (typeof s === 'string' ? s.slice(0, max) : '');

  // Copie seulement des clés sûres (pas de __proto__, constructor…) et des valeurs du bon type.
  function cleanMap(src, cleanVal) {
    const out = Object.create(null);
    if (!isObj(src)) return out;
    let n = 0;
    for (const k of Object.keys(src)) {
      if (!SAFE_ID.test(k) || k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
      const v = cleanVal(src[k]);
      if (v !== undefined) out[k] = v;
      if (++n > 2000) break;
    }
    return out;
  }

  function sanitize(raw) {
    const d = defaults();
    if (!isObj(raw)) return d;
    d.xp = Math.round(num(raw.xp, 0, 1e6, 0));
    d.lessons = cleanMap(raw.lessons, (v) => isObj(v) ? { done: v.done === true, step: Math.round(num(v.step, 0, 200, 0)), doneAt: str(v.doneAt, 40) } : undefined);
    d.quiz = cleanMap(raw.quiz, (v) => isObj(v) ? { tries: Math.round(num(v.tries, 0, 1e4, 0)), correct: v.correct === true } : undefined);
    d.review = cleanMap(raw.review, (v) => isObj(v) ? { box: Math.round(num(v.box, 0, 4, 0)), due: num(v.due, 0, 1e15, 0) } : undefined);
    d.ateliers = cleanMap(raw.ateliers, (v) => isObj(v) ? { text: str(v.text, MAX_TEXT), score: Math.round(num(v.score, 0, 100, 0)), ai: str(v.ai, MAX_TEXT) } : undefined);
    d.missions = cleanMap(raw.missions, (v) => (v === true ? true : undefined));
    d.badges = cleanMap(raw.badges, (v) => (typeof v === 'string' ? v.slice(0, 40) : undefined));
    if (isObj(raw.streak)) {
      d.streak.last = /^\d{4}-\d{2}-\d{2}$/.test(raw.streak.last) ? raw.streak.last : '';
      d.streak.count = Math.round(num(raw.streak.count, 0, 1e5, 0));
      d.streak.best = Math.round(num(raw.streak.best, 0, 1e5, 0));
    }
    if (isObj(raw.stats)) {
      d.stats.apiCalls = Math.round(num(raw.stats.apiCalls, 0, 1e7, 0));
      d.stats.apiCost = num(raw.stats.apiCost, 0, 1e6, 0);
      d.stats.laboRuns = Math.round(num(raw.stats.laboRuns, 0, 1e7, 0));
      d.stats.reviewsOk = Math.round(num(raw.stats.reviewsOk, 0, 1e7, 0));
    }
    if (isObj(raw.settings)) {
      if (THEMES.includes(raw.settings.theme)) d.settings.theme = raw.settings.theme;
      if (MODELS.includes(raw.settings.model)) d.settings.model = raw.settings.model;
      d.settings.rememberKey = raw.settings.rememberKey !== false;
      d.settings.name = str(raw.settings.name, 40);
    }
    if (isObj(raw.labo)) d.labo.draft = str(raw.labo.draft, MAX_TEXT);
    return d;
  }

  function safeGet(storage, k) { try { return storage.getItem(k); } catch (e) { return null; } }
  function safeSet(storage, k, v) { try { storage.setItem(k, v); return true; } catch (e) { return false; } }
  function safeDel(storage, k) { try { storage.removeItem(k); } catch (e) { /* ignore */ } }

  let state;
  let storageOk = true;
  (function load() {
    const raw = safeGet(localStorage, KEY);
    let parsed = null;
    if (raw) { try { parsed = JSON.parse(raw); } catch (e) { parsed = null; } }
    state = sanitize(parsed);
  })();

  function save() {
    storageOk = safeSet(localStorage, KEY, JSON.stringify(state));
    return storageOk;
  }

  /* ---- Clé API : jamais dans l'état exporté ---- */
  function getKey() {
    return safeGet(sessionStorage, KEY_API) || safeGet(localStorage, KEY_API) || '';
  }
  function setKey(k, remember) {
    safeDel(localStorage, KEY_API); safeDel(sessionStorage, KEY_API);
    if (!k) return;
    safeSet(remember ? localStorage : sessionStorage, KEY_API, k);
  }

  function exportJSON() {
    return JSON.stringify({ app: 'formation-ia-claude', exportedAt: new Date().toISOString(), state }, null, 2);
  }

  function importJSON(text) {
    if (typeof text !== 'string' || text.length > 2_000_000) throw new Error('Fichier trop gros ou illisible.');
    let obj;
    try { obj = JSON.parse(text); } catch (e) { throw new Error('Ce fichier n\'est pas un JSON valide.'); }
    if (!isObj(obj) || obj.app !== 'formation-ia-claude' || !isObj(obj.state)) throw new Error('Ce fichier ne vient pas de cette application.');
    state = sanitize(obj.state);
    save();
    return state;
  }

  function reset() {
    const keepSettings = state.settings;
    state = defaults();
    state.settings = keepSettings;
    save();
  }

  return {
    get state() { return state; },
    save, getKey, setKey, exportJSON, importJSON, reset, sanitize,
    get storageOk() { return storageOk; },
    MODELS
  };
})();
