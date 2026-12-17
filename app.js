/**
 * SISTEMA DE AGUA POTABLE "SAN MIGUEL 1"
 * Frontend PWA (Panel Central + Vista Previa + Impresión ZPL)
 */

// 1. PEGA AQUÍ LA URL DE TU APLICACIÓN WEB DE GOOGLE APPS SCRIPT
const API_URL = 'https://script.google.com/macros/s/AKfycbxW-hOIezAjhKlRpNG7wq3T9RSAYGyrNjo2NrRuo-2Najaa_dWTqfXkjfT7w7mQq77DAg/exec'; 

// Estado en memoria
const state = {
  ruta: [],
  datos: {},
  morosos: {},
  secciones: [],
  porSeccion: {},
  nombresMeses: [],
  configAviso: {},
  indexActual: 0,
  seccionActiva: null,
  diasCobroSel: [],
  calYear: new Date().getFullYear(),
  calMonth: new Date().getMonth(),
  btDevice: null,
  btCharacteristic: null
};

const MESES = [
  'ENERO', 'FEBRERO', 'MARZO', 'ABRIL', 'MAYO', 'JUNIO',
  'JULIO', 'AGOSTO', 'SEPTIEMBRE', 'OCTUBRE', 'NOVIEMBRE', 'DICIEMBRE'
];

// Atajo para DOM
const $ = (id) => document.getElementById(id);

document.addEventListener('DOMContentLoaded', () => {
  registrarServiceWorker();
  enlazarEventos();
  cargarDatosDesdeBackend();
});

function registrarServiceWorker() {
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }
}

function setStatus(texto, color) {
  const el = $('statusText');
  el.textContent = texto;
  el.style.color = color || '#cbd5e1';
}

/* ============================================================
   1. CARGA Y SINCRONIZACIÓN CON GOOGLE SHEETS (doGet)
   ============================================================ */
async function cargarDatosDesdeBackend() {
  setStatus('Cargando…', '#fde68a');
  try {
    const res = await fetch(API_URL, { method: 'GET', cache: 'no-store' });
    const json = await res.json();
    if (!json.ok) throw new Error(json.error || 'Respuesta inválida');

    state.ruta = json.ruta || [];
    state.datos = json.datos || {};
    state.morosos = json.morosos || {};
    state.secciones = json.secciones || [];
    state.porSeccion = json.porSeccion || {};
    state.nombresMeses = json.nombresMeses || [];
    state.configAviso = json.configAviso || {};

    localStorage.setItem('sm1_cache', JSON.stringify(json));
    setStatus('En línea (' + state.ruta.length + ')', '#86efac');
  } catch (err) {
    const local = localStorage.getItem('sm1_cache');
    if (local) {
      const json = JSON.parse(local);
      state.ruta = json.ruta || [];
      state.datos = json.datos || {};
      state.morosos = json.morosos || {};
      state.secciones = json.secciones || [];
      state.porSeccion = json.porSeccion || {};
      state.nombresMeses = json.nombresMeses || [];
      state.configAviso = json.configAviso || {};
      setStatus('Sin conexión (caché)', '#fca5a5');
    } else {
      setStatus('Error de red', '#fca5a5');
    }
  }

  renderSecciones();
  if (state.ruta.length > 0) {
    state.indexActual = Math.min(state.indexActual, state.ruta.length - 1);
    renderSocioActual();
  }
}

/* ============================================================
   2. RENDER DEL PANEL CENTRAL (Bloques 1, 2 y 3)
   ============================================================ */
function socioActual() {
  if (!state.ruta.length) return null;
  const r = state.ruta[state.indexActual];
  const d = state.datos[r.cod] || {};
  const m = state.morosos[r.cod] || { meses: [], totalDeuda: 0, mesesAdeudados: 0 };
  return { ruta: r, datos: d, moroso: m };
}

