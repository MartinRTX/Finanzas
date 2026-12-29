/* Finanzas v7 – registrar en segundos: una línea ("230 oxxo"), dictado, favoritos de un toque y lo que anotas
 * desde las notificaciones o el widget de atajos (el APK lo guarda en el celular y aquí se sube).
 * Se carga después de app.js y extras.js.
 */

/* ===================== Entender una línea: "230 oxxo", "650 gasolina débito ayer", "1200 amazon 6 msi" ===================== */
const DIAS_SEMANA = ['domingo', 'lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado'];
const RELLENO = /^(en|de|del|con|por|para|la|el|los|las|le|les|lo|un|una|al|a|y|gaste|gasté|pague|pagué|compre|compré|fue|fueron|me|mi|mis|pesos?|pesitos|varos|baros|centavos|mxn|hoy|ayer|antier|anteayer|tarjeta|cuenta|ponle|registra|anota|unos|unas|como|aprox|aproximadamente|se|son)$/i;
// Palabras que apuntan a una categoría aunque no digas el comercio
const PISTAS_CAT = [
  [/\b(gas|gasolina|gasolinera|diesel|magna|premium)\b/, 'Gasolina'],
  [/\b(comida|antojo|antojos|tacos?|cafe|desayuno|comida|cena|almuerzo|lonche|snack|botana|refresco|helado|pizza|hamburguesa|sushi|torta|burritos?)\b/, 'Comida y antojos'],
  [/\b(super|supermercado|despensa|mandado|casa|luz|agua|internet|renta|recarga)\b/, 'Familia y casa'],
  [/\b(salida|salidas|bar|antro|cine|fiesta|peda|chelas?|cervezas?|boliche|concierto)\b/, 'Salidas'],
  [/\b(carro|coche|auto|taller|llantas?|aceite|lavado|estacionamiento|caseta)\b/, 'Carro'],
  [/\b(farmacia|doctor|medico|medicina|dentista|consulta|corte|barberia|gimnasio|gym)\b/, 'Salud y cuidado personal'],
  [/\b(suscripcion|netflix|spotify|disney|seguro|icloud|youtube|celular|plan)\b/, 'Suscripciones y seguros'],
  [/\b(ropa|tenis|zapatos|regalo|amazon|mercado libre|juego|videojuego|gadget|audifonos)\b/, 'Gustos y compras'],
  [/\b(uber|didi|taxi|avion|vuelo|hotel|camion|viaje|airbnb)\b/, 'Viajes'],
];
// Cuál de tus cuentas mencionaste: "débito", "efectivo", "oro", "revolut"…
function cuentaMencionada(s, tipo) {
  const genericas = /^(cuenta|tarjeta|credito|debito|premium|grey|gris)$/;
  let mejor = null, puntos = 0;
  cuentasPara(tipo === 'Traspaso' ? 'Gasto' : tipo).concat(tipo === 'Traspaso' ? activas().filter(esDeuda) : []).forEach(c => {
    const palabras = sinAcentos(c.nombre).split(/[^a-z0-9]+/).filter(w => w.length >= 2 && !genericas.test(w));
    let p = palabras.filter(w => new RegExp('\\b' + w + '\\b').test(s)).length * 2;
    if (!p) return;
    if (/\bdebito\b/.test(s) && c.tipo === 'Débito') p += 1;
    if (/\b(credito|tarjeta de credito)\b/.test(s) && c.tipo === 'Crédito') p += 1;
    if (p > puntos) { puntos = p; mejor = c; }
  });
  if (!mejor && /\b(efectivo|cash|en mano)\b/.test(s)) mejor = activas().find(c => c.tipo === 'Efectivo');
  if (!mejor && /\bdebito\b/.test(s)) mejor = activas().find(c => c.tipo === 'Débito');
  return mejor;
}
// Números dichos con palabras ("mil quinientos", "doscientos treinta y cinco") → cifras. Un "un/una" suelto no se toca ("una pizza").
const NUM_PAL = { cero: 0, un: 1, uno: 1, una: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10, once: 11, doce: 12, trece: 13,
  catorce: 14, quince: 15, dieciseis: 16, diecisiete: 17, dieciocho: 18, diecinueve: 19, veinte: 20, veintiuno: 21, veintiun: 21, veintiuna: 21, veintidos: 22, veintitres: 23,
  veinticuatro: 24, veinticinco: 25, veintiseis: 26, veintisiete: 27, veintiocho: 28, veintinueve: 29, treinta: 30, cuarenta: 40, cincuenta: 50, sesenta: 60, setenta: 70,
  ochenta: 80, noventa: 90, cien: 100, ciento: 100, doscientos: 200, doscientas: 200, trescientos: 300, trescientas: 300, cuatrocientos: 400, cuatrocientas: 400,
  quinientos: 500, quinientas: 500, seiscientos: 600, seiscientas: 600, setecientos: 700, setecientas: 700, ochocientos: 800, ochocientas: 800, novecientos: 900, novecientas: 900 };
