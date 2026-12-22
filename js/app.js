// GeoRuta: Leaflet + OpenStreetMap + Nominatim + OSRM
'use strict';

// ===== 0. Utilidades =====
const CONFIG = {
  // vista inicial: Sudamérica
  defaultView: { center: [-15, -62], zoom: 4 },
  nominatimUrl: 'https://nominatim.openstreetmap.org',
  colors: { search: '#ea4335', saved: '#2563eb', origin: '#16a34a', dest: '#dc2626' },
};

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => document.querySelectorAll(sel);

const escapeHtml = (s = '') => String(s).replace(/[&<>"']/g, (c) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[c]));

const fmt = (n) => Number(n).toFixed(6);
const formatCoords = (lat, lng) => `${fmt(lat)}, ${fmt(lng)}`;

// decimal -> grados, minutos, segundos
function toDMS(value, isLat) {
  const dir = isLat ? (value >= 0 ? 'N' : 'S') : (value >= 0 ? 'E' : 'O');
  const abs = Math.abs(value);
  const d = Math.floor(abs);
  const mFloat = (abs - d) * 60;
  const m = Math.floor(mFloat);
  const s = ((mFloat - m) * 60).toFixed(1);
  return `${d}°${m}'${s}" ${dir}`;
}

// lee "lat, lng"
function parseCoords(text) {
  const m = text.match(/^\s*(-?\d+(?:\.\d+)?)\s*[,;\s]\s*(-?\d+(?:\.\d+)?)\s*$/);
  if (!m) return null;
  const lat = parseFloat(m[1]);
  const lng = parseFloat(m[2]);
  if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  return { lat, lng };
}

function formatDistance(m) {
  return m < 1000 ? `${Math.round(m)} m` : `${(m / 1000).toFixed(m < 10000 ? 1 : 0)} km`;
}

function formatDuration(sec) {
  const min = Math.round(sec / 60);
  if (min < 60) return `${Math.max(min, 1)} min`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
}

// avisos
function toast(msg, type = 'info') {
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.textContent = msg;
  $('#toasts').appendChild(el);
  setTimeout(() => el.classList.add('hide'), 2800);
  setTimeout(() => el.remove(), 3200);
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    toast(`Copiado: ${text}`, 'success');
  } catch {
    window.prompt('Copia las coordenadas:', text);
  }
}

// icono del marcador
function pinIcon(color, label = '') {
  return L.divIcon({
    className: 'pin',
    html: `<svg viewBox="-2 -2 36 48" width="32" height="44">
             <path d="M16 0C7.2 0 0 7.2 0 16c0 12 16 28 16 28s16-16 16-28C32 7.2 24.8 0 16 0z"
                   fill="${color}" stroke="#fff" stroke-width="2"/>
             <circle cx="16" cy="16" r="7.5" fill="#fff"/>
           </svg><span style="color:${color}">${escapeHtml(String(label))}</span>`,
    iconSize: [32, 44],
    iconAnchor: [16, 44],
    popupAnchor: [0, -40],
    tooltipAnchor: [0, -36],
  });
}

// para que el panel no tape la ruta
function mapPadding() {
  const r = $('#sidebar').getBoundingClientRect();
  const desktop = window.innerWidth > 768;
  return {
    paddingTopLeft: desktop ? [r.right + 30, 40] : [30, r.bottom + 20],
    paddingBottomRight: [70, 60],
  };
}

// ===== 1. Mapa =====
const OSM_ATTR = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';

const baseLayers = {
  'Calles (OpenStreetMap)': L.tileLayer('https://{s}.tile.openstreetmap.fr/osmfr/{z}/{x}/{y}.png', {
    subdomains: 'abc',
    maxZoom: 20,
    attribution: `${OSM_ATTR} | Teselas: &copy; <a href="https://www.openstreetmap.fr">OpenStreetMap France</a>`,
  }),
  'Calles (Esri)': L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}', {
    maxZoom: 19,
    attribution: 'Mapa &copy; Esri — Esri, HERE, Garmin, &copy; OpenStreetMap contributors y la comunidad GIS',
  }),
  'Relieve (OpenTopoMap)': L.tileLayer('https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png', {
    maxZoom: 17,
    attribution: `${OSM_ATTR}, SRTM | Estilo: &copy; <a href="https://opentopomap.org">OpenTopoMap</a> (CC-BY-SA)`,
  }),
  'Satélite (Esri)': L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
    maxZoom: 19,
    attribution: 'Imágenes &copy; Esri — Esri, Maxar, Earthstar Geographics y la comunidad GIS',
  }),
};