function renderSocioActual() {
  const s = socioActual();
  if (!s) return;

  const { ruta, datos, moroso } = s;
  const lecAnt = datos.lecturaAnterior !== '' && datos.lecturaAnterior !== undefined ? datos.lecturaAnterior : '—';
  const lecAct = datos.lecturaActual !== '' && datos.lecturaActual !== undefined ? datos.lecturaActual : '—';
  const m3 = datos.m3 !== '' && datos.m3 !== undefined ? datos.m3 : '—';
  const totalBs = datos.totalBs !== '' && datos.totalBs !== undefined ? Number(datos.totalBs).toFixed(2) : '—';
  const mora = Number(datos.mora || 0) > 0 ? Number(datos.mora).toFixed(2) : '';
  const recon = Number(datos.reconexion || 0) > 0 ? Number(datos.reconexion).toFixed(2) : '';
  const total = datos.totalMes !== '' && datos.totalMes !== undefined ? Number(datos.totalMes).toFixed(2) : '—';

  $('fNul').textContent = datos.nulOriginal || ruta.nul || '—';
  $('fCod').textContent = ruta.cod || '—';
  $('fNombre').textContent = ruta.nombre || '—';
  $('fLecAnt').textContent = lecAnt;
  $('fLecAct').textContent = lecAct;
  $('fM3').textContent = m3;
  $('fTotalBs').textContent = totalBs;
  $('fMora').textContent = mora;
  $('fRecon').textContent = recon;
  $('fTotal').textContent = total;
  $('fTotalMeses').textContent = moroso.mesesAdeudados || 0;
  $('fTotalDeuda').textContent = moroso.totalDeuda || 0;

  $('nulRuta').textContent = ruta.nul || '—';
  $('inpLectura').value = datos.lecturaActual !== '' && datos.lecturaActual !== undefined ? String(datos.lecturaActual) : '';

  // Meses adeudados
  const contMeses = $('mesesDeuda');
  contMeses.innerHTML = '';
  let hayDeuda = false;
  (moroso.meses || []).forEach((monto, idx) => {
    const val = Number(monto);
    if (!isNaN(val) && val > 0) {
      hayDeuda = true;
      const line = document.createElement('div');
      line.className = 'mes-line';
      const nombreMes = state.nombresMeses[idx] || ('MES ' + (idx + 1));
      line.innerHTML = `<span>${nombreMes}</span><span>Bs. ${val}</span>`;
      contMeses.appendChild(line);
    }
  });
  contMeses.classList.toggle('visible', hayDeuda);
}

function renderSecciones() {
  const grid = $('seccionesGrid');
  grid.innerHTML = '';
  state.secciones.forEach((sec) => {
    const btn = document.createElement('button');
    btn.className = 'sec-btn' + (state.seccionActiva === sec.seccion ? ' active' : '');
    btn.textContent = sec.seccion;
    btn.addEventListener('click', () => seleccionarSeccion(sec.seccion));
    grid.appendChild(btn);
  });
}

function seleccionarSeccion(seccion) {
  state.seccionActiva = seccion;
  renderSecciones();

  const grupo = state.porSeccion[seccion];
  if (!grupo || !grupo.internos.length) return;

  // Saltar al primer interno de la sección (ej. A2-01)
  irANulRuta(grupo.nulInicial);

  const intGrid = $('internosGrid');
  intGrid.innerHTML = '';
  grupo.internos.forEach((item) => {
    const btn = document.createElement('button');
    btn.className = 'int-btn';
    btn.textContent = `${item.cod} — ${item.nombre.split(' ')[0]}`;
    btn.addEventListener('click', () => irANulRuta(item.nul));
    intGrid.appendChild(btn);
  });
}

function irANulRuta(nulBuscado) {
  const idx = state.ruta.findIndex((r) => String(r.nul) === String(nulBuscado));
  if (idx !== -1) {
    state.indexActual = idx;
    renderSocioActual();
  }
}

/* ============================================================
   3. GUARDAR LECTURA (doPost + alerta doble lectura)
   ============================================================ */
