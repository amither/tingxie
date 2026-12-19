// 注册地址带版本号（sw.js?v=v20）：每个版本的地址都不同，浏览器一定会重新下载安装，
// 不依赖 HTTP 缓存，也不依赖浏览器去比对 importScripts 的内容（iOS Safari 在这两点上都不可靠）
const V = new URL(self.location.href).searchParams.get('v');
importScripts(V ? `version.js?v=${encodeURIComponent(V)}` : 'version.js'); // 定义 self.APP_VERSION
const CACHE = 'tingxie-' + self.APP_VERSION; // 旧版本的缓存会在 activate 时清掉
const CORE = [
  './', 'index.html', 'styles.css', 'manifest.webmanifest', 'version.js',
  'src/app.js', 'src/core/scheduler.js', 'src/core/parser.js', 'src/core/session.js', 'src/core/assemble.js', 'src/core/table.js',
  'src/data/store.js', 'src/platform/speech.js', 'src/platform/importer.js', 'src/platform/deepseek.js', 'src/platform/letters.js',
  'src/ui/dom.js', 'src/ui/selection.js', 'src/ui/pad.js', 'src/ui/home.js', 'src/ui/dictation.js', 'src/ui/import.js', 'src/ui/words.js', 'src/ui/review.js', 'src/ui/rules.js', 'src/ui/settings.js',
  'icons/icon-180.png', 'icons/icon-512.png',
  'models/letters.json', 'models/letters.bin',
];
const VENDOR = [
  'vendor/pdf.min.mjs', 'vendor/pdf.worker.min.mjs', 'vendor/tesseract.min.js', 'vendor/worker.min.js',
  'vendor/tesseract-core-lstm.wasm.js', 'vendor/tesseract-core-simd-lstm.wasm.js',
  'vendor/tesseract-core-lstm.wasm', 'vendor/tesseract-core-simd-lstm.wasm',
  'vendor/lang/eng.traineddata.gz', 'vendor/lang/chi_sim.traineddata.gz',
];

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    // 核心文件绕过浏览器 HTTP 缓存（GitHub Pages 默认缓存 10 分钟），保证装到的是最新版
    await Promise.all(CORE.map((u) => cache.add(new Request(u, { cache: 'reload' }))));
    // vendor 很少变化：旧缓存里有就直接复用，省得每次升级都重新下载十几 MB
    await Promise.allSettled(VENDOR.map(async (u) => {
      const old = await caches.match(u);
      if (old) await cache.put(u, old); else await cache.add(u);
    }));
    self.skipWaiting();
  })());
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k !== CACHE) await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  e.respondWith(caches.match(e.request).then((hit) => hit ?? fetch(e.request)));
});
