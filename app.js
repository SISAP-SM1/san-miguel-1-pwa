/* ============================================================
   SISTEMA DE AGUA POTABLE "SAN MIGUEL 1" — Frontend PWA
   Modo Calle Seguro: Cola Local + Subida Confirmada + Respaldo CSV
   (Cálculos y formato visual intactos)
   ============================================================ */

const API_URL = 'https://script.google.com/macros/s/AKfycbxW-hOIezAjhKlRpNG7wq3T9RSAYGyrNjo2NrRuo-2Najaa_dWTqfXkjfT7w7mQq77DAg/exec';
const STORAGE_KEY = 'sm1_cache_v17';
const QUEUE_KEY = 'sm1_cola_pendientes_v1';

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
  cola: {} // { [cod]: { cod, lecturaActual, forzarSobrescritura, fechaHoraRegistro, registro, nombre, nul, estado } }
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

function pedirAlmacenamientoPersistente() {
  if (navigator.storage && navigator.storage.persist) {
    navigator.storage.persist().catch(() => {});
  }
}

function guardarColaLocal() {
  try {
    localStorage.setItem(QUEUE_KEY, JSON.stringify(state.cola));
  } catch (err) {
    console.warn('No se pudo guardar cola local:', err);
  }
  actualizarBarraSegura();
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
  } catch (err) {
    console.warn('No se pudo guardar caché local:', err);
  }
}

