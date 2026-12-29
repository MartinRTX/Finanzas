/* Finanzas v10.4 – que nada se registre dos veces: pagos fijos cada semana, reconocer un pago fijo aunque lo escribas a mano,
 * avisar de repetidos, no volver a registrar lo que borraste y la guía "¿Cómo lo registro?".
 * Se guarda en la hoja Config ("Fijos semanales" y "Automáticos borrados"), sin cambiar el Apps Script. Se carga después de automatico.js.
 */

/* ===================== Cada cuándo toca un pago fijo =====================
 * Config "Fijos semanales": { "<id del fijo>": 5 } (0 = domingo … 6 = sábado). Los demás son mensuales, y la quincena va por quincena.
 */
const NOMBRE_DIA = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
function diaSemanaFijo(f) {
  const t = configJSON('Fijos semanales', {}), d = t && typeof t === 'object' ? t[f.id] : null;
  return Number.isInteger(d) && d >= 0 && d <= 6 ? d : null;
}
const esSemanal = f => diaSemanaFijo(f) !== null;
const esQuincena = f => f.tipo === 'Ingreso' && !f.dia && !esSemanal(f) && (f.categoria === 'Sueldo' || /quincena|nomina|sueldo/i.test(sinAcentos(f.nombre)));
const diaDeSemana = k => new Date(k + 'T12:00:00').getDay();
// Periodo al que pertenece una fecha: tres días antes y tres después del día que toca, su quincena o su mes
function periodoFijo(f, fecha) {
  const ds = diaSemanaFijo(f);
  if (ds !== null) {
    const pasados = (diaDeSemana(fecha) - ds + 7) % 7, toca = sumarDias(fecha, pasados <= 3 ? -pasados : 7 - pasados);
    return { desde: sumarDias(toca, -3), hasta: sumarDias(toca, 3), nombre: 'esta semana' };
  }
  if (esQuincena(f)) { const q = rangoQuincena(fecha); return { desde: q.desde, hasta: q.hasta, nombre: 'esta quincena' }; }
  const mk = fecha.slice(0, 7);
  return { desde: mk + '-01', hasta: conDia(mk, 31), nombre: 'este mes' };
}
// El movimiento con que ya registraste ese pago fijo en su periodo (`salvo`: el que estás editando)
function movFijo(f, fecha, salvo) {
  const p = periodoFijo(f, fecha), q = esQuincena(f);
  return DATA.movs.find(m => m.id !== salvo && m.fecha >= p.desde && m.fecha <= p.hasta && (m.fijo === f.id || (q && m.tipo === 'Ingreso' && m.categoria === 'Sueldo'))) || null;
}
// Fechas en que toca un fijo semanal y que faltan por registrar (las de hace más de 3 días se dan por saltadas)
function semanasFijo(f, desde, hasta) {
  const ds = diaSemanaFijo(f), out = [], ini = sumarDias(hoy(), -3);
  if (ds === null) return out;
  let k = desde < ini ? ini : desde;
  k = sumarDias(k, (ds - diaDeSemana(k) + 7) % 7);
  for (; k <= hasta; k = sumarDias(k, 7)) if (!movFijo(f, k)) out.push(k);
  return out;
}
const montoPendiente = (f, desde, hasta) => esSemanal(f) ? r2(f.monto * semanasFijo(f, desde, hasta).length) : f.monto;
const montoAlMes = f => esSemanal(f) ? r2(f.monto * 52 / 12) : f.monto;
const textoCuando = f => esSemanal(f) ? 'Cada ' + NOMBRE_DIA[diaSemanaFijo(f)] : f.dia ? 'Día ' + f.dia : '';
function guardarSemanal(id, dia) {
  const t = configJSON('Fijos semanales', {}), todo = t && typeof t === 'object' && !Array.isArray(t) ? Object.assign({}, t) : {};
  if ((todo[id] === undefined ? null : todo[id]) === dia) return;
  if (dia === null) delete todo[id]; else todo[id] = dia;
  guardarConfigJSON('Fijos semanales', todo);
}

