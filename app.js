/* ============================================================
   SISTEMA DE AGUA POTABLE "SAN MIGUEL 1" — Frontend PWA
   v19: Ciclo Limpio con Candado por Pendientes + Aviso 4 Secciones
   "MESES POR PAGAR" / "MONTO TOTAL A CANCELAR"
   ============================================================ */

const API_URL = 'https://script.google.com/macros/s/AKfycbxW-hOIezAjhKlRpNG7wq3T9RSAYGyrNjo2NrRuo-2Najaa_dWTqfXkjfT7w7mQq77DAg/exec';
const STORAGE_KEY = 'sm1_cache_v19';
const QUEUE_KEY = 'sm1_cola_pendientes_v1';
const META_KEY = 'sm1_meta_ciclo_v1';

const MESES_NOMBRES = [
  'ENERO', 'FEBRERO', 'MARZO', 'ABRIL', 'MAYO', 'JUNIO',
  'JULIO', 'AGOSTO', 'SEPTIEMBRE', 'OCTUBRE', 'NOVIEMBRE', 'DICIEMBRE'
];

const state = {
  ruta: [],
  datos: {},
  morosos: {},
  parametros: {},
  configAviso: {},
  nombresMeses: [],
  secciones: [],
  porSeccion: {},
  idx: 0,
  seccionActiva: null,
  diasCobro: [],
  calYear: new Date().getFullYear(),
  calMonth: new Date().getMonth(),
  cola: {},
  ultimaCargaMs: 0,
  cicloLimpioListo: false
};

function $(id) {
  return document.getElementById(id);
}

function setStatus(texto, color) {
  const el = $('statusText');
  if (!el) return;
  el.textContent = texto;
  el.style.color = color || '#cbd5e1';
}

function formatearNumero(val) {
  if (val === '' || val === null || val === undefined) return '—';
  const n = Number(val);
  if (isNaN(n)) return String(val);
  return Number.isInteger(n) ? String(n) : n.toFixed(2);
}

function ahoraTexto() {
  const d = new Date();
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = d.getFullYear();
  const hh = String(d.getHours()).padStart(2, '0');
  const mi = String(d.getMinutes()).padStart(2, '0');
  const ss = String(d.getSeconds()).padStart(2, '0');
  return `${dd}/${mm}/${yyyy}    ${hh}:${mi}:${ss}`;
}

function formatearHaceCuanto(ms) {
  if (!ms || ms <= 0) return 'sin registro de carga previa';
  const diffMin = Math.max(0, Math.round((Date.now() - ms) / 60000));
  if (diffMin < 1) return 'hace menos de 1 minuto';
  if (diffMin < 60) return `hace ${diffMin} min`;
  const hrs = Math.floor(diffMin / 60);
  const rem = diffMin % 60;
  return rem > 0 ? `hace ${hrs} h ${rem} min` : `hace ${hrs} h`;
}

function pedirAlmacenamientoPersistente() {
  if (navigator.storage && navigator.storage.persist) {
    navigator.storage.persist().catch(() => {});
  }
}

function guardarMetaCiclo() {
  try {
    localStorage.setItem(META_KEY, JSON.stringify({
      ultimaCargaMs: state.ultimaCargaMs,
      cicloLimpioListo: state.cicloLimpioListo
    }));
  } catch (_) {}
}

function cargarMetaCiclo() {
  try {
    const raw = localStorage.getItem(META_KEY);
    if (!raw) return;
    const meta = JSON.parse(raw);
    if (meta && typeof meta === 'object') {
      state.ultimaCargaMs = Number(meta.ultimaCargaMs) || 0;
      state.cicloLimpioListo = Boolean(meta.cicloLimpioListo);
    }
  } catch (_) {}
}

function guardarColaLocal() {
  try {
    localStorage.setItem(QUEUE_KEY, JSON.stringify(state.cola));
  } catch (err) {
    console.warn('No se pudo guardar cola local:', err);
  }
  actualizarBarraSegura();
  sincronizarControlesCicloModal();
}

function cargarColaLocal() {
  try {
    const raw = localStorage.getItem(QUEUE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object') {
      state.cola = parsed;
    }
  } catch (_) {}
}