const map = L.map('map', {
  zoomControl: false, // va abajo a la derecha
  worldCopyJump: true,
  layers: [baseLayers['Calles (OpenStreetMap)']],
}).setView(CONFIG.defaultView.center, CONFIG.defaultView.zoom);

// controles
L.control.scale({ imperial: false, position: 'bottomright' }).addTo(map);
L.control.zoom({ position: 'bottomright', zoomInTitle: 'Acercar', zoomOutTitle: 'Alejar' }).addTo(map);

const LocateControl = L.Control.extend({
  options: { position: 'bottomright' },
  onAdd() {
    const btn = L.DomUtil.create('button', 'locate-btn leaflet-bar');
    btn.type = 'button';
    btn.id = 'locate-btn';
    btn.title = 'Mostrar mi ubicación';
    btn.innerHTML = `<svg viewBox="0 0 24 24" width="20" height="20"><path fill="currentColor"
      d="M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zm8.94 3A9 9 0 0 0 13 3.06V1h-2v2.06A9 9 0 0 0 3.06 11H1v2h2.06A9 9 0 0 0 11 20.94V23h2v-2.06A9 9 0 0 0 20.94 13H23v-2h-2.06zM12 19a7 7 0 1 1 0-14 7 7 0 0 1 0 14z"/></svg>`;
    L.DomEvent.disableClickPropagation(btn);
    L.DomEvent.on(btn, 'click', () => locateUser());
    return btn;
  },
});
new LocateControl().addTo(map);
L.control.layers(baseLayers, null, { position: 'bottomright' }).addTo(map);

// ===== 2. Coordenadas =====
let coordShown = null;

function showCoords(latlng, label) {
  const lat = latlng.lat;
  const lng = L.Util.wrapNum(latlng.lng, [-180, 180], true);
  coordShown = { lat, lng };
  $('#coord-label').textContent = label;
  $('#coord-dec').textContent = formatCoords(lat, lng);
  $('#coord-dms').textContent = `${toDMS(lat, true)}  ${toDMS(lng, false)}`;
}

function updateZoom() { $('#zoom-level').textContent = `Zoom ${map.getZoom()}`; }

map.on('mousemove', (e) => showCoords(e.latlng, 'Cursor'));
map.on('mouseout moveend', () => showCoords(map.getCenter(), 'Centro'));
map.on('zoomend', updateZoom);
$('#coord-bar').addEventListener('click', () => coordShown && copyText(formatCoords(coordShown.lat, coordShown.lng)));
showCoords(map.getCenter(), 'Centro');
updateZoom();

// ===== 3. Búsqueda (Nominatim) =====
// máximo 1 petición por segundo
let nextNominatimSlot = 0;

async function nominatim(endpoint, params) {
  const wait = Math.max(0, nextNominatimSlot - Date.now());
  nextNominatimSlot = Date.now() + wait + 1100;
  if (wait) await new Promise((r) => setTimeout(r, wait));

  const url = new URL(`${CONFIG.nominatimUrl}/${endpoint}`);
  Object.entries({ format: 'jsonv2', 'accept-language': 'es', ...params })
    .forEach(([k, v]) => url.searchParams.set(k, v));

  const res = await fetch(url);
  if (!res.ok) throw new Error(`el servicio respondió ${res.status}`);
  return res.json();
}

const searchPlaces = (q) => nominatim('search', { q, limit: 6, addressdetails: 1 });
const reverseGeocode = (lat, lng) => nominatim('reverse', { lat, lon: lng, zoom: 18 });