/* ===================== Reconocer un pago fijo =====================
 * Compara nombre, categoría, monto, cuenta y fecha con tus pagos fijos que faltan. Si no hay duda lo liga solo; si se parece, pregunta.
 */
const PALABRA_COMUN = /^(pago|pagos|seguro|mensual|semanal|familiar|premium|credito|debito|cuenta|tarjeta|plan|para|casa|prestamo|dinero|transferencia)$/;
function mismoNombre(fijo, desc) {
  const d = ' ' + sinAcentos(desc).replace(/[^a-z0-9]+/g, ' ').trim() + ' ', n = sinAcentos(fijo).replace(/[^a-z0-9]+/g, ' ').trim();
  if (n && d.includes(' ' + n + ' ')) return true;
  return n.split(' ').some(x => x.length >= 4 && !PALABRA_COMUN.test(x) && d.includes(' ' + x + ' '));
}
function parecidoFijo(f, m) {
  const dif = Math.abs(f.monto - m.monto), igual = dif < 0.01, cerca = dif <= Math.max(1, f.monto * 0.15);
  if (f.tipo !== m.tipo || !(m.monto > 0)) return 0;
  if (f.tipo === 'Traspaso') {
    const d = DATA.cuentas.find(c => c.nombre === f.aCuenta);
    return m.aCuenta !== f.aCuenta ? 0 : igual || (cerca && d && d.tipo === 'Préstamo') ? 2 : cerca ? 1 : 0;
  }
  const cat = m.categoria === f.categoria, nombre = mismoNombre(f.nombre, m.desc);
  if (esQuincena(f)) return cat && f.categoria === 'Sueldo' ? 2 : nombre && cerca ? 1 : 0;
  const cuenta = !f.cuenta || f.cuenta === m.cuenta;
  // Sin el nombre solo cuenta si todo lo demás coincide: monto exacto, categoría, cuenta y fecha
  const aTiempo = esSemanal(f) ? !!f.cuenta : f.dia ? Math.abs(+m.fecha.slice(8, 10) - f.dia) <= 6 : m.monto % 10 !== 0;
  if (cat && ((nombre && cerca) || (igual && cuenta && aTiempo))) return 2;
  return (nombre && (cerca || (cat && m.monto >= f.monto / 2 && m.monto <= f.monto * 2))) || (igual && cat && cuenta) ? 1 : 0;
}
// { f, seguro } del pago fijo que falta y al que más se parece, o null
function fijoDe(m) {
  if (!DATA || m.fijo || m.meses) return null;
  const l = DATA.fijos.filter(f => f.activo !== false && (f.tipo !== 'Traspaso' || fijoVigente(f))).map(f => ({ f, p: parecidoFijo(f, m), dif: Math.abs(f.monto - m.monto) }))
    .filter(x => x.p && !movFijo(x.f, m.fecha, m.id)).sort((a, b) => b.p - a.p || a.dif - b.dif);
  return l.length ? { f: l[0].f, seguro: l[0].p === 2 } : null;
}
function ligarFijo(m) { const x = fijoDe(m); return x && x.seguro ? Object.assign(m, { fijo: x.f.id }) : m; }
// En el formulario: a qué pago fijo se liga, y cómo cambiarlo
const movDeForm = () => ({ id: FORM.id || '', tipo: FORM.tipo, monto: parseMonto(FORM.monto), fecha: FORM.fecha, cuenta: FORM.cuenta || '', aCuenta: FORM.aCuenta || '', categoria: FORM.categoria || '',
  desc: FORM.desc || '', persona: FORM.persona || '', fijo: FORM.fijo || '', meses: usaMSI() ? 1 : null });
