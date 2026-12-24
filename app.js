/* ============================================================
   SISTEMA DE AGUA POTABLE "SAN MIGUEL 1" — Frontend PWA
   Reemplaza completamente el archivo app.js anterior
   ============================================================ */

const API_URL = 'https://script.google.com/macros/s/AKfycbxW-hOIezAjhKlRpNG7wq3T9RSAYGyrNjo2NrRuo-2Najaa_dWTqfXkjfT7w7mQq77DAg/exec';
const STORAGE_KEY = 'sm1_cache_v12';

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
  calMonth: new Date().getMonth()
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
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return false;
    const data = JSON.parse(raw);
    if (!data || !Array.isArray(data.ruta) || data.ruta.length === 0) return false;
    Object.assign(state, data);
    if (state.idx >= state.ruta.length) state.idx = 0;
    return true;
  } catch (err) {
    return false;
  }
}

/* ============================================================
   CONEXIÓN CON GOOGLE APPS SCRIPT (JSONP para evitar CORS)
   ============================================================ */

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
  setStatus('Cargando…', '#fde68a');

  // Si hay copia local, mostrarla de inmediato mientras actualiza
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

    if (state.idx >= state.ruta.length) state.idx = 0;

    guardarCacheLocal();
    renderSecciones();
    renderFichaActual();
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

/* ============================================================
   RENDER DE FICHA Y SECCIONES
   ============================================================ */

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

  $('nulRuta').textContent = item.nul !== undefined ? String(item.nul) : '—';
  $('fNul').textContent = d.nulOriginal !== undefined && d.nulOriginal !== '' ? d.nulOriginal : (item.nul || '—');
  $('fCod').textContent = cod || '—';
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

  // Desglose de meses adeudados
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

  // Cargar lectura actual en el input si ya existe, si no dejar vacío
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

/* ============================================================
   NAVEGACIÓN Y TECLADO NUMÉRICO
   ============================================================ */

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

/* ============================================================
   REGISTRAR LECTURA (POST a Apps Script)
   ============================================================ */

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

  const d = state.datos[cod] || {};
  const lecAnterior = Number(d.lecturaAnterior) || 0;
  if (lecturaActual < lecAnterior) {
    alert(`La lectura actual (${lecturaActual}) es menor a la lectura anterior (${lecAnterior}).`);
    return;
  }

  setStatus('Guardando…', '#fde68a');

  try {
    const res = await fetch(API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({
        cod: cod,
        lecturaActual: lecturaActual,
        forzarSobrescritura: forzar,
        fechaHoraRegistro: ahoraTexto()
      })
    });

    const data = await res.json();

    if (data && data.requiereConfirmacion) {
      setStatus(`En línea (${state.ruta.length} socios)`, '#86efac');
      const ok = confirm(
        `El socio ${cod} ya tiene registrada la lectura ${data.lecturaExistente}.\n\n¿Deseas reemplazarla por ${lecturaActual}?`
      );
      if (ok) {
        await registrarLectura(true);
      }
      return;
    }

    if (!data || !data.ok) {
      throw new Error((data && data.error) || 'No se pudo guardar en Google Sheets.');
    }

    state.datos[cod] = data.registro;
    guardarCacheLocal();
    renderFichaActual();
    setStatus('Lectura guardada ✅', '#86efac');
  } catch (err) {
    console.error(err);
    setStatus('Error al guardar', '#fca5a5');
    alert('Error al registrar lectura:\n' + err.message);
  }
}

/* ============================================================
   IMPRIMIR AVISO
   ============================================================ */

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

/* ============================================================
   MODAL DE CONFIGURACIÓN Y CALENDARIO
   ============================================================ */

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

/* ============================================================
   INICIO DE LA APP
   ============================================================ */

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

  // Registrar Service Worker
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js').catch((err) => {
      console.warn('No se pudo registrar SW:', err);
    });
  }

  inicializarDatos();
});