function palabrasANumeros(s) {
  const pal = s.split(/(\s+)/), out = [];
  for (let i = 0; i < pal.length;) {
    const w = pal[i];
    if (!(w in NUM_PAL) && w !== 'mil' && w !== 'millon' && w !== 'millones') { out.push(w); i++; continue; }
    // "1.5 mil" o "2 millones": la cifra ya viene escrita, eso lo resuelve entenderLinea
    if (!(w in NUM_PAL) && /\d$/.test(out.join('').trimEnd())) { out.push(w); i++; continue; }
    // Junta la racha de palabras numéricas (con "y" en medio: "treinta y cinco")
    let j = i, total = 0, actual = 0, palabras = 0;
    while (j < pal.length) {
      const x = pal[j];
      if (/^\s+$/.test(x)) { j++; continue; }
      if (x in NUM_PAL) { actual += NUM_PAL[x]; palabras++; j++; }
      else if (x === 'mil') { actual = (actual || 1) * 1000; total += actual; actual = 0; palabras++; j++; }
      else if (x === 'millon' || x === 'millones') { total = (total + (actual || 1)) * 1e6; actual = 0; palabras++; j++; }
      else if (x === 'y' && j + 2 < pal.length && pal[j + 2] in NUM_PAL) { j++; }
      else break;
    }
    if (palabras === 1 && /^(un|uno|una)$/.test(w)) { out.push(w); i++; continue; }
    out.push(String(total + actual) + (j < pal.length ? ' ' : ''));
    i = j;
  }
  return out.join('');
}
function entenderLinea(texto, base) {
  base = base || hoy();
  const original = String(texto || '').trim();
  let s = ' ' + sinAcentos(original).replace(/\$/g, ' ').replace(/(\d),(\d{3})\b/g, '$1$2') + ' ';
  if (!original) return null;
  s = palabrasANumeros(s);
  // "2 mil", "mil 500", "230 con 50"
  s = s.replace(/(\d+(?:\.\d+)?)\s*mil\s+(\d{1,3})\b/g, (_, a, b) => ' ' + (parseFloat(a) * 1000 + +b) + ' ').replace(/(\d+(?:\.\d+)?)\s*mil\b/g, (_, a) => ' ' + parseFloat(a) * 1000 + ' ')
       .replace(/\bmil\s+(\d{1,3})\b/g, (_, b) => ' ' + (1000 + +b) + ' ').replace(/\bmil\b/g, ' 1000 ').replace(/\b(\d+)\s+con\s+(\d{1,2})\b/g, '$1.$2');
  let resto = s;
  const quitar = re => { resto = resto.replace(re, ' '); };
  // Meses sin intereses
  let meses = null;
  const mm = s.match(/\b(\d{1,2})\s*(msi|meses sin intereses|meses)\b/);
  if (mm) { meses = +mm[1]; quitar(mm[0]); }
  // Fecha
  let fecha = base;
  const ff = resto.match(/\b\d{1,2}[\/.-]\d{1,2}(?:[\/.-]\d{2,4})?\b/);
  if (/\b(antier|anteayer|antes de ayer)\b/.test(resto)) { fecha = sumarDias(base, -2); quitar(/\b(antier|anteayer|antes de ayer)\b/); }
  else if (/\bayer\b/.test(resto)) { fecha = sumarDias(base, -1); quitar(/\bayer\b/); }
  else if (ff && fechaFlexible(ff[0] + (ff[0].split(/[\/.-]/).length < 3 ? '/' + base.slice(0, 4) : ''))) { fecha = fechaFlexible(ff[0] + (ff[0].split(/[\/.-]/).length < 3 ? '/' + base.slice(0, 4) : '')); quitar(ff[0]); }
  else {
    const dw = DIAS_SEMANA.findIndex(d => new RegExp('\\b(el )?' + d + '\\b').test(resto));
    if (dw >= 0) { const hoyD = new Date(base + 'T12:00:00').getDay(); fecha = sumarDias(base, -(((hoyD - dw) + 7) % 7 || 7)); quitar(new RegExp('\\b(el )?' + DIAS_SEMANA[dw] + '\\b')); }
  }
  // "el 15": día del mes (solo si además hay otro número para el monto)
  const nums = () => resto.match(/\b\d+(?:\.\d{1,2})?\b/g) || [];
  const elDia = fecha === base && resto.match(/\bel (\d{1,2})\b/);
  if (elDia && +elDia[1] >= 1 && +elDia[1] <= 31 && nums().length >= 2) {
    const d = +elDia[1], mk = base.slice(0, 7), f = conDia(mk, d);
    fecha = f <= base ? f : conDia(mesSig(mk, -1), d);
    quitar(elDia[0]);
  }
  if (fecha > hoy()) fecha = hoy();
  // Monto: el número más grande que no sea fecha ni meses ("7 eleven 85" → 85, "3 cafés 210" → 210); los demás se quedan en la descripción
  const cand = nums().map(n => ({ t: n, v: parseFloat(n) })).sort((a, b) => b.v - a.v);
  const nm = cand[0];
  const monto = nm ? r2(nm.v) : null;
  if (nm) resto = resto.replace(new RegExp('\\b' + nm.t.replace('.', '\\.') + '\\b'), ' ');
  // Tipo
  const persona = personasActivas().find(p => new RegExp('\\b' + sinAcentos(p.nombre) + '\\b').test(s));
  let tipo = 'Gasto';
  if (persona && /\b(preste|prestamo|le di prestado)\b/.test(s)) tipo = 'Presté';
  else if (persona && /\b(me pago|me pagaron|me devolvio|me regreso)\b/.test(s)) tipo = 'Me pagaron';
  else if (persona && /\b(me presto|me prestaron)\b/.test(s)) tipo = 'Me prestaron';
  else if (persona && /\b(le pague|le pagué)\b/.test(s)) tipo = 'Le pagué';
  else if (/\b(me devolvieron|reembolso|me reembolsaron)\b/.test(s)) tipo = 'Reembolso';
  else if (/\b(ingreso|quincena|nomina|sueldo|me pagaron|me depositaron|cobre|recibi|me cayo|rendimientos?|intereses ganados)\b/.test(s)) tipo = 'Ingreso';
  else if (/\b(pague|pago|abone|abono)\b.*\b(tarjeta|oro|credito|prestamo|revolut premium|mercado pago credito)\b/.test(s) && !/\b(con|en)\s+(la\s+)?(tarjeta|oro|credito)\b/.test(s)) tipo = 'Traspaso';
  if (persona) quitar(new RegExp('\\b' + sinAcentos(persona.nombre) + '\\b'));
  quitar(/\b(preste|prestamo|le di prestado|me pago|me pagaron|me devolvio|me regreso|me presto|me prestaron|le pague|me devolvieron|reembolso|me reembolsaron|ingreso|me depositaron|cobre|recibi|me cayo|abone|abono)\b/g);
  // Cuenta
  const c = cuentaMencionada(s, tipo);
  let cuenta = null, aCuenta = null;
  if (tipo === 'Traspaso') {
    aCuenta = c && esDeuda(c) ? c.nombre : cuentaGastos();
    const deb = DATA.cuentas.find(x => x.nombre === aCuenta);
    cuenta = (deb && deb.domiciliado) || cuentaPorDefecto('Traspaso') || (activas().find(x => x.tipo === 'Débito') || {}).nombre;
  } else cuenta = c && cuentasPara(tipo).some(x => x.nombre === c.nombre) ? c.nombre : cuentaPorDefecto(tipo);
  if (c) sinAcentos(c.nombre).split(/[^a-z0-9]+/).filter(w => w.length >= 2).forEach(w => quitar(new RegExp('\\b' + w + '\\b', 'g')));
  quitar(/\b(debito|credito|efectivo|cash|tarjeta|oro)\b/g);
  // Descripción: lo que queda, sin palabras de relleno en las orillas
  let palabras = resto.trim().split(/\s+/).filter(Boolean);
  while (palabras.length && RELLENO.test(palabras[0])) palabras.shift();
  while (palabras.length && RELLENO.test(palabras[palabras.length - 1])) palabras.pop();
  // Recupera mayúsculas y acentos del texto original cuando se puede
  const origPal = original.split(/\s+/);
  let desc = palabras.map(w => origPal.find(o => sinAcentos(o).replace(/[^a-z0-9]/g, '') === w) || w).join(' ');
  desc = titular(desc).slice(0, 60);
  // Categoría
  let categoria = null;
  if (tipo === 'Gasto' || tipo === 'Reembolso') {
    const cats = catsGasto().map(x => x.nombre);
    categoria = cats.find(n => s.includes(' ' + sinAcentos(n) + ' ')) || null;
    if (!categoria) { const p = PISTAS_CAT.find(x => x[0].test(s)); if (p && cats.indexOf(p[1]) >= 0) categoria = p[1]; }
    if (!categoria || categoria === 'Otros') categoria = adivinarCategoria(desc || original, 'Gasto') || categoria;
  } else if (tipo === 'Ingreso') {
    const ci = catsIngreso().map(x => x.nombre);
    categoria = /\brendimientos?\b|intereses ganados/.test(s) && ci.indexOf('Rendimientos') >= 0 ? 'Rendimientos'
      : ci.find(n => s.includes(' ' + sinAcentos(n) + ' ')) || adivinarCategoria(desc || original, 'Ingreso');
  }
  if (!desc && categoria) desc = '';
  const cuentaObj = DATA.cuentas.find(x => x.nombre === cuenta);
  const e = { tipo, monto, fecha, cuenta, aCuenta, categoria, desc, persona: persona ? persona.nombre : null, texto: original,
              meses: meses && tipo === 'Gasto' && cuentaObj && cuentaObj.tipo === 'Crédito' ? meses : null,
              fechaDicha: fecha !== base, cuentaDicha: !!c };
  e.ok = lineaCompleta(e);
  return e;
}
const lineaCompleta = e => e.monto > 0 && !!e.cuenta && (e.tipo === 'Traspaso' ? !!e.aCuenta && e.aCuenta !== e.cuenta : esPersonaTipo(e.tipo) ? !!e.persona : !!e.categoria);
// Varias cosas en una frase: "230 en oxxo y 120 de tacos con débito ayer" → dos movimientos.
// Solo se parte donde los dos lados traen monto; la fecha o la cuenta que digas una vez valen para todos.
const SEPARADOR = /(\s*(?:,|;|\by luego\b|\by tambien\b|\by también\b|\bademas\b|\bademás\b|\by\b)\s+)/i;
const DECENAS_Y = /\b(treinta|cuarenta|cincuenta|sesenta|setenta|ochenta|noventa)\s+y\s+(?=(un|uno|una|dos|tres|cuatro|cinco|seis|siete|ocho|nueve)\b)/gi;
function entenderVarias(texto, base) {
  const t = String(texto || '').trim().replace(DECENAS_Y, '$1 \u00A4 ');     // "treinta y cinco" no se parte
  if (!t) return [];
  const conMonto = x => /\d/.test(palabrasANumeros(' ' + sinAcentos(x).toLowerCase() + ' '));
  const trozos = t.split(SEPARADOR), partes = [];
  for (let i = 0; i < trozos.length; i += 2) {
    const txt = trozos[i], sep = trozos[i - 1] || '';
    if (!txt || !txt.trim()) continue;
    if (partes.length && (!conMonto(txt) || !conMonto(partes[partes.length - 1]))) partes[partes.length - 1] += sep + txt;
    else partes.push(txt);
  }
  const lista = partes.map(x => entenderLinea(x.replace(/\u00A4/g, 'y'), base)).filter(Boolean);
  if (lista.length < 2) return lista;
  const conFecha = lista.find(e => e.fechaDicha), conCuenta = lista.find(e => e.cuentaDicha), conPersona = lista.find(e => esPersonaTipo(e.tipo));
  lista.forEach(e => {
    // "le presté 500 a Aaron y 300 a Lore": lo de Lore también es préstamo, no un gasto
    const nombre = !esPersonaTipo(e.tipo) && conPersona && personasActivas().find(p => new RegExp('\\b' + sinAcentos(p.nombre) + '\\b').test(sinAcentos(e.texto)));
    if (nombre) Object.assign(e, { tipo: conPersona.tipo, persona: nombre.nombre, categoria: null, aCuenta: null,
      cuenta: cuentasPara(conPersona.tipo).some(c => c.nombre === e.cuenta) ? e.cuenta : conPersona.cuenta,
      desc: e.desc.replace(new RegExp('\\b(a |de )?' + nombre.nombre + '\\b', 'i'), '').trim() });
    if (conFecha && !e.fechaDicha) e.fecha = conFecha.fecha;
    if (conCuenta && !e.cuentaDicha && e.tipo !== 'Traspaso' && cuentasPara(e.tipo).some(c => c.nombre === conCuenta.cuenta)) e.cuenta = conCuenta.cuenta;
    e.ok = lineaCompleta(e);
  });
  return lista;
}
function movDeLinea(e, extra) {
  return ligarFijo(Object.assign({ id: uid(), fecha: e.fecha, tipo: e.tipo, monto: e.monto, cuenta: e.cuenta, aCuenta: e.tipo === 'Traspaso' ? e.aCuenta : '',
    categoria: e.tipo === 'Traspaso' || esPersonaTipo(e.tipo) ? '' : e.categoria, desc: e.desc || '', registrado: Date.now(),
    persona: esPersonaTipo(e.tipo) ? e.persona : '', fijo: '', meses: e.meses || null, ticket: '' }, extra || {}));
}
function resumenLinea(e) {
  if (!e) return '';
  const partes = [e.tipo === 'Traspaso' ? 'Pago a ' + e.aCuenta : e.tipo, e.monto > 0 ? money(e.monto) : '¿cuánto?'];
  if (e.categoria) partes.push(emo(ICONO[e.categoria]).replace(/<[^>]+>/g, '').trim() + ' ' + e.categoria);
  if (e.persona) partes.push(e.persona);
  if (e.desc) partes.push('"' + e.desc + '"');
  partes.push(e.tipo === 'Traspaso' ? 'desde ' + e.cuenta : e.cuenta);
  if (e.meses) partes.push(e.meses + ' MSI');
  partes.push(e.fecha === hoy() ? 'hoy' : e.fecha === sumarDias(hoy(), -1) ? 'ayer' : fechaCorta(e.fecha));
  return partes.join(' · ');
}