function htmlLiga() {
  if (!FORM || FORM.vista !== 'mov' || ['Gasto', 'Ingreso', 'Traspaso'].indexOf(FORM.tipo) < 0 || FORM.despues || FORM.dividir) return '';
  const b = (t, ...accion) => ' <button class="linkbtn" ' + al('click', ...accion) + '>' + t + '</button>';
  const f = FORM.fijo && DATA.fijos.find(x => x.id === FORM.fijo);
  if (f) return '📌 Cuenta como tu pago fijo <b>' + esc(f.nombre) + '</b>.' + b('Quitar', 'soltarFijo');
  if (FORM.fijo || FORM.sinFijo) return '';
  const x = fijoDe(movDeForm());
  if (!x) return '';
  return x.seguro && !FORM.id ? '📌 Se contará como tu pago fijo <b>' + esc(x.f.nombre) + '</b>.' + b('No es ese', 'soltarFijo') : '📌 ¿Es tu pago fijo <b>' + esc(x.f.nombre) + '</b>?' + b('Sí, es ese', 'setForm', 'fijo', x.f.id);
}
function verLiga() { const e = $('ligaFijo'); if (e) e.innerHTML = htmlLiga(); }
function soltarFijo() { FORM.sinFijo = true; setForm('fijo', ''); }

/* ===================== Repetidos ===================== */
// Lo mismo que ya registraste: mismo tipo y monto con un día de diferencia (en cualquier cuenta: a veces se elige otra por error).
// También un gasto o ingreso que en realidad es un traspaso que ya está (un pago de tarjeta avisa dos veces: sale de una cuenta y llega a otra).
function movIgual(m, todos) {
  const mismo = (a, b) => Math.abs(a - b) < 0.01, cerca = x => { const d = Math.abs(difDias(x.fecha, m.fecha)); return d === 0 || (d === 1 && (todos || m.monto >= 100)); };
  const total = x => x.tipo === 'Gasto' ? r2(x.monto + partesDe(x.id).reduce((s, p) => s + p.monto, 0)) : x.monto;
  const l = DATA.movs.filter(x => x.id !== m.id && cerca(x));
  const igual = l.find(x => x.tipo === m.tipo && (mismo(x.monto, m.monto) || mismo(total(x), m.monto)) && (x.persona || '') === (m.persona || '') &&
    (m.tipo !== 'Traspaso' || (x.cuenta === m.cuenta && x.aCuenta === m.aCuenta)));
  if (igual) return { x: igual };
  if (m.monto < 100) return null;
  // Pasar dinero a una cuenta y gastar lo mismo desde ahí es normal: solo cuenta la cuenta de donde salió
  const toca = (t, g) => mismo(t.monto, g.monto) && (g.tipo === 'Gasto' ? t.cuenta === g.cuenta : g.tipo === 'Ingreso' && t.aCuenta === g.cuenta);
  const cruzado = l.find(x => m.tipo === 'Traspaso' ? toca(m, x) : x.tipo === 'Traspaso' && toca(x, m));
  return cruzado ? { x: cruzado, cruzado: true } : null;
}
// Texto del aviso antes de guardar, o '' si no se parece a nada
function avisoRepetido(m) {
  if (!DATA || !(m.monto > 0) || m.tipo === 'Ajuste') return '';
  const f = DATA.fijos.find(x => x.activo !== false && (m.fijo ? x.id === m.fijo : !m.meses && parecidoFijo(x, m) === 2) && movFijo(x, m.fecha, m.id));
  if (f) { const y = movFijo(f, m.fecha, m.id); return 'Ya registraste ' + f.nombre + ' ' + (periodoFijo(f, hoy()).desde === periodoFijo(f, m.fecha).desde ? periodoFijo(f, hoy()).nombre : 'en ese periodo') + ' (' + money(y.monto) + ', ' + fechaCorta(y.fecha) + ').'; }
  const r = movIgual(m); if (!r) return '';
  const x = r.x, dia = x.fecha === hoy() ? 'hoy' : 'el ' + fechaCorta(x.fecha);
  if (r.cruzado) return x.tipo === 'Traspaso' ? 'Ese monto ya está como traspaso de ' + x.cuenta + ' a ' + x.aCuenta + ' (' + dia + '). Pagar una tarjeta o pasar dinero no es gasto ni ingreso.'
    : 'Ese monto ya está como ' + x.tipo.toLowerCase() + ' (' + (x.desc || x.categoria) + ', ' + dia + '). Si es el mismo dinero, borra ese y deja el traspaso.';
  return 'Ya hay uno igual ' + dia + ': ' + money(x.monto) + (x.desc || x.categoria ? ', ' + (x.desc || x.categoria) : '') + (x.cuenta ? ', con ' + x.cuenta : '') + '.';
}
// Se guarda hasta el segundo intento (barra rápida y favoritos). `clave` identifica lo que estás guardando
let REPETIDO_OK = { clave: '', t: 0 };
function frenarRepetido(clave, ms) {
  const a = ms.map(avisoRepetido).find(Boolean);
  if (!a || (REPETIDO_OK.clave === clave && Date.now() - REPETIDO_OK.t < 60000)) { REPETIDO_OK = { clave: '', t: 0 }; return false; }
  REPETIDO_OK = { clave, t: Date.now() }; vibrar([20, 40, 20]);
  toast(a + ' Si es otro, repítelo.', null, 6000);
  return true;
}

