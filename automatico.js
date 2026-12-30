/* Finanzas v9 – lo que la app registra sola: rendimientos estimados de tus cuentas de ahorro (con tasas que cambian
 * por fecha y con tope) y pagos únicos programados que se cobran solos en su fecha.
 * Todo se guarda en la hoja Config ("Rendimientos" y "Pagos únicos"), sin cambiar el Apps Script. Se carga después de plan.js.
 */

/* ===================== Rendimientos =====================
 * Config "Rendimientos": { "Revolut": [{ desde: "2026-12-02", tasa: 15, tope: 25000, tasa2: 7 }] }
 * `tasa` es % anual hasta `tope`; lo que pase del tope gana `tasa2` (sin tope, todo gana `tasa`).
 * Cada cambio de tasa es una entrada nueva con su fecha: los días de antes se siguen calculando con la tasa de antes.
 * Cada día gana sobre el saldo con que cerró y el banco lo deposita al día siguiente.
 */
const DIAS_REND = 7;        // cada cuántos días se registran solos
function tasasRend(cuenta) {
  const t = configJSON('Rendimientos', {}), l = t && typeof t === 'object' && Array.isArray(t[cuenta]) ? t[cuenta] : [];
  return l.filter(x => x && DIA_RE.test(x.desde) && isFinite(+x.tasa) && +x.tasa >= 0 && +x.tasa < 100)
    .map(x => ({ desde: x.desde, tasa: +x.tasa, tope: +x.tope > 0 ? +x.tope : null, tasa2: +x.tasa2 > 0 && +x.tasa2 < 100 ? +x.tasa2 : 0 }))
    .sort((a, b) => (a.desde < b.desde ? -1 : a.desde > b.desde ? 1 : 0));
}
const tasaEn = (l, f) => l.reduce((t, x) => (x.desde <= f ? x : t), null);
function interesDia(s, t) {
  if (!t || !(s > 0)) return 0;
  const base = t.tope ? Math.min(s, t.tope) : s, resto = t.tope ? Math.max(0, s - t.tope) : 0;
  return (base * t.tasa + resto * t.tasa2) / 100 / 365;
}
const textoTasa = t => t.tasa + '%' + (t.tope ? ' hasta ' + money(t.tope, true) + (t.tasa2 ? ', ' + t.tasa2 + '% lo demás' : ', lo demás no gana') : '');
const catRend = () => (catsIngreso().find(c => c.nombre === 'Rendimientos') || {}).nombre;
// Fecha del último depósito de rendimientos registrado en la cuenta (o de uno que borraste, para no volver a registrarlo)
function ultimoRend(c) {
  return DATA.movs.filter(m => m.cuenta === c.nombre && m.tipo === 'Ingreso' && m.categoria === 'Rendimientos').reduce((a, m) => (m.fecha > a ? m.fecha : a), rendBorrado(c.nombre));
}
// Lo que ganaste y todavía no registras: desde el día del último depósito hasta ayer (lo deposita hoy)
function rendPendiente(c) {
  const l = tasasRend(c.nombre);
  if (!l.length) return null;
  const hasta = sumarDias(hoy(), -1);
  let desde = ultimoRend(c) || l[0].desde;
  if (desde < l[0].desde) desde = l[0].desde;
  if (desde < c.fechaCorte) desde = c.fechaCorte;
  if (difDias(desde, hasta) > 92) desde = sumarDias(hasta, -92);      // nunca más de 3 meses hacia atrás
  let total = 0, dias = 0;
  for (let f = desde; f <= hasta; f = sumarDias(f, 1)) { total += interesDia(saldo(c, f), tasaEn(l, f)); dias++; }
  return { desde, hasta, dias, monto: r2(total), tasa: tasaEn(l, hoy()) };
}
function movRend(c, p) {
  return { id: uid(), fecha: hoy(), tipo: 'Ingreso', monto: p.monto, cuenta: c.nombre, aCuenta: '', categoria: catRend(),
           desc: 'Rendimientos ' + c.nombre + ' (estimado, ' + fechaCorta(p.desde) + ' al ' + fechaCorta(p.hasta) + ')', registrado: Date.now(), persona: '', fijo: 'rend:' + p.hasta, meses: null };
}
// Al abrir la app: si ya pasaron DIAS_REND días sin registrar rendimientos, los registra con lo estimado
function rendimientosSolos() {
  if (!DATA || !catRend()) return;
  DATA.cuentas.filter(c => !esDeuda(c) && !c.archivada).forEach(c => {
    const p = rendPendiente(c);
    if (!p || p.dias < DIAS_REND || p.monto < 0.01) return;
    if (DATA.movs.some(m => m.cuenta === c.nombre && m.fijo === 'rend:' + p.hasta)) return;
    encolar('guardarMov', [movRend(c, p)], true);
    toast('Registré ' + money(p.monto) + ' de rendimientos de ' + c.nombre + ' (estimado)');
  });
}
function registrarRendAhora(n) {
  const c = DATA.cuentas.find(x => x.nombre === n), p = c && rendPendiente(c);
  if (!p || p.monto < 0.01 || !catRend()) return;
  const m = movRend(c, p);
  encolar('guardarMov', [m]);
  pintarHoja();
  toast('Registré ' + money(p.monto) + ' de rendimientos', { txt: 'Deshacer', fn: () => { encolar('borrarMov', [m.id]); pintarHoja(); } });
}
// Tarjeta en el detalle de la cuenta
function htmlRendimientos(c) {
  const l = tasasRend(c.nombre);
  if (!l.length) return c.tipo === 'Ahorro' && catRend() ? '<div class="card"><div class="t1">📈 Rendimientos</div><div class="muted" style="margin:4px 0 8px">Ponle su tasa y la app registra sola lo que ganas cada ' + DIAS_REND + ' días. Cuando cuadres, se corrige con lo real.</div>' +
    '<button class="btn sm ghost" ' + al('click', 'abrirRendimiento', c.nombre) + '>Poner tasa</button></div>' : '';
  const p = rendPendiente(c), t = tasaEn(l, hoy()) || l[l.length - 1];
  return '<div class="card"><div class="t1">📈 Rendimientos</div>' +
    '<div class="qrow"><span>Desde el ' + fechaCorta(t.desde) + '</span><b>' + esc(textoTasa(t)) + '</b></div>' +
    '<div class="qrow"><span>Ganas al día (aprox.)</span><b class="num green">' + money(interesDia(saldo(c), t)) + '</b></div>' +
    (p && p.dias ? '<div class="qrow"><span>Sin registrar (' + p.dias + (p.dias === 1 ? ' día' : ' días') + ', desde el ' + fechaCorta(p.desde) + ')</span><b class="num">' + money(p.monto) + '</b></div>' : '') +
    '<div class="muted" style="margin:4px 0 8px">Se registran solos cada ' + DIAS_REND + ' días. Es un estimado: cuando cuadres con tu banco, la diferencia se registra como rendimientos reales.</div>' +
    '<div class="row" style="gap:8px">' + (p && p.monto >= 0.01 ? '<button class="btn sm" ' + al('click', 'registrarRendAhora', c.nombre) + '>Registrar ahora</button>' : '') +
    '<button class="btn sm ghost" ' + al('click', 'abrirRendimiento', c.nombre) + '>Cambiar tasa</button></div></div>';
}
function abrirRendimiento(n) {
  const l = tasasRend(n), t = l[l.length - 1];
  FORM = { vista: 'rendimiento', nombre: n, tasa: t ? String(t.tasa) : '', tope: t && t.tope ? String(t.tope) : '', tasa2: t && t.tasa2 ? String(t.tasa2) : '', desde: hoy(), err: '' };
  abrirHoja(); pintarHoja(); enfocarTitulo();
}
function hojaRendimiento() {
  const l = tasasRend(FORM.nombre);
  let h = titulo('Rendimientos de ' + esc(FORM.nombre));
  h += '<div class="fl"><label for="fTasa">Tasa anual (%)</label></div><input id="fTasa" class="inp" inputmode="decimal" placeholder="Ej. 15" value="' + esc(FORM.tasa) + '" ' + al('input', 'campoForm', 'tasa') + '>';
  h += '<div class="fl"><label for="fTope">Solo hasta este saldo (opcional)</label></div><input id="fTope" class="inp" inputmode="decimal" placeholder="Ej. 25000 (vacío si todo gana lo mismo)" value="' + esc(FORM.tope) + '" ' + al('input', 'campoForm', 'tope') + '>';
  h += '<div class="fl"><label for="fTasa2">Tasa de lo que pase de ese saldo (%)</label></div><input id="fTasa2" class="inp" inputmode="decimal" placeholder="Ej. 7 (vacío si no gana)" value="' + esc(FORM.tasa2) + '" ' + al('input', 'campoForm', 'tasa2') + '>';
  h += '<div class="fl"><label for="fDesdeR">Desde</label></div><input id="fDesdeR" class="inp" type="date" value="' + esc(FORM.desde) + '" ' + al('change', 'campoForm', 'desde') + '>';
  h += '<p class="hint">Si tu banco cambia la tasa, pon la nueva con la fecha en que cambió: los días de antes se siguen calculando con la tasa de antes.</p>';
  if (l.length) h += '<div class="fl">Tasas que has tenido</div><div class="card" style="padding:4px 16px">' + l.slice().reverse().map(t =>
    '<div class="qrow"><span>Desde el ' + esc(fechaLarga(t.desde)) + '<br><span class="muted">' + esc(textoTasa(t)) + '</span></span><button class="linkbtn" ' + al('click', 'quitarTasa', t.desde) + '>Quitar</button></div>').join('') + '</div>';
  if (FORM.err) h += '<div class="note red" style="margin-top:12px" role="alert">' + esc(FORM.err) + '</div>';
  h += '<div class="actbar"><button class="btn ghost" ' + al('click', 'cerrarHoja') + '>Cerrar</button><button class="btn" ' + al('click', 'guardarTasa') + '>Guardar</button></div>';
  return h;
}
function guardarTodasTasas(cuenta, l) {
  const t = configJSON('Rendimientos', {}), todo = t && typeof t === 'object' && !Array.isArray(t) ? t : {};
  if (l.length) todo[cuenta] = l.map(x => Object.assign({ desde: x.desde, tasa: x.tasa }, x.tope ? { tope: x.tope, tasa2: x.tasa2 || 0 } : {}));
  else delete todo[cuenta];
  guardarConfigJSON('Rendimientos', todo);
}
function guardarTasa() {
  const tasa = parseMonto(FORM.tasa), tope = parseMonto(FORM.tope), tasa2 = parseMonto(FORM.tasa2);
  if (!(tasa > 0 && tasa < 100)) { FORM.err = 'Escribe la tasa anual, por ejemplo 15.'; return pintarHoja(); }
  if (FORM.tasa2 && !(tasa2 >= 0 && tasa2 < 100)) { FORM.err = 'La segunda tasa no es válida.'; return pintarHoja(); }
  if (!DIA_RE.test(FORM.desde)) { FORM.err = 'Elige desde cuándo.'; return pintarHoja(); }
  const l = tasasRend(FORM.nombre).filter(x => x.desde !== FORM.desde);
  l.push({ desde: FORM.desde, tasa: r2(tasa), tope: tope > 0 ? r2(tope) : null, tasa2: tope > 0 && tasa2 > 0 ? r2(tasa2) : 0 });
  l.sort((a, b) => (a.desde < b.desde ? -1 : 1));
  guardarTodasTasas(FORM.nombre, l);
  const n = FORM.nombre;
  cerrarHoja(); toast('Tasa guardada');
  setTimeout(() => abrirDetalle(n), 300);
}
function quitarTasa(desde) {
  guardarTodasTasas(FORM.nombre, tasasRend(FORM.nombre).filter(x => x.desde !== desde));
  pintarHoja();
}

