/* Finanzas v10.6 – todo lo que la app cuenta por su lado se ve y se edita en una pantalla, y no se duplica con lo que registras.
 * No guarda nada propio: junta los pagos fijos, los de una vez, lo que esperas recibir, promesas, tarjetas y rendimientos. Se carga después de fijos.js.
 */

/* ===================== Ya lo registraste tú ===================== */
const nombreParecido = (a, b) => !!a && !!b && (mismoNombre(a, b) || mismoNombre(b, a));
// Un pago programado de una vez que ya registraste a mano (hasta 7 días antes o después): se liga a ese en vez de repetirlo
function pagoYaHecho(p) {
  return DATA.movs.find(m => !m.fijo && !(m.meses > 1) && m.tipo === p.tipo && Math.abs(m.monto - p.monto) < 1 && Math.abs(difDias(m.fecha, p.fecha)) <= 7 &&
    (p.tipo === 'Traspaso' ? m.aCuenta === p.aCuenta : m.cuenta === p.cuenta && (m.categoria === p.categoria || nombreParecido(p.desc, m.desc)))) || null;
}
// Un ingreso que esperabas y ya cayó (hasta 10 días antes): deja de contar en lo que falta
function ingresoYaLlego(x) {
  return DATA.movs.some(m => m.tipo === 'Ingreso' && m.categoria !== 'Rendimientos' && difDias(m.fecha, x.f) <= 10 && difDias(m.fecha, x.f) >= 0 &&
    ((Math.abs(m.monto - x.m) < 1 && m.categoria !== 'Sueldo') || (nombreParecido(x.d, m.desc) && Math.abs(m.monto - x.m) <= x.m * 0.25)));
}
const ingresosPorLlegar = () => ingresosEsperados().filter(x => x.f >= hoy() && !ingresoYaLlego(x));

/* ===================== Ya lo tienes programado =====================
 * Antes de crear algo nuevo busca si ya existe algo igual. Regresa { txt, abrir: [función, …argumentos] } o null.
 */
function programadoIgual(o) {
  const igual = m => Math.abs(m - o.monto) < 0.01, mitad = m => m >= o.monto / 2 && m <= o.monto * 2;
  const f = DATA.fijos.find(x => x.id !== o.id && x.id !== o.salvoFijo && x.tipo === o.tipo && (
    o.tipo === 'Traspaso' ? o.clase === 'fijo' && x.aCuenta === o.aCuenta
      : (o.clase === 'fijo' && o.tipo === 'Ingreso' && x.categoria === 'Sueldo' && o.categoria === 'Sueldo') || (nombreParecido(x.nombre, o.nombre) && mitad(x.monto)) || (igual(x.monto) && (!o.categoria || x.categoria === o.categoria))));
  if (f) return { txt: 'Ya tienes el pago fijo ' + f.nombre + ' (' + money(f.monto) + (textoCuando(f) ? ', ' + textoCuando(f).toLowerCase() : '') + ')' + (f.activo === false ? ', está pausado.' : '.'), abrir: ['abrirFijo', f.id] };
  const u = pagosUnicos().find(x => x.id !== o.id && x.tipo === o.tipo && !movDeUnico(x) && (o.tipo === 'Traspaso' ? x.aCuenta === o.aCuenta && igual(x.monto) : (nombreParecido(x.desc, o.nombre) && mitad(x.monto)) || (igual(x.monto) && x.categoria === o.categoria)));
  if (u) return { txt: 'Ya tienes programado ' + (u.desc || 'un pago') + ' (' + money(u.monto) + ', ' + fechaCorta(u.fecha) + ').', abrir: ['abrirPagoUnico', u.id] };
  const e = o.tipo === 'Ingreso' && ingresosPorLlegar().find(x => x.id !== o.id && (igual(x.m) || (nombreParecido(x.d, o.nombre) && mitad(x.m))));
  return e ? { txt: 'Ya anotaste que esperas ' + e.d + ' (' + money(e.m) + ', ' + fechaCorta(e.f) + ').', abrir: ['abrirIngresoEsperado', e.id] } : null;
}
// Frena el primer intento de guardar algo nuevo que ya existe; el segundo lo guarda
function frenarProgramado(o) {
  const clave = [o.tipo, o.nombre, o.monto, o.categoria, o.aCuenta].join('|');
  if (o.id || FORM.confirmado === clave) return false;
  const y = programadoIgual(o); if (!y) return false;
  FORM.confirmado = clave; FORM.abrirIgual = y.abrir;
  FORM.err = y.txt + ' Si creas otro, se cuentan los dos. Si es aparte, toca Guardar otra vez.';
  vibrar([20, 40, 20]); pintarHoja();
  return true;
}
const htmlErrorIgual = () => !FORM.err ? '' : '<div class="note red" style="margin-top:12px" role="alert">' + esc(FORM.err) + '</div>' +
  (FORM.abrirIgual && FORM.confirmado ? '<button class="btn ghost block" style="margin-top:8px" ' + al('click', ...FORM.abrirIgual) + '>Editar el que ya tengo</button>' : '');