function guardarCacheLocal() {
  try {
    const data = {
      ruta: state.ruta,
      datos: state.datos,
      morosos: state.morosos,
      parametros: state.parametros,
      configAviso: state.configAviso,
      nombresMeses: state.nombresMeses,
      secciones: state.secciones,
      porSeccion: state.porSeccion,
      idx: state.idx
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    guardarMetaCiclo();
  } catch (err) {
    console.warn('No se pudo guardar caché local:', err);
  }
}

function cargarCacheLocal() {
  try {
    // Corte duro: solo lee la clave del ciclo activo (sin fallbacks a meses viejos)
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return false;
    const data = JSON.parse(raw);
    if (!data || !Array.isArray(data.ruta) || data.ruta.length === 0) return false;
    Object.assign(state, data);
    if (state.idx >= state.ruta.length) state.idx = 0;
    return true;
  } catch (_) {
    return false;
  }
}

function obtenerPendientesLista() {
  return Object.values(state.cola || {});
}

function inyectarBarraSegura() {
  if ($('sm1SafeBar')) return;
  const bar = document.createElement('div');
  bar.id = 'sm1SafeBar';
  bar.style.cssText = [
    'display:flex',
    'flex-wrap:wrap',
    'gap:8px',
    'align-items:center',
    'justify-content:space-between',
    'padding:8px 12px',
    'margin:8px 0',
    'border-radius:10px',
    'background:rgba(15,23,42,0.85)',
    'border:1px solid rgba(148,163,184,0.35)',
    'color:#e2e8f0',
    'font-size:13px'
  ].join(';');

  bar.innerHTML = `
    <span id="sm1PendientesTxt" style="font-weight:600;">Pendientes por subir: 0</span>
    <div style="display:flex;gap:8px;flex-wrap:wrap;">
      <button type="button" id="btnSubirPendientes" style="padding:7px 12px;border-radius:8px;border:none;background:#16a34a;color:#fff;font-weight:700;cursor:pointer;">
        Subir pendientes (0)
      </button>
      <button type="button" id="btnDescargarCSV" style="padding:7px 12px;border-radius:8px;border:none;background:#2563eb;color:#fff;font-weight:700;cursor:pointer;">
        Descargar respaldo (.csv)
      </button>
    </div>
  `;

  const anchor = $('statusText')?.parentNode || document.body;
  if (anchor && anchor.parentNode) {
    anchor.parentNode.insertBefore(bar, anchor.nextSibling);
  } else {
    document.body.prepend(bar);
  }

  $('btnSubirPendientes').addEventListener('click', subirColaPendientes);
  $('btnDescargarCSV').addEventListener('click', descargarRespaldoCSV);
  actualizarBarraSegura();
}

function actualizarBarraSegura() {
  const n = obtenerPendientesLista().length;
  const txt = $('sm1PendientesTxt');
  const btn = $('btnSubirPendientes');
  if (txt) {
    txt.textContent = n > 0
      ? `⏳ Pendientes por subir a Sheets: ${n}`
      : '✅ Todo sincronizado (0 pendientes)';
    txt.style.color = n > 0 ? '#fde68a' : '#86efac';
  }
  if (btn) {
    btn.textContent = `Subir pendientes (${n})`;
    btn.disabled = n === 0;
    btn.style.opacity = n === 0 ? '0.6' : '1';
  }
}

function inyectarControlesCicloEnConfig() {
  const modal = $('configModal');
  if (!modal || $('sm1CicloBox')) return;

  const box = document.createElement('div');
  box.id = 'sm1CicloBox';
  box.style.cssText = [
    'margin:12px 0',
    'padding:12px',
    'border-radius:10px',
    'background:#0f172a',
    'border:1px solid #475569',
    'color:#f8fafc'
  ].join(';');

  box.innerHTML = `
    <div style="font-weight:700;font-size:14px;margin-bottom:6px;">Inicio de nuevo mes (limpieza total)</div>
    <div id="sm1CicloEstado" style="font-size:12px;color:#cbd5e1;margin-bottom:10px;"></div>
    <div style="display:flex;flex-wrap:wrap;gap:8px;">
      <button type="button" id="btnCicloAccion" style="padding:8px 12px;border-radius:8px;border:none;font-weight:700;cursor:pointer;"></button>
      <button type="button" id="btnCicloCSV" style="padding:8px 12px;border-radius:8px;border:1px solid #64748b;background:#1e293b;color:#fff;font-weight:600;cursor:pointer;">
        Respaldar CSV antes
      </button>
    </div>
  `;

  const bodyTarget = modal.querySelector('.modal-body') || modal.querySelector('.modal-content') || modal;
  bodyTarget.appendChild(box);

  $('btnCicloAccion').addEventListener('click', manejarAccionCiclo);
  $('btnCicloCSV').addEventListener('click', descargarRespaldoCSV);
  sincronizarControlesCicloModal();
}

function sincronizarControlesCicloModal() {
  const estadoEl = $('sm1CicloEstado');
  const btn = $('btnCicloAccion');
  if (!estadoEl || !btn) return;

  const pendientes = obtenerPendientesLista().length;
  const frescura = formatearHaceCuanto(state.ultimaCargaMs);

  if (pendientes > 0) {
    estadoEl.textContent = `🔒 Bloqueado: tienes ${pendientes} lectura(s) pendiente(s). Sube pendientes o descarga CSV primero.`;
    estadoEl.style.color = '#fca5a5';
    btn.textContent = 'Limpiar datos (bloqueado)';
    btn.disabled = true;
    btn.style.background = '#475569';
    btn.style.color = '#cbd5e1';
    btn.style.opacity = '0.7';
    return;
  }

  if (state.cicloLimpioListo) {
    estadoEl.textContent = '✨ Limpieza confirmada. La tablet está en blanco y lista para recibir el nuevo mes.';
    estadoEl.style.color = '#86efac';
    btn.textContent = 'Cargar datos del nuevo mes';
    btn.disabled = false;
    btn.style.background = '#16a34a';
    btn.style.color = '#ffffff';
    btn.style.opacity = '1';
    return;
  }

  estadoEl.textContent = `Datos actuales: ${frescura}.`;
  estadoEl.style.color = '#fde68a';
  btn.textContent = 'Limpiar datos viejos';
  btn.disabled = false;
  btn.style.background = '#dc2626';
  btn.style.color = '#ffffff';
  btn.style.opacity = '1';
}

async function purgarCachesServiceWorker() {
  if (!('caches' in window)) return;
  try {
    const keys = await caches.keys();
    await Promise.all(
      keys
        .filter((k) => k.startsWith('sm1-'))
        .map((k) => caches.delete(k))
    );
  } catch (err) {
    console.warn('No se pudieron purgar caches SW:', err);
  }
}

async function manejarAccionCiclo() {
  const pendientes = obtenerPendientesLista().length;
  if (pendientes > 0) {
    alert(`Hay ${pendientes} lectura(s) pendiente(s) por subir.\nPrimero sube pendientes o descarga el respaldo CSV.`);
    sincronizarControlesCicloModal();
    return;
  }

  if (!state.cicloLimpioListo) {
    const frescura = formatearHaceCuanto(state.ultimaCargaMs);
    const ok = confirm(
      `⚠️ ADVERTENCIA DE LIMPIEZA TOTAL\n\n` +
      `Los datos actuales fueron cargados ${frescura}.\n` +
      `Si continúas, se borrará TODO lo que tiene la PWA (socios, lecturas, deudas y cachés viejas) y quedará en blanco.\n\n` +
      `¿Deseas limpiar todo ahora?`
    );
    if (!ok) return;

    const clavesViejas = [
      STORAGE_KEY, QUEUE_KEY, META_KEY,
      'sm1_cache_v18', 'sm1_cache_v17', 'sm1_cache_v16',
      'sm1_cache_v15', 'sm1_cache_v14', 'sm1_cache_v13', 'sm1_cache_v12'
    ];
    clavesViejas.forEach((k) => {
      try { localStorage.removeItem(k); } catch (_) {}
    });
    await purgarCachesServiceWorker();

    state.ruta = [];
    state.datos = {};
    state.morosos = {};
    state.parametros = {};
    state.configAviso = {};
    state.nombresMeses = [];
    state.secciones = [];
    state.porSeccion = {};
    state.idx = 0;
    state.seccionActiva = null;
    state.cola = {};
    state.ultimaCargaMs = 0;
    state.cicloLimpioListo = true;

    guardarMetaCiclo();
    actualizarBarraSegura();
    renderSecciones();
    renderFichaActual();
    sincronizarControlesCicloModal();
    setStatus('Limpieza lista — carga el nuevo mes', '#fde68a');
    return;
  }

  // Cargar datos del nuevo mes como si fuera la primera vez
  sincronizarControlesCicloModal();
  await cargarDatosFrescosDesdeSheets(true);
}

function calcularLocalMismaRegla(d, lecturaActual) {
  const tarifaBase = Number(state.parametros['TARIFA_BASE_M3']) || 7;
  const tarifaAdicional = Number(state.parametros['TARIFA_ADICIONAL_M3']) || 7;
  const lecAnterior = Number(d.lecturaAnterior) || 0;
  const mora = Number(d.mora) || 0;
  const reconexion = Number(d.reconexion) || 0;

  const m3 = lecturaActual - lecAnterior;
  const totalBs = (m3 <= 1) ? tarifaBase : (m3 * tarifaAdicional);
  const totalMes = totalBs + mora + reconexion;

  return {
    nulOriginal: d.nulOriginal,
    cod: d.cod,
    nombre: d.nombre,
    lecturaAnterior: lecAnterior,
    lecturaActual: lecturaActual,
    m3: m3,
    totalBs: totalBs,
    mora: mora,
    reconexion: reconexion,
    totalMes: totalMes
  };
}

function obtenerIndiceMesPeriodo(headers) {
  const periodoRaw = String(state.configAviso?.PERIODO || state.parametros['PERIODO'] || '').trim().toUpperCase();
  const mesPeriodo = periodoRaw.split(/[-/\s]/)[0].trim();
  const normalizados = (headers || []).map((v) => String(v || '').trim().toUpperCase());

  let idxMes = mesPeriodo ? normalizados.indexOf(mesPeriodo) : -1;
  if (idxMes === -1) {
    for (let i = normalizados.length - 1; i >= 0; i--) {
      if (normalizados[i] !== '') { idxMes = i; break; }
    }
  }
  return idxMes === -1 ? 5 : idxMes;
}

function actualizarMesActualLocalEnMorosos(cod, totalMes) {
  const m = state.morosos[cod] || { cod: cod, meses: [0, 0, 0, 0, 0, 0], totalDeuda: 0, mesesAdeudados: 0 };
  const meses = Array.isArray(m.meses) ? m.meses.slice() : [0, 0, 0, 0, 0, 0];
  const idxMes = obtenerIndiceMesPeriodo(state.nombresMeses);

  meses[idxMes] = Number(totalMes) || 0;

  let totalDeuda = 0;
  let mesesAdeudados = 0;
  for (let i = 0; i < meses.length; i++) {
    const val = Number(meses[i]);
    if (!isNaN(val) && val > 0) {
      totalDeuda += val;
      mesesAdeudados++;
    }
  }

  state.morosos[cod] = {
    cod: cod,
    meses: meses,
    totalDeuda: totalDeuda,
    mesesAdeudados: mesesAdeudados
  };
}

function construirResumenLocalMeses(m, d, periodo) {
  const valoresMeses = Array.isArray(m.meses) ? m.meses : [];
  const periodoUpper = String(periodo || '').trim().toUpperCase();
  const mesActualNombre = periodoUpper.split(/[-/\s]/)[0].trim() || 'MES ACTUAL';
  const idxMesActual = obtenerIndiceMesPeriodo(state.nombresMeses);
  const totalMesActual = Number(d.totalMes);

  const mesesMap = new Map();

  for (let i = 0; i < valoresMeses.length; i++) {
    const val = Number(valoresMeses[i]);
    if (!isNaN(val) && val > 0) {
      const nomMes = String(state.nombresMeses[i] || `MES ${i + 1}`).trim().toUpperCase();
      mesesMap.set(nomMes, val);
    }
  }

  if (!mesesMap.has(mesActualNombre)) {
    const valActual = !isNaN(totalMesActual) && totalMesActual > 0
      ? totalMesActual
      : (Number(valoresMeses[idxMesActual]) || 0);
    mesesMap.set(mesActualNombre, valActual);
  } else if (!isNaN(totalMesActual) && totalMesActual > 0) {
    mesesMap.set(mesActualNombre, totalMesActual);
  }

  let totalDeudaFinal = 0;
  let cantidadMeses = 0;
  mesesMap.forEach((val) => {
    const n = Number(val);
    if (!isNaN(n) && n > 0) {
      totalDeudaFinal += n;
      cantidadMeses++;
    }
  });

  const tieneAnteriores = cantidadMeses > 1 || (totalDeudaFinal > (isNaN(totalMesActual) ? 0 : totalMesActual));

  return {
    mesesMap,
    cantidadMeses,
    totalDeudaFinal,
    tieneAnteriores
  };
}

function cargarDesdeSheetJSONP() {
  return new Promise((resolve, reject) => {
    const cbName = 'sm1_cb_' + Date.now();
    const script = document.createElement('script');
    let finalizado = false;

    const timer = setTimeout(() => {
      if (finalizado) return;
      finalizado = true;
      limpiar();
      reject(new Error('Tiempo de espera agotado al conectar con Google Sheets.'));
    }, 20000);

    function limpiar() {
      clearTimeout(timer);
      if (script.parentNode) script.parentNode.removeChild(script);
      try { delete window[cbName]; } catch (_) { window[cbName] = undefined; }
    }

    window[cbName] = function(payload) {
      if (finalizado) return;
      finalizado = true;
      limpiar();
      resolve(payload);
    };

    script.onerror = function() {
      if (finalizado) return;
      finalizado = true;
      limpiar();
      reject(new Error('Error de red al cargar los datos.'));
    };

    script.src = API_URL + '?callback=' + cbName + '&t=' + Date.now();
    document.body.appendChild(script);
  });
}

async function cargarDatosFrescosDesdeSheets(desdeCicloLimpio = false) {
  setStatus('Cargando mes nuevo…', '#fde68a');
  try {
    const res = await cargarDesdeSheetJSONP();
    if (!res || !res.ok) {
      throw new Error((res && res.error) || 'Respuesta inválida del servidor.');
    }

    state.ruta = res.ruta || [];
    state.datos = res.datos || {};
    state.morosos = res.morosos || {};
    state.parametros = res.parametros || {};
    state.configAviso = res.configAviso || {};
    state.nombresMeses = res.nombresMeses || [];
    state.secciones = res.secciones || [];
    state.porSeccion = res.porSeccion || {};
    state.idx = 0;
    state.seccionActiva = null;
    state.ultimaCargaMs = Date.now();
    state.cicloLimpioListo = false;

    if (!desdeCicloLimpio) {
      obtenerPendientesLista().forEach((item) => {
        if (item.registro) {
          state.datos[item.cod] = item.registro;
          actualizarMesActualLocalEnMorosos(item.cod, item.registro.totalMes);
        }
      });
    } else {
      state.cola = {};
      guardarColaLocal();
    }

    guardarCacheLocal();
    renderSecciones();
    renderFichaActual();
    actualizarBarraSegura();
    sincronizarControlesCicloModal();
    setStatus(`En línea (${state.ruta.length} socios)`, '#86efac');
    if (desdeCicloLimpio) {
      alert(`Nuevo mes cargado en limpio (${state.ruta.length} socios).`);
    }
  } catch (err) {
    console.error(err);
    if (state.ruta.length > 0) {
      setStatus(`Sin conexión (local: ${state.ruta.length})`, '#fca5a5');
    } else {
      setStatus('Error de carga', '#fca5a5');
      alert('No se pudieron cargar los datos de Google Sheets.\n\nDetalle: ' + err.message);
    }
    sincronizarControlesCicloModal();
  }
}

async function inicializarDatos() {
  pedirAlmacenamientoPersistente();
  cargarMetaCiclo();
  cargarColaLocal();
  inyectarBarraSegura();
  inyectarControlesCicloEnConfig();

  if (state.cicloLimpioListo) {
    renderSecciones();
    renderFichaActual();
    sincronizarControlesCicloModal();
    setStatus('Limpieza lista — carga el nuevo mes', '#fde68a');
    return;
  }

  setStatus('Cargando…', '#fde68a');
  if (cargarCacheLocal()) {
    renderSecciones();
    renderFichaActual();
    sincronizarControlesCicloModal();
    setStatus('Actualizando…', '#fde68a');
  }

  await cargarDatosFrescosDesdeSheets(false);
}

function renderFichaActual() {
  if (!state.ruta.length) {
    if ($('fNul')) $('fNul').textContent = '—';
    if ($('fCod')) $('fCod').textContent = '—';
    if ($('fNombre')) $('fNombre').textContent = 'Sin datos';
    if ($('nulRuta')) $('nulRuta').textContent = '—';
    if ($('fTotalMeses')) $('fTotalMeses').textContent = '0';
    if ($('fTotalDeuda')) $('fTotalDeuda').textContent = '0 Bs';
    if ($('mesesDeuda')) {
      $('mesesDeuda').innerHTML = '';
      $('mesesDeuda').classList.remove('visible');
    }
    return;
  }

  const item = state.ruta[state.idx];
  const cod = String(item.cod || '').trim();
  const d = state.datos[cod] || {};
  const m = state.morosos[cod] || {};
  const pendiente = Boolean(state.cola[cod]);
  const periodo = state.configAviso?.PERIODO || state.parametros['PERIODO'] || '';

  $('nulRuta').textContent = item.nul !== undefined ? String(item.nul) : '—';
  $('fNul').textContent = d.nulOriginal !== undefined && d.nulOriginal !== '' ? d.nulOriginal : (item.nul || '—');
  $('fCod').textContent = pendiente ? `${cod} ⏳` : (cod || '—');
  $('fNombre').textContent = d.nombre || item.nombre || '—';
  $('fLecAnt').textContent = formatearNumero(d.lecturaAnterior);
  $('fLecAct').textContent = formatearNumero(d.lecturaActual);
  $('fM3').textContent = formatearNumero(d.m3);
  $('fTotalBs').textContent = formatearNumero(d.totalBs);
  $('fMora').textContent = formatearNumero(d.mora);
  $('fRecon').textContent = formatearNumero(d.reconexion);
  $('fTotal').textContent = formatearNumero(d.totalMes);

  const { mesesMap, cantidadMeses, totalDeudaFinal } = construirResumenLocalMeses(m, d, periodo);
  $('fTotalMeses').textContent = String(cantidadMeses);
  $('fTotalDeuda').textContent = formatearNumero(totalDeudaFinal) + ' Bs';

  const contMeses = $('mesesDeuda');
  if (contMeses) {
    const lineas = [];
    mesesMap.forEach((val, nomMes) => {
      lineas.push(`<div class="mes-line"><span>${nomMes}</span><span>${formatearNumero(val)} Bs</span></div>`);
    });
    if (lineas.length > 0) {
      contMeses.innerHTML = lineas.join('');
      contMeses.classList.add('visible');
    } else {
      contMeses.innerHTML = '';
      contMeses.classList.remove('visible');
    }
  }

  const inp = $('inpLectura');
  if (inp) {
    inp.value = (d.lecturaActual !== '' && d.lecturaActual !== null && d.lecturaActual !== undefined)
      ? String(d.lecturaActual)
      : '';
  }

  guardarCacheLocal();
}

function renderSecciones() {
  const secGrid = $('seccionesGrid');
  const intGrid = $('internosGrid');
  if (!secGrid || !intGrid) return;

  secGrid.innerHTML = '';
  intGrid.innerHTML = '';

  state.secciones.forEach((secObj) => {
    const btn = document.createElement('button');
    btn.className = 'sec-btn' + (state.seccionActiva === secObj.seccion ? ' active' : '');
    btn.textContent = `${secObj.seccion} (${secObj.totalInternos})`;
    btn.addEventListener('click', () => {
      state.seccionActiva = secObj.seccion;
      const idxInicio = state.ruta.findIndex((r) => String(r.nul) === String(secObj.nulInicial));
      if (idxInicio !== -1) {
        state.idx = idxInicio;
        renderFichaActual();
      }
      renderSecciones();
    });
    secGrid.appendChild(btn);
  });

  if (state.seccionActiva && state.porSeccion[state.seccionActiva]) {
    const internos = state.porSeccion[state.seccionActiva].internos || [];
    internos.forEach((it) => {
      const btn = document.createElement('button');
      btn.className = 'int-btn';
      btn.textContent = `${it.cod} · ${it.nombre}`;
      btn.addEventListener('click', () => {
        const idxEncontrado = state.ruta.findIndex((r) => String(r.cod).trim() === String(it.cod).trim());
        if (idxEncontrado !== -1) {
          state.idx = idxEncontrado;
          renderFichaActual();
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }
      });
      intGrid.appendChild(btn);
    });
  }
}

function irAnterior() {
  if (!state.ruta.length) return;
  state.idx = (state.idx - 1 + state.ruta.length) % state.ruta.length;
  renderFichaActual();
}

function irSiguiente() {
  if (!state.ruta.length) return;
  state.idx = (state.idx + 1) % state.ruta.length;
  renderFichaActual();
}

function manejarTecla(key) {
  const inp = $('inpLectura');
  if (!inp) return;
  if (key === 'DEL') {
    inp.value = '';
  } else if (key === '⌫') {
    inp.value = inp.value.slice(0, -1);
  } else {
    if (inp.value.length < 10) inp.value += key;
  }
}

async function registrarLectura(forzar = false) {
  if (!state.ruta.length) {
    alert('No hay socios cargados todavía.');
    return;
  }

  const item = state.ruta[state.idx];
  const cod = String(item.cod || '').trim();
  const valStr = ($('inpLectura').value || '').trim();

  if (valStr === '') {
    alert('Ingresa una lectura actual usando el teclado numérico.');
    return;
  }

  const lecturaActual = Number(valStr);
  if (isNaN(lecturaActual)) {
    alert('La lectura ingresada no es válida.');
    return;
  }

  const d = state.datos[cod] || { cod: cod, nombre: item.nombre, nulOriginal: item.nul };
  const lecAnterior = Number(d.lecturaAnterior) || 0;
  if (lecturaActual < lecAnterior) {
    alert(`La lectura actual (${lecturaActual}) es menor a la lectura anterior (${lecAnterior}).`);
    return;
  }

  const previa = d.lecturaActual;
  const tienePrevia = previa !== '' && previa !== null && previa !== undefined;
  if (tienePrevia && !forzar) {
    const ok = confirm(
      `El socio ${cod} ya tiene registrada la lectura ${previa}.\n\n¿Deseas reemplazarla por ${lecturaActual}?`
    );
    if (!ok) return;
    forzar = true;
  }

  const fechaHora = ahoraTexto();
  const regLocal = calcularLocalMismaRegla(d, lecturaActual);
  state.datos[cod] = regLocal;
  actualizarMesActualLocalEnMorosos(cod, regLocal.totalMes);

  state.cola[cod] = {
    cod: cod,
    nul: item.nul || '',
    nombre: regLocal.nombre || item.nombre || '',
    lecturaActual: lecturaActual,
    forzarSobrescritura: true,
    fechaHoraRegistro: fechaHora,
    registro: regLocal
  };

  guardarColaLocal();
  guardarCacheLocal();
  renderFichaActual();
  setStatus('Listo para imprimir ✅ (subiendo…)', '#fde68a');

  if (navigator.onLine) {
    enviarItemASheets(cod, true);
  }
}

async function enviarItemASheets(cod, silencioso = false) {
  const item = state.cola[cod];
  if (!item) return true;

  try {
    const res = await fetch(API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({
        cod: item.cod,
        lecturaActual: item.lecturaActual,
        forzarSobrescritura: true,
        fechaHoraRegistro: item.fechaHoraRegistro
      })
    });

    const data = await res.json();
    if (!data || !data.ok) {
      throw new Error((data && data.error) || 'No se confirmó el guardado en Google Sheets.');
    }

    state.datos[cod] = data.registro;
    if (Array.isArray(data.nombresMeses) && data.nombresMeses.length) {
      state.nombresMeses = data.nombresMeses;
    }
    if (data.moroso) {
      state.morosos[cod] = data.moroso;
    }

    delete state.cola[cod];
    guardarColaLocal();
    guardarCacheLocal();
    renderFichaActual();
    setStatus('Confirmado en Sheets ✅', '#86efac');
    return true;
  } catch (err) {
    console.warn('Pendiente en cola local:', cod, err.message);
    if (!silencioso) {
      setStatus(`Sigue pendiente: ${cod}`, '#fca5a5');
    }
    return false;
  }
}