/* ===================== Barra rápida de Inicio ===================== */
let RAPIDO_TXT = '';
function barraRapida() {
  const e = RAPIDO_TXT.trim() ? entenderVarias(RAPIDO_TXT) : null;
  return '<div class="rapido-bar"><label class="sr" for="rapido">Registrar en una línea</label>' +
    '<input id="rapido" class="inp" placeholder="Escribe o dicta: 230 oxxo" enterkeyhint="send" autocomplete="off" value="' + esc(RAPIDO_TXT) + '" ' + al('input', 'escribirRapido') + ' ' + al('keydown', 'enterRapido') + '>' +
    '<button class="iconbtn" ' + al('click', 'dictar', 'barra') + ' aria-label="Dictar un gasto">' + ICON_MIC + '</button>' +
    '<button class="iconbtn enviar" ' + al('click', 'enviarRapido') + ' aria-label="Guardar">' + ICON_ENVIAR + '</button></div>' +
    '<div id="rapidoPrev" class="rapido-prev" aria-live="polite">' + htmlPreview(e) + '</div>' + htmlFavoritos();
}
const ICON_MIC = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>';
const ICON_CAM = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z"/><circle cx="12" cy="13" r="3.5"/></svg>';
const ICON_REP = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 11V9a3 3 0 0 1 3-3h12M16 3l3 3-3 3M20 13v2a3 3 0 0 1-3 3H5M8 21l-3-3 3-3"/></svg>';
const ICON_DUDA = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8.5 8.5a3.5 3.5 0 1 1 5 3.2c-1 .5-1.5 1.2-1.5 2.3"/><path d="M12 18h.01"/></svg>';
const ICON_ENVIAR = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>';
function htmlPreview(l) {
  if (!l || !l.length) return '';
  const todas = l.every(e => e.ok);
  return l.map((e, i) => '<button class="prev ' + (e.ok ? 'ok' : '') + '" ' + al('click', 'editarRapido', i) + '>' + esc(resumenLinea(e)) + '<span class="muted"> · ' +
    (l.length > 1 ? (e.ok ? 'toca para cambiar' : 'toca para completar') : e.ok ? 'Enter para guardar, toca para cambiar' : 'toca para completar') + '</span></button>').join('') +
    (l.length > 1 ? '<div class="muted" style="font-size:12.5px;margin-top:2px">' + l.length + ' movimientos · ' + (todas ? 'Enter los guarda todos' : 'Enter guarda los completos') + '</div>' : '');
}
function previewRapido() { const p = $('rapidoPrev'); if (p) p.innerHTML = htmlPreview(RAPIDO_TXT.trim() ? entenderVarias(RAPIDO_TXT) : null); }
// Abre en el formulario uno de los movimientos de la barra; los demás se quedan en la barra
function editarRapido(i) {
  const l = entenderVarias(RAPIDO_TXT), e = l[i || 0]; if (!e) return;
  RAPIDO_TXT = l.filter(x => x !== e).map(x => x.texto).join(', ');
  abrirRegistro({ tipo: e.tipo, monto: e.monto || '', desc: e.desc, categoria: e.categoria, cuenta: e.cuenta, aCuenta: e.aCuenta, persona: e.persona, fecha: e.fecha });
  if (e.meses) { FORM.msi = true; FORM.meses = e.meses; pintarHoja(); }
}
function enviarRapido() {
  const l = RAPIDO_TXT.trim() ? entenderVarias(RAPIDO_TXT) : [];
  if (!l.length) { const i = $('rapido'); if (i) i.focus(); return; }
  const listos = l.filter(e => e.ok), faltan = l.filter(e => !e.ok);
  if (!listos.length) return editarRapido(l.indexOf(faltan[0]));
  const ms = listos.map((e, i) => movDeLinea(e, { registrado: Date.now() + i }));
  if (frenarRepetido('barra:' + RAPIDO_TXT, ms)) return;
  ms.forEach(m => { encolar('guardarMov', [m], true); LS.set('fin_ult_cuenta_' + m.tipo, m.cuenta); });
  RAPIDO_TXT = faltan.map(e => e.texto).join(', '); vibrar(15); pintar();
  const m = ms[0], undo = { txt: 'Deshacer', fn: () => { ms.forEach(x => encolar('borrarMov', [x.id], true)); pintar(); } };
  if (ms.length === 1 && !faltan.length) toast((m.tipo === 'Gasto' ? 'Gasto' : m.tipo) + ' ' + money(m.monto) + (m.categoria ? ' · ' + m.categoria : '') + ' guardado', undo);
  else toast('Guardé ' + ms.length + (ms.length === 1 ? ' movimiento' : ' movimientos') + ' (' + money(ms.reduce((s, x) => s + x.monto, 0)) + ')' + (faltan.length ? '; completa lo que quedó en la barra' : ''), undo);
}