/* ===================== Pagos únicos programados =====================
 * Config "Pagos únicos": [{ id, fecha, tipo: "Gasto" | "Traspaso", monto, cuenta, aCuenta, categoria, desc, fuera, apagarFijo }]
 * En su fecha se registran solos (fijo "unico:<id>", o "unico:<id>:f" si no cuenta en el presupuesto) y, si eliges
 * un pago fijo, lo pausan (por ejemplo, el seguro mensual cuando lo pagas de contado).
 */
function pagosUnicos() {
  const l = configJSON('Pagos únicos', []);
  return (Array.isArray(l) ? l : []).filter(p => p && p.id && DIA_RE.test(p.fecha) && parseMonto(p.monto) > 0 && p.cuenta && (p.tipo === 'Gasto' || p.tipo === 'Traspaso'))
    .map(p => ({ id: String(p.id), fecha: p.fecha, tipo: p.tipo, monto: r2(parseMonto(p.monto)), cuenta: String(p.cuenta), aCuenta: String(p.aCuenta || ''), categoria: String(p.categoria || ''),
                 desc: String(p.desc || '').slice(0, 200), fuera: !!p.fuera, apagarFijo: String(p.apagarFijo || '') }))
    .sort((a, b) => (a.fecha < b.fecha ? -1 : a.fecha > b.fecha ? 1 : 0));
}
const marcaUnico = p => 'unico:' + p.id + (p.fuera && p.tipo === 'Gasto' ? ':f' : '');
const movDeUnico = p => DATA.movs.find(m => m.fijo === 'unico:' + p.id || m.fijo === 'unico:' + p.id + ':f');
function guardarUnicos(l) { guardarConfigJSON('Pagos únicos', l.map(p => ({ id: p.id, fecha: p.fecha, tipo: p.tipo, monto: p.monto, cuenta: p.cuenta, aCuenta: p.aCuenta, categoria: p.categoria, desc: p.desc, fuera: p.fuera, apagarFijo: p.apagarFijo }))); }
// Al abrir la app: registra los pagos únicos que ya llegaron a su fecha
function cobrarPagosUnicos() {
  if (!DATA) return;
  const pausar = p => { const f = p.apagarFijo && DATA.fijos.find(x => x.id === p.apagarFijo); if (!f || f.activo === false) return ''; encolar('guardarFijo', [Object.assign({}, f, { activo: false })], true); return '. Pausé el pago fijo ' + f.nombre; };
  // Si ya lo registraste tú, ese es el pago: se liga y no se repite
  pagosUnicos().filter(p => !movDeUnico(p)).forEach(p => {
    const m = pagoYaHecho(p); if (!m) return;
    const c = Object.assign({}, m, { fijo: marcaUnico(p) }); delete c._pend;
    encolar('guardarMov', [c], true);
    toast((p.desc || 'El pago programado') + ' ya lo habías registrado: no lo repito' + pausar(p));
  });
  pagosUnicos().filter(p => p.fecha <= hoy() && !movDeUnico(p)).forEach(p => {
    const c = DATA.cuentas.find(x => x.nombre === p.cuenta && !x.archivada);
    if (!c || (p.tipo === 'Traspaso' && !DATA.cuentas.some(x => x.nombre === p.aCuenta && x.nombre !== p.cuenta))) return;
    if (p.tipo === 'Gasto' && !catsGasto().some(x => x.nombre === p.categoria)) return;
    encolar('guardarMov', [{ id: uid(), fecha: p.fecha, tipo: p.tipo, monto: p.monto, cuenta: p.cuenta, aCuenta: p.tipo === 'Traspaso' ? p.aCuenta : '', categoria: p.tipo === 'Gasto' ? p.categoria : '',
      desc: p.desc, registrado: Date.now(), persona: '', fijo: marcaUnico(p), meses: null }], true);
    toast('Registré ' + (p.desc || 'el pago programado') + ': ' + money(p.monto) + pausar(p));
  });
}
// Los que faltan, para "¿Cómo voy a quedar?" y Próximos: fecha en que sale el dinero (con tarjeta, su fecha límite)
function unicosPendientes() {
  return pagosUnicos().filter(p => !movDeUnico(p)).map(p => {
    const c = DATA.cuentas.find(x => x.nombre === p.cuenta), destino = DATA.cuentas.find(x => x.nombre === p.aCuenta);
    if (!c) return null;
    if (p.tipo === 'Traspaso') return !esDeuda(c) && destino && esDeuda(destino) ? { p, fecha: p.fecha, sale: p.monto } : null;
    if (c.tipo === 'Crédito') { const ci = cicloTarjeta(c, p.fecha); return ci ? { p, fecha: ci.pago, sale: p.monto, tarjeta: c.nombre } : null; }
    return esDeuda(c) ? null : { p, fecha: p.fecha, sale: p.monto };
  }).filter(Boolean);
}
// Lista en Análisis → Este mes, junto a los pagos fijos
function htmlPagosUnicos() {
  const l = pagosUnicos(), hoyK = hoy(), pend = l.filter(p => !movDeUnico(p)), hechos = l.filter(p => movDeUnico(p) && difDias(p.fecha, hoyK) <= 60);
  let h = '<h2>Pagos únicos programados<button class="more" ' + al('click', 'abrirPagoUnico') + '>Agregar</button></h2>';
  h += pend.length ? '<div class="list">' + pend.map(p => '<button class="mv" ' + al('click', 'abrirPagoUnico', p.id) + '><span class="ic" aria-hidden="true">📆</span><span class="tx"><div class="d1">' + esc(p.desc || 'Pago') + '</div>' +
      '<div class="d2">' + esc(fechaLarga(p.fecha)) + ', ' + esc(p.tipo === 'Traspaso' ? p.cuenta + ' → ' + p.aCuenta : p.cuenta) + (p.fuera && p.tipo === 'Gasto' ? '; no cuenta en el presupuesto' : '') +
      (p.apagarFijo && DATA.fijos.some(f => f.id === p.apagarFijo) ? '; pausa ' + esc(DATA.fijos.find(f => f.id === p.apagarFijo).nombre) : '') + '</div></span><span class="m num">' + money(p.monto, p.monto % 1 === 0) + '</span></button>').join('') + '</div>'
    : '<div class="list"><div class="empty">Programa pagos de una sola vez (un seguro de contado, una inscripción, una fecha que te cambió el banco) y se registran solos en su día.</div></div>';
  if (hechos.length) h += '<details class="arch"><summary>Ya se registraron (' + hechos.length + ')</summary><div class="list">' + hechos.map(p => '<div class="acc"><div class="tx"><span class="t1">' + esc(p.desc || 'Pago') + '</span> <span class="muted">' + money(p.monto) + ', ' + esc(fechaCorta(p.fecha)) + ' ✓</span></div></div>').join('') + '</div></details>';
  return h;
}
function abrirPagoUnico(id) {
  const p = id ? pagosUnicos().find(x => x.id === id) : null;
  FORM = p ? Object.assign({ vista: 'pagoUnico', err: '' }, p, { monto: String(p.monto) })
    : { vista: 'pagoUnico', id: null, fecha: sumarDias(hoy(), 1), tipo: 'Gasto', monto: '', cuenta: cuentaGastos() || '', aCuenta: '', categoria: '', desc: '', fuera: true, apagarFijo: '', err: '' };
  abrirHoja(); pintarHoja(); enfocarTitulo();
}
function hojaPagoUnico() {
  const F = FORM, gasto = F.tipo === 'Gasto';
  let h = titulo(F.id ? 'Editar pago programado' : 'Programar un pago');
  h += '<div class="seg" role="group" aria-label="Tipo">' + [['Gasto', 'Gasto'], ['Traspaso', 'Pago a deuda']].map(x => '<button class="' + (F.tipo === x[0] ? 'on' : '') + '" aria-pressed="' + (F.tipo === x[0]) + '" ' + al('click', 'setForm', 'tipo', x[0]) + '>' + x[1] + '</button>').join('') + '</div>';
  h += '<div class="fl"><label for="fDescU">¿Qué es?</label></div><input id="fDescU" class="inp" maxlength="200" placeholder="Ej. Seguro Inbursa de contado" value="' + esc(F.desc) + '" ' + al('input', 'campoForm', 'desc') + '>';
  h += '<div class="fl"><label for="fMontoU">Monto</label></div><label class="amount"><span aria-hidden="true">$</span><input id="fMontoU" inputmode="decimal" placeholder="0.00" value="' + esc(F.monto) + '" ' + al('input', 'campoForm', 'monto') + '></label>';
  h += '<div class="fl"><label for="fFechaU">¿Qué día se cobra?</label></div><input id="fFechaU" class="inp" type="date" value="' + esc(F.fecha) + '" ' + al('change', 'campoForm', 'fecha') + '>';
  const cs = gasto ? activas().filter(c => c.tipo !== 'Préstamo') : activas().filter(c => !esDeuda(c));
  h += '<div class="fl">' + (gasto ? '¿Con qué lo pagas?' : '¿De qué cuenta sale?') + '</div><div class="pick" role="group" aria-label="Cuenta">' + cs.map(c => '<button class="' + (esDeuda(c) ? 'debtacc' : '') + (F.cuenta === c.nombre ? ' on' : '') + '" aria-pressed="' + (F.cuenta === c.nombre) + '" ' + al('click', 'setForm', 'cuenta', c.nombre) + '>' + esc(c.nombre) + '</button>').join('') + '</div>';
  if (gasto) {
    h += '<div class="fl">Categoría</div><div class="pick" role="group" aria-label="Categoría">' + catsGasto().map(c => '<button class="' + (F.categoria === c.nombre ? 'on' : '') + '" aria-pressed="' + (F.categoria === c.nombre) + '" ' + al('click', 'setForm', 'categoria', c.nombre) + '>' + emo(ICONO[c.nombre]) + esc(c.nombre) + '</button>').join('') + '</div>';
    h += '<button class="switch" role="switch" aria-checked="' + !!F.fuera + '" ' + al('click', 'setForm', 'fuera', !F.fuera) + '><span><b>No cuenta en el presupuesto</b><br><span class="muted">Es un gasto de una vez (como un seguro anual): sale aparte en "gastos únicos".</span></span><span class="knob" aria-hidden="true"></span></button>';
  } else h += '<div class="fl">¿A qué deuda?</div><div class="pick" role="group" aria-label="Deuda">' + activas().filter(esDeuda).map(c => '<button class="debtacc' + (F.aCuenta === c.nombre ? ' on' : '') + '" aria-pressed="' + (F.aCuenta === c.nombre) + '" ' + al('click', 'setForm', 'aCuenta', c.nombre) + '>' + esc(c.nombre) + '</button>').join('') + '</div>';
  const fijos = DATA.fijos.filter(f => fijoVigente(f) && f.tipo === F.tipo || f.id === F.apagarFijo);
  if (fijos.length) h += '<div class="fl">Cuando se cobre, pausar el pago fijo</div><div class="pick" role="group" aria-label="Pausar pago fijo"><button class="' + (!F.apagarFijo ? 'on' : '') + '" aria-pressed="' + !F.apagarFijo + '" ' + al('click', 'setForm', 'apagarFijo', '') + '>Ninguno</button>' +
    fijos.map(f => '<button class="' + (F.apagarFijo === f.id ? 'on' : '') + '" aria-pressed="' + (F.apagarFijo === f.id) + '" ' + al('click', 'setForm', 'apagarFijo', f.id) + '>' + esc(f.nombre) + '</button>').join('') + '</div>';
  const c = DATA.cuentas.find(x => x.nombre === F.cuenta), ci = gasto && c && c.tipo === 'Crédito' && DIA_RE.test(F.fecha) ? cicloTarjeta(c, F.fecha) : null;
  h += '<p class="hint">Se registra solo el ' + (DIA_RE.test(F.fecha) ? esc(fechaLarga(F.fecha)) : 'día que elijas') + ' (cuando abras la app). Si cambia la fecha, edítalo antes.' + (ci ? ' Con ' + esc(c.nombre) + ' lo pagas el ' + esc(fechaCorta(ci.pago)) + '.' : '') + '</p>';
  h += htmlErrorIgual();
  h += '<div class="actbar">' + (F.id ? '<button class="btn danger" ' + al('click', 'borrarPagoUnico') + '>Eliminar</button>' : '<button class="btn ghost" ' + al('click', 'cerrarHoja') + '>Cerrar</button>') + '<button class="btn" ' + al('click', 'guardarPagoUnico') + '>Guardar</button></div>';
  return h;
}
function guardarPagoUnico() {
  const F = FORM, monto = parseMonto(F.monto), gasto = F.tipo === 'Gasto';
  const falta = !String(F.desc || '').trim() ? 'Escribe qué es.' : !(monto > 0) ? 'Escribe el monto.' : !DIA_RE.test(F.fecha) ? 'Elige el día.' : !F.cuenta ? 'Elige la cuenta.'
    : gasto && !F.categoria ? 'Elige la categoría.' : !gasto && !F.aCuenta ? 'Elige a qué deuda.'
    : !gasto && esDeuda(DATA.cuentas.find(c => c.nombre === F.cuenta) || {}) ? 'Elige de qué cuenta sale el dinero.' : '';
  if (falta) { F.err = falta; return pintarHoja(); }
  if (frenarProgramado({ clase: 'unico', id: F.id, tipo: F.tipo, nombre: String(F.desc).trim(), monto, categoria: gasto ? F.categoria : '', aCuenta: gasto ? '' : F.aCuenta, salvoFijo: F.apagarFijo })) return;
  const l = pagosUnicos(), p = { id: F.id || uid(), fecha: F.fecha, tipo: F.tipo, monto: r2(monto), cuenta: F.cuenta, aCuenta: gasto ? '' : F.aCuenta, categoria: gasto ? F.categoria : '',
    desc: String(F.desc).trim().slice(0, 200), fuera: gasto && !!F.fuera, apagarFijo: F.apagarFijo || '' };
  const i = l.findIndex(x => x.id === p.id);
  if (i >= 0) l[i] = p; else l.push(p);
  guardarUnicos(l);
  cerrarHoja();
  toast(p.fecha <= hoy() ? 'Guardado. Ya es su fecha: lo registro ahora' : 'Pago programado para el ' + fechaCorta(p.fecha));
  if (p.fecha <= hoy()) setTimeout(() => { cobrarPagosUnicos(); pintar(); }, 400);
}
function borrarPagoUnico() {
  const l = pagosUnicos(), id = FORM.id;
  guardarUnicos(l.filter(x => x.id !== id));
  cerrarHoja();
  toast('Pago programado eliminado', { txt: 'Deshacer', fn: () => guardarUnicos(l) });
}