async function subirColaPendientes() {
  const lista = obtenerPendientesLista();
  if (lista.length === 0) {
    alert('No hay lecturas pendientes por subir.');
    return;
  }

  const btn = $('btnSubirPendientes');
  if (btn) btn.disabled = true;

  let okCount = 0;
  let failCount = 0;

  for (let i = 0; i < lista.length; i++) {
    const it = lista[i];
    setStatus(`Subiendo ${i + 1}/${lista.length} (${it.cod})…`, '#fde68a');
    const ok = await enviarItemASheets(it.cod, true);
    if (ok) okCount++;
    else failCount++;
  }

  actualizarBarraSegura();
  sincronizarControlesCicloModal();
  if (failCount === 0) {
    setStatus(`Todo subido (${okCount}) ✅`, '#86efac');
    alert(`Se confirmaron ${okCount} lecturas en Google Sheets.`);
  } else {
    setStatus(`Subidas: ${okCount} | Pendientes: ${failCount}`, '#fde68a');
    alert(`Se confirmaron ${okCount} lecturas.\nQuedaron ${failCount} pendientes en la tablet (no se borraron).`);
  }
}

function escaparCSV(v) {
  const s = String(v === undefined || v === null ? '' : v);
  if (/[",\n;]/.test(s)) {
    return '"' + s.replace(/"/g, '""') + '"';
  }
  return s;
}

function descargarRespaldoCSV() {
  const encabezados = [
    'ESTADO', 'FECHA_HORA', 'NUL', 'COD', 'NOMBRE',
    'LECTURA_ANTERIOR', 'LECTURA_ACTUAL', 'M3',
    'TOTAL_BS', 'MORA', 'RECONEXION', 'TOTAL_MES'
  ];

  const filas = [encabezados.join(',')];

  state.ruta.forEach((r) => {
    const cod = String(r.cod || '').trim();
    const d = state.datos[cod] || {};
    const colaItem = state.cola[cod];
    const tieneLectura = d.lecturaActual !== '' && d.lecturaActual !== null && d.lecturaActual !== undefined;
    if (!tieneLectura && !colaItem) return;

    const estado = colaItem ? 'PENDIENTE_SUBIR' : 'EN_SHEETS';
    const fecha = colaItem ? colaItem.fechaHoraRegistro : '';

    filas.push([
      estado,
      fecha,
      d.nulOriginal ?? r.nul ?? '',
      cod,
      d.nombre ?? r.nombre ?? '',
      d.lecturaAnterior ?? '',
      d.lecturaActual ?? '',
      d.m3 ?? '',
      d.totalBs ?? '',
      d.mora ?? '',
      d.reconexion ?? '',
      d.totalMes ?? ''
    ].map(escaparCSV).join(','));
  });

  if (filas.length === 1) {
    alert('Todavía no hay lecturas registradas para respaldar.');
    return;
  }

  const csv = '\uFEFF' + filas.join('\r\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const hoy = new Date().toISOString().slice(0, 10);
  a.href = url;
  a.download = `respaldo_sm1_${hoy}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function generarHtmlAviso() {
  if (!state.ruta.length) return '<p>Sin datos</p>';
  const item = state.ruta[state.idx];
  const cod = String(item.cod || '').trim();
  const d = state.datos[cod] || {};
  const m = state.morosos[cod] || {};
  const cfg = state.configAviso || {};

  const periodo = cfg.PERIODO || state.parametros['PERIODO'] || '';
  const fecAnt = cfg.FECHA_LECTURA_ANTERIOR || '';
  const fecAct = cfg.FECHA_HORA_LECTURA || cfg.FECHA_LECTURA_ACTUAL || ahoraTexto();
  const diasCobro = cfg.DIAS_COBRO || '';
  const horario = cfg.HORARIO_COBRO || '';
  const mostrarNueva = Boolean(cfg.MOSTRAR_FECHA_NUEVA_LECTURA);
  const fecNueva = cfg.FECHA_NUEVA_LECTURA || '';

  const { mesesMap, totalDeudaFinal, tieneAnteriores } = construirResumenLocalMeses(m, d, periodo);
  const detalleMesesHtml = [];
  mesesMap.forEach((val, nomMes) => {
    detalleMesesHtml.push(
      `<div class="mora-row"><span>${nomMes}</span><span>${formatearNumero(val)}</span></div>`
    );
  });

  const notaTotal = tieneAnteriores
    ? 'Incluye saldos de meses anteriores.'
    : 'Al día en meses anteriores.';

  return `
    <div class="aviso-ticket">
      <div class="aviso-box aviso-center aviso-bold">SISTEMA DE AGUA POTABLE "SAN MIGUEL 1"</div>
      <div class="aviso-box aviso-line"><span>AVISO DE COBRANZA - PERIODO</span><strong>${periodo}</strong></div>

      <div class="aviso-line">
        <span class="aviso-box aviso-w40">USUARIO</span>
        <span class="aviso-dark aviso-w60">${d.nombre || item.nombre || ''}</span>
      </div>

      <div class="aviso-line">
        <span class="aviso-box aviso-w55">CODIGO USUARIO</span>
        <span class="aviso-box aviso-w25 aviso-center">${cod}</span>
        <span class="aviso-box aviso-w20 aviso-center">MED:</span>
      </div>

      <div class="aviso-line">
        <span class="aviso-box aviso-w20">NUL</span>
        <span class="aviso-box aviso-w20 aviso-center">${item.nul || '—'}</span>
        <span class="aviso-box aviso-w60 aviso-center">${fecAct}</span>
      </div>

      <hr class="aviso-hr-thick">

      <div class="aviso-line">
        <span class="aviso-box aviso-w45">LECTURA ACTUAL</span>
        <span class="aviso-box aviso-w25 aviso-right aviso-bold">${formatearNumero(d.lecturaActual)}</span>
        <span class="aviso-box aviso-w30 aviso-center">${fecAct.slice(0, 8)}</span>
      </div>

      <div class="aviso-line">
        <span class="aviso-box aviso-w45">LECTURA ANTERIOR</span>
        <span class="aviso-box aviso-w25 aviso-right aviso-bold">${formatearNumero(d.lecturaAnterior)}</span>
        <span class="aviso-box aviso-w30 aviso-center">${fecAnt}</span>
      </div>

      <div class="aviso-line">
        <span class="aviso-box aviso-w45">CONSUMO M3</span>
        <span class="aviso-box aviso-w15 aviso-center">${formatearNumero(d.m3)}</span>
        <span class="aviso-box aviso-w40 aviso-line"><span>Bs.</span><strong>${formatearNumero(d.totalBs)}</strong></span>
      </div>

      <div class="aviso-center aviso-bold aviso-sec">MULTAS APLICADAS</div>
      <div class="aviso-box aviso-line"><span>MULTA POR MORA Bs.</span><span>${formatearNumero(d.mora)}</span></div>
      <div class="aviso-box aviso-line"><span>MULTA POR RECONEXION Bs.</span><span>${formatearNumero(d.reconexion)}</span></div>
      <div class="aviso-box aviso-line aviso-bold"><span>TOTAL MES ACTUAL Bs.</span><span>${formatearNumero(d.totalMes)}</span></div>

      <hr class="aviso-hr-thick">

      <div class="aviso-center aviso-bold aviso-sec">MESES POR PAGAR</div>
      <div class="moras-lista">
        ${detalleMesesHtml.join('')}
      </div>

      <div class="aviso-line aviso-sec">
        <span class="aviso-dark aviso-w60 aviso-bold">MONTO TOTAL A CANCELAR</span>
        <span class="aviso-dark aviso-w12 aviso-center">Bs.</span>
        <span class="aviso-dark aviso-w28 aviso-center aviso-bold aviso-big">${formatearNumero(totalDeudaFinal)}</span>
      </div>
      <div class="aviso-center aviso-nota">${notaTotal}</div>

      <hr class="aviso-hr-thick">

      <div class="aviso-line"><span>HORARIO DE COBROS:</span><strong class="aviso-right">${horario}</strong></div>
      <div class="aviso-line"><span>DIAS DE COBRO:</span><strong class="aviso-right">${diasCobro}</strong></div>
      ${mostrarNueva && fecNueva ? `<div class="aviso-line"><span>NUEVA LECTURA:</span><strong class="aviso-right">${fecNueva}</strong></div>` : ''}

      <div class="aviso-center aviso-bold aviso-sec">REGLAMENTO</div>
      <div class="aviso-reg">*MULTA DE 10 Bs POR MES VENCIDO</div>
      <div class="aviso-reg">*CORTE DE SERVICIO AL 3er MES ADEUDADO</div>
      <div class="aviso-reg">*RECONEXION DE SERVICIO 50Bs. MULTA</div>
      <div class="aviso-reg">*RETIRO DE MEDIDOR AL 4to MES ADEUDADO</div>
    </div>
  `;
}

function imprimirAviso() {
  const largoMm = Number((state.configAviso && state.configAviso.LARGO_AVISO_MM) || 120);
  const w = window.open('', '_blank', 'width=360,height=600');
  if (!w) {
    alert('Permite las ventanas emergentes para imprimir el aviso.');
    return;
  }
  w.document.write(`<!DOCTYPE html>
    <html lang="es">
    <head>
      <meta charset="UTF-8">
      <title>Aviso</title>
      <style>
        @page { size: 58mm ${largoMm}mm; margin: 2mm; }
        body { margin: 0; padding: 4px; font-family: Arial, Helvetica, sans-serif; color: #000; }
        .aviso-ticket { font-family: Arial, Helvetica, sans-serif; font-size: 11px; color: #000; }
        .aviso-line { display: flex; justify-content: space-between; align-items: center; gap: 4px; margin: 2px 0; }
        .aviso-box { border: 1px solid #000; border-radius: 4px; padding: 2px 5px; }
        .aviso-dark { background: #000; color: #fff; border-radius: 4px; padding: 3px 5px; }
        .aviso-center { text-align: center; }
        .aviso-right { text-align: right; }
        .aviso-bold { font-weight: 700; }
        .aviso-big { font-size: 13px; }
        .aviso-sec { margin-top: 5px; }
        .aviso-w12 { width: 12%; } .aviso-w15 { width: 15%; } .aviso-w20 { width: 20%; }
        .aviso-w25 { width: 25%; } .aviso-w28 { width: 28%; } .aviso-w30 { width: 30%; }
        .aviso-w40 { width: 40%; } .aviso-w45 { width: 45%; } .aviso-w55 { width: 55%; }
        .aviso-w60 { width: 60%; }
        .moras-lista { width: 70%; margin: 2px auto 4px auto; }
        .mora-row { display: flex; justify-content: space-between; padding: 1px 4px; }
        .aviso-hr-thick { border: 0; border-top: 2px solid #000; margin: 6px 0; }
        .aviso-nota { font-size: 9px; font-style: italic; margin-top: 2px; }
        .aviso-reg { font-size: 10px; line-height: 1.3; }
      </style>
    </head>
    <body onload="window.print(); setTimeout(() => window.close(), 300);">
      ${generarHtmlAviso()}
    </body>
    </html>`);
  w.document.close();
}

function abrirConfig() {
  const cfg = state.configAviso || {};
  $('cfgPeriodo').value = cfg.PERIODO || state.parametros['PERIODO'] || '';
  $('cfgFecAnt').value = cfg.FECHA_LECTURA_ANTERIOR || '';
  $('cfgFecAct').value = cfg.FECHA_HORA_LECTURA || cfg.FECHA_LECTURA_ACTUAL || '';
  $('cfgMostrarNueva').checked = Boolean(cfg.MOSTRAR_FECHA_NUEVA_LECTURA);
  $('cfgFecNueva').value = cfg.FECHA_NUEVA_LECTURA || '';
  $('cfgHorario').value = cfg.HORARIO_COBRO || '';
  $('cfgLargo').value = cfg.LARGO_AVISO_MM || 120;

  const diasStr = String(cfg.DIAS_COBRO || '').trim();
  state.diasCobro = diasStr
    ? diasStr.split(',').map((s) => s.trim()).filter(Boolean)
    : [];

  renderCalendario();
  renderChipsDias();
  inyectarControlesCicloEnConfig();
  sincronizarControlesCicloModal();
  $('avisoPreview').classList.add('hidden');
  $('configModal').classList.remove('hidden');
}

function cerrarConfig() {
  $('configModal').classList.add('hidden');
}

function renderChipsDias() {
  const cont = $('diasCobroList');
  if (!cont) return;
  cont.innerHTML = '';
  state.diasCobro.forEach((dia, idx) => {
    const chip = document.createElement('span');
    chip.className = 'chip';
    chip.innerHTML = `${dia} <button type="button" aria-label="Quitar">✕</button>`;
    chip.querySelector('button').addEventListener('click', () => {
      state.diasCobro.splice(idx, 1);
      renderChipsDias();
      renderCalendario();
    });
    cont.appendChild(chip);
  });
}

function renderCalendario() {
  const cont = $('calendarioCobro');
  if (!cont) return;
  const y = state.calYear;
  const m = state.calMonth;
  const primerDia = new Date(y, m, 1).getDay();
  const diasMes = new Date(y, m + 1, 0).getDate();
  const dows = ['Do', 'Lu', 'Ma', 'Mi', 'Ju', 'Vi', 'Sa'];

  let html = `
    <div class="cal-header">
      <button type="button" class="mini-btn" id="calPrev">◀</button>
      <strong>${MESES_NOMBRES[m]} ${y}</strong>
      <button type="button" class="mini-btn" id="calNext">▶</button>
    </div>
    <div class="cal-grid">
      ${dows.map((d) => `<div class="cal-dow">${d}</div>`).join('')}
      ${'<div></div>'.repeat(primerDia)}
  `;

  for (let d = 1; d <= diasMes; d++) {
    const etiqueta = `${String(d).padStart(2, '0')}/${String(m + 1).padStart(2, '0')}`;
    const sel = state.diasCobro.includes(etiqueta) ? ' sel' : '';
    html += `<div class="cal-day${sel}" data-dia="${etiqueta}">${d}</div>`;
  }
  html += '</div>';
  cont.innerHTML = html;

  cont.querySelector('#calPrev').addEventListener('click', () => {
    state.calMonth--;
    if (state.calMonth < 0) { state.calMonth = 11; state.calYear--; }
    renderCalendario();
  });

  cont.querySelector('#calNext').addEventListener('click', () => {
    state.calMonth++;
    if (state.calMonth > 11) { state.calMonth = 0; state.calYear++; }
    renderCalendario();
  });

  cont.querySelectorAll('.cal-day').forEach((el) => {
    el.addEventListener('click', () => {
      const etiqueta = el.getAttribute('data-dia');
      const idx = state.diasCobro.indexOf(etiqueta);
      if (idx === -1) state.diasCobro.push(etiqueta);
      else state.diasCobro.splice(idx, 1);
      renderChipsDias();
      renderCalendario();
    });
  });
}

async function guardarConfig() {
  const nuevaCfg = {
    PERIODO: $('cfgPeriodo').value.trim(),
    FECHA_LECTURA_ANTERIOR: $('cfgFecAnt').value.trim(),
    FECHA_LECTURA_ACTUAL: $('cfgFecAct').value.trim(),
    DIAS_COBRO: state.diasCobro.join(', '),
    HORARIO_COBRO: $('cfgHorario').value.trim(),
    FECHA_NUEVA_LECTURA: $('cfgFecNueva').value,
    MOSTRAR_FECHA_NUEVA_LECTURA: $('cfgMostrarNueva').checked,
    LARGO_AVISO_MM: Number($('cfgLargo').value) || 120
  };

  setStatus('Guardando config…', '#fde68a');
  try {
    const res = await fetch(API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({
        accion: 'guardarConfigAviso',
        config: nuevaCfg
      })
    });
    const data = await res.json();
    if (!data || !data.ok) {
      throw new Error((data && data.error) || 'No se pudo guardar la configuración.');
    }

    state.configAviso = Object.assign({}, state.configAviso, nuevaCfg, {
      FECHA_HORA_LECTURA: nuevaCfg.FECHA_LECTURA_ACTUAL
    });
    guardarCacheLocal();
    renderFichaActual();
    setStatus('Configuración guardada ✅', '#86efac');
    alert('Configuración guardada correctamente.');
  } catch (err) {
    console.error(err);
    setStatus('Error en config', '#fca5a5');
    alert('Error al guardar configuración:\n' + err.message);
  }
}

function verVistaPrevia() {
  const box = $('avisoPreview');
  if (!box) return;
  box.innerHTML = generarHtmlAviso();
  box.classList.remove('hidden');
}

document.addEventListener('DOMContentLoaded', () => {
  $('btnAnterior')?.addEventListener('click', irAnterior);
  $('btnSiguiente')?.addEventListener('click', irSiguiente);
  $('btnRegistrar')?.addEventListener('click', () => registrarLectura(false));
  $('btnImprimir')?.addEventListener('click', imprimirAviso);

  $('btnConfig')?.addEventListener('click', abrirConfig);
  $('btnCerrarConfig')?.addEventListener('click', cerrarConfig);
  $('btnGuardarConfig')?.addEventListener('click', guardarConfig);
  $('btnVistaPreviaConfig')?.addEventListener('click', verVistaPrevia);

  $('btnToggleSecciones')?.addEventListener('click', () => {
    const cont = $('seccionesCont');
    const btn = $('btnToggleSecciones');
    if (!cont || !btn) return;
    cont.classList.toggle('hidden');
    btn.textContent = cont.classList.contains('hidden') ? '▸ SECCIONES' : '▾ SECCIONES';
  });

  $('keypad')?.addEventListener('click', (ev) => {
    const btn = ev.target.closest('button[data-key]');
    if (!btn) return;
    manejarTecla(btn.getAttribute('data-key'));
  });

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js').catch((err) => {
      console.warn('No se pudo registrar SW:', err);
    });
  }

  inicializarDatos();
});