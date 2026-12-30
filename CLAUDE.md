# Finanzas – notas para Claude

App de finanzas personales de Martin: PWA en GitHub Pages (`main` → https://martinrtx.github.io/Finanzas/)
y APK de Android (Capacitor) que carga esa misma página. Los datos viven en una hoja de Google a través de Apps Script.

## Permiso para publicar (dado por Martin el 22 de octubre de 2026)

- Claude **puede fusionar a `main` por su cuenta** (crear el pull request y hacer merge) cuando las pruebas pasen.
  Fusionar a `main` publica la página y, si cambió `apk/` o el workflow, compila y publica el APK en Releases.
- Antes de fusionar: `npm test` (`tests/pruebas.cjs`; en GitHub lo corre el workflow "Pruebas") y además probar en el navegador (Playwright con `?demo=1`, tema claro y oscuro, sin errores en consola,
  y la prueba de inyección de nombres maliciosos). Si cambió `apk/` o `.github/workflows/apk.yml`, correr antes el
  workflow "APK Android" en la rama con `publicar: false` y confirmar que compila.
- Después de fusionar: esperar a que terminen "pages build and deployment" y, si aplica, "APK Android", y avisarle
  a Martin qué tiene que hacer (actualizar, reinstalar el APK o pegar un Apps Script nuevo).
- Nunca forzar push a `main` ni reescribir su historia.

## Lo que Martin hace a mano (no está en GitHub)

- **Apps Script**: `apps-script/Codigo.gs` es la copia de referencia. Él la pega en su proyecto de Apps Script, pone su
  clave en `CLAVE` y publica una versión nueva. **En el repo la clave siempre es `PON_AQUI_TU_CLAVE`** (el repo es público).
  Cuando cambie `Codigo.gs`, decirle exactamente qué pasos repetir (y si hay que ejecutar `autorizar`).
- **Publicación automática del Apps Script** (`.github/workflows/apps-script.yml`, con clasp): si existen los secretos
  `CLASPRC_JSON` y `APPS_SCRIPT_ID` (y opcional `APPS_DEPLOYMENT_ID`), al fusionar cambios de `apps-script/` a `main`
  GitHub baja el script vivo, conserva su clave y manifiesto, sube `Codigo.gs`, crea versión nueva en la misma
  implementación y hace `ping`. Si faltan los secretos solo avisa. Esperar a que termine y revisar que pasó; si el
  código pide permisos nuevos, Martin todavía tiene que ejecutar `autorizar` a mano.
- **Instalar el APK** desde Releases. `Finanzas.apk` es la completa (lee notificaciones de bancos);
  `Finanzas-ligero.apk` no trae ese lector. Se firman con los secretos `KEYSTORE_B64` / `KEYSTORE_PASS` (ya existen:
  la llave del repo Gym), así que se instalan encima sin desinstalar.

## Estructura

- `index.html` (estilos y esqueleto), `app.js` (núcleo), `extras.js` (módulos v6), `rapido.js` (registro rápido y voz),
  `plan.js` (v8: pagos programados, promesas de pago, Cuadrar todo y ¿Cómo voy a quedar?),
  `automatico.js` (v9: rendimientos estimados y pagos únicos programados que se registran solos al abrir la app),
  `fijos.js` (v10.4: pagos fijos semanales y quincenales, reconocer pagos fijos, avisos de repetidos, lo borrado y la guía "¿Cómo lo registro?"),
  `programado.js` (v10.6: pantalla "Todo lo programado" y que nada programado se duplique con lo que él registra).
- Botones: **nunca** `onclick="…"` ni otro atributo `on*` (la CSP es `script-src 'self'` y los bloquea). Se escribe
  `al('click', 'nombreFuncion', arg1, …)` (también `input`, `change`, `keydown`, `focus`, `mousedown`); la función debe ser
  una `function` global, recibe los argumentos (JSON) con `this` = el elemento y `EVENTO` = el evento. `tema.js` va aparte
  por la misma razón. La prueba "Botones" revisa que cada acción exista.
- Inicio (v10) es corto a propósito: lo que puedes gastar, lo que tienes, barra rápida, avisos urgentes, 2 próximos pagos, `tarjetaCategorias`
  (te pasaste / te queda poco desde 70 %), gráfica de 3 meses y lo registrado hoy. Lo demás va en Análisis → "Mi plan" (`vistaMiPlan`).
  `graficaFlujo(r, id)` recibe el resultado de `flujo()` y se lee con el dedo o las flechas. En Registrar: monto, categoría (cuadrícula),
  cuenta, descripción, fecha y opciones; ticket, dictado y repetir son los íconos de arriba.
- Colores (v10.1): fondo negro (o gris claro), botones en blanco/negro y azul solo para ligas y la gráfica. El color lo ponen las categorías:
  `COLOR` / `colorCat(n)` → `--k0…--k11` (por tema, en `index.html`); su orden está elegido para que los vecinos de `franjaGasto` se distingan
  también con daltonismo. El rojo (`--debt`) solo para lo urgente: errores, eliminar, quedarte sin dinero. Pasarte del presupuesto no va en rojo.
- Logo (v10.2): `brand/logo.svg` es el original; `node brand/generar.cjs` rehace todos los PNG (PWA y APK). En la app está como `<symbol id="logo">`
  con `--logo-1/-2/-sol` por tema, y en Android como `drawable/logo.xml`, `ic_notif.xml` e `ic_tile.xml`: si cambia el trazo, cambiarlo también ahí.
- Pruebas por partes: `SOLO=rediseno,planear npm test` corre solo esas; antes de fusionar se corren todas.
- Datos de `plan.js` en la hoja Config (JSON, sin tocar el Apps Script): `Pagos programados` (planes por tarjeta:
  compras a meses de antes y promociones "paga después", por mes de fecha límite; `estadoCuenta` no cobra los meses que
  vienen), `Promesas de pago` (por persona) e `Ingresos esperados`. `Mensualidades anteriores` es el formato viejo:
  se sigue leyendo y pasa a `Pagos programados` cuando se edita desde la app.
- Presupuesto (`cargosPresupuesto`, `gastoPres`, `presCat`, `resumenMes().enPres`): las compras a meses cuentan solo su mensualidad
  (el mismo día de cada mes) y las categorías sin presupuesto (Educación, Viajes…) son gastos únicos que van aparte (`r.fuera`).
  `r.neto` y `netoCat` siguen siendo el gasto real completo. Un pago de contado que cubre varios meses lleva `fijo = "rep:<meses>"`
  (la tarjeta lo cobra completo, el presupuesto lo cuenta por mes); una compra a meses con `unico:<id>:f` queda fuera del presupuesto.
- Gastos compartidos (`app.js`, "Compartido con alguien"): tu parte es el Gasto y la de cada persona un `Presté` ligado
  con `fijo = "comp:<idGasto>|<categoría>"`. "Ya no me lo debe" (`regresarCompartido`) regresa esa parte al gasto con nota.
- Config de `automatico.js`: `Rendimientos` ({ cuenta: [{ desde, tasa, tope, tasa2 }] }, se registran solos cada 7 días con
  `fijo = "rend:<hasta>"`) y `Pagos únicos` (se registran en su fecha con `fijo = "unico:<id>"` o `"unico:<id>:f"` si no
  cuentan en el presupuesto; pueden pausar un pago fijo).
- Config de `fijos.js`: `Fijos semanales` ({ idFijo: día, 0 = domingo }), `Fijos quincenales` ({ idFijo: [15, 31] }, 31 = último; un sueldo sin día
  también cuenta como quincena), `Fijos en día hábil` ([idFijo]: se adelanta si cae en fin de semana o festivo, `esFestivo`) y `Automáticos borrados`
  (marcas `auto:…|cuenta` y `rend:fecha|cuenta` que no se vuelven a registrar). Las fechas de un pago fijo salen de `tocaFijo` / `faltanFijo(f, desde, hasta)` y si
  ya se registró, de `movFijo(f, fecha)` (por semana, quincena o mes): no comparar el mes a mano; para sumar lo que falta, `montoPendiente` / `montoAlMes`.
  Se guardan con `guardarCuando`. `fijoDe(mov)` liga solo si es seguro (nombre + monto parecido, o todo lo demás igual) y si duda pregunta.
  `avisoRepetido(mov)` frena el primer intento en el formulario, la barra y los favoritos; el segundo guarda.
- **Nada fijo escondido** (lo pidió Martin): todo dato que la app cuente por su lado tiene que verse y editarse en `hojaProgramado`; nada de montos, nombres o
  sueldos escritos en el código. Lo que se registra solo primero busca si él ya lo registró (`pagoYaHecho`, `ingresoYaLlego`) y lo liga en vez de repetirlo,
  y al crear algo programado se llama `frenarProgramado` para avisar si ya existe. Las categorías (nombre, ícono, color) todavía son fijas.
- `sw.js`: al publicar cambios de la app, subir `VERSION` (y `VERSION_APP` en `app.js`) para que los celulares actualicen.
  La app busca versión al abrir, al volver a ella (`revisarVersion`, cada 5 min) y en Ajustes → "Buscar versión nueva"; se recarga sola salvo que haya una hoja abierta o algo escrito.
- `apk/`: cascarón Capacitor; `apk/native/java` (plugin, widgets, notificaciones, lector), `apk/res` (íconos y layouts),
  `apk/native/manifest-application.xml` (lo que se inserta en el manifiesto; el bloque `<!--LECTOR-->` se quita en la variante ligera).
- Comentarios, textos y nombres en español, con el mismo estilo del código que ya existe.
