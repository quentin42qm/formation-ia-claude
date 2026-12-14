/* Appels à l'API Claude (Messages) directement depuis le navigateur, avec la clé de l'utilisateur. */
'use strict';

window.ClaudeAPI = (function () {
  const URL = 'https://api.anthropic.com/v1/messages';
  const VERSION = '2026-10-21';
  const FALLBACK_BETA = 'server-side-fallback-2026-07-01';
  // Prix en $ par million de tokens (entrée, sortie) — décembre 2026.
  const PRICES = {
    'claude-opus-5-5': [4, 20],
    'claude-sonnet-5-5': [2, 10],
    'claude-haiku-5-5': [0.10, 0.50]
  };
  const LABELS = {
    'claude-opus-5-5': 'Opus 5.5 (le plus fin, ≈ 0,02 $ / correction)',
    'claude-sonnet-5-5': 'Sonnet 5.5 (équilibré, ≈ 0,01 $)',
    'claude-haiku-5-5': 'Haiku 5.5 (rapide, ≈ 0,0005 $)'
  };
  // Le repli automatique côté serveur n'existe que sur Opus 5.5 et Sonnet 5.5.
  const HAS_FALLBACK = { 'claude-opus-5-5': true, 'claude-sonnet-5-5': true };

  class ApiError extends Error {
    constructor(msg, kind) { super(msg); this.kind = kind; }
  }

  function headers(key, withFallback) {
    const h = {
      'content-type': 'application/json',
      'x-api-key': key,
      'anthropic-version': VERSION,
      'anthropic-dangerous-direct-browser-access': 'true'
    };
    if (withFallback) h['anthropic-beta'] = FALLBACK_BETA;
    return h;
  }

  function friendly(status, body) {
    const t = (body && body.error && body.error.type) || '';
    const m = (body && body.error && body.error.message) || '';
    if (status === 401) return new ApiError('Clé API refusée. Vérifie-la dans Réglages (elle commence par « sk-ant- »).', 'auth');
    if (status === 403) return new ApiError('Accès refusé pour cette clé (droits ou organisation). Vérifie ta Console Claude.', 'auth');
    if (status === 404) return new ApiError('Modèle introuvable pour ta clé. Choisis un autre modèle dans Réglages.', 'model');
    if (status === 413) return new ApiError('Texte trop long. Raccourcis ton texte.', 'size');
    if (status === 429) return new ApiError('Trop de demandes ou limite de dépense atteinte. Attends une minute, ou vérifie ta limite dans la Console.', 'rate');
    if (status === 529 || status === 503) return new ApiError('Claude est surchargé en ce moment. Réessaie dans quelques instants.', 'overloaded');
    if (status >= 500) return new ApiError('Erreur côté serveur Claude (' + status + '). Réessaie plus tard.', 'server');
    if (status === 400 && /credit|balance|billing/i.test(m)) return new ApiError('Crédit insuffisant sur ton compte API. Recharge-le sur la Console Claude.', 'billing');
    return new ApiError('Requête refusée (' + status + (t ? ', ' + t : '') + ').' + (m ? ' ' + m.slice(0, 200) : ''), 'request');
  }

  async function post(key, payload, withFallback, signal) {
    let res;
    try {
      res = await fetch(URL, { method: 'POST', headers: headers(key, withFallback), body: JSON.stringify(payload), signal, referrerPolicy: 'no-referrer', credentials: 'omit', cache: 'no-store' });
    } catch (e) {
      if (e && e.name === 'AbortError') throw new ApiError(signal && signal.reason === 'timeout' ? 'Pas de réponse au bout de 90 s. Réessaie.' : 'Demande annulée.', 'abort');
      throw new ApiError(navigator.onLine === false ? 'Tu es hors ligne : la correction par Claude a besoin d\'internet.' : 'Impossible de joindre l\'API Claude (réseau, pare-feu ou proxy d\'entreprise).', 'network');
    }
    let body = null;
    try { body = await res.json(); } catch (e) { body = null; }
    return { res, body };
  }

  /**
   * Envoie un message et renvoie { text, usage, cost, model }.
   */
  async function ask({ key, model, system, user, maxTokens = 4000, effort = 'low', signal }) {
    if (!key) throw new ApiError('Aucune clé API. Ajoute-la dans Réglages.', 'nokey');
    if (navigator.onLine === false) throw new ApiError('Tu es hors ligne : la correction par Claude a besoin d\'internet.', 'network');
    if (!PRICES[model]) model = 'claude-opus-5-5';

    const payload = {
      model,
      max_tokens: maxTokens,
      system,
      messages: [{ role: 'user', content: user }],
      output_config: { effort }
    };
    let withFallback = !!HAS_FALLBACK[model];
    if (withFallback) payload.fallbacks = 'default';

    let { res, body } = await post(key, payload, withFallback, signal);
    // Si le paramètre de repli n'est pas accepté, on réessaie sans.
    if (res.status === 400 && withFallback && body && body.error && /fallback|beta/i.test(body.error.message || '')) {
      delete payload.fallbacks;
      withFallback = false;
      ({ res, body } = await post(key, payload, false, signal));
    }
    if (!res.ok) throw friendly(res.status, body);
    if (!body || !Array.isArray(body.content)) throw new ApiError('Réponse inattendue de l\'API.', 'format');

    if (body.stop_reason === 'refusal') {
      throw new ApiError('Claude a décliné cette demande (filtre de sécurité). Reformule ta demande.', 'refusal');
    }
    const text = body.content.filter((b) => b && b.type === 'text' && typeof b.text === 'string').map((b) => b.text).join('\n').trim();
    const usage = body.usage || {};
    const usedModel = typeof body.model === 'string' ? body.model : model;
    const p = PRICES[usedModel] || PRICES[model];
    const inTok = (usage.input_tokens || 0) + (usage.cache_creation_input_tokens || 0) + (usage.cache_read_input_tokens || 0);
    const cost = (inTok * p[0] + (usage.output_tokens || 0) * p[1]) / 1e6;
    let note = '';
    if (body.stop_reason === 'max_tokens') note = '\n\n(Réponse coupée : limite de longueur atteinte.)';
    return { text: (text || '(réponse vide)') + note, usage, cost, model: usedModel };
  }

  /** Vérifie la clé sans consommer de tokens (liste des modèles). */
  async function checkKey(key, signal) {
    if (!key) throw new ApiError('Aucune clé saisie.', 'nokey');
    let res;
    try {
      res = await fetch('https://api.anthropic.com/v1/models?limit=20', { headers: headers(key, false), signal, referrerPolicy: 'no-referrer', credentials: 'omit', cache: 'no-store' });
    } catch (e) {
      throw new ApiError(navigator.onLine === false ? 'Tu es hors ligne.' : 'Impossible de joindre l\'API Claude.', 'network');
    }
    let body = null;
    try { body = await res.json(); } catch (e) { body = null; }
    if (!res.ok) throw friendly(res.status, body);
    const ids = body && Array.isArray(body.data) ? body.data.map((m) => m && m.id).filter((x) => typeof x === 'string') : [];
    return ids;
  }

  return { ask, checkKey, PRICES, LABELS, ApiError };
})();