const shortName = (r) => r.name || (r.display_name || '').split(',')[0];

// resultado -> lugar
const toPlace = (r) => ({
  lat: parseFloat(r.lat),
  lng: parseFloat(r.lon),
  label: shortName(r),
  address: r.display_name,
  bbox: r.boundingbox,
});

// input + lista de resultados
function setupSearch(input, list, onPick) {
  async function run() {
    const q = input.value.trim();
    if (!q) return;

    const c = parseCoords(q);
    if (c) { // son coordenadas
      list.hidden = true;
      onPick({ ...c, label: formatCoords(c.lat, c.lng) });
      return;
    }

    list.hidden = false;
    list.innerHTML = '<li class="muted">Buscando…</li>';
    try {
      const results = await searchPlaces(q);
      list.innerHTML = '';
      if (!results.length) {
        list.innerHTML = '<li class="muted">Sin resultados. Prueba con otra dirección.</li>';
        return;
      }
      results.forEach((r) => {
        const li = document.createElement('li');
        li.tabIndex = 0;
        li.innerHTML = `<strong>${escapeHtml(shortName(r))}</strong><small>${escapeHtml(r.display_name)}</small>`;
        const pick = () => {
          list.hidden = true;
          input.value = shortName(r);
          onPick(toPlace(r));
        };
        li.addEventListener('click', pick);
        li.addEventListener('keydown', (e) => e.key === 'Enter' && pick());
        list.appendChild(li);
      });
    } catch (err) {
      list.innerHTML = `<li class="muted">Error al buscar: ${escapeHtml(err.message)}</li>`;
    }
  }

  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); run(); }
    if (e.key === 'Escape') list.hidden = true;
  });
  return run;
}

// buscador principal
let searchMarker = null;

function showPlace(place) {
  if (searchMarker) searchMarker.remove();
  searchMarker = L.marker([place.lat, place.lng], { icon: pinIcon(CONFIG.colors.search) })
    .addTo(map)
    .bindPopup(() => placePopup({ ...place }));

  if (place.bbox) {
    const [s, n, w, e] = place.bbox.map(Number);
    map.flyToBounds([[s, w], [n, e]], { ...mapPadding(), maxZoom: 17, duration: 1.2 });
  } else {
    map.flyTo([place.lat, place.lng], 16, { duration: 1.2 });
  }
  map.once('moveend', () => searchMarker && searchMarker.openPopup());
}

const searchInput = $('#search-input');
const runMainSearch = setupSearch(searchInput, $('#search-results'), showPlace);
$('#search-btn').addEventListener('click', runMainSearch);
searchInput.addEventListener('input', () => { $('#search-clear').hidden = !searchInput.value; });
$('#search-clear').addEventListener('click', () => {
  searchInput.value = '';
  $('#search-clear').hidden = true;
  $('#search-results').hidden = true;
  if (searchMarker) { searchMarker.remove(); searchMarker = null; }
  searchInput.focus();
});

// ===== 4. Popup =====
function placePopup(place, { savedId = null } = {}) {
  const el = document.createElement('div');
  el.className = 'place-popup';

  const render = () => {
    const addr = place.address
      ? escapeHtml(place.address)
      : place.loading ? '<span class="muted">Buscando dirección…</span>' : '';
    el.innerHTML = `
      <h3>${escapeHtml(place.label || 'Punto seleccionado')}</h3>
      <p class="addr">${addr}</p>
      <div class="coords">
        <div><b>Lat</b> ${fmt(place.lat)}<br><b>Lng</b> ${fmt(place.lng)}</div>
        <button class="icon-btn" data-act="copy" title="Copiar coordenadas">⧉</button>
      </div>
      <div class="popup-actions">
        ${savedId
          ? '<button data-act="rename">✏️ Renombrar</button><button data-act="delete">🗑️ Eliminar</button>'
          : '<button data-act="save">📍 Guardar</button>'}
        <button data-act="from">🟢 Desde aquí</button>
        <button data-act="to">🔴 Hasta aquí</button>
      </div>`;
  };
  render();

  el.addEventListener('click', (e) => {
    const act = e.target.closest('button')?.dataset.act;
    if (!act) return;
    const p = { lat: place.lat, lng: place.lng, label: place.label, address: place.address };
    switch (act) {
      case 'copy':   copyText(formatCoords(place.lat, place.lng)); break;
      case 'save':   addSavedMarker(p); map.closePopup(); break;
      case 'rename': renameMarker(savedId); break;
      case 'delete': deleteMarker(savedId); break;
      case 'from':   setRoutePoint('origin', p); map.closePopup(); break;
      case 'to':     setRoutePoint('dest', p); map.closePopup(); break;
    }
  });

  el.update = (patch) => { Object.assign(place, patch); render(); };
  return el;
}