async function registrarLectura(forzarSobrescritura = false) {
  const s = socioActual();
  if (!s) return;

  const valStr = $('inpLectura').value.trim();
  if (valStr === '') {
    alert('Digita la LECTURA ACTUAL antes de registrar.');
    return;
  }

  const lecturaActual = Number(valStr);
  const lecturaAnterior = Number(s.datos.lecturaAnterior) || 0;

  if (isNaN(lecturaActual)) {
    alert('Lectura inválida.');
    return;
  }

  if (lecturaActual < lecturaAnterior) {
    alert(`⚠️ Lectura inválida: ${lecturaActual} es menor a la lectura anterior (${lecturaAnterior}).`);
    return;
  }

  const fechaHoraRegistro = obtenerFechaHoraActualStr();
  setStatus('Guardando…', '#fde68a');

  try {
    const res = await fetch(API_URL, {
      method: 'POST',
      body: JSON.stringify({
        cod: s.ruta.cod,
        lecturaActual,
        forzarSobrescritura,
        fechaHoraRegistro
      })
    });
    const json = await res.json();

    if (!json.ok && json.requiereConfirmacion) {
      const ok = confirm(
        `⚠️ La celda ya tiene lectura actual: ${json.lecturaExistente}.\n\n` +
        `¿Deseas reemplazarla por ${lecturaActual}?`
      );
      if (ok) return registrarLectura(true);
      setStatus('Cancelado', '#cbd5e1');
      return;
    }

    if (!json.ok) {
      alert('Error: ' + (json.error || 'No se pudo guardar'));
      setStatus('Error al guardar', '#fca5a5');
      return;
    }

    state.datos[s.ruta.cod] = json.registro;
    state.configAviso.FECHA_HORA_LECTURA = fechaHoraRegistro;
    renderSocioActual();
    setStatus('Guardado ✓', '#86efac');
  } catch (err) {
    alert('No se pudo conectar con Google Sheets para guardar.');
    setStatus('Sin conexión', '#fca5a5');
  }
}

function obtenerFechaHoraActualStr() {
  const d = new Date();
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = d.getFullYear();
  const hh = String(d.getHours()).padStart(2, '0');
  const mi = String(d.getMinutes()).padStart(2, '0');
  return `${dd}/${mm}/${String(yyyy).slice(-2)} ${hh}:${mi}`;
}

/* ============================================================
   4. IMPRESIÓN ZPL DIRECTA A ZEBRA (Web Bluetooth)
   ============================================================ */