/* ===================== Lo que borras no regresa =====================
 * Config "Automáticos borrados": ["auto:2026-12-13|BBVA Oro", "rend:2026-12-28|Revolut"]. Un pago único programado se quita de su lista.
 */
const borradosAuto = () => { const l = configJSON('Automáticos borrados', []); return Array.isArray(l) ? l.filter(x => typeof x === 'string') : []; };
const marcaBorrado = m => /^auto:/.test(m.fijo || '') ? m.fijo + '|' + m.aCuenta : /^rend:/.test(m.fijo || '') ? 'rend:' + m.fecha + '|' + m.cuenta : '';
const rendBorrado = cuenta => borradosAuto().filter(x => /^rend:/.test(x) && x.slice(16) === cuenta).reduce((a, x) => (x.slice(5, 15) > a ? x.slice(5, 15) : a), '');
// Al borrar un movimiento que la app registró sola. Regresa cómo deshacerlo, o null si lo registraste tú
function olvidarAutomatico(m) {
  if (/^unico:/.test(m.fijo || '')) {
    const antes = configJSON('Pagos únicos', []), id = m.fijo.replace(/^unico:|:f$/g, '');
    if (!Array.isArray(antes) || !antes.some(p => p && String(p.id) === id)) return null;
    guardarConfigJSON('Pagos únicos', antes.filter(p => !p || String(p.id) !== id));
    return () => guardarConfigJSON('Pagos únicos', antes);
  }
  const marca = marcaBorrado(m), antes = borradosAuto();
  if (!marca) return null;
  guardarConfigJSON('Automáticos borrados', antes.filter(x => x !== marca).concat(marca).slice(-30));
  return () => guardarConfigJSON('Automáticos borrados', antes);
}

