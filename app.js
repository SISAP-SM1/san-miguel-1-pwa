/* ============================================================
   SISTEMA DE AGUA POTABLE "SAN MIGUEL 1" — Frontend PWA
   Modo Calle Seguro: Cola Local + Subida Confirmada + Respaldo CSV
   (Cálculos y formato visual intactos)
   ============================================================ */

const API_URL = 'https://script.google.com/macros/s/AKfycbxW-hOIezAjhKlRpNG7wq3T9RSAYGyrNjo2NrRuo-2Najaa_dWTqfXkjfT7w7mQq77DAg/exec';
const STORAGE_KEY = 'sm1_cache_v14';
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

function actualizarMesActualLocalEnMorosos(cod, totalMes) {
  const m = state.morosos[cod] || { cod: cod, meses: [0, 0, 0, 0, 0, 0], totalDeuda: 0, mesesAdeudados: 0 };
  const meses = Array.isArray(m.meses) ? m.meses.slice() : [0, 0, 0, 0, 0, 0];

  const periodoRaw = String(state.configAviso?.PERIODO || state.parametros['PERIODO'] || '').trim().toUpperCase();
  const mesPeriodo = periodoRaw.split(/[- ]/)[0].trim();
  const headers = (state.nombresMeses || []).map((v) => String(v || '').trim().toUpperCase());

  let idxMes = mesPeriodo ? headers.indexOf(mesPeriodo) : -1;
  if (idxMes === -1) {
    for (let i = headers.length - 1; i >= 0; i--) {
      if (headers[i] !== '') { idxMes = i; break; }
    }
  }
  if (idxMes === -1) idxMes = 5;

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

    // Reaplicar encima cualquier lectura que siga pendiente en cola local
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

  const mesesAdeudados = m.mesesAdeudados !== undefined && m.mesesAdeudados !== '' ? m.mesesAdeudados : 0;
  const totalDeuda = m.totalDeuda !== undefined && m.totalDeuda !== '' ? m.totalDeuda : 0;

  $('fTotalMeses').textContent = String(mesesAdeudados);
  $('fTotalDeuda').textContent = formatearNumero(totalDeuda) + ' Bs';

  const contMeses = $('mesesDeuda');
  if (contMeses) {
    const valores = Array.isArray(m.meses) ? m.meses : [];
    const lineas = [];
    for (let i = 0; i < valores.length; i++) {
      const val = Number(valores[i]);
      if (!isNaN(val) && val > 0) {
        const nomMes = state.nombresMeses[i] || `MES ${i + 1}`;
        lineas.push(`<div class="mes-line"><span>${nomMes}</span><span>${val} Bs</span></div>`);
      }
    }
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

  // 1) Guardado inmediato en la tablet (Cola Segura)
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

  // 2) Intento rápido en segundo plano si hay internet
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

    // Confirmación real del servidor: actualizar estado y quitar de la cola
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

  return `
    <div style="font-family:monospace;font-size:12px;color:#111;">
      <h5 style="text-align:center;margin:2px 0;">SISTEMA DE AGUA POTABLE</h5>
      <h5 style="text-align:center;margin:2px 0;">"SAN MIGUEL 1"</h5>
      <div class="aviso-dark" style="text-align:center;margin:4px 0;">AVISO DE COBRANZA ${periodo}</div>
      <div class="aviso-line aviso-bold"><span>NUL:</span><span>${item.nul || '—'}</span></div>
      <div class="aviso-line"><span>CODIGO:</span><span>${cod}</span></div>
      <div class="aviso-dark" style="text-align:center;">${d.nombre || item.nombre || ''}</div>
      <div class="aviso-line"><span>LEC. ANTERIOR (${fecAnt}):</span><span>${formatearNumero(d.lecturaAnterior)}</span></div>
      <div class="aviso-line"><span>LEC. ACTUAL:</span><span>${formatearNumero(d.lecturaActual)}</span></div>
      <div class="aviso-line"><span>CONSUMO M3:</span><span>${formatearNumero(d.m3)}</span></div>
      <div class="aviso-line"><span>IMPORTE Bs:</span><span>${formatearNumero(d.totalBs)}</span></div>
      <div class="aviso-line"><span>MORA:</span><span>${formatearNumero(d.mora)}</span></div>
      <div class="aviso-line"><span>RECONEXION:</span><span>${formatearNumero(d.reconexion)}</span></div>
      <div class="aviso-line aviso-bold aviso-big"><span>TOTAL MES:</span><span>${formatearNumero(d.totalMes)} Bs</span></div>
      <div class="aviso-line"><span>MESES DEUDA:</span><span>${m.mesesAdeudados || 0}</span></div>
      <div class="aviso-line aviso-bold"><span>DEUDA ACUMULADA:</span><span>${formatearNumero(m.totalDeuda || 0)} Bs</span></div>
      <hr style="border:none;border-top:1px dashed #333;margin:6px 0;">
      <div class="aviso-fecha">LECTURA: ${fecAct}</div>
      ${diasCobro ? `<div>DIAS COBRO: ${diasCobro}</div>` : ''}
      ${horario ? `<div>HORARIO: ${horario}</div>` : ''}
      ${mostrarNueva && fecNueva ? `<div>NUEVA LECTURA: ${fecNueva}</div>` : ''}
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
        body { margin: 0; padding: 4px; font-family: monospace; font-size: 12px; color: #000; }
        .aviso-line { display: flex; justify-content: space-between; margin: 2px 0; }
        .aviso-dark { background: #111; color: #fff; padding: 3px 4px; font-weight: bold; }
        .aviso-bold { font-weight: bold; }
        .aviso-big { font-size: 14px; padding: 4px 0; }
        .aviso-fecha { font-size: 11px; margin-top: 4px; }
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