/* ===================== Favoritos: tus gastos frecuentes en un toque ===================== */
function favoritos() {
  const desde = sumarDias(hoy(), -120), g = {};
  DATA.movs.filter(m => m.tipo === 'Gasto' && m.fecha >= desde && (m.desc || '').trim() && (!m.fijo || DATA.fijos.some(f => f.id === m.fijo && esSemanal(f))) && !esMSI(m) && !fueraDePresupuesto(m.categoria)).forEach(m => {
    const k = normalizarDesc(m.desc) + '|' + m.categoria;
    const x = g[k] || (g[k] = { desc: m.desc.trim(), cat: m.categoria, cuentas: {}, montos: {}, n: 0, ult: '' });
    x.n++; if (m.fecha >= x.ult) x.ult = m.fecha; x.cuentas[m.cuenta] = (x.cuentas[m.cuenta] || 0) + 1; x.montos[m.monto] = (x.montos[m.monto] || 0) + 1;
  });
  const top = o => Object.keys(o).sort((a, b) => o[b] - o[a])[0];
  // Frecuente de verdad: lo repites, lo usaste en los últimos dos meses y su nombre cabe en un botón
  const reciente = sumarDias(hoy(), -60);
  return Object.values(g).filter(x => x.n >= 2 && x.ult >= reciente && x.desc.length <= 28).map(x => {
    const mt = top(x.montos), cuenta = top(x.cuentas);
    return { desc: x.desc, cat: x.cat, cuenta: activas().some(c => c.nombre === cuenta) ? cuenta : cuentaPorDefecto('Gasto'), monto: x.montos[mt] >= Math.max(2, x.n * .6) ? +mt : null, n: x.n };
  }).sort((a, b) => b.n - a.n).slice(0, 8);
}
const etiquetaFav = f => (emo(ICONO[f.cat]).replace(/<[^>]+>/g, '').trim() + ' ' + f.desc).trim() + (f.monto ? ' ' + money(f.monto, f.monto % 1 === 0) : '');
function htmlFavoritos() {
  const fs = favoritos();
  if (!fs.length) return '';
  return '<div class="favs" role="group" aria-label="Tus gastos frecuentes">' + fs.map((f, i) => '<button ' + al('click', 'usarFavorito', i) + '>' + esc(etiquetaFav(f)) + (f.monto ? '' : ' <span class="muted">…</span>') + '</button>').join('') + '</div>';
}
// Con monto fijo se guarda al instante (con Deshacer); si cambia cada vez, abre el registro con todo lo demás puesto
function usarFavorito(i, fav) {
  const f = fav || favoritos()[i]; if (!f) return;
  if (!f.monto) return abrirRegistro({ tipo: 'Gasto', desc: f.desc, categoria: f.cat, cuenta: f.cuenta });
  const m = movDeLinea({ tipo: 'Gasto', monto: f.monto, fecha: hoy(), cuenta: f.cuenta, categoria: f.cat, desc: f.desc });
  if (frenarRepetido('fav:' + f.desc + f.monto, [m])) return;
  encolar('guardarMov', [m]); vibrar(15);
  toast(f.desc + ' ' + money(f.monto) + ' guardado', { txt: 'Deshacer', fn: () => encolar('borrarMov', [m.id]) });
}
// En el formulario: llena descripción, categoría, cuenta y (si es fijo) el monto, y deja todo editable
function aplicarFavorito(i) {
  const f = favoritos()[i]; if (!f || !FORM) return;
  FORM.desc = f.desc; FORM.categoria = f.cat; FORM.cuenta = f.cuenta; if (f.monto) FORM.monto = String(f.monto);
  FORM.err = ''; vibrar(8); pintarHoja();
  setTimeout(() => { const m = $('fMonto'); if (m && !f.monto) m.focus(); }, 50);
}
function favoritosWidget() {
  return favoritos().slice(0, 4).map(f => f.monto ? { l: etiquetaFav(f), t: '__fav__:' + JSON.stringify({ d: f.desc, c: f.cat, cu: f.cuenta, m: f.monto }) } : { l: etiquetaFav(f) + '…' });
}