// clic en el mapa: coordenadas y dirección
let lastPopupClose = 0;
map.on('popupclose', () => { lastPopupClose = Date.now(); });

map.on('click', async (e) => {
  // el clic solo cerró un popup
  if (Date.now() - lastPopupClose < 300) return;

  const lat = e.latlng.lat;
  const lng = L.Util.wrapNum(e.latlng.lng, [-180, 180], true);
  const content = placePopup({ lat, lng, label: 'Punto seleccionado', loading: true });
  L.popup().setLatLng(e.latlng).setContent(content).openOn(map);

  try {
    const r = await reverseGeocode(lat, lng);
    if (r.error) throw new Error(r.error);
    content.update({ label: shortName(r) || 'Punto seleccionado', address: r.display_name, loading: false });
  } catch {
    content.update({ loading: false, address: 'Dirección no disponible' });
  }
});

// ===== 5. Marcadores =====
const STORAGE_KEY = 'georuta.markers';
let savedMarkers = (() => {
  try { return JSON.parse(localStorage.getItem(STORAGE_KEY)) || []; } catch { return []; }
})();
const savedLayer = L.layerGroup().addTo(map);

const persistMarkers = () => localStorage.setItem(STORAGE_KEY, JSON.stringify(savedMarkers));
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

function addSavedMarker(place) {
  savedMarkers.push({
    id: newId(),
    lat: place.lat,
    lng: place.lng,
    name: place.label && place.label !== 'Punto seleccionado' ? place.label : `Marcador ${savedMarkers.length + 1}`,
    address: place.address && place.address !== 'Dirección no disponible' ? place.address : '',
  });
  persistMarkers();
  renderMarkers();
  toast('Marcador guardado', 'success');
}

function renameMarker(id) {
  const m = savedMarkers.find((x) => x.id === id);
  if (!m) return;
  const name = window.prompt('Nuevo nombre del marcador:', m.name);
  if (name && name.trim()) {
    m.name = name.trim();
    persistMarkers();
    map.closePopup();
    renderMarkers();
  }
}

function deleteMarker(id) {
  savedMarkers = savedMarkers.filter((x) => x.id !== id);
  persistMarkers();
  map.closePopup();
  renderMarkers();
  toast('Marcador eliminado');
}

function renderMarkers() {
  savedLayer.clearLayers();
  const list = $('#markers-list');
  list.innerHTML = '';

  savedMarkers.forEach((m, i) => {
    const mk = L.marker([m.lat, m.lng], { icon: pinIcon(CONFIG.colors.saved, i + 1), draggable: true, title: m.name })
      .bindPopup(() => placePopup({ lat: m.lat, lng: m.lng, label: m.name, address: m.address }, { savedId: m.id }))
      .addTo(savedLayer);

    // al arrastrar
    mk.on('dragend', () => {
      const { lat, lng } = mk.getLatLng();
      Object.assign(m, { lat, lng, address: '' });
      persistMarkers();
      renderMarkers();
      toast(`Marcador movido a ${formatCoords(lat, lng)}`);
    });

    const li = document.createElement('li');
    li.innerHTML = `
      <span class="badge">${i + 1}</span>
      <div class="info"><strong>${escapeHtml(m.name)}</strong><small>${formatCoords(m.lat, m.lng)}</small></div>
      <button class="icon-btn" data-act="delete" title="Eliminar">🗑️</button>`;
    li.addEventListener('click', (e) => {
      if (e.target.closest('[data-act="delete"]')) { deleteMarker(m.id); return; }
      map.flyTo([m.lat, m.lng], Math.max(map.getZoom(), 16), { duration: 1 });
      map.once('moveend', () => mk.openPopup());
    });
    list.appendChild(li);
  });

  $('#markers-count').textContent = savedMarkers.length;
  $('#markers-empty').hidden = savedMarkers.length > 0;
  $('#markers-clear').hidden = savedMarkers.length === 0;
}