/* ===================== Todo lo programado ===================== */
function abrirProgramado() { FORM = { vista: 'programado' }; abrirHoja(); pintarHoja(); $('sheet').scrollTop = 0; enfocarTitulo(); }
function hojaProgramado() {
  const fila = (ic, t, sub, monto, accion, cls) => '<button class="mv" ' + accion + '><span class="ic" aria-hidden="true">' + ic + '</span><span class="tx"><div class="d1">' + esc(t) + '</div><div class="d2">' + esc(sub) + '</div></span>' +
    (monto ? '<span class="m num' + (cls ? ' ' + cls : '') + '">' + monto + '</span>' : '') + '</button>';
  const grupo = (t, filas, agregar) => filas.length || agregar ? '<h2>' + t + (agregar ? '<button class="more" ' + agregar + '>Agregar</button>' : '') + '</h2><div class="list">' + (filas.join('') || '<div class="empty">Nada por ahora.</div>') + '</div>' : '';
  const cent = v => money(v, v % 1 === 0), mk = hoy().slice(0, 7);
  let h = titulo('Todo lo programado') + '<p class="hint" style="margin-top:-4px">Esto es lo que la app cuenta sin que lo registres cada vez. Toca cualquiera para cambiarlo, pausarlo o borrarlo.</p>';
  h += grupo('Pagos e ingresos fijos', DATA.fijos.slice().sort((a, b) => (b.activo !== false) - (a.activo !== false)).map(f => fila(f.tipo === 'Ingreso' ? '💰' : f.tipo === 'Traspaso' ? '🏦' : esc(ICONO[f.categoria] || '📌'), f.nombre,
    f.activo === false ? 'Pausado, no cuenta' : !fijoVigente(f) ? 'Ya terminaste de pagarlo' : (textoCuando(f) || 'Cada mes, sin día') + (enDiaHabil(f) ? ', se adelanta si es inhábil' : ''), (f.tipo === 'Ingreso' ? '+' : '') + cent(f.monto), al('click', 'abrirFijo', f.id), f.tipo === 'Ingreso' ? 'in' : '')), al('click', 'abrirFijo'));
  h += grupo('Pagos de una sola vez', pagosUnicos().filter(p => !movDeUnico(p)).map(p => fila('📆', p.desc || 'Pago', fechaLarga(p.fecha) + ', se registra solo', cent(p.monto), al('click', 'abrirPagoUnico', p.id))), al('click', 'abrirPagoUnico'));
  h += grupo('Ingresos extra que esperas', ingresosPorLlegar().map(x => fila('🎁', x.d, fechaLarga(x.f), '+' + cent(x.m), al('click', 'abrirIngresoEsperado', x.id), 'in')), al('click', 'abrirIngresoEsperado'));
  h += grupo('Te prometieron pagar', promesas().map(estadoPromesa).filter(e => e.pendiente > 0.004).map(e => fila('🤝', e.pr.persona, e.items.filter(x => !x.hecho).map(x => fechaCorta(x.f)).join(', '), '+' + cent(e.pendiente), al('click', 'abrirPromesa', e.pr.persona, e.pr.id), 'in')));
  const planes = [];
  activas().filter(c => c.tipo === 'Crédito').forEach(c => planesDe(c).forEach(p => {
    const l = Object.keys(p.pagos).filter(m => (c.diaPago ? conDia(m, c.diaPago) >= hoy() : m >= mk)).sort(); if (!l.length) return;
    planes.push(fila('💳', p.desc || 'Pagos a meses', c.nombre + ', ' + (l.length === 1 ? nombreMes(l[0]) : l.length + ' pagos hasta ' + nombreMes(l[l.length - 1])), cent(r2(l.reduce((s, m) => s + p.pagos[m], 0))), al('click', 'abrirPlanPago', c.nombre, p.id)));
  }));
  h += grupo('Pagos a meses que anotaste por tarjeta', planes);
  h += grupo('Rendimientos', activas().filter(c => tasasRend(c.nombre).length).map(c => fila('📈', c.nombre, textoTasa(tasaEn(tasasRend(c.nombre), hoy()) || tasasRend(c.nombre)[0]) + ', cada ' + DIAS_REND + ' días', '', al('click', 'abrirRendimiento', c.nombre))));
  h += grupo('Tarjetas que se cobran solas', activas().filter(c => c.tipo === 'Crédito' && c.domiciliado).map(c => fila('🏦', c.nombre, 'Se paga desde ' + c.domiciliado, '', al('click', 'abrirCuenta', c.nombre))));
  h += grupo('Lo que piensas abonar a deudas', [fila('🎯', 'Abono al mes', 'Para tu plan y tu quincena', abonoMensual() ? cent(abonoMensual()) : 'Sin poner', al('click', 'abrirPlan'))]);
  const bor = borradosAuto();
  if (bor.length) h += '<details class="arch"><summary>Lo que borraste y ya no se registra solo (' + bor.length + ')</summary><div class="card" style="padding:4px 16px">' + bor.map(x => '<div class="qrow"><span>' + (/^rend:/.test(x) ? 'Rendimientos' : 'Pago domiciliado') + ' de ' + esc(x.split('|')[1] || '') +
    '<br><span class="muted">' + esc(fechaLarga(x.slice(5, 15))) + '</span></span><button class="linkbtn" ' + al('click', 'permitirBorrado', x) + '>Permitir otra vez</button></div>').join('') + '</div></details>';
  return h + '<div class="actbar"><button class="btn ghost" ' + al('click', 'cerrarHoja') + '>Cerrar</button></div>';
}
function permitirBorrado(x) { guardarConfigJSON('Automáticos borrados', borradosAuto().filter(y => y !== x)); pintarHoja(); toast('Listo, se puede registrar otra vez'); }