/* ===================== Dictado ===================== */
// Habla natural: "gasté 230 en Oxxo y 120 de tacos con débito", "me pagó Missa mil", "¿cuánto me queda?", "borra el último"
let ESCUCHANDO = false;
async function dictar(destino) {
  if (ESCUCHANDO) return;
  let texto = null;
  ESCUCHANDO = true; document.body.classList.add('escuchando');
  const enBarra = destino !== 'form', barra = () => $('rapido');
  try {
    if (NATIVO) {
      await window.Capacitor.nativePromise('SpeechRecognition', 'requestPermissions', {});
      const r = await window.Capacitor.nativePromise('SpeechRecognition', 'start', { language: 'es-MX', maxResults: 1, partialResults: false, popup: true, prompt: 'Ej. "230 en Oxxo y 120 de tacos"' });
      texto = r && r.matches && r.matches[0];
    } else {
      const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
      if (!SR) { toast('Tu navegador no deja dictar; usa Chrome o la app de Android'); return; }
      toast('Te escucho…');
      texto = await new Promise((ok, mal) => {
        const rec = new SR(); let final = '';
        rec.lang = 'es-MX'; rec.interimResults = true; rec.maxAlternatives = 1;
        // Lo que vas diciendo aparece en la barra mientras hablas
        rec.onresult = ev => {
          let parcial = '';
          for (let i = ev.resultIndex; i < ev.results.length; i++) { if (ev.results[i].isFinal) final += ev.results[i][0].transcript; else parcial += ev.results[i][0].transcript; }
          if (enBarra && barra()) { barra().value = (final + parcial).trim(); RAPIDO_TXT = barra().value; previewRapido(); }
        };
        rec.onerror = ev => mal(new Error(ev.error));
        rec.onend = () => ok(final.trim() || (enBarra && barra() ? barra().value.trim() : ''));
        rec.start();
      });
    }
  } catch (e) { toast(/not-allowed|denied|permission/i.test(String(e && e.message)) ? 'Dale permiso de micrófono a Finanzas' : 'No te escuché, intenta otra vez'); }
  finally { ESCUCHANDO = false; document.body.classList.remove('escuchando'); }
  if (!texto) return;
  if (comandoVoz(texto)) return;
  const l = entenderVarias(texto);
  if (destino === 'form' && FORM && FORM.vista === 'mov') {
    const e = l[0];
    if (!e) return;
    ['tipo', 'cuenta', 'aCuenta', 'categoria', 'persona', 'fecha'].forEach(k => { if (e[k]) FORM[k] = e[k]; });
    if (e.monto) FORM.monto = String(e.monto);
    if (e.desc) FORM.desc = e.desc;
    if (e.meses) { FORM.msi = true; FORM.meses = e.meses; }
    FORM.err = ''; pintarHoja(); vibrar(12);
    if (l.length > 1) { RAPIDO_TXT = l.slice(1).map(x => x.texto).join(', '); toast('Escuché ' + l.length + ' cosas: aquí va la primera; las demás quedaron en la barra de Inicio'); }
    else toast('Escuché: "' + texto + '"');
  } else {
    RAPIDO_TXT = texto;
    if (TAB !== 'Inicio') irA('Inicio'); else pintar();
    toast('Escuché: "' + texto + '". ' + (l.length > 1 ? 'Son ' + l.length + ' movimientos; revisa y toca guardar' : 'Revisa y toca guardar'));
  }
}
// Preguntas y órdenes por voz. Contesta en pantalla y, si el celular puede, en voz alta.
function decir(t) {
  toast(t, null, 6000);
  try { if (window.speechSynthesis && window.SpeechSynthesisUtterance) { const u = new SpeechSynthesisUtterance(t.replace(/\$/g, '')); u.lang = 'es-MX'; speechSynthesis.cancel(); speechSynthesis.speak(u); } } catch (e) { /* sin voz */ }
}
function comandoVoz(texto) {
  const s = ' ' + sinAcentos(texto).replace(/[¿?¡!.,]/g, ' ').replace(/\s+/g, ' ').trim() + ' ';
  if (/^ (cancela|cancelar|olvidalo|nada|nada mas) $/.test(s)) { toast('Cancelado'); return true; }
  if (/\b(como voy a quedar|como voy a terminar|me va a alcanzar|cuanto voy a tener)\b/.test(s)) { if (typeof abrirFlujo === 'function') abrirFlujo(); return true; }
  if (/\bcuadra(r)?\b/.test(s) && /\b(todo|todas|cuentas)\b/.test(s) && !/\d/.test(s)) { if (typeof abrirCuadrarTodo === 'function') abrirCuadrarTodo(); return true; }
  if (/\b(borra|borrar|deshaz|deshacer|quita|quitar|corrige|corregir)\b.*\bultimo\b/.test(s)) {
    const m = DATA.movs.filter(x => x.registrado && Date.now() - x.registrado < 2 * 3600e3).sort((a, b) => b.registrado - a.registrado)[0];
    if (!m) { decir('No registraste nada en las últimas dos horas.'); return true; }
    editarMov(m.id); decir('Abrí tu último movimiento: ' + (m.desc || m.categoria || m.tipo) + ', ' + money(m.monto) + '. Ahí lo puedes borrar o corregir.');
    return true;
  }
  if (!/\bcuanto\b|\bcomo voy\b/.test(s)) return false;
  const p = patrimonio(), persona = personasActivas().find(x => new RegExp('\\b' + sinAcentos(x.nombre) + '\\b').test(s));
  if (persona && /\b(debe|debo|le debo|me debe)\b/.test(s)) {
    const v = saldoPersona(persona);
    decir(v > 0 ? persona.nombre + ' te debe ' + money(v) + '.' : v < 0 ? 'Le debes ' + money(-v) + ' a ' + persona.nombre + '.' : 'Tú y ' + persona.nombre + ' están a mano.'); return true;
  }
  if (/\b(me deben)\b/.test(s)) { decir('Te deben ' + money(p.teDeben) + ' en total.'); return true; }
  if (/\b(me queda|me quedan|puedo gastar|como voy)\b/.test(s)) {
    const rq = rangoQuincena(hoy()), queda = r2(resumenMes(hoy().slice(0, 7)).presupuesto / 2 - gastoPres(rq.desde, rq.hasta));
    decir(queda >= 0 ? 'Te quedan ' + money(queda, true) + ' para gastar esta quincena.' : 'Esta quincena ya te pasaste ' + money(-queda, true) + ' del presupuesto.'); return true;
  }
  if (/\b(debo|deuda)\b/.test(s)) { decir('Debes ' + money(p.deuda) + ' en tus tarjetas y préstamos.'); return true; }
  if (/\b(tengo|hay|disponible)\b/.test(s)) { decir('Tienes ' + money(p.disp) + ' disponibles en tus cuentas.'); return true; }
  if (/\b(llevo|gaste|he gastado|va gastado|gastado)\b/.test(s)) {
    const mk = hoy().slice(0, 7), r = resumenMes(mk), cat = catsGasto().find(c => s.includes(' ' + sinAcentos(c.nombre) + ' ')) || (PISTAS_CAT.find(x => x[0].test(s)) || [])[1];
    const c = typeof cat === 'string' ? catsGasto().find(x => x.nombre === cat) : cat;
    if (c) { const n = c.presupuesto > 0 ? presCat(r, c.nombre) : netoCat(r, c.nombre); decir('En ' + c.nombre + ' llevas ' + money(n, true) + ' este mes' + (c.presupuesto ? ', de ' + money(c.presupuesto, true) + ' de presupuesto.' : '.')); }
    else decir('Este mes llevas ' + money(r.enPres, true) + ' gastados de ' + money(r.presupuesto, true) + '.');
    return true;
  }
  return false;
}