$('#markers-clear').addEventListener('click', () => {
  if (!window.confirm('¿Eliminar todos los marcadores?')) return;
  savedMarkers = [];
  persistMarkers();
  renderMarkers();
});

renderMarkers();

// ===== 6. Geolocalización =====
let userMarker = null;
let userCircle = null;
let geoAccepted = false;

// pregunta propia antes del permiso del navegador
function askLocation() {
  const modal = $('#geo-modal');
  return new Promise((resolve) => {
    const close = (ok) => {
      modal.hidden = true;
      modal.onclick = modal.onkeydown = null;
      resolve(ok);
    };
    modal.onclick = (e) => {
      if (e.target.closest('#geo-yes')) close(true);
      else if (e.target.closest('#geo-no') || e.target === modal) close(false);
    };
    modal.onkeydown = (e) => { if (e.key === 'Escape') close(false); };
    modal.hidden = false;
    $('#geo-yes').focus();
  });
}

async function locateUser({ setAsOrigin = false } = {}) {
  if (!('geolocation' in navigator)) {
    toast('Tu navegador no soporta geolocalización', 'error');
    return;
  }
  if (!window.isSecureContext) {
    toast('La geolocalización requiere HTTPS o localhost', 'error');
    return;
  }
  if (!geoAccepted) {
    geoAccepted = await askLocation();
    if (!geoAccepted) { toast('No se usó tu ubicación'); return; }
  }

  const btn = $('#locate-btn');
  btn?.classList.add('loading');
  toast('Solicitando permiso de ubicación…');

  navigator.geolocation.getCurrentPosition(
    (pos) => {
      btn?.classList.remove('loading');
      const { latitude: lat, longitude: lng, accuracy } = pos.coords;
      const place = { lat, lng, label: 'Mi ubicación', address: `Precisión aproximada: ±${Math.round(accuracy)} m` };

      if (!userMarker) {
        userCircle = L.circle([lat, lng], {
          radius: accuracy, color: '#2563eb', weight: 1, fillColor: '#2563eb', fillOpacity: 0.12, interactive: false,
        }).addTo(map);
        userMarker = L.marker([lat, lng], {
          icon: L.divIcon({ className: 'user-dot', iconSize: [20, 20] }),
          zIndexOffset: 500,
        }).addTo(map);
      } else {
        userMarker.setLatLng([lat, lng]);
        userCircle.setLatLng([lat, lng]).setRadius(accuracy);
      }
      userMarker.bindPopup(() => placePopup({ ...place }));

      map.flyTo([lat, lng], Math.max(map.getZoom(), 16), { duration: 1.2 });
      toast('Ubicación encontrada', 'success');
      if (setAsOrigin) setRoutePoint('origin', place);
    },
    (err) => {
      btn?.classList.remove('loading');
      const msgs = {
        1: 'Permiso de ubicación denegado. Actívalo en la configuración del navegador.',
        2: 'No se pudo determinar tu ubicación.',
        3: 'Se agotó el tiempo para obtener la ubicación.',
      };
      toast(msgs[err.code] || 'Error de geolocalización', 'error');
    },
    { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 },
  );
}

