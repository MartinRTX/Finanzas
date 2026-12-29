// Genera todos los íconos (PWA, APK) a partir de brand/logo.svg.  Uso: node brand/generar.cjs  (necesita Playwright)
const { chromium } = require('playwright'), fs = require('fs'), path = require('path');
const RAIZ = path.join(__dirname, '..'), logo = fs.readFileSync(path.join(__dirname, 'logo.svg'), 'utf8');
const formas = logo.match(/<path[^>]*\/>/g).join('');
// Sobre negro los verdes van un poco más claros para que la primera barra no se pierda
const oscuro = formas.replace('#114F3A', '#17784F').replace('#148A57', '#22A968'), blanco = formas.replace(/fill="#\w+"/g, 'fill="#fff"');
// El dibujo mide 552 y está centrado en 512,512; "ancho" es la parte del ícono que ocupa
const svg = (dibujo, ancho, fondo) => { const v = 552 / ancho, o = 512 - v / 2, r = { cuadro: v * .223, circulo: v / 2, lleno: 0 }[fondo];
  return '<svg xmlns="http://www.w3.org/2000/svg" width="100%" height="100%" viewBox="' + [o, o, v, v].join(' ') + '">' +
    (fondo ? '<rect x="' + o + '" y="' + o + '" width="' + v + '" height="' + v + '" rx="' + r + '" fill="#000"/>' : '') + dibujo + '</svg>'; };
(async () => {
  const b = await chromium.launch(), p = await b.newPage();
  const png = async (archivo, lado, s) => { await p.setViewportSize({ width: lado, height: lado });
    await p.setContent('<body style="margin:0;height:100vh;overflow:hidden">' + s.replace('<svg', '<svg style="display:block"') + '</body>');
    await p.screenshot({ path: path.join(RAIZ, archivo), omitBackground: true }); };
  await png('icon-192.png', 192, svg(oscuro, .66, 'cuadro')); await png('icon-512.png', 512, svg(oscuro, .66, 'cuadro'));
  await png('brand/icon-1024.png', 1024, svg(oscuro, .66, 'cuadro')); await png('favicon-32.png', 32, svg(oscuro, .8, 'cuadro'));
  await png('icon-maskable-512.png', 512, svg(oscuro, .55, 'lleno')); await png('apple-touch-icon.png', 180, svg(oscuro, .64, 'lleno'));
  for (const [d, k] of [['mdpi', 1], ['hdpi', 1.5], ['xhdpi', 2], ['xxhdpi', 3], ['xxxhdpi', 4]]) {
    const c = 'apk/res/mipmap-' + d + '/ic_launcher';
    await png(c + '.png', 48 * k, svg(oscuro, .66, 'cuadro')); await png(c + '_round.png', 48 * k, svg(oscuro, .6, 'circulo'));
    // Adaptativo: lienzo de 108 dp del que siempre se ven los 66 del centro
    await png(c + '_foreground.png', 108 * k, svg(oscuro, .43)); await png(c + '_monochrome.png', 108 * k, svg(blanco, .43)); await png(c + '_background.png', 108 * k, svg('', .43, 'lleno'));
  }
  await b.close();
})();