function generarZPL(s) {
  const cfg = state.configAviso;
  const periodo = cfg.PERIODO || '';
  const fecAct = cfg.FECHA_HORA_LECTURA || obtenerFechaHoraActualStr();
  const fecAnt = cfg.FECHA_LECTURA_ANTERIOR || '';
  const lecAct = s.datos.lecturaActual !== '' && s.datos.lecturaActual !== undefined ? s.datos.lecturaActual : 0;
  const lecAnt = s.datos.lecturaAnterior !== '' && s.datos.lecturaAnterior !== undefined ? s.datos.lecturaAnterior : 0;
  const m3 = s.datos.m3 !== '' && s.datos.m3 !== undefined ? s.datos.m3 : 0;
  const totalBs = s.datos.totalBs !== '' && s.datos.totalBs !== undefined ? Number(s.datos.totalBs).toFixed(2) : '0.00';
  const mora = Number(s.datos.mora || 0) > 0 ? Number(s.datos.mora).toFixed(2) : '';
  const recon = Number(s.datos.reconexion || 0) > 0 ? Number(s.datos.reconexion).toFixed(2) : '';
  const totalMes = s.datos.totalMes !== '' && s.datos.totalMes !== undefined ? Number(s.datos.totalMes).toFixed(2) : totalBs;
  const totalDeuda = s.moroso.totalDeuda || 0;

  let y = 20;
  let zpl = '^XA\n^PW576\n^LH0,0\n';

  // Encabezado
  zpl += `^FO10,${y}^GB556,48,3,B,8^FS\n`;
  zpl += `^FO10,${y + 12}^A0N,26,26^FB556,1,0,C^FDSISTEMA DE AGUA POTABLE "SAN MIGUEL 1"^FS\n`;
  y += 56;
  zpl += `^FO10,${y}^GB556,38,2,B,8^FS\n`;
  zpl += `^FO22,${y + 10}^A0N,22,22^FDAVISO DE COBRANZA - PERIODO^FS\n`;
  zpl += `^FO350,${y + 10}^A0N,22,22^FD${periodo}^FS\n`;
  y += 46;

  // Usuario
  zpl += `^FO10,${y}^GB120,44,2,B,8^FS\n`;
  zpl += `^FO22,${y + 12}^A0N,22,22^FDUSUARIO^FS\n`;
  zpl += `^FO134,${y}^GB432,44,44,B,8^FS\n`;
  zpl += `^FO150,${y + 10}^FR^A0N,26,26^FD${s.ruta.nombre}^FS\n`;
  y += 52;

  // Código y fecha
  zpl += `^FO10,${y}^GB220,34,2,B,6^FS^FO20,${y + 8}^A0N,20,20^FDCODIGO USUARIO^FS\n`;
  zpl += `^FO236,${y}^GB140,34,2,B,6^FS^FO246,${y + 8}^A0N,20,20^FD${s.ruta.cod}^FS\n`;
  zpl += `^FO382,${y}^GB184,34,2,B,6^FS^FO392,${y + 8}^A0N,20,20^FDNUL: ${s.datos.nulOriginal || s.ruta.nul}^FS\n`;
  y += 42;
  zpl += `^FO10,${y}^GB556,32,2,B,6^FS^FO22,${y + 7}^A0N,20,20^FDFecha lectura: ${fecAct}^FS\n`;
  y += 40;

  // Lecturas y consumo
  zpl += `^FO10,${y}^GB220,34,2,B,6^FS^FO20,${y + 8}^A0N,20,20^FDLECTURA ACTUAL^FS\n`;
  zpl += `^FO236,${y}^GB140,34,2,B,6^FS^FO246,${y + 8}^A0N,22,22^FD${lecAct}^FS\n`;
  zpl += `^FO382,${y}^GB184,34,2,B,6^FS^FO392,${y + 8}^A0N,20,20^FD${String(fecAct).split(' ')[0]}^FS\n`;
  y += 40;
  zpl += `^FO10,${y}^GB220,34,2,B,6^FS^FO20,${y + 8}^A0N,20,20^FDLECTURA ANTERIOR^FS\n`;
  zpl += `^FO236,${y}^GB140,34,2,B,6^FS^FO246,${y + 8}^A0N,22,22^FD${lecAnt}^FS\n`;
  zpl += `^FO382,${y}^GB184,34,2,B,6^FS^FO392,${y + 8}^A0N,20,20^FD${fecAnt}^FS\n`;
  y += 40;
  zpl += `^FO10,${y}^GB220,38,2,B,6^FS^FO20,${y + 10}^A0N,20,20^FDCONSUMO M3^FS\n`;
  zpl += `^FO236,${y}^GB110,38,2,B,6^FS^FO246,${y + 10}^A0N,22,22^FD${m3}^FS\n`;
  zpl += `^FO354,${y}^GB212,38,38,B,8^FS^FO368,${y + 9}^FR^A0N,24,24^FDBs. ${totalBs}^FS\n`;
  y += 48;

  // Multas
  zpl += `^FO10,${y}^A0N,22,22^FB556,1,0,C^FDMULTAS APLICADAS^FS\n`; y += 28;
  zpl += `^FO10,${y}^GB556,34,2,B,6^FS^FO20,${y + 8}^A0N,20,20^FDMULTA POR MORA Bs.^FS^FO440,${y + 8}^A0N,20,20^FD${mora}^FS\n`; y += 40;
  zpl += `^FO10,${y}^GB556,34,2,B,6^FS^FO20,${y + 8}^A0N,20,20^FDMULTA POR RECONEXION Bs.^FS^FO440,${y + 8}^A0N,20,20^FD${recon}^FS\n`; y += 40;
  zpl += `^FO10,${y}^GB556,36,2,B,6^FS^FO20,${y + 9}^A0N,20,20^FDTOTAL MES ACTUAL Bs.^FS^FO440,${y + 9}^A0N,22,22^FD${totalMes}^FS\n`; y += 46;

  // Meses adeudados
  zpl += `^FO10,${y}^A0N,22,22^FB556,1,0,C^FDMESES ADEUDADOS^FS\n`; y += 28;
  (s.moroso.meses || []).forEach((monto, idx) => {
    const val = Number(monto);
    if (!isNaN(val) && val > 0) {
      const mes = state.nombresMeses[idx] || ('MES ' + (idx + 1));
      zpl += `^FO120,${y}^A0N,20,20^FD${mes}^FS^FO360,${y}^A0N,20,20^FD${val}^FS\n`;
      y += 26;
    }
  });
  y += 10;

  // Total deuda
  zpl += `^FO10,${y}^GB260,42,42,B,8^FS^FO26,${y + 10}^FR^A0N,24,24^FDTOTAL DEUDA^FS\n`;
  zpl += `^FO276,${y}^GB70,42,2,B,8^FS^FO290,${y + 10}^A0N,24,24^FDBs.^FS\n`;
  zpl += `^FO352,${y}^GB214,42,42,B,8^FS^FO390,${y + 10}^FR^A0N,26,26^FD${totalDeuda}^FS\n`;
  y += 52;

  // Cobros y reglamento
  zpl += `^FO10,${y}^GB556,3,3,B^FS\n`; y += 10;
  zpl += `^FO14,${y}^A0N,18,18^FDHORARIO DE COBROS: ${cfg.HORARIO_COBRO || 'SABADOS DE 17:00 a 19:00 hrs'}^FS\n`; y += 24;
  zpl += `^FO14,${y}^A0N,18,18^FDDIAS DE COBRO: ${cfg.DIAS_COBRO || ''}^FS\n`; y += 26;
  if (cfg.MOSTRAR_FECHA_NUEVA_LECTURA && cfg.FECHA_NUEVA_LECTURA) {
    zpl += `^FO14,${y}^A0N,18,18^FDPROXIMA LECTURA: ${cfg.FECHA_NUEVA_LECTURA}^FS\n`; y += 24;
  }
  zpl += `^FO10,${y}^GB556,2,2,B^FS\n`; y += 10;
  zpl += `^FO10,${y}^A0N,18,18^FB556,1,0,C^FDREGLAMENTO^FS\n`; y += 22;
  zpl += `^FO14,${y}^A0N,16,16^FD* MULTA DE 10 Bs POR MES VENCIDO^FS\n`; y += 20;
  zpl += `^FO14,${y}^A0N,16,16^FD* CORTE DE SERVICIO AL 3er MES ADEUDADO^FS\n`; y += 20;
  zpl += `^FO14,${y}^A0N,16,16^FD* RECONEXION DE SERVICIO 50 Bs. MULTA^FS\n`; y += 20;
  zpl += `^FO14,${y}^A0N,16,16^FD* RETIRO DE MEDIDOR AL 4to MES ADEUDADO^FS\n`; y += 30;

  zpl += `^LL${y + 20}\n^XZ`;
  return zpl;
}