function cargarCacheLocal() {
  try {
    const raw =
      localStorage.getItem(STORAGE_KEY) ||
      localStorage.getItem('sm1_cache_v14') ||
      localStorage.getItem('sm1_cache_v13') ||
      localStorage.getItem('sm1_cache_v12');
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

  // Sobrescribe solo el slot del mes actual (no duplica ni suma dos veces)
  meses[idxMes] = Number(totalMes) || 0;

  let totalDeuda = 0;
  let mesesAdeudados = 0;
  for (let i = 0; i < meses.length; i++) {
    const val = Number(meses[i]);
    if (!isNaN(val) && val > 0) {
      totalDeuda += val;
      if (val > 1) mesesAdeudados++;
    }
  }

  state.morosos[cod] = {
    cod: cod,
    meses: meses,
    totalDeuda: totalDeuda,
    mesesAdeudados: mesesAdeudados
  };
}

function construirDetalleMesesSinDuplicar(m, d, periodo) {
  const valoresMeses = Array.isArray(m.meses) ? m.meses : [];
  const periodoUpper = String(periodo || '').trim().toUpperCase();
  const mesActualNombre = periodoUpper.split(/[-/\s]/)[0].trim();
  const idxMesActual = obtenerIndiceMesPeriodo(state.nombresMeses);
  const totalMesActual = Number(d.totalMes);

  // Mapa deduplicado por nombre de mes para evitar que el mes actual aparezca o sume dos veces
  const mesesMap = new Map();

  for (let i = 0; i < valoresMeses.length; i++) {
    const val = Number(valoresMeses[i]);
    if (!isNaN(val) && val > 0) {
      const nomMes = String(state.nombresMeses[i] || `MES ${i + 1}`).trim().toUpperCase();
      mesesMap.set(nomMes, val);
    }
  }

  if (mesActualNombre) {
    if (!mesesMap.has(mesActualNombre)) {
      const valActual = !isNaN(totalMesActual) && totalMesActual > 0
        ? totalMesActual
        : (Number(valoresMeses[idxMesActual]) || 0);
      mesesMap.set(mesActualNombre, valActual);
    } else if (!isNaN(totalMesActual) && totalMesActual > 0) {
      // Si ya existía el mes actual en el mapa, lo sincronizamos sin duplicar fila
      mesesMap.set(mesActualNombre, totalMesActual);
    }
  }

  let sumaDeduplicada = 0;
  mesesMap.forEach((val) => {
    const n = Number(val);
    if (!isNaN(n) && n > 0) sumaDeduplicada += n;
  });

  // Si m.totalDeuda está presente y no es menor que la suma deduplicada, usamos el mayor sin duplicar
  const totalDeudaSheet = Number(m.totalDeuda);
  const totalDeudaFinal = (!isNaN(totalDeudaSheet) && totalDeudaSheet > 0)
    ? Math.max(totalDeudaSheet, sumaDeduplicada)
    : sumaDeduplicada;

  return {
    mesesMap,
    totalDeudaFinal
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

async function inicializarDatos() {
  pedirAlmacenamientoPersistente();
  cargarColaLocal();
  inyectarBarraSegura();
  setStatus('Cargando…', '#fde68a');

  if (cargarCacheLocal()) {
    renderSecciones();
    renderFichaActual();
    setStatus('Actualizando…', '#fde68a');
  }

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

    obtenerPendientesLista().forEach((item) => {
      if (item.registro) {
        state.datos[item.cod] = item.registro;
        actualizarMesActualLocalEnMorosos(item.cod, item.registro.totalMes);
      }
    });

    if (state.idx >= state.ruta.length) state.idx = 0;

    guardarCacheLocal();
    renderSecciones();
    renderFichaActual();
    actualizarBarraSegura();
    setStatus(`En línea (${state.ruta.length} socios)`, '#86efac');
  } catch (err) {
    console.error(err);
    if (state.ruta.length > 0) {
      setStatus(`Sin conexión (local: ${state.ruta.length})`, '#fca5a5');
    } else {
      setStatus('Error de carga', '#fca5a5');
      alert('No se pudieron cargar los datos de Google Sheets.\nRevisa tu internet o los permisos del Web App.\n\nDetalle: ' + err.message);
    }
  }
}

function renderFichaActual() {
  if (!state.ruta.length) {
    $('fNul').textContent = '—';
    $('fCod').textContent = '—';
    $('fNombre').textContent = 'Sin datos';
    $('nulRuta').textContent = '—';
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

  const { mesesMap, totalDeudaFinal } = construirDetalleMesesSinDuplicar(m, d, periodo);
  const mesesAdeudados = m.mesesAdeudados !== undefined && m.mesesAdeudados !== '' ? m.mesesAdeudados : mesesMap.size;

  $('fTotalMeses').textContent = String(mesesAdeudados);
  $('fTotalDeuda').textContent = formatearNumero(totalDeudaFinal) + ' Bs';

  const contMeses = $('mesesDeuda');
  if (contMeses) {
    const lineas = [];
    mesesMap.forEach((val, nomMes) => {
      if (Number(val) > 0) {
        lineas.push(`<div class="mes-line"><span>${nomMes}</span><span>${formatearNumero(val)} Bs</span></div>`);
      }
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
  setStatus('Guardado en tablet ⏳ (pendiente)', '#fde68a');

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

  const { mesesMap, totalDeudaFinal } = construirDetalleMesesSinDuplicar(m, d, periodo);
  const detalleMesesHtml = [];
  mesesMap.forEach((val, nomMes) => {
    detalleMesesHtml.push(
      `<div class="mora-row"><span>${nomMes}</span><span>${formatearNumero(val)}</span></div>`
    );
  });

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
        <span class="aviso-dark aviso-w40 aviso-line"><span>Bs.</span><strong>${formatearNumero(d.totalBs)}</strong></span>
      </div>

      <div class="aviso-center aviso-bold aviso-sec">MULTAS APLICADAS</div>
      <div class="aviso-box aviso-line"><span>MULTA POR MORA Bs.</span><span>${formatearNumero(d.mora)}</span></div>
      <div class="aviso-box aviso-line"><span>MULTA POR RECONEXION Bs.</span><span>${formatearNumero(d.reconexion)}</span></div>
      <div class="aviso-box aviso-line aviso-bold"><span>TOTAL MES ACTUAL Bs.</span><span>${formatearNumero(d.totalMes)}</span></div>

      <div class="aviso-center aviso-bold aviso-sec">MESES ADEUDADOS</div>
      <div class="moras-lista">
        ${detalleMesesHtml.join('')}
      </div>

      <div class="aviso-line aviso-sec">
        <span class="aviso-dark aviso-w55 aviso-bold">TOTAL DEUDA</span>
        <span class="aviso-dark aviso-w15 aviso-center">Bs.</span>
        <span class="aviso-dark aviso-w30 aviso-center aviso-bold">${formatearNumero(totalDeudaFinal)}</span>
      </div>

      <div class="aviso-line aviso-sec"><span>HORARIO DE COBROS:</span><strong class="aviso-right">${horario}</strong></div>
      <div class="aviso-line"><span>DIAS DE COBRO</span><strong class="aviso-right">${diasCobro}</strong></div>
      ${mostrarNueva && fecNueva ? `<div class="aviso-line"><span>NUEVA LECTURA:</span><strong class="aviso-right">${fecNueva}</strong></div>` : ''}

      <hr class="aviso-hr">
      <div class="aviso-center aviso-bold">REGLAMENTO</div>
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
        .aviso-dark { background: #000; color: #fff; border-radius: 4px; padding: 2px 6px; }
        .aviso-center { text-align: center; }
        .aviso-right { text-align: right; }
        .aviso-bold { font-weight: 700; }
        .aviso-sec { margin-top: 5px; }
        .aviso-w15 { width: 15%; } .aviso-w20 { width: 20%; } .aviso-w25 { width: 25%; }
        .aviso-w30 { width: 30%; } .aviso-w40 { width: 40%; } .aviso-w45 { width: 45%; }
        .aviso-w55 { width: 55%; } .aviso-w60 { width: 60%; }
        .moras-lista { width: 70%; margin: 2px auto 4px auto; }
        .mora-row { display: flex; justify-content: space-between; padding: 1px 4px; }
        .aviso-hr { border: 0; border-top: 2px solid #000; margin: 6px 0; }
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