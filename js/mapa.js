import { createMap } from './maplib.js';
import { totalDistanceMeters, buildGpx, reduceGeometry } from './track-core.mjs';
import { routeOffroadCreate, lineFromRouteGeoJson } from './routing.js';
import { initAuth, getToken, getUserId, signOut } from './auth.js';
import { publishRoute, userRoutes } from './api.js';

// OpenLayers se carga por CDN (global `ol`); esperamos a que exista.
function whenOl(cb) {
  if (window.ol) return cb();
  const t = setInterval(() => { if (window.ol) { clearInterval(t); cb(); } }, 50);
}

function showToast(msg) {
  let t = document.querySelector('.map-toast');
  if (!t) { t = document.createElement('div'); t.className = 'map-toast'; document.body.appendChild(t); }
  t.textContent = msg; t.classList.add('show');
  clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('show'), 2600);
}

whenOl(() => {
  const map = createMap(document.getElementById('map'));

  // --- Selector de capa ---
  const bOutdoor = document.getElementById('layerOutdoor');
  const bSat = document.getElementById('layerSat');
  function selectLayer(which) {
    map.setBaseLayer(which);
    bOutdoor.setAttribute('aria-pressed', String(which === 'outdoor'));
    bSat.setAttribute('aria-pressed', String(which === 'satellite'));
  }
  bOutdoor.addEventListener('click', () => selectLayer('outdoor'));
  bSat.addEventListener('click', () => selectLayer('satellite'));

  // --- Botón "Mi ubicación" (geolocalización del navegador) ---
  const btnLocate = document.getElementById('btnLocate');
  const applyLocateLabel = () => { if (btnLocate) { const l = (window.oxxI18n ? window.oxxI18n.t('locateLabel') : 'Mi ubicación'); btnLocate.setAttribute('aria-label', l); btnLocate.title = l; } };
  applyLocateLabel();
  btnLocate?.addEventListener('click', () => {
    if (!('geolocation' in navigator)) { showToast(window.oxxI18n ? window.oxxI18n.t('geoUnsupported') : 'Geolocalización no disponible'); return; }
    btnLocate.classList.add('is-loading');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        btnLocate.classList.remove('is-loading');
        const ll = [pos.coords.longitude, pos.coords.latitude];
        map.setUserLocation(ll);
        map.centerOn(ll, 14);
      },
      (err) => {
        btnLocate.classList.remove('is-loading');
        const key = err && err.code === 1 ? 'geoDenied' : 'geoFail';
        showToast(window.oxxI18n ? window.oxxI18n.t(key) : 'No se pudo obtener tu ubicación');
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 30000 }
    );
  });

  // --- Modo crear track ---
  const btnCreate = document.getElementById('btnCreate');
  const btnUndo = document.getElementById('btnUndo');
  const btnClear = document.getElementById('btnClear');
  const btnGpx = document.getElementById('btnGpx');
  const btnSave = document.getElementById('btnSave');
  const freeDrawLabel = document.querySelector('.map-freedraw');
  const freeDraw = document.getElementById('freeDraw');
  const readout = document.getElementById('readout');
  const distKm = document.getElementById('distKm');
  const ascM = document.getElementById('ascM');
  let creating = false;
  let lastAudit = null;
  let routedLine = [];

  // i18n para cadenas de runtime (botón, toasts, prompt). Fallback a la clave.
  const t = (k) => (window.oxxI18n ? window.oxxI18n.t(k) : k);
  const curLang = () => (window.oxxI18n ? window.oxxI18n.lang() : (document.documentElement.lang || 'es'));
  // Decimales según el idioma: es→"4,8", en→"4.8".
  const fmtKm = (m) => Number(m / 1000).toLocaleString(curLang(), { minimumFractionDigits: 1, maximumFractionDigits: 1 });

  const setDist = (m) => { distKm.textContent = fmtKm(m); };
  const currentLine = () => (routedLine.length >= 2 ? routedLine : map.getDrawCoords());

  async function onDrawChange(coords) {
    setDist(totalDistanceMeters(coords));
    if (coords.length < 2) { routedLine = coords.slice(); lastAudit = null; ascM.textContent = '0'; updateSaveEnabled(); return; }
    if (freeDraw.checked) { map.setRouteLine(coords); routedLine = coords.slice(); lastAudit = null; ascM.textContent = '0'; updateSaveEnabled(); return; }
    try {
      // OFFROAD SIEMPRE — mismo motor que la app (routeMaxOffroad: ensemble
      // BRouter trekking/mtb, elige el de mayor % offroad, filtro seguridad moto).
      // Nunca prioriza carretera/asfalto. Fallback interno a /route-offroad mtb.
      const { route, audit } = await routeOffroadCreate(coords, 'moto');
      const line = lineFromRouteGeoJson(route);
      if (line.length) { map.setRouteLine(line); routedLine = line; }
      lastAudit = audit || null;
      if (audit && audit.metersTotal != null) setDist(audit.metersTotal);
      ascM.textContent = String(Math.round((audit && audit.ascentM) || 0));
    } catch (e) {
      console.warn('[mapa] routing falló, trazo libre', e);
      map.setRouteLine(coords); routedLine = coords.slice(); lastAudit = null;
      showToast(t('routingDown'));
    }
    updateSaveEnabled();
  }

  const renderCreateBtn = () => { btnCreate.textContent = creating ? t('creating') : t('create'); };

  btnCreate.addEventListener('click', () => {
    creating = !creating;
    if (creating) map.enableDrawing(onDrawChange); else map.disableDrawing();
    renderCreateBtn();
    [btnUndo, btnClear, btnGpx, btnSave, readout, freeDrawLabel].forEach((el) => { if (el) el.hidden = !creating; });
    updateSaveEnabled();
  });
  // Mantener el botón y el tooltip de guardar en el idioma activo al cambiarlo.
  if (window.oxxI18n) window.oxxI18n.onChange(() => { renderCreateBtn(); updateSaveEnabled(); applyLocateLabel(); });
  btnUndo.addEventListener('click', () => map.undoPoint());
  btnClear.addEventListener('click', () => map.clearDraw());

  btnGpx.addEventListener('click', () => {
    const line = currentLine();
    if (line.length < 2) { showToast(t('min2')); return; }
    const gpx = buildGpx(line, 'OxxRoad track');
    const blob = new Blob([gpx], { type: 'application/gpx+xml' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'oxxroad-track.gpx';
    a.click();
    URL.revokeObjectURL(a.href);
  });

  // --- Login (Google GIS) ---
  const btnSignOut = document.getElementById('btnSignOut');
  let signedIn = false;
  function onAuth(state) {
    signedIn = state;
    btnSignOut.hidden = !state;
    document.getElementById('gsiBtn').hidden = state;
    updateSaveEnabled();
    loadMyTracks();
  }
  btnSignOut.addEventListener('click', () => signOut());

  // --- Guardar en la cuenta ---
  function updateSaveEnabled() {
    if (btnSave.hidden && !creating) return;
    const hasTrack = currentLine().length >= 2;
    btnSave.disabled = !(signedIn && hasTrack);
    btnSave.title = signedIn ? '' : t('signinToSave');
  }
  btnSave.addEventListener('click', async () => {
    if (!signedIn) { showToast(t('signinToSave')); return; }
    const line = currentLine();
    if (line.length < 2) return;
    const name = (prompt(t('promptName'), t('defaultName')) || t('defaultName')).slice(0, 120);
    btnSave.disabled = true;
    try {
      await publishRoute(getToken(), {
        name,
        distanceM: (lastAudit && lastAudit.metersTotal) || totalDistanceMeters(line),
        ascentM: (lastAudit && lastAudit.ascentM) || 0,
        geometry: reduceGeometry(line, 200),
        socialScope: 'moto',
      });
      showToast(t('saved'));
      loadMyTracks();
    } catch (e) { console.error(e); showToast(t('saveFail')); }
    finally { updateSaveEnabled(); }
  });

  // --- Panel "Mis tracks" + stats ---
  const myTracks = document.getElementById('myTracks');
  const mtList = document.getElementById('mtList');
  const mtStats = document.getElementById('mtStats');
  const mtEmpty = document.getElementById('mtEmpty');
  async function loadMyTracks() {
    if (!signedIn) { myTracks.hidden = true; return; }
    myTracks.hidden = false;
    mtStats.textContent = '…';
    try {
      const { routes, stats } = await userRoutes(getToken(), getUserId(), 'moto');
      mtStats.textContent = `${stats.count} · ${stats.totalKm} km`;
      mtList.innerHTML = '';
      mtEmpty.hidden = routes.length > 0;
      routes.forEach((r) => {
        const li = document.createElement('li');
        li.innerHTML = '<b></b><span></span>';
        li.querySelector('b').textContent = r.name || t('routeFallback');
        li.querySelector('span').textContent = `${fmtKm(r.distanceM)} km · ${Math.round(r.ascentM || 0)} m D+`;
        li.addEventListener('click', () => { if (r.geometry && r.geometry.length) { map.drawSavedTrack(r.geometry); map.fitTo(r.geometry); } });
        mtList.appendChild(li);
      });
    } catch (e) { console.error(e); mtStats.textContent = '—'; }
  }

  // Arrancar auth al final: onAuth → loadMyTracks usa consts ya declaradas arriba.
  initAuth(onAuth);

  // Handles de depuración/verificación SOLO en local.
  if (location.hostname === 'localhost' || location.hostname === '127.0.0.1') {
    window.__oxxmap = map;
    window.__oxxstate = { getRoutedLine: () => routedLine, getAudit: () => lastAudit, isSignedIn: () => signedIn };
  }
});