// ===== 7. Rutas (OSRM) =====
const route = { origin: null, dest: null, mode: 'car', markers: {}, line: null, highlight: null, reqId: 0 };
const routeInputs = { origin: $('#origin-input'), dest: $('#dest-input') };
const MODE_LABELS = { car: '🚗 en auto', bike: '🚲 en bicicleta', foot: '🚶 a pie' };

// marcador A o B
function syncRouteMarker(kind) {
  const p = route[kind];
  let mk = route.markers[kind];

  if (!p) {
    if (mk) { mk.remove(); delete route.markers[kind]; }
    return;
  }
  if (mk) { mk.setLatLng([p.lat, p.lng]); return; }

  const isOrigin = kind === 'origin';
  mk = L.marker([p.lat, p.lng], {
    icon: pinIcon(isOrigin ? CONFIG.colors.origin : CONFIG.colors.dest, isOrigin ? 'A' : 'B'),
    draggable: true,
    zIndexOffset: 1000,
  }).bindTooltip(isOrigin ? 'Origen (arrástrame)' : 'Destino (arrástrame)', { direction: 'top' }).addTo(map);

  mk.on('dragend', async () => {
    const { lat, lng } = mk.getLatLng();
    setRoutePoint(kind, { lat, lng, label: formatCoords(lat, lng) });
    try { // nombre del lugar
      const r = await reverseGeocode(lat, lng);
      if (route[kind] && route[kind].lat === lat && route[kind].lng === lng && !r.error) {
        route[kind].label = shortName(r);
        routeInputs[kind].value = shortName(r);
      }
    } catch { /* se quedan las coordenadas */ }
  });
  route.markers[kind] = mk;
}

function setRoutePoint(kind, place, autoCalc = true) {
  route[kind] = { lat: place.lat, lng: place.lng, label: place.label || formatCoords(place.lat, place.lng) };
  routeInputs[kind].value = route[kind].label;
  syncRouteMarker(kind);
  switchTab('route');
  $('#sidebar').classList.remove('collapsed');

  if (autoCalc && route.origin && route.dest) calculateRoute();
  else if (autoCalc) toast(kind === 'origin' ? 'Origen definido. Ahora elige un destino.' : 'Destino definido. Ahora elige un origen.');
}

// si no eligió resultado, usa el primero
async function ensurePoint(kind) {
  if (route[kind]) return true;
  const q = routeInputs[kind].value.trim();
  if (!q) return false;
  const c = parseCoords(q);
  if (c) { setRoutePoint(kind, { ...c, label: q }, false); return true; }
  try {
    const [r] = await searchPlaces(q);
    if (!r) { toast(`No se encontró «${q}»`, 'error'); return false; }
    setRoutePoint(kind, toPlace(r), false);
    return true;
  } catch {
    return false;
  }
}