/* ===================== Lo que anotaste fuera de la app (notificaciones y widget de atajos) ===================== */
async function revisarRapidos() {
  if (!NATIVO || !DATA) return;
  const r = await nativo('Finanzas', 'rapidos'), lista = (r && r.lista) || [];
  if (!lista.length) return;
  let hechos = 0, revisar = 0;
  const det = LS.get('fin_detectados', []);
  lista.forEach(x => {
    const t = String(x.texto || ''), base = claveDia(new Date(x.cuando || Date.now()));
    if (t === '__nada__') { const l = LS.get('fin_singasto', []); if (l.indexOf(base) < 0) l.push(base); LS.set('fin_singasto', l.slice(-120)); return; }
    if (/^__descartar__:/.test(t)) { descartarDetectadoSilencioso(t.slice(13)); return; }
    if (/^__confirmar__:/.test(t)) { const d = det.find(y => y.id === t.slice(13)); if (d && registrarDetectadoSolo(d)) hechos++; return; }
    if (/^__fav__:/.test(t)) {
      try {
        const f = JSON.parse(t.slice(8)), m = movDeLinea({ tipo: 'Gasto', monto: f.m, fecha: base, cuenta: f.cu, categoria: f.c, desc: f.d });
        // Si parece repetido no se guarda solo: queda en Inicio para que tú decidas
        if (avisoRepetido(m)) { det.push({ id: x.id, banco: 'Anotado', texto: f.d, cuando: x.cuando, monto: f.m, comercio: f.d, tipo: 'Gasto', cuenta: f.cu }); revisar++; }
        else { encolar('guardarMov', [m], true); hechos++; }
      } catch (e) { /* favorito viejo */ }
      return;
    }
    const l = entenderVarias(t, base), e = l[0];
    if (l.length > 1 && l.every(y => y.ok)) { l.forEach((y, i) => encolar('guardarMov', [movDeLinea(y, { registrado: (x.cuando || Date.now()) + i })], true)); hechos += l.length; }
    else if (e && e.ok && l.length === 1 && !avisoRepetido(movDeLinea(e))) { encolar('guardarMov', [movDeLinea(e, { registrado: x.cuando || Date.now() })], true); hechos++; }
    else { det.push({ id: x.id, banco: 'Anotado', texto: t, cuando: x.cuando, monto: e && e.monto || 0, comercio: t, tipo: e ? e.tipo : 'Gasto', cuenta: e ? e.cuenta : null, linea: t }); revisar++; }
  });
  LS.set('fin_detectados', det.slice(-40));
  pintar();
  if (hechos || revisar) toast((hechos ? 'Registré ' + hechos + (hechos === 1 ? ' gasto' : ' gastos') + ' que anotaste fuera de la app' : '') + (revisar ? (hechos ? '; ' : '') + revisar + ' para revisar en Inicio' : ''));
}
// Compras detectadas que confirmaste con "Registrar" en la notificación: se guardan solas
// ¿Ya registraste algo igual? Mismo tipo y monto, con un día de diferencia como máximo (en cualquier cuenta,
// porque la tarjeta que adivina la notificación puede no ser la que elegiste tú)
function yaRegistrado(tipo, monto, fecha, cuenta) {
  const r = movIgual({ id: '', tipo, monto, fecha, cuenta: cuenta || '', persona: '' }, true);
  return r && r.x;
}
function registrarDetectadoSolo(d) {
  const tipo = d.tipo === 'Ingreso' || d.tipo === 'Reembolso' ? d.tipo : 'Gasto';
  const cuenta = d.cuenta && cuentasPara(tipo).some(c => c.nombre === d.cuenta) ? d.cuenta : cuentaPorDefecto(tipo);
  const categoria = adivinarCategoria(d.comercio, tipo === 'Ingreso' ? 'Ingreso' : 'Gasto');
  if (!(d.monto > 0) || !cuenta || !categoria || d.otraMoneda) return false;
  // Si parece que ya lo registraste a mano, no se guarda otra vez: se queda en Inicio para que tú decidas
  if (yaRegistrado(tipo, d.monto, claveDia(new Date(d.cuando)), d.cuenta)) return false;
  encolar('guardarMov', [movDeLinea({ tipo, monto: d.monto, fecha: claveDia(new Date(d.cuando)), cuenta, categoria, desc: d.comercio })], true);
  quitarDetectado(d.id);
  return true;
}
function descartarDetectadoSilencioso(id) { quitarDetectado(id); }

