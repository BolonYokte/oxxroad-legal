/* OxxRoad — i18n (6 idiomas con selector)
   - ES es el idioma por defecto (texto baked en el HTML, sin fetch).
   - Otros idiomas: /i18n/<lang>.json aplicado sobre [data-i18n].
   - Persistencia en localStorage, detección por navigator.language. */
(() => {
  const LANGS = ['es', 'en', 'fr', 'de', 'it', 'pt'];
  const DEFAULT = 'es';
  const KEY = 'oxx-lang';
  const cache = {};

  // Cadenas que el JS pinta en runtime (no viven en el HTML como [data-i18n]):
  // estado del botón crear, toasts, prompt de guardado, nombres por defecto.
  // 'create' se mantiene igual que map.create de los JSON (es horneado en HTML).
  const DYN = {
    es: { create: 'Crear track', creating: 'Trazando…', min2: 'Pon al menos 2 puntos', routingDown: 'Ruta directa (routing no disponible)', signinToSave: 'Entra con Google para guardar', saved: 'Track guardado', saveFail: 'No se pudo guardar', promptName: 'Nombre del track', defaultName: 'Mi ruta', routeFallback: 'Ruta', locateLabel: 'Mi ubicación', geoUnsupported: 'Geolocalización no disponible', geoDenied: 'Permiso de ubicación denegado', geoFail: 'No se pudo obtener tu ubicación' },
    en: { create: 'Create track', creating: 'Tracing…', min2: 'Add at least 2 points', routingDown: 'Direct line (routing unavailable)', signinToSave: 'Sign in with Google to save', saved: 'Track saved', saveFail: 'Couldn’t save', promptName: 'Track name', defaultName: 'My route', routeFallback: 'Route', locateLabel: 'My location', geoUnsupported: 'Geolocation unavailable', geoDenied: 'Location permission denied', geoFail: 'Couldn’t get your location' },
    fr: { create: 'Créer une trace', creating: 'Tracé en cours…', min2: 'Ajoute au moins 2 points', routingDown: 'Ligne directe (routage indisponible)', signinToSave: 'Connecte-toi avec Google pour enregistrer', saved: 'Trace enregistrée', saveFail: 'Échec de l’enregistrement', promptName: 'Nom de la trace', defaultName: 'Mon itinéraire', routeFallback: 'Trace', locateLabel: 'Ma position', geoUnsupported: 'Géolocalisation indisponible', geoDenied: 'Autorisation de localisation refusée', geoFail: 'Impossible d’obtenir ta position' },
    de: { create: 'Track erstellen', creating: 'Wird gezeichnet…', min2: 'Mindestens 2 Punkte setzen', routingDown: 'Direkte Linie (Routing nicht verfügbar)', signinToSave: 'Mit Google anmelden zum Speichern', saved: 'Track gespeichert', saveFail: 'Speichern fehlgeschlagen', promptName: 'Track-Name', defaultName: 'Meine Route', routeFallback: 'Route', locateLabel: 'Mein Standort', geoUnsupported: 'Standort nicht verfügbar', geoDenied: 'Standortzugriff verweigert', geoFail: 'Standort konnte nicht ermittelt werden' },
    it: { create: 'Crea traccia', creating: 'Tracciamento…', min2: 'Aggiungi almeno 2 punti', routingDown: 'Linea diretta (routing non disponibile)', signinToSave: 'Accedi con Google per salvare', saved: 'Traccia salvata', saveFail: 'Impossibile salvare', promptName: 'Nome della traccia', defaultName: 'Il mio percorso', routeFallback: 'Percorso', locateLabel: 'La mia posizione', geoUnsupported: 'Geolocalizzazione non disponibile', geoDenied: 'Permesso di posizione negato', geoFail: 'Impossibile ottenere la posizione' },
    pt: { create: 'Criar trilho', creating: 'A traçar…', min2: 'Adiciona pelo menos 2 pontos', routingDown: 'Linha direta (routing indisponível)', signinToSave: 'Inicia sessão com Google para guardar', saved: 'Trilho guardado', saveFail: 'Não foi possível guardar', promptName: 'Nome do trilho', defaultName: 'A minha rota', routeFallback: 'Trilho', locateLabel: 'A minha localização', geoUnsupported: 'Geolocalização indisponível', geoDenied: 'Permissão de localização negada', geoFail: 'Não foi possível obter a tua localização' },
  };
  let activeLang = DEFAULT;
  const changeCbs = [];

  const lang = document.documentElement;
  const btn = document.getElementById('langBtn');
  const menu = document.getElementById('langMenu');
  const wrap = document.getElementById('lang');
  const current = document.getElementById('langCurrent');

  const get = (obj, path) => path.split('.').reduce((o, k) => (o == null ? o : o[k]), obj);

  async function load(code) {
    if (code === DEFAULT) return null;          // ES = texto del HTML
    if (cache[code]) return cache[code];
    try {
      const res = await fetch(`i18n/${code}.json`, { cache: 'force-cache' });
      if (!res.ok) throw new Error(res.status);
      cache[code] = await res.json();
      return cache[code];
    } catch (_) {
      return null;
    }
  }

  function applyDict(dict) {
    if (!dict) return; // ES: dejar el texto del HTML
    document.querySelectorAll('[data-i18n]').forEach((el) => {
      const val = get(dict, el.getAttribute('data-i18n'));
      if (typeof val === 'string') el.textContent = val;
    });
  }

  async function setLang(code, persist = true) {
    if (!LANGS.includes(code)) code = DEFAULT;
    activeLang = code; // síncrono: t() devuelve el idioma correcto antes del fetch
    const dict = await load(code);
    applyDict(dict);
    lang.setAttribute('lang', code);
    if (current) current.textContent = code.toUpperCase();
    document.querySelectorAll('#langMenu [data-lang]').forEach((b) =>
      b.setAttribute('aria-current', String(b.dataset.lang === code))
    );
    if (persist) localStorage.setItem(KEY, code);
    changeCbs.forEach((cb) => { try { cb(code); } catch (_) {} });
  }

  // API para que el JS dinámico (mapa.js) traduzca cadenas de runtime.
  const t = (key) => (DYN[activeLang] && DYN[activeLang][key]) || (DYN[DEFAULT] && DYN[DEFAULT][key]) || key;
  window.oxxI18n = { t, lang: () => activeLang, onChange: (cb) => { changeCbs.push(cb); } };

  /* —— Dropdown —— */
  const close = () => { wrap.classList.remove('is-open'); btn.setAttribute('aria-expanded', 'false'); };
  btn?.addEventListener('click', (e) => {
    e.stopPropagation();
    const open = wrap.classList.toggle('is-open');
    btn.setAttribute('aria-expanded', String(open));
  });
  menu?.addEventListener('click', (e) => {
    const b = e.target.closest('[data-lang]');
    if (!b) return;
    setLang(b.dataset.lang);
    close();
  });
  document.addEventListener('click', (e) => { if (!wrap.contains(e.target)) close(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });

  /* —— Init —— */
  const saved = localStorage.getItem(KEY);
  const detected = (navigator.language || 'es').slice(0, 2).toLowerCase();
  const initial = saved || (LANGS.includes(detected) ? detected : DEFAULT);
  setLang(initial, false);
})();