async function imprimirZebra() {
  const s = socioActual();
  if (!s) return;

  const zpl = generarZPL(s);

  if (!navigator.bluetooth) {
    alert('Este navegador no soporta Web Bluetooth. Usa Chrome en Android o copia el ZPL.');
    return;
  }

  try {
    if (!state.btDevice || !state.btDevice.gatt.connected) {
      setStatus('Conectando Zebra…', '#fde68a');
      state.btDevice = await navigator.bluetooth.requestDevice({
        acceptAllDevices: true,
        optionalServices: ['00001101-0000-1000-8000-00805f9b34fb', '38eb4a80-c570-11e3-9507-0002a5d5c51b']
      });
      const server = await state.btDevice.gatt.connect();
      const services = await server.getPrimaryServices();
      for (const srv of services) {
        const chars = await srv.getCharacteristics();
        const writable = chars.find((c) => c.properties.write || c.properties.writeWithoutResponse);
        if (writable) {
          state.btCharacteristic = writable;
          break;
        }
      }
    }

    if (!state.btCharacteristic) throw new Error('No se encontró canal de escritura en la impresora.');

    const encoder = new TextEncoder();
    const data = encoder.encode(zpl);
    const chunkSize = 180;
    for (let i = 0; i < data.length; i += chunkSize) {
      await state.btCharacteristic.writeValue(data.slice(i, i + chunkSize));
    }
    setStatus('Impreso ✓', '#86efac');
  } catch (err) {
    setStatus('Error Zebra', '#fca5a5');
    alert('No se pudo imprimir por Bluetooth: ' + err.message);
  }
}

/* ============================================================
   5. MODAL DE CONFIGURACIÓN, CALENDARIO Y VISTA PREVIA
   ============================================================ */
