/**
 * SERVICE WORKER — permite que la app abra al instante y funcione
 * sin conexión.
 *
 * Estrategia (09/09/2026, bloque de Rendimiento — ver diario):
 *   - Código propio de la app (JS/CSS/iconos/manifest) y las dos
 *     librerías (iconos y gráficos, en el propio repositorio desde el
 *     28/09/2026; antes venían de jsdelivr): CACHÉ PRIMERO. Se sirven
 *     al instante desde la copia guardada sin esperar a la red; en
 *     paralelo se pide la versión más reciente para tenerla lista la
 *     próxima vez. Es
 *     seguro porque solo cambian cuando se sube un VERSION nuevo, y
 *     al hacerlo el caché entero se descarta (ver "activate" abajo).
 *   - Backend de Apps Script: SIEMPRE red, nunca caché — los datos
 *     deben venir frescos de Google Sheets. Sin cambios respecto a
 *     antes.
 *
 * ⚠️ Al cambiar cualquier archivo de la app, subir también este con
 * el número de VERSION aumentado (v2, v3...). Eso obliga al móvil a
 * tirar la copia vieja.
 *
 * Actualización automática (22/09/2026): al instalar una versión
 * nueva, cada archivo se descarga directamente del servidor (sin
 * copias intermedias del navegador), y en cuanto esta versión toma el
 * control, la app se recarga sola una vez (ver el final de app.js).
 */

const VERSION = 'cuentas-v91';

const ARCHIVOS = [
  './',
  './index.html',
  './app.css',
  './app.js',
  './iconos-contacto.js',
  './iconos-plantilla.js',
  './mod-navegacion.css',
  './mod-navegacion.js',
  './mod-dashboard.css',
  './mod-dashboard.js',
  './mod-configuracion.css',
  './mod-configuracion.js',
  './mod-pdf-motor.js',
  './mod-pdf-documentos.js',
  './mod-pdf-informes.js',
  './mod-clientes.css',
  './mod-clientes.js',
  './mod-presupuestos.css',
  './mod-presupuestos.js',
  './mod-facturas-venta.css',
  './mod-facturas-venta.js',
  './mod-facturas-compra.css',
  './mod-facturas-compra.js',
  './mod-contabilidad.css',
  './mod-contabilidad.js',
  './mod-impuestos.css',
  './mod-impuestos.js',
  './mod-informes.css',
  './mod-informes.js',
  './mod-revision.js',
  './mod-plantillas.css',
  './mod-plantillas.js',
  './mod-misdatos.css',
  './mod-misdatos.js',
  './mod-pendiente.css',
  './mod-pendiente.js',
  './tema.css',
  './bricolage-800.woff2',
  './cabecera-banda.webp',
  './manifest.json',
  './icon-192.png',
  './icon-512.png',
  './icon-512-maskable.png',
  './atajo-factura-redondo.png',
  './atajo-presupuesto-redondo.png',
  './atajo-apunte-redondo.png',
  // Librerías en el propio repositorio (28/09/2026): Tabler Icons 3.46.0
  // y Chart.js 4.4.1, las mismas versiones que antes venían de jsdelivr.
  './tabler-icons.min.css',
  './tabler-icons.woff2',
  './chart.umd.js',
  // PDF dentro de la app (29/09/2026): librería, fuentes recortadas y la
  // imagen de cabecera del PDF (antes se pedía a raw.githubusercontent).
  './jspdf.umd.min.js',
  './pdf-inter-400.ttf',
  './pdf-inter-700.ttf',
  './pdf-inter-800.ttf',
  './pdf-inter-900.ttf',
  './pdf-inter-cursiva-400.ttf',
  './pdf-inter-cursiva-700.ttf',
  './pdf-archivo-black.ttf',
  './20260906_145914_0000.png'
];

self.addEventListener('install', function (evento) {
  evento.waitUntil(
    caches.open(VERSION)
      .then(function (cache) {
        // Se añaden de uno en uno para que un fallo puntual (por
        // ejemplo el CDN de iconos) no impida instalar el resto.
        return Promise.all(ARCHIVOS.map(function (url) {
          return cache.add(new Request(url, { cache: 'reload' })).catch(function () { /* se ignora */ });
        }));
      })
      .then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function (evento) {
  evento.waitUntil(
    caches.keys()
      .then(function (nombres) {
        return Promise.all(nombres
          .filter(function (n) { return n !== VERSION; })
          .map(function (n) { return caches.delete(n); }));
      })
      .then(function () { return self.clients.claim(); })
  );
});

self.addEventListener('fetch', function (evento) {
  const peticion = evento.request;

  // Las llamadas al backend (Apps Script) nunca se guardan en caché:
  // los datos deben venir siempre frescos de Google Sheets.
  if (peticion.method !== 'GET') return;
  if (peticion.url.indexOf('script.google.com') !== -1) return;

  // Código propio y CDNs: caché primero, con refresco en segundo
  // plano. Se sirve al instante lo guardado (si existe) y, sin hacer
  // esperar a la app, se pide igualmente la versión de red para
  // dejarla lista de cara a la próxima apertura.
  // Al abrir la app, lo que vaya detrás de "?" (accesos directos del
  // icono) no cambia la página: se usa la misma copia guardada.
  const esPagina = peticion.mode === 'navigate';
  const clave = esPagina ? peticion.url.split('?')[0] : peticion;

  evento.respondWith(
    caches.match(clave).then(function (guardada) {
      const actualizacionEnSegundoPlano = fetch(peticion)
        .then(function (respuesta) {
          // Solo se guarda lo que ha venido BIEN. Antes se guardaba
          // cualquier respuesta, incluidos los errores: si un archivo
          // fallaba una vez (servidor caído, acceso denegado...), ese
          // error quedaba guardado y la app lo seguía sirviendo para
          // siempre, aunque el archivo ya funcionara. Fue lo que pasó
          // con manifest.json (15/09/2026).
          if (respuesta && respuesta.ok) {
            const copia = respuesta.clone();
            caches.open(VERSION).then(function (cache) {
              cache.put(clave, copia).catch(function () { /* se ignora */ });
            });
          }
          return respuesta;
        })
        .catch(function () { return null; });

      // Si ya había copia guardada, se devuelve al instante (no se
      // espera a la red). Si no la había (primera vez, o archivo
      // nuevo que aún no se guardó), se espera a la red y, si
      // también falla, se cae a la portada como último recurso.
      return guardada || actualizacionEnSegundoPlano.then(function (resp) {
        return resp || caches.match('./index.html');
      });
    })
  );
});