/* ===================== Notificaciones del APK (registro rápido, recordatorio con respuesta, compras detectadas) ===================== */
const notifCfg = () => Object.assign({ rapida: false, detectados: true }, LS.get('fin_notif', {}));
function aplicarNotifNativas() {
  if (!NATIVO) return;
  const n = notifCfg(), av = avisosCfg(), [hh, mi] = String(av.hora || '21:00').split(':').map(Number);
  nativo('Finanzas', 'configurar', { rapida: !!n.rapida, detectados: fx('lector') && n.detectados !== false, recordatorio: !!av.diario, hora: hh || 21, minuto: mi || 0 });
}
async function alternarNotif(k) {
  const n = notifCfg(); n[k] = !n[k];
  if (n[k]) {
    const p = await nativo('LocalNotifications', 'requestPermissions');
    if (!p || p.display !== 'granted') { n[k] = false; toast('Permite las notificaciones de Finanzas en los ajustes de Android'); }
  }
  LS.set('fin_notif', n); vibrar(8); aplicarNotifNativas(); pintarHoja();
}
function htmlNotificaciones() {
  if (!NATIVO) return '';
  const n = notifCfg(), sw = (on, fn, t, d) => '<button class="switch" role="switch" aria-checked="' + !!on + '" ' + fn + '><span><b>' + t + '</b><br><span class="muted">' + d + '</span></span><span class="knob" aria-hidden="true"></span></button>';
  return sw(n.rapida, al('click', 'alternarNotif', 'rapida'), '✍️ Notificación para registrar', 'Queda fija en tu barra de notificaciones: tocas Escribir, pones "230 oxxo" y listo, sin abrir la app. También trae Ticket y Dictar.') +
    '<div class="card flat" style="margin-top:10px"><div class="t1">⚡ Más formas rápidas</div><ul class="ideas" style="margin-top:4px">' +
      '<li>Mantén presionado el ícono de Finanzas: <b>Gasto</b>, <b>Dictar</b> y <b>Ticket</b>.</li>' +
      '<li>Desliza dos veces hacia abajo, toca el lápiz del panel rápido y agrega <b>Registrar gasto</b>.</li></ul></div>' +
    (fx('lector') ? sw(n.detectados !== false, al('click', 'alternarNotif', 'detectados'), '🔔 Preguntarme por cada compra', 'Cuando tu banco avise de una compra, te llega "¿Registrar $230 en OXXO?" con botones Registrar, Editar y No es gasto.') : '');
}

/* ===================== Acciones de la barra rápida ===================== */
function escribirRapido() { RAPIDO_TXT = this.value; previewRapido(); }
function enterRapido() { if (EVENTO.key === 'Enter') { EVENTO.preventDefault(); enviarRapido(); } }