function abrirConfig() {
  const cfg = state.configAviso;
  $('cfgPeriodo').value = cfg.PERIODO || '';
  $('cfgFecAnt').value = cfg.FECHA_LECTURA_ANTERIOR || '';
  $('cfgFecAct').value = cfg.FECHA_HORA_LECTURA || cfg.FECHA_LECTURA_ACTUAL || '';
  $('cfgMostrarNueva').checked = Boolean(cfg.MOSTRAR_FECHA_NUEVA_LECTURA);
  $('cfgFecNueva').value = cfg.FECHA_NUEVA_LECTURA || '';
  $('cfgHorario').value = cfg.HORARIO_COBRO || '';
  $('cfgLargo').value = cfg.LARGO_AVISO_MM || 120;

  state.diasCobroSel = String(cfg.DIAS_COBRO || '')
    .split(',')
    .map((x) => x.trim())
    .filter(Boolean);

  renderCalendario();
  renderChipsDias();
  $('avisoPreview').classList.add('hidden');
  $('configModal').classList.remove('hidden');
}

function renderCalendario() {
  const cal = $('calendarioCobro');
  cal.innerHTML = '';

  const header = document.createElement('div');
  header.className = 'cal-header';
  header.innerHTML = `
    <button class="mini-btn" id="calPrev">◀</button>
    <strong>${MESES[state.calMonth]} ${state.calYear}</strong>
    <button class="mini-btn" id="calNext">▶</button>
  `;
  cal.appendChild(header);

  const grid = document.createElement('div');
  grid.className = 'cal-grid';
  ['L', 'M', 'M', 'J', 'V', 'S', 'D'].forEach((d) => {
    const el = document.createElement('div');
    el.className = 'cal-dow';
    el.textContent = d;
    grid.appendChild(el);
  });

  const firstDay = new Date(state.calYear, state.calMonth, 1).getDay();
  const offset = firstDay === 0 ? 6 : firstDay - 1;
  const totalDays = new Date(state.calYear, state.calMonth + 1, 0).getDate();

  for (let i = 0; i < offset; i++) grid.appendChild(document.createElement('div'));

  for (let d = 1; d <= totalDays; d++) {
    const ds = String(d).padStart(2, '0');
    const el = document.createElement('div');
    el.className = 'cal-day' + (state.diasCobroSel.includes(ds) ? ' sel' : '');
    el.textContent = d;
    el.addEventListener('click', () => {
      if (state.diasCobroSel.includes(ds)) {
        state.diasCobroSel = state.diasCobroSel.filter((x) => x !== ds);
      } else {
        state.diasCobroSel.push(ds);
        state.diasCobroSel.sort();
      }
      renderCalendario();
      renderChipsDias();
    });
    grid.appendChild(el);
  }

  cal.appendChild(grid);
  $('calPrev').onclick = () => {
    state.calMonth--;
    if (state.calMonth < 0) { state.calMonth = 11; state.calYear--; }
    renderCalendario();
  };
  $('calNext').onclick = () => {
    state.calMonth++;
    if (state.calMonth > 11) { state.calMonth = 0; state.calYear++; }
    renderCalendario();
  };
}

function renderChipsDias() {
  const cont = $('diasCobroList');
  cont.innerHTML = '';
  state.diasCobroSel.forEach((ds) => {
    const chip = document.createElement('span');
    chip.className = 'chip';
    chip.innerHTML = `${ds} <button type="button">✕</button>`;
    chip.querySelector('button').onclick = () => {
      state.diasCobroSel = state.diasCobroSel.filter((x) => x !== ds);
      renderCalendario();
      renderChipsDias();
    };
    cont.appendChild(chip);
  });
}

async function guardarConfig() {
  const cfg = {
    PERIODO: $('cfgPeriodo').value.trim(),
    FECHA_LECTURA_ANTERIOR: $('cfgFecAnt').value.trim(),
    FECHA_LECTURA_ACTUAL: $('cfgFecAct').value.trim(),
    DIAS_COBRO: state.diasCobroSel.join(', '),
    HORARIO_COBRO: $('cfgHorario').value.trim(),
    FECHA_NUEVA_LECTURA: $('cfgFecNueva').value,
    MOSTRAR_FECHA_NUEVA_LECTURA: $('cfgMostrarNueva').checked,
    LARGO_AVISO_MM: Number($('cfgLargo').value) || 120
  };

  setStatus('Guardando config…', '#fde68a');
  try {
    const res = await fetch(API_URL, {
      method: 'POST',
      body: JSON.stringify({ accion: 'guardarConfigAviso', config: cfg })
    });
    const json = await res.json();
    if (json.ok) {
      Object.assign(state.configAviso, cfg);
      state.configAviso.FECHA_HORA_LECTURA = cfg.FECHA_LECTURA_ACTUAL;
      setStatus('Config guardada ✓', '#86efac');
      $('configModal').classList.add('hidden');
    } else {
      alert('No se pudo guardar: ' + json.error);
    }
  } catch (err) {
    alert('Error de conexión al guardar configuración.');
  }
}