// pide la ruta a OSRM
async function fetchRoute(a, b, mode) {
  const coords = `${a.lng},${a.lat};${b.lng},${b.lat}`;
  const qs = 'overview=full&geometries=geojson&steps=true';
  const urls = [`https://routing.openstreetmap.de/routed-${mode}/route/v1/driving/${coords}?${qs}`];
  if (mode === 'car') urls.push(`https://router.project-osrm.org/route/v1/driving/${coords}?${qs}`); // respaldo

  let lastErr;
  for (const url of urls) {
    try {
      const res = await fetch(url);
      const data = await res.json();
      if (data.code !== 'Ok' || !data.routes?.length) {
        throw new Error(data.code === 'NoRoute' ? 'No existe una ruta entre esos puntos' : (data.message || data.code));
      }
      return data.routes[0];
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr;
}

async function calculateRoute() {
  const ok = (await ensurePoint('origin')) && (await ensurePoint('dest'));
  if (!ok) { toast('Indica un origen y un destino válidos', 'error'); return; }

  const id = ++route.reqId; // ignora respuestas viejas
  const summary = $('#route-summary');
  summary.hidden = false;
  summary.className = 'route-summary';
  summary.textContent = 'Calculando ruta…';
  $('#route-steps').innerHTML = '';

  try {
    const r = await fetchRoute(route.origin, route.dest, route.mode);
    if (id !== route.reqId) return;
    drawRoute(r);
  } catch (err) {
    if (id !== route.reqId) return;
    summary.className = 'route-summary error';
    summary.textContent = `No se pudo calcular la ruta: ${err.message || 'error de red'}`;
  }
}

function drawRoute(r) {
  if (route.line) route.line.remove();
  if (route.highlight) { route.highlight.remove(); route.highlight = null; }

  // OSRM da [lng, lat], Leaflet usa [lat, lng]
  const latlngs = r.geometry.coordinates.map(([lng, lat]) => [lat, lng]);
  route.line = L.layerGroup([
    L.polyline(latlngs, { color: '#1e40af', weight: 10, opacity: 0.35, interactive: false }),
    L.polyline(latlngs, { color: '#3b82f6', weight: 6, opacity: 0.95, interactive: false }),
    // punteado hasta la calle
    L.polyline([[route.origin.lat, route.origin.lng], latlngs[0]], { color: '#6b7280', weight: 3, dashArray: '4 6', interactive: false }),
    L.polyline([latlngs[latlngs.length - 1], [route.dest.lat, route.dest.lng]], { color: '#6b7280', weight: 3, dashArray: '4 6', interactive: false }),
  ]).addTo(map);
  map.flyToBounds(L.latLngBounds(latlngs), { ...mapPadding(), duration: 1 });

  const eta = new Date(Date.now() + r.duration * 1000)
    .toLocaleTimeString('es', { hour: '2-digit', minute: '2-digit' });
  $('#route-summary').innerHTML = `
    <div class="time">${formatDuration(r.duration)}</div>
    <div class="dist">${formatDistance(r.distance)} · ${MODE_LABELS[route.mode]}</div>
    <div class="eta">Llegada estimada: ${eta}</div>`;

  const list = $('#route-steps');
  list.innerHTML = '';
  r.legs.flatMap((leg) => leg.steps).forEach((step) => {
    const text = stepInstruction(step);
    const li = document.createElement('li');
    li.innerHTML = `
      <span class="step-icon">${maneuverIcon(step.maneuver)}</span>
      <span class="step-text">${text}</span>
      <span class="step-dist">${step.distance ? formatDistance(step.distance) : ''}</span>`;
    li.addEventListener('click', () => {
      const [lng, lat] = step.maneuver.location;
      if (route.highlight) route.highlight.remove();
      route.highlight = L.circleMarker([lat, lng], {
        radius: 9, color: '#fff', weight: 3, fillColor: '#f59e0b', fillOpacity: 1,
      }).bindTooltip(text, { direction: 'top' }).addTo(map).openTooltip();
      map.flyTo([lat, lng], 17, { duration: 0.8 });
    });
    list.appendChild(li);
  });
}

// instrucciones en español
const MOD_ES = {
  left: 'a la izquierda', right: 'a la derecha',
  'slight left': 'ligeramente a la izquierda', 'slight right': 'ligeramente a la derecha',
  'sharp left': 'bruscamente a la izquierda', 'sharp right': 'bruscamente a la derecha',
  straight: 'recto', uturn: 'en U',
};
const ORDINAL = ['', 'primera', 'segunda', 'tercera', 'cuarta', 'quinta', 'sexta', 'séptima', 'octava'];

function stepInstruction(step) {
  const m = step.maneuver;
  const via = step.name ? ` por <b>${escapeHtml(step.name)}</b>` : '';
  const mod = MOD_ES[m.modifier] || '';
  switch (m.type) {
    case 'depart': return `Comienza el recorrido${via}`;
    case 'arrive': return '🏁 Llegaste a tu destino';
    case 'roundabout':
    case 'rotary': return `En la rotonda, toma la ${ORDINAL[m.exit] ? ORDINAL[m.exit] + ' ' : ''}salida${via}`;
    case 'exit roundabout':
    case 'exit rotary': return `Sal de la rotonda${via}`;
    case 'roundabout turn': return `En la rotonda, gira ${mod}${via}`;
    case 'turn':
    case 'end of road':
      if (m.modifier === 'straight') return `Sigue recto${via}`;
      if (m.modifier === 'uturn') return `Da la vuelta en U${via}`;
      return `Gira ${mod}${via}`;
    case 'fork': return `En la bifurcación, mantente ${mod}${via}`;
    case 'merge': return `Incorpórate ${mod}${via}`;
    case 'on ramp': return `Toma la rampa ${mod}${via}`;
    case 'off ramp': return `Toma la salida ${mod}${via}`;
    default:
      return !m.modifier || m.modifier === 'straight' ? `Continúa recto${via}` : `Continúa ${mod}${via}`;
  }
}

function maneuverIcon(m) {
  if (m.type === 'depart') return 'A';
  if (m.type === 'arrive') return 'B';
  if (m.type.includes('roundabout') || m.type.includes('rotary')) return '⟳';
  const mod = m.modifier || '';
  if (mod === 'uturn') return '↶';
  if (mod.includes('left')) return '↰';
  if (mod.includes('right')) return '↱';
  return '↑';
}

function clearRoute() {
  route.reqId++;
  route.origin = null;
  route.dest = null;
  routeInputs.origin.value = '';
  routeInputs.dest.value = '';
  syncRouteMarker('origin');
  syncRouteMarker('dest');
  if (route.line) { route.line.remove(); route.line = null; }
  if (route.highlight) { route.highlight.remove(); route.highlight = null; }
  $('#route-summary').hidden = true;
  $('#route-steps').innerHTML = '';
}

// eventos
setupSearch(routeInputs.origin, $('#origin-results'), (p) => setRoutePoint('origin', p));
setupSearch(routeInputs.dest, $('#dest-results'), (p) => setRoutePoint('dest', p));
// si cambia el texto, se borra el punto
routeInputs.origin.addEventListener('input', () => { route.origin = null; });
routeInputs.dest.addEventListener('input', () => { route.dest = null; });

$('#route-btn').addEventListener('click', calculateRoute);
$('#route-clear').addEventListener('click', clearRoute);
$('#origin-locate').addEventListener('click', () => locateUser({ setAsOrigin: true }));

$('#swap-btn').addEventListener('click', () => {
  [route.origin, route.dest] = [route.dest, route.origin];
  [routeInputs.origin.value, routeInputs.dest.value] = [routeInputs.dest.value, routeInputs.origin.value];
  syncRouteMarker('origin');
  syncRouteMarker('dest');
  if (route.origin && route.dest) calculateRoute();
});

$$('.mode').forEach((btn) => btn.addEventListener('click', () => {
  $$('.mode').forEach((b) => b.classList.toggle('active', b === btn));
  route.mode = btn.dataset.mode;
  if (route.origin && route.dest) calculateRoute();
}));

// ===== 8. Interfaz =====
function switchTab(name) {
  $$('.tab').forEach((t) => t.classList.toggle('active', t.dataset.tab === name));
  $$('.panel').forEach((p) => { p.hidden = p.id !== `panel-${name}`; });
}
$$('.tab').forEach((t) => t.addEventListener('click', () => switchTab(t.dataset.tab)));

$('#toggle-sidebar').addEventListener('click', () => $('#sidebar').classList.toggle('collapsed'));
if (window.innerWidth <= 768) $('#sidebar').classList.add('collapsed');

// cerrar resultados al hacer clic fuera
document.addEventListener('click', (e) => {
  $$('.results').forEach((list) => {
    const field = list.previousElementSibling;
    if (!list.contains(e.target) && !field.contains(e.target)) list.hidden = true;
  });
});

// tecla "/" -> buscador
document.addEventListener('keydown', (e) => {
  if (e.key === '/' && !['INPUT', 'TEXTAREA'].includes(document.activeElement.tagName)) {
    e.preventDefault();
    $('#sidebar').classList.remove('collapsed');
    searchInput.focus();
  }
});