/* ===================== Guía "¿Cómo lo registro?" ===================== */
const COMO = [
  ['Lo de todos los días', [
    ['🛒', 'Compré algo', 'Es un <b>Gasto</b>. Elige con qué pagaste, aunque sea tarjeta de crédito: cuenta el día que lo compras, no cuando pagas la tarjeta.', { tipo: 'Gasto' }],
    ['💰', 'Me cayó dinero', 'Es un <b>Ingreso</b>: tu quincena, un trabajo extra, un regalo. Si es alguien que te paga lo que te debía, va en Personas.', { tipo: 'Ingreso' }],
    ['📌', 'Pagué algo que se repite', 'Spotify, el préstamo, lo de cada semana. Agrégalo una vez en <b>Análisis → Este mes → Pagos fijos</b>. Después regístralo ahí o escríbelo normal: la app lo reconoce y te lo dice antes de guardar.', null]]],
  ['Tarjetas y cuentas', [
    ['💳', 'Pagué una tarjeta o el préstamo', 'Es un <b>Traspaso</b> de tu cuenta a la tarjeta. No es gasto: las compras ya se contaron cuando las hiciste.', { tipo: 'Traspaso' }],
    ['🔁', 'Pasé dinero entre mis cuentas', 'Un solo <b>Traspaso</b>, también si sacas efectivo del cajero. Si tus bancos te mandan dos avisos, descarta los dos.', { tipo: 'Traspaso' }],
    ['🗓️', 'Compré a meses sin intereses', 'Un <b>Gasto</b> por el <b>total</b>, una sola vez, con "A meses sin intereses". Las mensualidades se reparten solas; no las registres.', { tipo: 'Gasto', op: 'msi' }]]],
  ['Con otras personas', [
    ['🍕', 'Pagué algo entre varios', 'Un <b>Gasto</b> por el total con <b>Compartido con alguien</b>: tu parte es gasto y lo demás queda como que te lo deben.', { tipo: 'Gasto', op: 'dividir' }],
    ['🤝', 'Presté dinero o me pagaron', 'En <b>Personas</b>: "Le presté" o "Me pagó". No cuenta como gasto ni como ingreso, solo cambia lo que te deben.', { tipo: 'Me pagaron' }],
    ['↩️', 'Me devolvieron una compra', 'En <b>Ingreso</b> activa <b>Es un reembolso</b> y elige la misma categoría de la compra, para que baje ese gasto.', { tipo: 'Reembolso' }]]],
  ['No los registres a mano', [
    ['📈', 'Rendimientos de tu ahorro', 'Entran solos cada 7 días con un estimado. Si no coinciden con tu banco, usa <b>Cuadrar</b> en Cuentas.', null],
    ['📆', 'Pagos únicos programados', 'Entran solos en su fecha. Si uno salió mal, corrígelo; si lo borras, ya no vuelve a aparecer.', null],
    ['🏦', 'Tarjetas domiciliadas', 'Si le pusiste a tu tarjeta de qué cuenta se cobra, el pago se registra solo en la fecha límite.', null]]]
];
function abrirComo() {
  if (FORM && FORM.vista === 'mov') { if ($('fMonto')) FORM.monto = $('fMonto').value; if ($('fDesc')) FORM.desc = $('fDesc').value; }
  FORM = { vista: 'como', volver: FORM && (FORM.vista === 'mov' || FORM.vista === 'ajustes') ? FORM : null };
  abrirHoja(); pintarHoja(); $('sheet').scrollTop = 0; enfocarTitulo();
}
function hojaComo() {
  return titulo('¿Cómo lo registro?') + COMO.map((g, i) => '<div class="fl">' + g[0] + '</div><div class="list">' + g[1].map((x, j) => '<details class="como"><summary><span aria-hidden="true">' + x[0] + '</span>' + x[1] + '</summary><p>' + x[2] + '</p>' +
      (x[3] ? '<button class="btn sm ghost" ' + al('click', 'registrarComo', i, j) + '>Registrar así</button>' : '') + '</details>').join('') + '</div>').join('') +
    '<div class="actbar">' + (FORM.volver ? '<button class="btn" ' + al('click', 'volverComo') + '>Volver</button>' : '<button class="btn ghost" ' + al('click', 'cerrarHoja') + '>Cerrar</button>') + '</div>';
}
function volverComo() { FORM = FORM.volver; pintarHoja(); $('sheet').scrollTop = 0; enfocarTitulo(); }
// Lo que ya habías escrito (monto, descripción, fecha) se conserva; solo cambia el tipo
function registrarComo(i, j) {
  const o = COMO[i][1][j][3], v = FORM.volver && FORM.volver.vista === 'mov' ? FORM.volver : null;
  if (v) { FORM = v; if (v.tipo !== o.tipo) setForm('tipo', o.tipo); }
  else { LS.del('fin_draft'); FORM = null; abrirRegistro({ tipo: o.tipo }); }
  if (o.op) FORM[o.op] = true;
  if (o.op === 'msi') { FORM.dividir = false; const c = DATA.cuentas.find(x => x.nombre === FORM.cuenta); if (!c || c.tipo !== 'Crédito') FORM.cuenta = (activas().find(x => x.tipo === 'Crédito') || {}).nombre || FORM.cuenta; }
  if (o.op === 'dividir') FORM.msi = false;
  pintarHoja(); $('sheet').scrollTop = 0; enfocarTitulo();
}