function mostrarVistaPrevia() {
  const s = socioActual();
  const prev = $('avisoPreview');
  if (!s) return;

  const cfg = state.configAviso;
  let mesesHtml = '';
  (s.moroso.meses || []).forEach((m, i) => {
    if (Number(m) > 0) {
      mesesHtml += `<div class="aviso-line"><span>${state.nombresMeses[i] || 'MES'}</span><span>${m}</span></div>`;
    }
  });

  prev.innerHTML = `
    <h5>SISTEMA DE AGUA POTABLE "SAN MIGUEL 1"</h5>
    <div class="aviso-line"><span>AVISO DE COBRANZA</span><span class="aviso-bold">${cfg.PERIODO || ''}</span></div>
    <div class="aviso-dark aviso-big">${s.ruta.nombre} (${s.ruta.cod})</div>
    <div class="aviso-fecha">Fecha: ${cfg.FECHA_HORA_LECTURA || obtenerFechaHoraActualStr()}</div>
    <div class="aviso-line"><span>LECTURA ACTUAL</span><span class="aviso-bold">${s.datos.lecturaActual || '—'}</span></div>
    <div class="aviso-line"><span>LECTURA ANTERIOR</span><span>${s.datos.lecturaAnterior || '—'}</span></div>
    <div class="aviso-line aviso-dark"><span>CONSUMO: ${s.datos.m3 || 0} m3</span><span>Bs. ${s.datos.totalBs || 0}</span></div>
    <div class="aviso-line"><span>MORA</span><span>${s.datos.mora || 0}</span></div>
    <div class="aviso-line"><span>RECONEXION</span><span>${s.datos.reconexion || 0}</span></div>
    <div class="aviso-line aviso-bold"><span>TOTAL MES ACTUAL</span><span>Bs. ${s.datos.totalMes || 0}</span></div>
    <h5>MESES ADEUDADOS</h5>
    ${mesesHtml || '<div class="aviso-line"><span>Sin deuda anterior</span><span>0</span></div>'}
    <div class="aviso-line aviso-dark aviso-big"><span>TOTAL DEUDA</span><span>Bs. ${s.moroso.totalDeuda || 0}</span></div>
    <div><strong>Horario:</strong> ${cfg.HORARIO_COBRO || ''}</div>
    <div><strong>Días cobro:</strong> ${state.diasCobroSel.join(', ')}</div>
  `;
  prev.classList.remove('hidden');
}

/* ============================================================
   6. EVENTOS DE INTERFAZ Y TECLADO
   ============================================================ */
function enlazarEventos() {
  $('btnAnterior').addEventListener('click', () => {
    if (state.indexActual > 0) {
      state.indexActual--;
      renderSocioActual();
    }
  });

  $('btnSiguiente').addEventListener('click', () => {
    if (state.indexActual < state.ruta.length - 1) {
      state.indexActual++;
      renderSocioActual();
    }
  });

  $('keypad').addEventListener('click', (e) => {
    const btn = e.target.closest('.key');
    if (!btn) return;
    const key = btn.dataset.key;
    const inp = $('inpLectura');
    if (key === 'DEL') inp.value = '';
    else if (key === '⌫') inp.value = inp.value.slice(0, -1);
    else inp.value += key;
  });

  $('btnRegistrar').addEventListener('click', () => registrarLectura(false));
  $('btnImprimir').addEventListener('click', imprimirZebra);

  $('btnToggleSecciones').addEventListener('click', () => {
    const cont = $('seccionesCont');
    cont.classList.toggle('hidden');
    $('btnToggleSecciones').textContent = cont.classList.contains('hidden') ? '▸ SECCIONES' : '▾ SECCIONES';
  });

  $('btnConfig').addEventListener('click', abrirConfig);
  $('btnCerrarConfig').addEventListener('click', () => $('configModal').classList.add('hidden'));
  $('btnGuardarConfig').addEventListener('click', guardarConfig);
  $('btnVistaPreviaConfig').addEventListener('click', mostrarVistaPrevia);
}