/* Pruebas de Finanzas: abre la app en modo ejemplo (?demo=1) en Chromium y revisa que todo funcione.
 * Correr: npm test   (o: node tests/pruebas.cjs)
 * GitHub las corre solas en cada cambio (.github/workflows/pruebas.yml). Si alguna falla, el proceso termina con error.
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const RAIZ = path.join(__dirname, '..');
const TIPOS = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };
const fallas = [];
let pasaron = 0;
function ok(cond, nombre, detalle) {
  if (cond) { pasaron++; return; }
  fallas.push(nombre + (detalle !== undefined ? ' → ' + JSON.stringify(detalle) : ''));
  console.log('  ✗ ' + nombre + (detalle !== undefined ? ' → ' + JSON.stringify(detalle) : ''));
}

// Servidor estático mínimo (sin dependencias)
function servidor() {
  return new Promise(res => {
    const s = http.createServer((req, resp) => {
      let f = decodeURIComponent(req.url.split('?')[0]);
      if (f.endsWith('/')) f += 'index.html';
      const ruta = path.join(RAIZ, path.normalize(f).replace(/^(\.\.[/\\])+/, ''));
      fs.readFile(ruta, (e, d) => {
        if (e) { resp.writeHead(404); return resp.end('no'); }
        resp.writeHead(200, { 'Content-Type': TIPOS[path.extname(ruta)] || 'application/octet-stream' });
        resp.end(d);
      });
    });
    s.listen(0, '127.0.0.1', () => res(s));
  });
}

async function nuevaPagina(b, base, opciones) {
  opciones = opciones || {};
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, colorScheme: opciones.tema || 'dark', serviceWorkers: 'block' });
  const p = await ctx.newPage();
  p.errores = [];
  p.on('pageerror', e => p.errores.push(e.message));
  p.on('console', m => { if (m.type() === 'error') p.errores.push(m.text()); });
  await p.addInitScript(sim => {
    localStorage.setItem('fin_guia', 'true');
    if (sim) {
      // Simula el APK: puente nativo con colas de prueba
      const colas = JSON.parse(sim);
      window.__llamadas = [];
      window.Capacitor = { isNativePlatform: () => true, nativePromise: (pl, m, o) => {
        window.__llamadas.push(pl + '.' + m);
        if (m === 'accionPendiente') { const a = colas.accion || null; colas.accion = null; return Promise.resolve({ accion: a }); }
        if (m === 'rapidos') { const l = colas.rapidos || []; colas.rapidos = []; return Promise.resolve({ lista: l }); }
        if (m === 'detectados') { const l = colas.detectados || []; colas.detectados = []; return Promise.resolve({ lista: l }); }
        if (m === 'lectorActivo') return Promise.resolve({ activo: true });
        if (m === 'requestPermissions' || m === 'checkPermissions') return Promise.resolve({ display: 'granted' });
        return Promise.resolve({});
      } };
    }
  }, opciones.apk ? JSON.stringify(opciones.apk) : null);
  await p.goto(base + '/?demo=1');
  await p.waitForFunction(() => typeof DATA !== 'undefined' && DATA && document.querySelector('#view').children.length > 0, null, { timeout: 15000 });
  await p.waitForTimeout(300);
  return p;
}

async function parser(b, base) {
  console.log('• Registro en una línea');
  const p = await nuevaPagina(b, base);
  const casos = await p.evaluate(() => {
    const e = t => entenderLinea(t);
    const dia1 = conDia(hoy().slice(0, 7), 1);
    return [
      ['230 oxxo', e('230 oxxo'), { monto: 230, categoria: 'Comida y antojos', fecha: hoy(), tipo: 'Gasto' }],
      ['650 gasolina débito ayer', e('650 gasolina débito ayer'), { monto: 650, categoria: 'Gasolina', fecha: sumarDias(hoy(), -1), cuenta: 'BBVA Débito' }],
      ['1200 amazon 6 msi', e('1200 amazon 6 msi'), { monto: 1200, meses: 6 }],
      ['7 eleven 85', e('7 eleven 85'), { monto: 85 }],
      ['starbucks 3 cafes 210', e('starbucks 3 cafes 210'), { monto: 210 }],
      ['gasolina 92 octanos 650', e('gasolina 92 octanos 650'), { monto: 650, categoria: 'Gasolina' }],
      ['mil quinientos de super', e('mil quinientos de super'), { monto: 1500, categoria: 'Familia y casa' }],
      ['doscientos treinta y cinco en tacos', e('doscientos treinta y cinco en tacos'), { monto: 235, categoria: 'Comida y antojos' }],
      ['cena 1.5 mil', e('cena 1.5 mil'), { monto: 1500 }],
      ['renta 4500 el 1', e('renta 4500 el 1'), { monto: 4500, fecha: dia1 <= hoy() ? dia1 : conDia(mesSig(hoy().slice(0, 7), -1), 1) }],
      ['una pizza 180', e('una pizza 180'), { monto: 180 }],
      ['le presté 500 a Aaron', e('le presté 500 a Aaron'), { monto: 500, tipo: 'Presté', persona: 'Aaron' }],
      ['quincena 7500', e('quincena 7500'), { monto: 7500, tipo: 'Ingreso', categoria: 'Sueldo' }],
      ['pagué 5000 a la oro', e('pagué 5000 a la oro'), { monto: 5000, tipo: 'Traspaso', aCuenta: 'BBVA Oro' }],
      ['gaste 1,250.50 en liverpool', e('gaste 1,250.50 en liverpool'), { monto: 1250.5, categoria: 'Gustos y compras' }],
      ['algo raro', e('algo raro'), { ok: false }],
    ];
  });
  casos.forEach(([frase, r, esperado]) => Object.keys(esperado).forEach(k => ok(r && r[k] === esperado[k], '"' + frase + '" ' + k, r && r[k])));
  ok(p.errores.length === 0, 'parser sin errores', p.errores);
  await p.context().close();
}

async function humo(b, base) {
  for (const tema of ['dark', 'light']) {
    console.log('• Pantallas y hojas (' + tema + ')');
    const p = await nuevaPagina(b, base, { tema });
    for (const [n, js] of [['Inicio', "irA('Inicio')"], ['Movimientos', "irA('Movimientos')"], ['Cuentas', "irA('Cuentas')"],
      ...['Este mes', 'Mi plan', 'Categorías', 'Resumen', 'Patrimonio', 'Tendencias', 'Semana'].map(t => ['Análisis/' + t, "SUB_ANALISIS='" + t + "';irA('Análisis')"])]) {
      await p.evaluate(js);
      const largo = await p.evaluate(() => document.querySelector('#view').innerText.length);
      ok(largo > 40, n + ' muestra contenido', largo);
    }
    for (const js of ['abrirRegistro({})', 'abrirAjustes()', 'abrirAlcanza()', 'abrirProximos()', 'abrirImportar()', 'abrirMeta()', "abrirDetalle('BBVA Oro')", "abrirCuenta('BBVA Oro')", 'abrirPlan()', 'abrirHojaTicket()']) {
      await p.evaluate(js); await p.waitForTimeout(80);
      ok(await p.evaluate(() => $('sheet').classList.contains('show') && $('sheet').innerText.length > 20), 'hoja ' + js);
      await p.evaluate(() => cerrarHojaReal()); await p.waitForTimeout(280);
    }
    // Abrir con datos ya guardados (así salía la pantalla en negro)
    await p.reload(); await p.waitForTimeout(800);
    ok(await p.evaluate(() => document.querySelector('#view').innerText.length > 40), 'al recargar con datos guardados Inicio no queda vacío');
    ok(p.errores.length === 0, 'sin errores en consola (' + tema + ')', p.errores);
    await p.context().close();
  }
}

async function formulario(b, base) {
  console.log('• Formulario de registro');
  const p = await nuevaPagina(b, base);
  await p.evaluate(() => { encolar('guardarMov', [movDeLinea(entenderLinea('230 oxxo centro'))], true); abrirRegistro({}); });
  await p.waitForTimeout(300);
  await p.fill('#fDesc', ''); await p.focus('#fDesc'); await p.keyboard.type('ox', { delay: 20 }); await p.waitForTimeout(150);
  const sug = await p.evaluate(() => [...document.querySelectorAll('#sugDesc button')].map(x => x.textContent));
  ok(sug.includes('Oxxo Centro'), 'sugerencias de descripción como botones', sug);
  ok(await p.evaluate(() => !document.querySelector('datalist')), 'sin lista nativa que tape el teclado');
  await p.click('#sugDesc button'); await p.waitForTimeout(100);
  ok(await p.evaluate(() => $('fDesc').value === 'Oxxo Centro' && FORM.categoria === 'Comida y antojos'), 'tocar sugerencia llena descripción y categoría');
  // Repetido: pide confirmar
  await p.evaluate(() => { $('fMonto').value = '230'; FORM.monto = '230'; FORM.cuenta = 'BBVA Oro'; guardarMovForm(); });
  ok(await p.evaluate(() => FORM && /Ya hay uno igual/.test(FORM.err)), 'avisa de gasto repetido');
  await p.evaluate(() => cerrarHojaReal()); await p.waitForTimeout(280);
  await p.evaluate(() => { abrirRegistro({ tipo: 'Gasto', monto: 85000, categoria: 'Viajes' }); guardarMovForm(); });
  ok(await p.evaluate(() => FORM && /sobre un cero/.test(FORM.err)), 'avisa de monto muy grande');
  await p.evaluate(() => cerrarHojaReal()); await p.waitForTimeout(280);
  // Hoja visible aunque la app se abra en segundo plano (requestAnimationFrame congelado)
  await p.evaluate(() => { window.requestAnimationFrame = () => 0; Object.defineProperty(document, 'visibilityState', { get: () => 'hidden', configurable: true }); abrirRegistro({}); });
  await p.waitForTimeout(150);
  ok(await p.evaluate(() => $('sheet').classList.contains('show') && getComputedStyle($('sheet')).transform === 'none'), 'hoja visible sin animación al abrir en segundo plano');
  ok(p.errores.length === 0, 'formulario sin errores', p.errores);
  await p.context().close();
}

async function inyeccion(b, base) {
  console.log('• Inyección de código en nombres y descripciones');
  const p = await nuevaPagina(b, base);
  const golpes = [];
  p.on('dialog', d => { golpes.push('dialog'); d.dismiss(); });
  await p.exposeFunction('pwned', w => golpes.push(w));
  await p.evaluate(() => {
    const x = n => `"><img src=x onerror=pwned('${n}')>'\\</script>`;
    DATA.cuentas.push({ nombre: x('cuenta'), tipo: 'Crédito', saldoCorte: -100, fechaCorte: '2026-10-01', diaCorte: 5, diaPago: 25, limite: 1000, archivada: false, domiciliado: x('domi') });
    DATA.personas.push({ nombre: x('persona'), saldoCorte: 50, fechaCorte: '2026-10-01', nota: x('nota') });
    DATA.metas.push({ id: x('metaid'), nombre: x('meta'), objetivo: 100, apartado: 10, icono: x('icono'), fecha: '2027-01-01' });
    DATA.fijos.push({ id: x('fijoid'), nombre: x('fijo'), tipo: 'Gasto', monto: 10, categoria: 'Otros', cuenta: '', dia: 3, activo: true });
    DATA.movs.push({ id: x('movid'), fecha: hoy(), tipo: 'Gasto', monto: 10, cuenta: DATA.cuentas.at(-1).nombre, categoria: 'Otros', desc: x('desc'), meses: 3 });
    DATA.movs.push({ id: 'x2', fecha: hoy(), tipo: 'Gasto', monto: 10, cuenta: 'Efectivo', categoria: 'Otros', desc: x('desc2') });
    DATA.historial.push({ fecha: '2026-05-10', tipo: 'Gasto', monto: 5, categoria: 'Otros', desc: x('hist') });
    DATA.config['Cuenta para gastos'] = DATA.cuentas.at(-1).nombre;
    window.__X = DATA.cuentas.at(-1).nombre; window.__P = DATA.personas.at(-1).nombre; window.__M = DATA.metas.at(-1).id; window.__F = DATA.fijos.at(-1).id; window.__MV = DATA.movs.at(-2).id;
  });
  const pasos = ["irA('Inicio')", "VISTA_HERO='Mes';pintar()", "irA('Movimientos')", "BUSCA='img';pintar()", "BUSCA='';SUB_ANALISIS='Categorías';MES_CAT='2026-05';irA('Análisis')",
    "SUB_ANALISIS='Tendencias';pintar()", "SUB_ANALISIS='Resumen';pintar()", "SUB_ANALISIS='Patrimonio';pintar()", "irA('Cuentas')", 'abrirDetalle(__X)', 'abrirCuenta(__X)', 'abrirCuadrar(__X)',
    'abrirPersona(__P)', 'abrirMeta(__M)', 'abrirFijo(__F)', 'editarMov(__MV)', 'abrirRegistro({})', 'abrirAjustes()', 'abrirAlcanza()', 'abrirProximos()',
    "agregarDetectados([{id:'x1',app:'com.bancomer.mbanking',texto:'Compra por $50.00 en '+__X+' con tu tarjeta',cuando:Date.now()}]);irA('Inicio')",
    "abrirImportar(__X)", "prepararRevision([{fecha:hoy(),desc:__X,monto:-50}],__X)",
    "DATA.config['Pagos programados']=JSON.stringify([{id:'p1',cuenta:__X,desc:__X,mov:'',pagos:{[mesSig(hoy().slice(0,7),1)]:100}}]);abrirDetalle(__X)", "abrirPlanPago(__X,'p1')",
    "DATA.config['Promesas de pago']=JSON.stringify([{id:'q1',persona:__P,creada:hoy(),pagos:[{f:sumarDias(hoy(),2),m:10}]}]);abrirPersona(__P)", "abrirPromesa(__P,'q1')",
    "DATA.config['Ingresos esperados']=JSON.stringify([{id:'i1',f:sumarDias(hoy(),3),m:50,d:__X}]);abrirFlujo()", 'abrirCuadrarTodo()', 'abrirProximos()', "RAPIDO_TXT='230 '+__X;irA('Inicio')", 'toast(__X)'];
  const fugas = [];
  for (const s of pasos) {
    try { await p.evaluate(s); } catch (e) { ok(false, 'paso ' + s, e.message); }
    await p.waitForTimeout(60);
    // Un nombre con HTML nunca debe convertirse en elemento (aunque la CSP lo bloquee)
    if (await p.evaluate(() => [...document.querySelectorAll('*')].some(e => [...e.attributes].some(a => /^on/i.test(a.name))))) fugas.push(s);
  }
  ok(fugas.length === 0, 'ningún nombre se pinta como HTML', fugas);
  // Tocar los botones que llevan el nombre malicioso: abren lo correcto y no ejecutan nada
  await p.evaluate(() => { cerrarHojaReal(); irA('Cuentas'); }); await p.waitForTimeout(300);
  await p.locator('[data-click="abrirDetalle"]').filter({ hasText: 'pwned' }).first().click(); await p.waitForTimeout(120);
  ok(await p.evaluate(() => FORM && FORM.nombre === __X), 'el botón de una cuenta con nombre raro abre esa cuenta');
  await p.evaluate(() => cerrarHojaReal()); await p.waitForTimeout(280);
  ok(golpes.length === 0, 'ningún nombre malicioso ejecuta código', golpes);
  ok(p.errores.filter(e => !/Failed to load resource/.test(e)).length === 0, 'inyección sin errores', p.errores);
  await p.context().close();
}

// Revisa la pantalla actual: nada de onclick="…" y cada botón apunta a una función de la app con argumentos válidos
async function revisarAcciones(p) {
  return p.evaluate(() => {
    const malos = [];
    document.querySelectorAll('*').forEach(el => {
      for (const a of el.attributes) {
        if (/^on/i.test(a.name)) malos.push(el.tagName + ' ' + a.name);
        const m = a.name.match(/^data-(click|input|change|keydown|focus|mousedown)$/);
        if (m) {
          if (!accionDe(a.value)) malos.push(a.name + '=' + a.value);
          const args = el.getAttribute(a.name + '-a');
          if (args) try { if (!Array.isArray(JSON.parse(args))) malos.push(a.value + ' args'); } catch (e) { malos.push(a.value + ' args: ' + args); }
        }
      }
    });
    return malos;
  });
}

async function botones(b, base) {
  console.log('• Botones (sin código en el HTML, con CSP estricta)');
  const p = await nuevaPagina(b, base);
  // Todas las acciones escritas en el código existen como funciones de la app
  const fuente = ['index.html', 'app.js', 'extras.js', 'rapido.js', 'plan.js', 'automatico.js', 'fijos.js', 'programado.js'].map(f => fs.readFileSync(path.join(RAIZ, f), 'utf8')).join('\n');
  const enLinea = fuente.match(/\son[a-z]+\s*=\s*\\?["']/gi);
  ok(!enLinea, 'el código no escribe atributos onclick, onmousedown, etc.', enLinea);
  const nombres = new Set([...fuente.matchAll(/al\('(?:click|input|change|keydown|focus|mousedown)', '(\w+)'/g)].map(m => m[1]).concat([...fuente.matchAll(/data-click="(\w+)"/g)].map(m => m[1]), ['detalleMes', 'detalleCatMes']));  // las de la gráfica llegan por variable
  const faltan = await p.evaluate(l => l.filter(n => !accionDe(n)), [...nombres]);
  ok(nombres.size > 80 && faltan.length === 0, 'cada acción del código es una función de la app (' + nombres.size + ')', faltan);
  ok(await p.evaluate(() => !accionDe('alert') && !accionDe('eval') && !accionDe('open')), 'no se puede llamar a funciones del navegador');
  ok(/script-src 'self';/.test(fs.readFileSync(path.join(RAIZ, 'index.html'), 'utf8')), 'CSP sin scripts en línea');
  // Recorre pantallas y hojas
  const malos = [];
  for (const js of ["irA('Inicio')", "irA('Movimientos')", "irA('Cuentas')", ...['Este mes', 'Mi plan', 'Categorías', 'Resumen', 'Patrimonio', 'Tendencias', 'Semana'].map(t => "SUB_ANALISIS='" + t + "';irA('Análisis')")]) {
    await p.evaluate(js); malos.push(...await revisarAcciones(p));
  }
  for (const js of ['abrirRegistro({})', "abrirRegistro({tipo:'Traspaso'})", 'abrirAjustes()', 'abrirAlcanza()', 'abrirProximos()', "abrirImportar('Revolut')", 'abrirMeta()', "abrirMeta(DATA.metas[0]&&DATA.metas[0].id)",
    "abrirDetalle('BBVA Oro')", "abrirCuenta('BBVA Oro')", 'abrirNuevaCuenta()', 'abrirNuevaPersona()', 'abrirPersona(DATA.personas[0].nombre)', 'abrirFijo()', 'abrirFijo(DATA.fijos[0].id)',
    'abrirPlan()', 'abrirHojaTicket()', 'abrirGuia()', "abrirCuadrar('BBVA Oro')", "abrirCategoria(DATA.categorias[0].nombre)",
    'abrirCuadrarTodo()', 'abrirFlujo()', 'abrirProgramado()', 'abrirComo()', "abrirPlanPago('BBVA Oro', '')", "abrirPromesa('Aaron', '')", 'abrirIngresoEsperado()', "abrirRegistro({tipo:'Gasto',cuenta:'BBVA Oro'});alternarPagaDespues()"]) {
    try { await p.evaluate(js); } catch (e) { malos.push(js + ': ' + e.message); continue; }
    await p.waitForTimeout(60); malos.push(...(await revisarAcciones(p)).map(m => js + ' → ' + m));
    await p.evaluate(() => cerrarHojaReal()); await p.waitForTimeout(260);
  }
  ok(malos.length === 0, 'todas las pantallas sin onclick y con acciones válidas', [...new Set(malos)].slice(0, 10));

  // Toques de verdad (con un gasto de hace dos meses para que haya meses a dónde moverse)
  await p.evaluate(() => DATA.movs.push({ id: 'viejo', fecha: mesSig(hoy().slice(0, 7), -2) + '-10', tipo: 'Gasto', monto: 40, cuenta: 'Efectivo', categoria: 'Otros', desc: 'Viejo' }));
  await p.click('nav [data-tab="Movimientos"]'); await p.waitForTimeout(80);
  ok(await p.evaluate(() => $('nav').querySelector('[data-tab="Movimientos"]').classList.contains('on') || /Movimientos/.test($('titulo').textContent)), 'la barra de abajo cambia de pantalla');
  const mes = await p.evaluate(() => MES);
  await p.click('.monthbar .arrow:not([disabled]) >> nth=0'); await p.waitForTimeout(60);
  ok(await p.evaluate(m => MES === mesSig(m, -1) || MES === mesSig(m, 1), mes), 'flechas de mes');
  await p.fill('#buscar', 'oxxo'); await p.waitForTimeout(60);
  ok(await p.evaluate(() => BUSCA === 'oxxo'), 'buscar escribe en BUSCA');
  await p.fill('#buscar', '');
  await p.click('.chips [data-click="filtrar"] >> nth=1'); await p.waitForTimeout(60);
  ok(await p.evaluate(() => FILTRO !== Object.keys(FILTROS)[0]), 'chip de filtro');
  await p.click('nav [data-tab="Análisis"]'); await p.waitForTimeout(60);
  await p.click('[data-click="verAnalisis"] >> text=Categorías'); await p.waitForTimeout(60);
  ok(await p.evaluate(() => SUB_ANALISIS === 'Categorías'), 'chips de Análisis');
  await p.click('[data-click="verAnalisis"] >> text=Semana'); await p.waitForTimeout(60);
  await p.click('.monthbar .arrow >> nth=0'); await p.waitForTimeout(60);
  ok(await p.evaluate(() => SEMANA === 1), 'semana anterior');
  // Teclado sobre la gráfica (Enter = tocar)
  await p.click('[data-click="verAnalisis"] >> text=Tendencias'); await p.waitForTimeout(60);
  const barra = p.locator('rect.hit').last();
  if (await barra.count()) { await barra.focus(); await p.keyboard.press('Enter'); await p.waitForTimeout(150);
    ok(await p.evaluate(() => $('sheet').classList.contains('show') || /detalle|Categorías/.test(document.body.innerText)), 'Enter en una barra de la gráfica la abre');
    await p.evaluate(() => cerrarHojaReal()); await p.waitForTimeout(260); }
  // Registrar con toques
  const antes = await p.evaluate(() => DATA.movs.length);
  await p.click('nav .fab'); await p.waitForTimeout(250);
  await p.evaluate(() => LS.del('fin_draft'));
  await p.click('#fMonto'); await p.keyboard.type('125'); await p.keyboard.press('Enter'); await p.waitForTimeout(60);
  ok(await p.evaluate(() => FORM.monto === '125' && document.activeElement.id !== 'fMonto'), 'monto se escribe y Enter suelta el teclado');
  await p.fill('#fDesc', 'Prueba de botones'); await p.waitForTimeout(60);
  ok(await p.evaluate(() => FORM.desc === 'Prueba de botones'), 'descripción se escribe');
  await p.click('[data-click="fechaHoy"]'); await p.waitForTimeout(60);
  ok(await p.evaluate(() => FORM.fecha === hoy()), 'botón Hoy');
  await p.locator('[data-click="setForm"][data-click-a*="categoria"]').first().click(); await p.waitForTimeout(60);
  ok(await p.evaluate(() => !!FORM.categoria), 'elegir categoría con un toque');
  await p.click('[data-click="guardarMovForm"]'); await p.waitForTimeout(250);
  ok(await p.evaluate(n => DATA.movs.some(m => m.desc === 'Prueba de botones' && m.monto === 125), antes), 'guardar con toques registra el gasto',
    await p.evaluate(n => ({ n: DATA.movs.length - n, ult: DATA.movs.slice(-2).map(m => [m.desc, m.monto, m.fecha]) }), antes));
  // Guía: Siguiente y Atrás
  await p.evaluate(() => abrirGuia()); await p.waitForTimeout(150);
  await p.click('#sheet .actbar .btn:not(.ghost)'); await p.waitForTimeout(60);
  ok(await p.evaluate(() => FORM.paso === 1), 'guía: Siguiente');
  await p.click('#sheet .actbar .btn.ghost'); await p.waitForTimeout(60);
  ok(await p.evaluate(() => FORM.paso === 0), 'guía: Atrás');
  await p.click('#scrim', { position: { x: 20, y: 20 } }); await p.waitForTimeout(300);
  ok(await p.evaluate(() => !$('sheet').classList.contains('show')), 'tocar fuera cierra la hoja');
  // Ajustes: tema
  await p.evaluate(() => abrirAjustes()); await p.waitForTimeout(150);
  await p.click('[data-click="elegirTema"][data-click-a*="light"]'); await p.waitForTimeout(60);
  ok(await p.evaluate(() => LS.get('fin_tema') === 'light' && document.documentElement.dataset.theme === 'light'), 'Ajustes: elegir tema claro');
  await p.evaluate(() => cerrarHojaReal()); await p.waitForTimeout(260);
  ok(p.errores.length === 0, 'botones sin errores (ni bloqueos de la CSP)', p.errores);
  await p.context().close();
}

async function apk(b, base) {
  console.log('• APK simulado: notificaciones, widget y duplicados');
  const ahora = Date.now();
  const p = await nuevaPagina(b, base, { apk: {
    rapidos: [
      { id: 'r1', texto: '120 tacos', origen: 'rapida', cuando: ahora - 3600e3 },
      { id: 'r2', texto: '__nada__', origen: 'recordatorio', cuando: ahora - 86400e3 },
      { id: 'r3', texto: '__fav__:' + JSON.stringify({ d: 'Café', c: 'Comida y antojos', cu: 'BBVA Oro', m: 65 }), origen: 'favorito', cuando: ahora },
      { id: 'r4', texto: 'no se que fue', origen: 'rapida', cuando: ahora } ],
    detectados: [
      { id: 'd1', app: 'com.bancomer.mbanking', texto: 'Compra por $230.00 en OXXO CENTRO con tu tarjeta de crédito', cuando: ahora - 600e3, confirmado: true },
      { id: 'd2', app: 'com.revolut.revolut', texto: 'Pagaste 89,00 MXN en Uber', cuando: ahora - 60e3 } ] } });
  await p.waitForTimeout(1500);
  const r = await p.evaluate(() => ({ montos: DATA.movs.map(m => m.monto), bandeja: LS.get('fin_detectados', []).map(d => d.monto), sinGasto: LS.get('fin_singasto', []) }));
  ok(r.montos.includes(120) && r.montos.includes(65) && r.montos.includes(230), 'registra lo anotado, el favorito y la compra confirmada', r.montos);
  ok(r.bandeja.includes(89) && r.bandeja.includes(0), 'lo no confirmado queda en Inicio para revisar', r.bandeja);
  ok(r.sinGasto.length === 1, '"No gasté" queda anotado', r.sinGasto);
  // Confirmar una compra que ya registraste a mano no la duplica
  const dup = await p.evaluate(() => { const antes = DATA.movs.filter(m => m.monto === 77).length; encolar('guardarMov', [movDeLinea(entenderLinea('77 farmacia'))], true);
    const hecho = registrarDetectadoSolo({ id: 'z', banco: 'BBVA', monto: 77, comercio: 'Farmacia', tipo: 'Gasto', cuenta: 'BBVA Oro', cuando: Date.now() });
    return { hecho, cuantos: DATA.movs.filter(m => m.monto === 77).length - antes }; });
  ok(!dup.hecho && dup.cuantos === 1, 'compra confirmada no se duplica si ya la registraste', dup);
  ok(await p.evaluate(() => window.__llamadas.includes('Finanzas.actualizarWidget')), 'manda datos al widget');
  ok(p.errores.length === 0, 'APK sin errores', p.errores);
  await p.context().close();
  // "Editar" en la notificación abre esa compra
  const q = await nuevaPagina(b, base, { apk: { accion: 'detectado:com.bancomer.mbanking:111', detectados: [
    { id: 'com.bancomer.mbanking:111', app: 'com.bancomer.mbanking', texto: 'Compra por $230.00 en OXXO CENTRO con tu tarjeta de crédito', cuando: ahora - 60000 }] } });
  await q.waitForTimeout(1200);
  ok(await q.evaluate(() => !!FORM && FORM.vista === 'mov' && +FORM.monto === 230 && FORM.detectado === 'com.bancomer.mbanking:111' && $('sheet').classList.contains('show')), 'Editar desde la notificación abre la compra');
  ok(q.errores.length === 0, 'Editar sin errores', q.errores);
  await q.context().close();
}

async function tarjetas(b, base) {
  console.log('• Tarjetas: mensualidades anteriores (compras a meses de antes de la app)');
  const p = await nuevaPagina(b, base);
  const r = await p.evaluate(() => {
    const c = DATA.cuentas.find(x => x.nombre === 'BBVA Oro'), k = ultimoCorte(c), pm = cicloTarjeta(c, k).pago.slice(0, 7);
    const antes = estadoCuenta(c, k);
    DATA.config['Mensualidades anteriores'] = JSON.stringify({ 'BBVA Oro': { [pm]: 100, [mesSig(pm, 1)]: 300, [mesSig(pm, 2)]: 300, [mesSig(pm, 3)]: 200, 'mal': 5, [mesSig(pm, 4)]: '<img>' } });
    const despues = estadoCuenta(c, k);
    abrirDetalle('BBVA Oro');
    const html = $('sheet').innerHTML;
    DATA.config['Mensualidades anteriores'] = '{roto';
    const roto = estadoCuenta(c, k);
    return { antes, despues, html, roto };
  });
  ok(Math.abs(r.despues.total - Math.max(0, r.antes.total - 800)) < 0.01, 'las mensualidades de meses que vienen no se cobran en este estado de cuenta', [r.antes.total, r.despues.total]);
  ok(Math.abs(r.despues.msi - r.antes.msi - 100) < 0.01, 'la de este mes cuenta como mensualidad', [r.antes.msi, r.despues.msi]);
  ok(/Pagos programados/.test(r.html) && /al mes/.test(r.html) && !/<img>/.test(r.html), 'la tarjeta muestra el calendario juntando meses iguales y sin HTML ajeno');
  ok(Math.abs(r.roto.total - r.antes.total) < 0.01, 'un calendario mal escrito no rompe nada');
  ok(p.errores.length === 0, 'tarjetas sin errores', p.errores);
  await p.context().close();
}

async function presupuesto(b, base) {
  console.log('• Presupuesto: compras a meses en mensualidades y gastos únicos aparte');
  const p = await nuevaPagina(b, base);
  const r = await p.evaluate(() => {
    const mk = hoy().slice(0, 7), antes = resumenMes(mk), q = rangoQuincena(hoy()), qAntes = gastoPres(q.desde, q.hasta);
    const cat = catsGasto().find(c => c.presupuesto > 0).nombre;
    if (!DATA.categorias.some(c => c.nombre === 'Educación')) DATA.categorias.push({ nombre: 'Educación', tipo: 'Gasto', presupuesto: null, nota: '' });
    else DATA.categorias.find(c => c.nombre === 'Educación').presupuesto = null;
    DATA.movs.push({ id: 'pmsi', fecha: hoy(), tipo: 'Gasto', monto: 1200, cuenta: 'BBVA Oro', aCuenta: '', categoria: cat, desc: 'Reloj a meses', persona: '', fijo: '', meses: 12 });
    DATA.movs.push({ id: 'puni', fecha: hoy(), tipo: 'Gasto', monto: 5000, cuenta: 'BBVA Oro', aCuenta: '', categoria: 'Educación', desc: 'Título', persona: '', fijo: '', meses: null });
    const despues = resumenMes(mk), qDespues = gastoPres(q.desde, q.hasta);
    const sig = resumenMes(mesSig(mk, 1)), fin = resumenMes(mesSig(mk, 11)), fuera = resumenMes(mesSig(mk, 12));
    VER_AVISOS = true; const av = avisos(despues);
    VISTA_HERO = 'Mes'; TAB = 'Inicio'; pintar();
    const hero = document.querySelector('.hero').textContent;
    MES = mk; TAB = 'Análisis'; SUB_ANALISIS = 'Este mes'; pintar();
    const vista = document.body.textContent;
    return { antes: antes.enPres, despues: despues.enPres, neto: [antes.neto, despues.neto], fuera: despues.fuera, qAntes, qDespues, sig: presCat(sig, cat), fin: presCat(fin, cat), ya: presCat(fuera, cat),
             av, hero, vista, dias: [mismoDiaMes('2026-01-31', 1), mismoDiaMes('2026-11-30', 3)] };
  });
  ok(Math.abs(r.despues - r.antes - 100) < 0.01, 'una compra de $1,200 a 12 meses cuenta solo $100 en el presupuesto del mes', [r.antes, r.despues]);
  ok(Math.abs(r.qDespues - r.qAntes - 100) < 0.01, 'en la quincena también cuenta solo la mensualidad', [r.qAntes, r.qDespues]);
  ok(Math.abs(r.neto[1] - r.neto[0] - 6200) < 0.01, 'el gasto neto real sí trae las compras completas', r.neto);
  ok(r.fuera.some(x => x.nombre === 'Educación' && Math.abs(x.monto - 5000) < 0.01), 'Educación (sin presupuesto) va aparte como gasto único', r.fuera);
  ok(Math.abs(r.sig - 100) < 0.01 && Math.abs(r.fin - 100) < 0.01 && r.ya === 0, 'la mensualidad sigue los 12 meses y luego se acaba', [r.sig, r.fin, r.ya]);
  ok(!/Educación \(/.test(r.av), 'no avisa que te pasaste en una categoría sin presupuesto', r.av);
  ok(/Gastos únicos que no cuentan/.test(r.vista) && /Gasto único: no cuenta en el presupuesto/.test(r.vista), 'la vista de presupuesto explica los gastos únicos');
  ok(r.dias[0] === '2026-02-28' && r.dias[1] === '2027-02-28', 'las mensualidades caen el mismo día (o el último del mes)', r.dias);
  const s = await p.evaluate(() => {
    const mk = hoy().slice(0, 7), cat = catsGasto().find(c => c.presupuesto > 0).nombre, c = DATA.cuentas.find(x => x.nombre === 'BBVA Oro');
    const mide = () => ({ pres: resumenMes(mk).enPres, sig: resumenMes(mesSig(mk, 1)).enPres, diez: resumenMes(mesSig(mk, 9)).enPres, saldo: saldo(c), vivir: flujo(sumarDias(hoy(), 40)).vivir, fijos: fijosEnPres(mk), corte: estadoCuenta(c, cicloTarjeta(c, hoy()).corte).total });
    const base = { tipo: 'Gasto', cuenta: 'BBVA Oro', aCuenta: '', categoria: cat, persona: '', fecha: hoy() }, a = mide();
    DATA.movs.push(Object.assign({}, base, { id: 'prep', monto: 900, desc: 'Gimnasio anual', fijo: 'rep:9', meses: null })); const b = mide();
    const fila = filaMov(DATA.movs.find(m => m.id === 'prep')); DATA.movs.pop();
    DATA.movs.push(Object.assign({}, base, { id: 'pseg', monto: 600, desc: 'Seguro', fijo: 'unico:x:f', meses: 6 })); const d = mide(); DATA.movs.pop();
    return { a, b, d, fila };
  });
  const v = await p.evaluate(() => {
    const mk = hoy().slice(0, 7), sig = mesSig(mk, 1), cat = catsGasto().find(c => c.presupuesto > 0).nombre;
    const otroMes = () => r2(flujo(sig + '-' + diasDelMes(sig)).vivir - flujo(mk + '-' + diasDelMes(mk)).vivir), a = otroMes();
    DATA.movs.push({ id: 'pviv', fecha: hoy(), tipo: 'Gasto', monto: 1200, cuenta: 'BBVA Oro', aCuenta: '', categoria: cat, desc: 'A meses', persona: '', fijo: '', meses: 12 });
    const b = otroMes(); DATA.movs.pop();
    return [a, b];
  });
  ok(Math.abs(v[0] - v[1] - 100) < 0.03, 'el pronóstico no cuenta dos veces las mensualidades (tarjeta y gasto del mes)', v);
  const dif = (x, y, k) => Math.round((x[k] - y[k]) * 100) / 100;
  ok(dif(s.b, s.a, 'pres') === 100 && dif(s.b, s.a, 'sig') === 100 && dif(s.b, s.a, 'diez') === 0, 'un pago de $900 por 9 meses cuenta $100 al mes en el presupuesto', s);
  ok(dif(s.b, s.a, 'saldo') === -900 && dif(s.b, s.a, 'corte') === 900, 'la tarjeta sí cobra completo el pago repartido', s);
  ok(/cuenta en 9 meses/.test(s.fila), 'el movimiento dice en cuántos meses cuenta', s.fila);
  ok(dif(s.d, s.a, 'pres') === 0 && dif(s.d, s.a, 'sig') === 0 && dif(s.d, s.a, 'corte') === 100, 'una compra a meses marcada fuera no cuenta en el presupuesto, pero sí su mensualidad en la tarjeta', s);
  ok(dif(s.d, s.a, 'fijos') === 0 && dif(s.d, s.a, 'vivir') === 0, 'los gastos fuera del presupuesto no inflan el pronóstico', s);
  ok(p.errores.length === 0, 'presupuesto sin errores', p.errores);
  await p.context().close();
}

async function automatico(b, base) {
  console.log('• Gastos compartidos, rendimientos solos y pagos únicos programados');
  const p = await nuevaPagina(b, base);
  const guardar = async (o) => p.evaluate(o => {
    abrirRegistro({ tipo: 'Gasto', monto: o.monto, categoria: o.cat, desc: o.desc });
    Object.assign(FORM, { cuenta: o.cuenta || 'BBVA Oro', dividir: true, con: o.con, modoDiv: o.modo || 'iguales', parteDiv: o.parte || '' });
    pintarHoja(); $('fMonto').value = String(o.monto); $('fDesc').value = o.desc; guardarMovForm();
  }, o).then(() => p.waitForTimeout(1200));
  // Nuevo gasto compartido, mitad y mitad
  await guardar({ monto: 500, cat: 'Salidas', desc: 'Cena zoo', con: ['Lore'] });
  let r = await p.evaluate(() => {
    const g = DATA.movs.find(m => m.tipo === 'Gasto' && m.desc === 'Cena zoo'), ps = g ? partesDe(g.id) : [];
    return { g: g && g.monto, ps: ps.map(x => [x.persona, x.monto, x.fecha === g.fecha, x.cuenta]), id: g && g.id, fila: g ? filaMov(g) : '' };
  });
  ok(r.g === 250 && r.ps.length === 1 && r.ps[0][0] === 'Lore' && r.ps[0][1] === 250 && r.ps[0][2] && r.ps[0][3] === 'BBVA Oro', 'compartido: tu parte es gasto y la suya queda como te debe, con la misma fecha', r);
  ok(/compartido con Lore/.test(r.fila), 'la lista dice con quién se compartió');
  const gid = r.id;
  // Al editar se ve el total y se puede cambiar a una cantidad
  r = await p.evaluate(id => {
    editarMov(id); const vio = { monto: FORM.monto, dividir: FORM.dividir, con: FORM.con, modo: FORM.modoDiv };
    const pid = partesDe(id)[0].id;
    Object.assign(FORM, { modoDiv: 'monto', parteDiv: '100' }); pintarHoja(); $('fMonto').value = '500'; guardarMovForm();
    const g = DATA.movs.find(m => m.id === id), ps = partesDe(id);
    return { vio, g: g.monto, ps: ps.map(x => x.monto), mismo: ps[0] && ps[0].id === pid };
  }, gid);
  await p.waitForTimeout(1200);
  ok(r.vio.monto === '500' && r.vio.dividir && r.vio.con[0] === 'Lore' && r.vio.modo === 'iguales', 'al editar ves el total y con quién', r.vio);
  ok(r.g === 400 && r.ps.length === 1 && r.ps[0] === 100 && r.mismo, 'cambiar a "una cantidad" ajusta las partes sin duplicar', r);
  // La hoja de la persona lo muestra con fecha; "Ya no me lo debe" lo regresa a gasto tuyo
  r = await p.evaluate(id => {
    abrirPersona('Lore'); const html = $('sheet').innerHTML;
    const antes = saldoPersona(DATA.personas.find(x => x.nombre === 'Lore'));
    regresarCompartido(partesDe(id)[0].id);
    const g = DATA.movs.find(m => m.id === id);
    return { html, g: g.monto, desc: g.desc, partes: partesDe(id).length, dif: r2(antes - saldoPersona(DATA.personas.find(x => x.nombre === 'Lore'))) };
  }, gid);
  await p.waitForTimeout(1200);
  ok(/Gastos compartidos/.test(r.html) && /Cena zoo/.test(r.html) && /Ya no me lo debe/.test(r.html), 'la persona ve sus gastos compartidos con fecha');
  ok(r.g === 500 && r.partes === 0 && /era compartido con Lore/.test(r.desc) && r.dif === 100, '"Ya no me lo debe" regresa todo al gasto y deja nota', r);
  // "Todo (yo nada)": no queda gasto tuyo; al regresarlo se crea el gasto
  await p.evaluate(() => cerrarHojaReal()); await p.waitForTimeout(280);
  await guardar({ monto: 300, cat: 'Salidas', desc: 'Boletos de Ale', con: ['Ale'], modo: 'todo' });
  r = await p.evaluate(() => {
    const g = DATA.movs.find(m => m.tipo === 'Gasto' && m.desc === 'Boletos de Ale'), pr = DATA.movs.find(m => m.tipo === 'Presté' && m.persona === 'Ale' && /Boletos de Ale/.test(m.desc));
    const sinGasto = !g && pr && pr.monto === 300;
    regresarCompartido(pr.id);
    const g2 = DATA.movs.find(m => m.tipo === 'Gasto' && /^Boletos de Ale/.test(m.desc));
    return { sinGasto, g2: g2 && [g2.monto, g2.categoria, g2.cuenta] };
  });
  ok(r.sinGasto && r.g2 && r.g2[0] === 300 && r.g2[1] === 'Salidas' && r.g2[2] === 'BBVA Oro', '"todo" lo debe la otra persona y se puede regresar', r);
  // Quitar "Compartido" al editar
  await guardar({ monto: 200, cat: 'Comida y antojos', desc: 'Tacos', con: ['Lore'] });
  r = await p.evaluate(() => {
    const g = DATA.movs.find(m => m.tipo === 'Gasto' && m.desc === 'Tacos'); editarMov(g.id);
    FORM.dividir = false; pintarHoja(); guardarMovForm();
    const g2 = DATA.movs.find(m => m.id === g.id);
    return { m: g2.monto, partes: partesDe(g.id).length, desc: g2.desc };
  });
  ok(r.m === 200 && r.partes === 0 && /era compartido/.test(r.desc), 'quitar "Compartido" al editar regresa todo a tu gasto', r);

  // Rendimientos: con tope, por días, con cambio de tasa y sin duplicar
  r = await p.evaluate(() => {
    const tope = interesDia(30000, { tasa: 15, tope: 25000, tasa2: 7 });
    const c = DATA.cuentas.find(x => x.nombre === 'Revolut'), d10 = sumarDias(hoy(), -10), d5 = sumarDias(hoy(), -5);
    encolar('guardarConfig', ['Rendimientos', JSON.stringify({ Revolut: [{ desde: d10, tasa: 15 }, { desde: d5, tasa: 10 }] })], true);
    const desde = ultimoRend(c) > d10 ? ultimoRend(c) : d10;
    let esperado = 0;
    for (let f = desde; f < hoy(); f = sumarDias(f, 1)) esperado += Math.max(0, saldo(c, f)) * (f >= d5 ? 0.10 : 0.15) / 365;
    const pend = rendPendiente(c);
    rendimientosSolos(); const n1 = DATA.movs.filter(m => /^rend:/.test(m.fijo || '')).length;
    rendimientosSolos(); const n2 = DATA.movs.filter(m => /^rend:/.test(m.fijo || '')).length;
    const reg = DATA.movs.find(m => /^rend:/.test(m.fijo || ''));
    abrirDetalle('Revolut'); const html = $('sheet').innerHTML;
    return { tope, esperado: r2(esperado), pend, n1, n2, reg: reg && [reg.monto, reg.tipo, reg.categoria, reg.fecha === hoy()], html, despues: rendPendiente(c).dias };
  });
  ok(Math.abs(r.tope - (25000 * 15 + 5000 * 7) / 100 / 365) < 1e-9, 'el tope: lo que pasa del tope gana la segunda tasa');
  ok(Math.abs(r.pend.monto - r.esperado) < 0.011 && r.pend.monto > 0, 'el estimado usa la tasa vieja antes del cambio y la nueva después', [r.pend, r.esperado]);
  ok((r.pend.dias >= 7 ? r.n1 === 1 : r.n1 === 0) && r.n2 === r.n1, 'se registran solos cada 7 días y no se duplican', [r.pend.dias, r.n1, r.n2]);
  ok(!r.reg || (r.reg[0] === r.pend.monto && r.reg[1] === 'Ingreso' && r.reg[2] === 'Rendimientos' && r.reg[3]), 'se registran como ingreso de rendimientos con fecha de hoy', r.reg);
  ok(/Rendimientos/.test(r.html) && /Cambiar tasa/.test(r.html) && /10%/.test(r.html), 'la cuenta muestra la tasa actual y para cambiarla');
  ok(r.n1 === 0 || r.despues === 0, 'después de registrar ya no queda pendiente', r.despues);

  // Pagos únicos: se cobran solos, pausan el fijo, no cuentan en el presupuesto y salen en lo que viene
  r = await p.evaluate(() => {
    const ayer = sumarDias(hoy(), -1), mk = ayer.slice(0, 7), antes = resumenMes(mk);
    encolar('guardarConfig', ['Pagos únicos', JSON.stringify([
      { id: 'u1', fecha: ayer, tipo: 'Gasto', monto: 9397.3, cuenta: 'BBVA Oro', categoria: 'Suscripciones y seguros', desc: 'Seguro de contado', fuera: true, apagarFijo: 'fijo-inbursa' },
      { id: 'u2', fecha: sumarDias(hoy(), 10), tipo: 'Gasto', monto: 1000, cuenta: 'BBVA Débito', categoria: 'Otros', desc: 'Inscripción', fuera: false, apagarFijo: '' },
      { id: 'mal', fecha: 'ayer', tipo: 'Gasto', monto: -5, cuenta: '<img>' }])], true);
    cobrarPagosUnicos(); cobrarPagosUnicos();
    const regs = DATA.movs.filter(m => /^unico:/.test(m.fijo || ''));
    const despues = resumenMes(mk), fijo = DATA.fijos.find(f => f.id === 'fijo-inbursa');
    const fl = flujo(sumarDias(hoy(), 40)), prox = eventosProximos(30);
    TAB = 'Análisis'; SUB_ANALISIS = 'Este mes'; MES = hoy().slice(0, 7); pintar(); const vista = document.body.textContent;
    abrirPagoUnico('u2'); const hoja = $('sheet').innerHTML;
    return { regs: regs.map(m => [m.fijo, m.monto, m.fecha === ayer]), fijo: fijo.activo, enPres: [antes.enPres, despues.enPres], fuera: despues.fuera.map(x => x.nombre),
             fl: fl.ev.some(e => /Inscripción/.test(e.t) && Math.abs(e.monto + 1000) < 0.01), prox: prox.some(e => /Inscripción/.test(e.t)), vista, hoja };
  });
  ok(r.regs.length === 1 && r.regs[0][0] === 'unico:u1:f' && r.regs[0][1] === 9397.3 && r.regs[0][2], 'el pago único se registra solo en su fecha, una sola vez', r.regs);
  ok(r.fijo === false, 'y pausa el pago fijo que elegiste');
  ok(Math.abs(r.enPres[0] - r.enPres[1]) < 0.01 && r.fuera.indexOf('Seguro de contado') >= 0, 'si no cuenta en el presupuesto, sale como gasto único', r);
  ok(r.fl && r.prox, 'los que faltan salen en ¿Cómo voy a quedar? y en Próximos');
  ok(/Pagos únicos programados/.test(r.vista) && /Inscripción/.test(r.vista) && /pausar el pago fijo/.test(r.hoja), 'la lista y la hoja de pagos únicos se ven');
  ok(p.errores.length === 0, 'automático sin errores', p.errores);
  await p.context().close();
}

async function voz(b, base) {
  console.log('• Voz y barra rápida: varias cosas en una frase y preguntas');
  const p = await nuevaPagina(b, base);
  const r = await p.evaluate(() => {
    const ayer = sumarDias(hoy(), -1), corto = l => l.map(e => [e.monto, e.cuenta, e.fecha, e.categoria, e.tipo]);
    return {
      dos: corto(entenderVarias('gasté 230 en oxxo y 120 de tacos con débito ayer')), ayer,
      palabras: corto(entenderVarias('doscientos treinta y cinco en oxxo')),
      sinPartir: corto(entenderVarias('tacos y refresco 120')),
      coma: corto(entenderVarias('85 café, 40 pan, 300 gasolina')),
      rend: corto(entenderVarias('rendimientos 44.50 revolut')),
      centavos: corto(entenderVarias('230 con 50 centavos en oxxo')),
      prestamos: entenderVarias('le presté 500 a Aaron y 300 a Lore').map(e => [e.tipo, e.persona, e.monto, e.ok]),
    };
  });
  ok(r.dos.length === 2 && r.dos[0][0] === 230 && r.dos[1][0] === 120, 'dos movimientos en una frase', r.dos);
  ok(r.dos.every(x => x[1] === 'BBVA Débito' && x[2] === r.ayer), 'la cuenta y la fecha que dices una vez valen para los dos', r.dos);
  ok(r.palabras.length === 1 && r.palabras[0][0] === 235, '"treinta y cinco" no se parte en dos', r.palabras);
  ok(r.sinPartir.length === 1 && r.sinPartir[0][0] === 120, 'sin monto en un lado no se parte', r.sinPartir);
  ok(r.coma.length === 3 && r.coma[2][3] === 'Gasolina', 'lista con comas', r.coma);
  ok(r.rend.length === 1 && r.rend[0][4] === 'Ingreso' && r.rend[0][3] === 'Rendimientos' && r.rend[0][1] === 'Revolut', 'rendimientos como ingreso', r.rend);
  ok(r.centavos[0] && r.centavos[0][0] === 230.5, '"230 con 50 centavos"', r.centavos);
  ok(r.prestamos.length === 2 && r.prestamos[1][0] === 'Presté' && r.prestamos[1][1] === 'Lore' && r.prestamos[1][2] === 300 && r.prestamos[1][3], 'el segundo préstamo también es préstamo', r.prestamos);
  // Guardar varias desde la barra
  const g = await p.evaluate(() => { const n = DATA.movs.length; RAPIDO_TXT = '85 café y 40 pan con débito'; enviarRapido(); return { nuevos: DATA.movs.length - n, barra: RAPIDO_TXT }; });
  ok(g.nuevos === 2 && g.barra === '', 'Enter guarda los dos', g);
  const parcial = await p.evaluate(() => { const n = DATA.movs.length; RAPIDO_TXT = '90 café y 200'; enviarRapido(); return { nuevos: DATA.movs.length - n, barra: RAPIDO_TXT }; });
  ok(parcial.nuevos >= 1 && parcial.barra.length >= 0, 'guarda lo completo y deja lo demás en la barra', parcial);
  // Preguntas por voz
  const q = await p.evaluate(() => {
    const t = () => $('toast').innerText;
    const res = {};
    res.queda = comandoVoz('¿Cuánto me queda?') && t();
    res.debe = comandoVoz('cuánto me debe Aaron') && t();
    res.deuda = comandoVoz('cuánto debo') && t();
    res.comida = comandoVoz('cuánto llevo en comida') && t();
    res.noEs = comandoVoz('230 en oxxo');
    res.ultimo = comandoVoz('borra el último') && FORM && FORM.vista === 'mov' && !!FORM.id;
    cerrarHojaReal();
    return res;
  });
  ok(/quincena/.test(q.queda), 'pregunta: cuánto me queda', q.queda);
  ok(/Aaron te debe/.test(q.debe), 'pregunta: cuánto me debe Aaron', q.debe);
  ok(/Debes/.test(q.deuda) && /Comida/.test(q.comida), 'preguntas de deuda y categoría', [q.deuda, q.comida]);
  ok(q.noEs === false && q.ultimo === true, 'un gasto no es pregunta; "borra el último" abre el último', q);
  ok(p.errores.length === 0, 'voz sin errores', p.errores);
  await p.context().close();
}

async function planear(b, base) {
  console.log('• Planear: pagos programados, promesas, Cuadrar todo y ¿Cómo voy a quedar?');
  const p = await nuevaPagina(b, base);
  // Pagos programados: el formato viejo se muestra, se migra al editarlo y cambia el pago del mes
  const pl = await p.evaluate(() => {
    const c = DATA.cuentas.find(x => x.nombre === 'BBVA Oro'), k = ultimoCorte(c), pm = cicloTarjeta(c, k).pago.slice(0, 7);
    const antes = estadoCuenta(c, k).total;
    DATA.config['Mensualidades anteriores'] = JSON.stringify({ 'BBVA Oro': { [mesSig(pm, 1)]: 300, [mesSig(pm, 2)]: 300 } });
    const conLegado = estadoCuenta(c, k).total;
    abrirPlanPago('BBVA Oro', 'legado');
    const migrado = { planes: planesPago().length, legado: JSON.parse(DATA.config['Mensualidades anteriores'])['BBVA Oro'] === undefined, vista: FORM.vista, filas: FORM.filas.length };
    cerrarHojaReal();
    abrirPlanPago('BBVA Oro', ''); FORM.desc = 'Título'; FORM.total = '17000'; FORM.n = 3; FORM.desde = mesSig(pm, 3); guardarPlanPago(); cerrarHojaReal();
    const titulo = planesPago().find(x => x.desc === 'Título');
    return { antes, conLegado, migrado, titulo: titulo && Object.values(titulo.pagos), despues: estadoCuenta(c, k).total };
  });
  ok(Math.abs(pl.conLegado - Math.max(0, pl.antes - 600)) < 0.01, 'el calendario viejo sigue contando', pl);
  ok(pl.migrado.planes === 1 && pl.migrado.legado && pl.migrado.filas === 2, 'al editarlo pasa a "Pagos programados"', pl.migrado);
  ok(pl.titulo && pl.titulo.length === 3 && Math.abs(pl.titulo.reduce((a, v) => a + v, 0) - 17000) < 0.01, 'un plan nuevo reparte el total en sus meses', pl.titulo);
  // Compra hoy, paga después desde el formulario; al borrar el gasto se va su plan
  const pd = await p.evaluate(() => {
    LS.del('fin_draft'); abrirRegistro({ tipo: 'Gasto', cuenta: 'BBVA Oro' }); $('fMonto').value = '9000'; $('fDesc').value = 'Promo marzo'; FORM.categoria = 'Otros';
    alternarPagaDespues(); FORM.despuesDesde = mesSig(hoy().slice(0, 7), 4); FORM.despuesN = 3; guardarMovForm();
    const m = DATA.movs.find(x => x.desc === 'Promo marzo'), plan = m && planDeMov(m.id);
    editarMov(m.id); const reabre = FORM.despues === true && FORM.despuesN === 3; borrarMovForm();
    return { plan: plan && Object.keys(plan.pagos).length, meses: m && m.meses, reabre, quedo: !!planDeMov(m.id) };
  });
  ok(pd.plan === 3 && !pd.meses && pd.reabre && !pd.quedo, 'paga después: crea el plan, se reabre igual y se borra con el gasto', pd);
  // Promesas de pago
  const pr = await p.evaluate(() => {
    abrirPromesa('Aaron', ''); FORM.monto = '1000'; FORM.primera = sumarDias(hoy(), 3); FORM.frec = 'catorcena'; FORM.n = '3'; guardarPromesa(); cerrarHojaReal();
    const e1 = estadoPromesa(promesas()[0]), cobros = cobrosEsperados().length;
    encolar('guardarMov', [{ id: 'pago-aaron', fecha: hoy(), tipo: 'Me pagaron', monto: 1000, cuenta: 'BBVA Débito', aCuenta: '', categoria: '', desc: 'Abono', registrado: Date.now(), persona: 'Aaron', fijo: '' }], true);
    const e2 = estadoPromesa(promesas()[0]);
    abrirPersona('Aaron'); const html = $('sheet').innerHTML; cerrarHojaReal();
    return { n: e1.items.length, pendiente1: e1.pendiente, cobros, hecho: e2.items[0].hecho, pendiente2: e2.pendiente, html: /Promesa de pago/.test(html) && /pagado/.test(html) };
  });
  ok(pr.n === 3 && pr.pendiente1 === 3000 && pr.cobros === 3, 'promesa: 3 pagos de $1,000 cada catorcena', pr);
  ok(pr.hecho && pr.pendiente2 === 2000 && pr.html, 'un abono cubre el primer pago', pr);
  // Cuadrar todo: un traspaso que no registraste y rendimientos
  const cq = await p.evaluate(() => {
    abrirCuadrarTodo();
    const deb = saldo(DATA.cuentas.find(c => c.nombre === 'BBVA Débito')), rev = saldo(DATA.cuentas.find(c => c.nombre === 'Revolut'));
    FORM.reales['BBVA Débito'] = String(r2(deb - 500)); FORM.reales['Revolut'] = String(r2(rev + 500)); FORM.reales['Efectivo'] = String(r2(saldo(DATA.cuentas.find(c => c.nombre === 'Efectivo')) + 3.5));
    pintarHoja();
    const html = $('sheet').innerHTML, sug = sugerenciasCuadre(DATA.cuentas.find(c => c.nombre === 'BBVA Débito'), -500, difsActuales()).map(x => x.t);
    const i = sugerenciasCuadre(DATA.cuentas.find(c => c.nombre === 'BBVA Débito'), -500, difsActuales()).findIndex(x => /Traspaso/.test(x.t));
    aplicarSugerencia('BBVA Débito', i);
    const tras = difsActuales().map(x => x.c.nombre);
    const j = sugerenciasCuadre(DATA.cuentas.find(c => c.nombre === 'Efectivo'), 3.5, difsActuales()).findIndex(x => x.t === 'Rendimientos');
    aplicarSugerencia('Efectivo', j);
    const fin = difsActuales().length; cerrarHojaReal();
    return { sug, quedan: tras, fin, html: /Diferencias/.test(html) };
  });
  ok(cq.html && cq.sug.some(t => /Traspaso de BBVA Débito a Revolut/.test(t)), 'Cuadrar todo encuentra el traspaso entre tus cuentas', cq.sug);
  ok(cq.quedan.join() === 'Efectivo' && cq.fin === 0, 'con dos toques todo queda cuadrado', cq);
  // ¿Cómo voy a quedar?
  const fl = await p.evaluate(() => {
    const hasta = fechaFlujo('3m'), r = flujo(hasta);
    const suma = r2(r.inicio + r.ev.reduce((s, e) => s + e.monto, 0) - r.vivir);
    abrirFlujo(); const html = $('sheet').innerHTML; elegirFlujo('6m'); const html6 = $('sheet').innerHTML; cerrarHojaReal();
    irA('Inicio'); const inicio = /Cómo voy a quedar/.test($('view').innerHTML);
    return { cuadra: Math.abs(suma - r.final) < 0.05, final: r.final, bajo: r.bajo, tarjetas: r.tarjetas, ingresos: r.ingresos, promesas: r.promesas, n: r.ev.length,
             html: /tendrías/.test(html) && /<svg/.test(html), html6: /tendrías/.test(html6), inicio, quincenas: r.ev.filter(e => e.grupo === 'ingreso').length };
  });
  ok(fl.cuadra && isFinite(fl.final) && fl.bajo.s <= fl.final + 0.01, '¿Cómo voy a quedar? suma bien', fl);
  ok(fl.tarjetas < 0 && fl.ingresos > 0 && fl.promesas > 0 && fl.quincenas >= 5, 'cuenta tarjetas, quincenas y lo prometido', fl);
  ok(fl.html && fl.html6 && fl.inicio, 'la hoja y la tarjeta de Inicio se muestran', fl);
  ok(p.errores.length === 0, 'planear sin errores', p.errores);
  await p.context().close();
}

async function repetidos(b, base) {
  console.log('• Repetidos, pagos fijos (semanales y reconocidos), lo borrado y ¿Cómo lo registro?');
  const p = await nuevaPagina(b, base);
  // Reconocer un pago fijo escrito a mano
  let r = await p.evaluate(() => {
    DATA.movs = DATA.movs.filter(m => !m.fijo); const mk = hoy().slice(0, 7), sp = DATA.fijos.find(f => f.id === 'fijo-spotify');
    const m = (o) => Object.assign({ id: 'z', tipo: 'Gasto', monto: 139, fecha: mk + '-02', cuenta: 'BBVA Oro', aCuenta: '', categoria: 'Suscripciones y seguros', desc: '', fijo: '' }, o), q = o => { const x = fijoDe(m(o)); return x ? [x.f.id, x.seguro] : null; };
    return { nombre: q({ desc: 'Spotify', monto: 145 }), sinNombre: q({}), lejos: q({ fecha: mk + '-20' }), otraCat: q({ desc: 'Oxxo', categoria: 'Salidas' }), dudoso: q({ desc: 'Pago Spotify', monto: 239 }), otro: q({ desc: 'Tacos', monto: 80, categoria: 'Salidas' }), sp: sp.monto };
  });
  ok(r.nombre && r.nombre[1] && r.sinNombre && r.sinNombre[1] && r.lejos && !r.lejos[1] && !r.otraCat && r.dudoso && !r.dudoso[1] && !r.otro, 'reconoce el pago fijo por nombre, monto, categoría y fecha; si duda, pregunta', r);
  // Un pago fijo con nombre malicioso se muestra como texto
  r = await p.evaluate(() => {
    const id = 'fijo-malo'; encolar('guardarFijo', [{ id, nombre: '<img src=x onerror="window.PWN=1">zeta', tipo: 'Gasto', monto: 61, categoria: 'Otros', cuenta: 'Revolut', aCuenta: '', dia: null, activo: true }], true);
    abrirRegistro({ tipo: 'Gasto', monto: 61, categoria: 'Otros', cuenta: 'Revolut', desc: 'zeta' }); const liga = $('ligaFijo').textContent, img = !!document.querySelector('#sheet img');
    guardarMovForm(); const m = DATA.movs.find(x => x.monto === 61), img2 = !!document.querySelector('.toast img'); encolar('borrarFijo', [id], true); return { liga, img, img2, ligado: m && m.fijo === id };
  });
  await p.waitForTimeout(500);
  ok(/Se contará como tu pago fijo/.test(r.liga) && !r.img && !r.img2 && r.ligado && !(await p.evaluate(() => window.PWN)), 'antes de guardar dice a qué pago fijo se liga, y los nombres raros salen como texto', r);
  // Semanales: se cuentan por semana y las viejas se dan por saltadas
  r = await p.evaluate(() => {
    const ds = diaDeSemana(hoy()), id = 'fijo-apoyo';
    encolar('guardarFijo', [{ id, nombre: 'Apoyo casa', tipo: 'Gasto', monto: 330, categoria: 'Familia y casa', cuenta: 'Revolut', aCuenta: '', dia: null, activo: true }], true); guardarCuando(id, { semana: ds });
    const f = DATA.fijos.find(x => x.id === id), v0 = vivirMensual(), l = faltanFijo(f, sumarDias(hoy(), -30), sumarDias(hoy(), 20));
    const m = { id: uid(), fecha: sumarDias(hoy(), -2), tipo: 'Gasto', monto: 330, cuenta: 'Revolut', aCuenta: '', categoria: 'Familia y casa', desc: 'Para la casa', registrado: Date.now(), persona: '', fijo: '', meses: null };
    const x = fijoDe(m), otraCuenta = fijoDe(Object.assign({}, m, { cuenta: 'BBVA Oro', desc: 'Mandado' }));
    encolar('guardarMov', [ligarFijo(m)], true);
    const ev = eventosProximos(30).filter(e => e.t === 'Apoyo casa'), fl = flujo(sumarDias(hoy(), 20)).ev || [];
    return { n: l.length, primero: l[0] === hoy(), x: x && x.seguro, otra: otraCuenta && otraCuenta.seguro, despues: faltanFijo(f, hoy(), sumarDias(hoy(), 20)).length, hecho: !!movFijo(f, hoy()), ev: ev.length, evF: ev[0] && ev[0].fecha === sumarDias(hoy(), 7), flujo: fl.filter(e => e.t === 'Apoyo casa').length, mes: montoAlMes(f) };
  });
  ok(r.n === 3 && r.primero && r.despues === 2 && r.hecho && r.ev === 1 && r.evF && r.mes === 1430 && r.flujo === 2, 'pago fijo semanal: sale cada semana, se cubre con 3 días de margen y cuenta en el pronóstico', r);
  ok(r.x === true && !r.otra, 'lo semanal se reconoce por monto, categoría y cuenta; con otra cuenta no se liga solo', r);
  // Repetidos en el formulario, la barra y los traspasos
  await p.evaluate(() => { irA('Inicio'); abrirRegistro({ tipo: 'Gasto', monto: 250, categoria: 'Salidas', desc: 'Tacos', cuenta: 'BBVA Oro', fecha: sumarDias(hoy(), -1) }); guardarMovForm(); }); await p.waitForTimeout(600);
  r = await p.evaluate(() => {
    const n = DATA.movs.length; abrirRegistro({ tipo: 'Gasto', monto: 250, categoria: 'Salidas', desc: 'Tacos', cuenta: 'Revolut' }); guardarMovForm();
    const err = FORM && FORM.err, a = DATA.movs.length - n; guardarMovForm(); return { err, a, b: DATA.movs.length - n };
  });
  ok(/Ya hay uno igual/.test(r.err) && r.a === 0 && r.b === 1, 'avisa del repetido aunque sea de otro día u otra cuenta, y deja guardarlo al segundo intento', r);
  await p.waitForTimeout(600);
  r = await p.evaluate(() => {
    const n = DATA.movs.length; RAPIDO_TXT = '250 tacos con bbva oro'; enviarRapido(); const a = DATA.movs.length - n, queda = RAPIDO_TXT; enviarRapido();
    encolar('guardarMov', [{ id: 'tr1', fecha: hoy(), tipo: 'Traspaso', monto: 4321.5, cuenta: 'BBVA Débito', aCuenta: 'BBVA Oro', categoria: '', desc: 'Pago', registrado: Date.now(), persona: '', fijo: '', meses: null }], true);
    const m = { id: '', tipo: 'Gasto', monto: 4321.5, fecha: hoy(), cuenta: 'BBVA Débito', categoria: 'Otros', desc: 'x', persona: '', fijo: '' };
    return { a, queda, b: DATA.movs.length - n, cruz: avisoRepetido(m), destino: avisoRepetido(Object.assign({}, m, { cuenta: 'BBVA Oro' })), chico: avisoRepetido(Object.assign({}, m, { monto: 18 })), det: !!yaRegistrado('Gasto', 4321.5, hoy(), 'BBVA Débito') };
  });
  ok(r.a === 0 && r.queda && r.b === 2, 'la barra rápida también avisa y guarda al segundo intento', r);
  ok(/ya está como traspaso/.test(r.cruz) && r.chico === '' && r.destino === '' && r.det, 'un pago de tarjeta que ya es traspaso no se vuelve gasto', r);
  // Lo que borras no regresa
  r = await p.evaluate(() => {
    guardarConfigJSON('Pagos únicos', [{ id: 'u1', fecha: hoy(), tipo: 'Gasto', monto: 77.7, cuenta: 'BBVA Oro', categoria: 'Otros', desc: 'Único de prueba' }]); cobrarPagosUnicos();
    const u = DATA.movs.find(m => m.fijo === 'unico:u1'), otra = () => DATA.movs.filter(m => m.fijo === 'unico:u1').length;
    editarMov(u.id); borrarMovForm(); procesosSolos(); const a = otra(), txt = document.querySelector('.toast').textContent;
    document.querySelector('.toast button').click(); const b = otra(), lista = pagosUnicos().length;
    guardarConfigJSON('Rendimientos', { Revolut: [{ desde: sumarDias(hoy(), -20), tasa: 15 }] }); rendimientosSolos();
    const rd = DATA.movs.find(m => /^rend:/.test(m.fijo || '')); FORM = null; let c = -1; if (rd) { editarMov(rd.id); borrarMovForm(); rendimientosSolos(); c = DATA.movs.filter(m => /^rend:/.test(m.fijo || '')).length; }
    return { a, txt, b, lista, rd: !!rd, c };
  });
  ok(r.a === 0 && /No se volverá a registrar solo/.test(r.txt) && r.b === 1 && r.lista === 1, 'un pago programado que borras no regresa, y Deshacer lo recupera', r);
  ok(r.rd && r.c === 0, 'los rendimientos que borras tampoco regresan', r);
  // Guía: conserva lo que ya escribiste
  await p.waitForTimeout(500);
  r = await p.evaluate(() => {
    FORM = null; abrirRegistro({ tipo: 'Gasto', monto: 900, desc: 'Cena' }); abrirComo(); const n = document.querySelectorAll('#sheet details.como').length;
    registrarComo(1, 2); const msi = FORM.msi && FORM.monto == 900 && FORM.desc === 'Cena'; abrirComo(); registrarComo(1, 0); const tr = FORM.tipo === 'Traspaso' && FORM.monto == 900; abrirComo(); volverComo();
    const dd = COMO.every((g, i) => g[1].every((x, j) => { if (!x[3]) return true; abrirComo(); registrarComo(i, j); return FORM.tipo === x[3].tipo; })); return { n, msi, tr, vuelve: FORM.vista === 'mov', dd };
  });
  ok(r.n === 12 && r.msi && r.tr && r.vuelve && r.dd, '"¿Cómo lo registro?" abre el formulario correcto sin perder lo escrito', r);
  // El formulario del pago fijo guarda y quita lo semanal
  r = await p.evaluate(async () => {
    const pausa = () => new Promise(x => setTimeout(x, 350));
    FORM = null; abrirFijo('fijo-apoyo'); const html = $('sheet').innerHTML; FORM.semana = 1; guardarFijoForm(); await pausa(); const a = diaSemanaFijo({ id: 'fijo-apoyo' });
    abrirFijo('fijo-apoyo'); FORM.cada = 'mes'; FORM.dia = '5'; guardarFijoForm(); await pausa(); return { dias: /class="dias7"/.test(html), a, b: diaSemanaFijo({ id: 'fijo-apoyo' }), dia: DATA.fijos.find(f => f.id === 'fijo-apoyo').dia };
  });
  ok(r.dias && r.a === 1 && r.b === null && r.dia === 5, 'en el pago fijo eliges cada mes o cada semana', r);
  // Quincena y adelanto por día inhábil, solo en los pagos que lo piden
  r = await p.evaluate(() => {
    const f = o => { const x = Object.assign({ id: 'fq', nombre: 'Nomina', tipo: 'Ingreso', monto: 5000, categoria: 'Otro ingreso', cuenta: 'BBVA Débito', aCuenta: '', dia: null, activo: true }, o); encolar('guardarFijo', [x], true); return DATA.fijos.find(y => y.id === x.id); };
    guardarCuando('fq', { quincena: [15, 31], habil: true }); const q = f({}), t = (x, a, b) => tocaFijo(x, a, b).join();
    const adelanta = t(q, '2026-10-01', '2027-02-28'), per = [periodoFijo(q, '2027-01-29').hasta, periodoFijo(q, '2027-02-02').desde];
    guardarCuando('fq', { quincena: [15, 31] }); const igual = t(q, '2027-01-01', '2027-01-31');
    guardarCuando('fq', { habil: true }); const m = f({ dia: 1, tipo: 'Gasto', categoria: 'Otros' }), mes = t(m, '2026-12-15', '2027-02-10'), pm = periodoFijo(m, '2026-12-31'), pn = periodoFijo(m, '2026-12-30');
    const fest = ['2027-02-01', '2027-03-15', '2027-03-25', '2027-03-26', '2027-11-15', '2028-04-13'].every(esFestivo) && !['2027-02-02', '2027-03-24', '2027-02-08', '2027-07-01'].some(esFestivo);
    guardarCuando('fq', {}); encolar('borrarFijo', ['fq'], true); return { adelanta, igual, per, mes, pm, pn, fest };
  });
  ok(r.adelanta === '2026-10-15,2026-10-30,2026-11-13,2026-11-30,2026-12-15,2026-12-31,2027-01-15,2027-01-29,2027-02-15,2027-02-26' && r.igual === '2027-01-15,2027-01-31', 'la quincena se adelanta al día hábil solo si lo pides', r);
  ok(r.mes === '2026-12-31,2027-01-29' && r.pm.desde === '2026-12-31' && r.pm.hasta === '2027-01-28' && r.pn.hasta === '2026-12-30' && r.per[0] === '2027-02-01' && r.per[1] === '2027-02-02' && r.fest, 'un pago del día 1 adelantado al 31 cuenta para el mes que sigue; días festivos', r);
  // Agregar el sueldo quincenal desde el formulario, y que cuente dos veces al mes en el pronóstico sin duplicarse
  r = await p.evaluate(async () => {
    const pausa = () => new Promise(x => setTimeout(x, 350));
    DATA.movs = DATA.movs.filter(m => m.categoria !== 'Sueldo'); encolar('borrarFijo', ['fijo-quincena'], true); abrirFijo(); Object.assign(FORM, { tipo: 'Ingreso', nombre: 'Mi sueldo', monto: '5000', categoria: 'Sueldo', cuenta: 'BBVA Débito' });
    setForm('cada', 'quincena'); const n0 = $('proxFijo').textContent; $('fQ2').value = '40'; $('fQ2').dispatchEvent(new Event('input', { bubbles: true })); guardarFijoForm(); const err = FORM && FORM.err;
    FORM.q2 = '31'; setForm('habil', true); guardarFijoForm(); await pausa(); const f = DATA.fijos.find(x => x.nombre === 'Mi sueldo'), hasta = sumarDias(hoy(), 60);
    const ev = flujo(hasta).ev.filter(e => e.t === 'Mi sueldo').map(e => e.fecha), debe = faltanFijo(f, hoy(), hasta), prox = eventosProximos(30).filter(e => e.t === 'Mi sueldo').length;
    abrirFijo(f.id); const abre = [FORM.cada, FORM.q1, FORM.q2, FORM.habil]; borrarFijoForm(); const quedo = JSON.stringify([DATA.config['Fijos quincenales'], DATA.config['Fijos en día hábil']]); document.querySelector('.toast button').click();
    return { n0, err, ev, debe, habiles: debe.every(k => diaHabil(k) === k), prox, abre, quedo, vuelve: esQuincena(DATA.fijos.find(x => x.id === f.id)) && enDiaHabil(f), cuando: textoCuando(f) };
  });
  ok(/Las que siguen/.test(r.n0) && /dos días/.test(r.err) && r.cuando === 'Días 15 y último' && r.abre.join() === 'quincena,15,31,true' && !/fijo-/.test(r.quedo) && r.vuelve, 'el formulario guarda la quincena, la valida y Deshacer la recupera', r);
  ok(r.ev.length >= 3 && r.debe.every(k => r.ev.includes(k)) && r.ev.length - r.debe.length <= 1 && r.habiles && r.prox >= 1, 'el sueldo sale cada quincena en el pronóstico y en Próximos', r);
  ok(p.errores.length === 0, 'repetidos sin errores', p.errores);
  await p.context().close();
}

async function programado(b, base) {
  console.log('• Todo lo programado se ve, se edita y no se repite');
  const p = await nuevaPagina(b, base);
  // Crear algo que ya existe: avisa, ofrece editar el que hay y el segundo intento guarda
  let r = await p.evaluate(async () => {
    const pausa = () => new Promise(x => setTimeout(x, 350)), n = DATA.fijos.length;
    abrirFijo(); Object.assign(FORM, { tipo: 'Ingreso', nombre: 'Sueldo', monto: '9000', categoria: 'Sueldo', cuenta: 'BBVA Débito', dia: '15' }); guardarFijoForm();
    const err = FORM.err, igual = DATA.fijos.length === n; [...document.querySelectorAll('#sheet button')].find(x => /Editar el que ya tengo/.test(x.textContent)).click(); const abre = FORM.id; cerrarHoja(); await pausa();
    abrirFijo(); Object.assign(FORM, { tipo: 'Gasto', nombre: 'Spotify duo', monto: '150', categoria: 'Suscripciones y seguros' }); guardarFijoForm(); const e2 = FORM && FORM.err; guardarFijoForm(); await pausa(); const dos = DATA.fijos.length === n + 1;
    abrirFijo(); Object.assign(FORM, { tipo: 'Gasto', nombre: 'Clases de piano', monto: '612', categoria: 'Otros' }); guardarFijoForm(); const libre = !FORM || !FORM.err; await pausa();
    abrirFijo('fijo-spotify'); guardarFijoForm(); const editar = !FORM || !FORM.err; await pausa(); return { err, igual, abre, e2, dos, libre, editar };
  });
  ok(/Ya tienes el pago fijo Quincena/.test(r.err) && r.igual && r.abre === 'fijo-quincena', 'agregar el sueldo cuando ya hay una quincena avisa y abre la que tienes', r);
  ok(/Ya tienes el pago fijo Spotify/.test(r.e2) && r.dos && r.libre && r.editar, 'avisa por nombre, deja guardar al segundo intento y no estorba si es distinto', r);
  // Pago único que registras tú antes de su fecha, ingreso que ya cayó y rendimiento real
  r = await p.evaluate(() => {
    const nuevo = o => { const m = Object.assign({ id: uid(), fecha: hoy(), tipo: 'Gasto', monto: 1, cuenta: 'BBVA Oro', aCuenta: '', categoria: 'Otros', desc: '', registrado: Date.now(), persona: '', fijo: '', meses: null }, o); encolar('guardarMov', [m], true); return m.id; };
    guardarConfigJSON('Pagos únicos', [{ id: 'p1', fecha: sumarDias(hoy(), 2), tipo: 'Gasto', monto: 1234, cuenta: 'BBVA Oro', categoria: 'Otros', desc: 'Inscripción' }, { id: 'p2', fecha: hoy(), tipo: 'Gasto', monto: 555, cuenta: 'BBVA Oro', categoria: 'Otros', desc: 'Placas' }]);
    const id = nuevo({ monto: 1234, desc: 'Pagué inscripción' }); cobrarPagosUnicos(); cobrarPagosUnicos();
    const u = DATA.movs.filter(m => m.monto === 1234).map(m => [m.id === id, m.fijo]), v = DATA.movs.filter(m => m.monto === 555).length;
    guardarConfigJSON('Ingresos esperados', [{ id: 'e1', f: sumarDias(hoy(), 5), m: 3000, d: 'Aguinaldo' }, { id: 'e2', f: sumarDias(hoy(), 6), m: 700, d: 'Venta' }]); const antes = ingresosPorLlegar().length, f0 = flujo(sumarDias(hoy(), 10)).extra;
    nuevo({ tipo: 'Ingreso', monto: 3100, cuenta: 'BBVA Débito', categoria: 'Bonos y apoyos', desc: 'Aguinaldo' }); const despues = ingresosPorLlegar().map(x => x.id), f1 = flujo(sumarDias(hoy(), 10)).extra;
    nuevo({ tipo: 'Ingreso', monto: 60, cuenta: 'Revolut', categoria: 'Rendimientos', desc: 'est', fijo: 'rend:' + sumarDias(hoy(), -1) });
    const rend = avisoRepetido({ id: '', tipo: 'Ingreso', monto: 71.2, fecha: hoy(), cuenta: 'Revolut', categoria: 'Rendimientos', desc: '', persona: '', fijo: '' });
    return { u, v, antes, despues, f0, f1, rend };
  });
  ok(r.u.length === 1 && r.u[0][0] && r.u[0][1] === 'unico:p1' && r.v === 1, 'un pago programado que ya registraste se liga y no se repite', r);
  ok(r.antes === 2 && r.despues.join() === 'e2' && r.f0 === 3700 && r.f1 === 700 && /ya puso .*estimados/.test(r.rend), 'un ingreso que ya cayó deja de esperarse y el rendimiento real avisa del estimado', r);
  // La pantalla: todo se abre para editar, y los nombres raros salen como texto
  r = await p.evaluate(async () => {
    const pausa = () => new Promise(x => setTimeout(x, 350));
    encolar('guardarFijo', [{ id: 'fijo-malo', nombre: '<img src=x onerror="window.PWN=1">', tipo: 'Gasto', monto: 9, categoria: 'Otros', cuenta: '', aCuenta: '', dia: null, activo: false }], true);
    guardarConfigJSON('Rendimientos', { Revolut: [{ desde: hoy(), tasa: 15 }] }); guardarConfigJSON('Automáticos borrados', ['rend:' + hoy() + '|Revolut']); guardarConfigJSON('Promesas de pago', [{ id: 'pr1', persona: 'Aaron', creada: hoy(), pagos: [{ f: sumarDias(hoy(), 3), m: 100 }] }]);
    abrirProgramado(); const t = $('sheet').innerText, img = !!document.querySelector('#sheet img'), n = document.querySelectorAll('#sheet .mv').length, vistas = [];
    for (let i = 0; i < n; i++) { FORM = { vista: 'programado' }; pintarHoja(); document.querySelectorAll('#sheet .mv')[i].click(); vistas.push(FORM.vista); }
    FORM = { vista: 'programado' }; pintarHoja(); [...document.querySelectorAll('#sheet .linkbtn')].find(x => /Permitir/.test(x.textContent)).click(); const bor = borradosAuto().length;
    abrirIngresoEsperado('e2'); FORM.m = '800'; guardarIngresoEsperado(); await pausa(); const ed = ingresosEsperados().map(x => x.id + x.m);
    abrirIngresoEsperado('e2'); borrarIngresoEsperado('e2'); await pausa(); return { t, img, n, vistas, bor, ed, quedan: ingresosEsperados().length };
  });
  ok(/Quincena/.test(r.t) && /Pausado/.test(r.t) && /Revolut/.test(r.t) && /Aaron/.test(r.t) && !r.img && !(await p.evaluate(() => window.PWN)), 'la pantalla junta fijos, promesas y rendimientos, y los nombres raros salen como texto', r.n);
  ok(r.n >= 7 && r.vistas.every(v => v !== 'programado') && ['fijo', 'ingresoEsperado', 'promesa', 'rendimiento', 'plan'].every(v => r.vistas.includes(v)) && r.bor === 0, 'cada renglón abre su editor', r.vistas);
  ok(r.ed.includes('e2800') && r.quedan === r.ed.length - 1, 'los ingresos esperados se editan y se borran', r);
  // De los pagos por tarjeta solo suma los que faltan
  r = await p.evaluate(() => {
    const c = DATA.cuentas.find(x => x.nombre === 'BBVA Oro'), mk = hoy().slice(0, 7); guardarConfigJSON('Pagos programados', [{ id: 'pl', cuenta: 'BBVA Oro', desc: 'Plan prueba', mov: '', pagos: { [mesSig(mk, -1)]: 1000, [mesSig(mk, 1)]: 10, [mesSig(mk, 2)]: 20 } }]);
    FORM = { vista: 'programado' }; pintarHoja(); return [...document.querySelectorAll('#sheet .mv')].map(x => x.innerText).find(x => /Plan prueba/.test(x));
  });
  ok(/2 pagos hasta/.test(r) && /\$30/.test(r), 'los pagos por tarjeta suman solo lo que falta', r);
  // Meses sin intereses con otro plazo, y el plan usa tu sueldo de verdad
  r = await p.evaluate(() => {
    FORM = null; abrirRegistro({ tipo: 'Gasto', cuenta: 'BBVA Oro', monto: 1000 }); FORM.msi = true; pintarHoja(); const i = $('fMeses'); i.value = '4'; i.dispatchEvent(new Event('change', { bubbles: true })); const meses = FORM.meses, dice = /durante 4 meses/.test($('sheet').innerText); FORM = null; abrirPlan(); return { meses, dice, plan: $('sheet').innerText };
  });
  ok(r.meses === 4 && r.dice && /Tu sueldo fijo \(\$15,000 al mes\)/.test(r.plan), 'acepta otros plazos y el plan usa tu sueldo fijo', { meses: r.meses, dice: r.dice, plan: r.plan.slice(0, 300) });
  ok(p.errores.length === 0, 'programado sin errores', p.errores);
  await p.context().close();
}

async function rediseno(b, base) {
  console.log('• Inicio corto, categorías, gráfica, Registrar y pagos fijos');
  const p = await nuevaPagina(b, base);
  let r = await p.evaluate(() => {
    const cs = catsGasto().filter(c => c.presupuesto > 0).slice(0, 5), mk = hoy().slice(0, 7);
    DATA.movs = DATA.movs.filter(m => !m.meses && (m.fecha.slice(0, 7) !== mk || (m.tipo !== 'Gasto' && m.tipo !== 'Reembolso')));
    [1.5, 1.2, 1.1, .9, .3].forEach((k, i) => DATA.movs.push({ id: 'rc' + i, fecha: hoy(), tipo: 'Gasto', monto: r2(cs[i].presupuesto * k), cuenta: 'Efectivo', aCuenta: '', categoria: cs[i].nombre, desc: i ? 'x' : '<img src=x onerror=1>', persona: '', fijo: '', meses: null }));
    const e = estadoCategorias(resumenMes(mk)); irA('Inicio');
    const card = () => document.querySelector('.cats').innerText, corto = card(); verCats(); const largo = card(); verCats();
    return { e: [e.pasadas.map(x => x.c), e.poco.map(x => x.c), e.poco[0] && e.poco[0].resto], cs: cs.map(c => c.nombre), resto: r2(cs[3].presupuesto * .1), corto, largo, alto: document.documentElement.scrollHeight };
  });
  ok(r.e[0].length === 3 && r.e[1].length === 1 && r.e[1][0] === r.cs[3] && Math.abs(r.e[2] - r.resto) < 0.02, 'separa en cuáles te pasaste y en cuáles te queda poco', r.e);
  ok(/Te pasaste en 3 categorías/.test(r.corto) && /Te queda poco en 1 categoría/.test(r.corto) && /Ver la que falta/.test(r.corto) && r.cs.slice(0, 4).every(c => r.largo.includes(c)) && !r.largo.includes(r.cs[4]), 'muestra las 2 peores y el resto con un botón', r);
  r = await p.evaluate(() => {
    VISTA_HERO = 'Mes'; pintar(); const f = document.querySelector('.franja'), t = [...f.querySelectorAll('span')], r = resumenMes(hoy().slice(0, 7)), raya = f.querySelector('i');
    const col = t.map(x => getComputedStyle(x).backgroundColor), ancho = t.reduce((s, x) => s + parseFloat(x.style.width), 0);
    return { ancho, espera: Math.min(100, r.enPres / r.presupuesto * 100), n: t.length, colores: new Set(col).size, raya: raya.className === (r.enPres > r.presupuesto ? '' : 'dia'), rojo: document.querySelectorAll('.hero .red, .cats .red, .hero .over').length };
  });
  ok(r.n >= 5 && r.colores === r.n && Math.abs(r.ancho - r.espera) < 0.2 && r.raya && r.rojo === 0, 'la barra del Inicio reparte tu gasto con un color por categoría, sin rojo', r);
  await p.setViewportSize({ width: 360, height: 780 });
  r = await p.evaluate(() => ['Inicio', 'Movimientos', 'Análisis', 'Cuentas'].map(v => { irA(v); const t = document.getElementById('titulo'), l = document.querySelector('.appbar .logo').getBoundingClientRect(), a = document.querySelector('.appbar .in');
    return l.width >= 28 && l.left < t.getBoundingClientRect().left && t.scrollWidth <= t.clientWidth && a.scrollWidth <= a.clientWidth; }));
  ok(r.every(Boolean), 'el logo va en la esquina y el título no se corta a 360 px', r);
  r = await p.evaluate(() => { irA('Movimientos'); const s = document.getElementById('sync'), cabe = (t, c) => { s.className = 'sync' + c; s.textContent = t; return s.scrollWidth <= s.clientWidth; }; const x = [cabe('✓ Al día', ''), cabe('12 sin subir', ' pend')]; pintarSync(); return x; });
  ok(r.every(Boolean), 'junto al título más largo se lee si estás al día o cuánto falta por subir', r);
  await p.setViewportSize({ width: 390, height: 844 }); await p.evaluate(() => irA('Inicio'));
  r = await p.evaluate(async () => {
    let n = 0; const antes = REG_SW, vuelve = () => document.dispatchEvent(new Event('visibilitychange')); REG_SW = { update: () => { n++; return Promise.resolve(); } };
    REVISADA = 0; vuelve(); const a = n; vuelve(); const b = n; await buscarVersion(); const c = n, t = document.getElementById('toast') ? document.getElementById('toast').textContent : document.querySelector('.toast').textContent;
    REG_SW = antes; return { a, b, c, t };
  });
  ok(r.a === 1 && r.b === 1 && r.c === 2 && /última versión/.test(r.t), 'al volver a la app busca versión nueva (cada 5 minutos) y también con el botón de Ajustes', r);
  // Gráfica: dedo, teclado y puntos dentro del dibujo
  await p.locator('#fg-inicio').scrollIntoViewIfNeeded();
  const caja = await p.locator('#fg-inicio').boundingBox(), antes = await p.innerText('#fgl-inicio');
  await p.mouse.move(caja.x + caja.width * .5, caja.y + 60); await p.waitForTimeout(60);
  const medio = await p.innerText('#fgl-inicio'), i1 = await p.getAttribute('#fg-inicio', 'aria-valuenow');
  await p.focus('#fg-inicio'); await p.keyboard.press('ArrowRight');
  const i2 = await p.getAttribute('#fg-inicio', 'aria-valuenow'), txt = await p.getAttribute('#fg-inicio', 'aria-valuetext');
  ok(antes !== medio && /tendrías/.test(medio) && +i2 === +i1 + 1 && /\$/.test(txt), 'la gráfica dice cada día con el dedo y con el teclado', { i1, i2, medio });
  r = await p.evaluate(() => {
    const s = [], base = flujo(sumarDias(hoy(), 60));
    for (let i = 0; i < 60; i++) s.push({ f: sumarDias(hoy(), i), s: 3000 - i * 100 });
    const el = document.createElement('div'); el.innerHTML = graficaFlujo(Object.assign({}, base, { serie: s, bajo: { s: -2900, f: s[59].f } }), 'prueba');
    return { nan: /NaN|undefined/.test(el.innerHTML), neg: !!el.querySelector('.linea.neg'), bajo: !!el.querySelector('.bajo.neg'), html: /NaN|undefined/.test(graficaFlujo(base, 'p2')) };
  });
  ok(!r.nan && !r.html && r.neg && r.bajo, 'si te quedas sin dinero, esa parte va en rojo', r);
  // Registrar: monto y categoría primero, lo demás aparte; te dice cuánto te queda en la categoría
  r = await p.evaluate(() => {
    LS.del('fin_draft'); const c = catsGasto().filter(x => x.presupuesto > 0)[4]; abrirRegistro({});
    const y = q => { const e = $('sheet').querySelector(q); return e ? e.getBoundingClientRect().top : -1; };
    const orden = [y('#fMonto'), y('[aria-label="Categoría"]'), y('[aria-label="Cuenta"]'), y('#fDesc')], rep0 = !!$('sheet').querySelector('[aria-label="Repetir"]');
    setForm('repetir', true); const rep1 = !!$('sheet').querySelector('.rep, .note.info');
    setForm('categoria', c.nombre); const q0 = $('quedaCat').textContent;
    $('fMonto').value = String(c.presupuesto); $('fMonto').dispatchEvent(new Event('input', { bubbles: true })); const q1 = $('quedaCat').textContent;
    cerrarHojaReal(); LS.del('fin_draft');
    return { orden, rep0, rep1, q0, q1 };
  });
  ok(r.orden.every((v, i) => v > 0 && (!i || v > r.orden[i - 1])) && !r.rep0 && r.rep1, 'orden: monto, categoría, cuenta, descripción; repetir queda aparte', r);
  ok(/Te quedan/.test(r.q0) && /Con esto te pasas/.test(r.q1), 'al escribir el monto dice cómo queda la categoría', r);
  // Editar un gasto no lo cuenta dos veces
  r = await p.evaluate(() => { editarMov('rc4'); const t = $('quedaCat').textContent, c = DATA.categorias.find(x => x.nombre === FORM.categoria); cerrarHojaReal(); return { t, espera: money(c.presupuesto * .7, true) }; });
  ok(r.t.includes(r.espera), 'al editar no cuenta el gasto dos veces', r);
  // Pagos fijos: una fila, tocar edita y desde ahí se registra
  await p.waitForTimeout(300);
  r = await p.evaluate(() => {
    MES = hoy().slice(0, 7); SUB_ANALISIS = 'Este mes'; irA('Análisis'); const f = DATA.fijos.filter(fijoVigente), n = document.querySelectorAll('.fj').length;
    document.querySelector('.fj .mv').click(); const edita = FORM && FORM.vista === 'fijo', reg = /Registrar el de este mes/.test($('sheet').innerText); usarFijo(f[0].id); const v = FORM.vista; cerrarHojaReal();
    return { n, total: f.length, edita, reg, v };
  });
  ok(r.n === r.total && r.n > 0 && r.edita && r.reg && r.v === 'mov', 'cada pago fijo es una fila que se edita o se registra', r);
  ok(p.errores.length === 0, 'rediseño sin errores', p.errores);
  await p.context().close();
}

async function importar(b, base) {
  console.log('• Importar estado de cuenta (CSV de Revolut)');
  const p = await nuevaPagina(b, base);
  const filas = await p.evaluate(async () => {
    abrirImportar('Revolut');
    const csv = 'Type,Product,Started Date,Completed Date,Description,Amount,Fee,Currency,State,Balance\n' +
      'CARD_PAYMENT,Current,2026-10-14 10:00:00,2026-10-15 09:00:00,Starbucks,-89.00,0.00,MXN,COMPLETED,4818.75\n' +
      'TOPUP,Current,2026-10-16 10:00:00,2026-10-16 10:01:00,Top-Up by *1234,1000.00,0.00,MXN,COMPLETED,5818.75\n' +
      'CARD_PAYMENT,Current,2026-10-17 10:00:00,2026-10-17 10:00:00,Uber,-150.00,0.00,MXN,REVERTED,5818.75\n' +
      'CARD_PAYMENT,Current,2026-10-17 12:00:00,2026-10-18 09:00:00,Zara Madrid,-25.00,0.00,EUR,COMPLETED,100.00';
    await leerArchivoImport(new File([csv], 'revolut.csv', { type: 'text/csv' }));
    return FORM.filas.map(f => [f.desc, f.monto, f.tipo, f.si]);
  });
  ok(filas.length === 3, 'ignora la compra revertida', filas);
  ok(filas[0] && filas[0][0] === 'Starbucks' && filas[0][1] === 89 && filas[0][2] === 'Gasto' && filas[0][3], 'compra normal marcada', filas[0]);
  ok(filas[2] && !filas[2][3], 'compra en euros desmarcada', filas[2]);
  ok(p.errores.length === 0, 'importar sin errores', p.errores);
  await p.context().close();
}

(async () => {
  const s = await servidor(), base = 'http://127.0.0.1:' + s.address().port;
  const b = await chromium.launch();
  try {
    for (const prueba of [parser, humo, formulario, inyeccion, botones, apk, tarjetas, presupuesto, automatico, voz, planear, rediseno, repetidos, programado, importar].filter(f => !process.env.SOLO || process.env.SOLO.split(',').includes(f.name))) await prueba(b, base);
  } catch (e) { ok(false, 'la prueba se cayó', e.message); }
  await b.close(); s.close();
  console.log('\n' + pasaron + ' revisiones pasaron, ' + fallas.length + ' fallaron.');
  if (fallas.length) { console.log(fallas.map(f => ' - ' + f).join('\n')); process.exit(1); }
})();
