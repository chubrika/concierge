import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const root = dirname(fileURLToPath(import.meta.url));

/** Add entries when a page in `src/pages/` should land beside `dist/index.html`. */
const pageOutputNames = {};

/**
 * Source pages link `dist/js/main.js` and `dist/style.css` so a static server
 * can open them while `vite build --watch` is running. Vite itself bundles
 * `src/scripts/main.js` and injects the built tags.
 */
function localBundleLinks() {
  return {
    name: 'local-bundle-links',
    transformIndexHtml: {
      order: 'pre',
      handler(html) {
        return html
          .replace(/<link\s+rel="stylesheet"\s+href="(?:\.\.\/)*dist\/style\.css"\s*\/?>\s*/g, '')
          .replace(/src="(?:\.\.\/)*dist\/js\/main\.js"/g, 'src="/src/scripts/main.js"');
      },
    },
  };
}

/** Vite keeps `src/pages/*.html` nested. Hosting wants those files beside `dist/index.html`. */
function emitPagesAtDistRoot() {
  return {
    name: 'emit-pages-at-dist-root',
    enforce: 'post',
    generateBundle(_options, bundle) {
      const script = Object.values(bundle).find(
        (file) => file.type === 'chunk' && file.fileName.endsWith('.js'),
      );

      if (script && script.fileName !== 'js/main.js') {
        const previousName = script.fileName;
        delete bundle[previousName];
        script.fileName = 'js/main.js';
        bundle['js/main.js'] = script;
      }

      Object.values(bundle)
        .filter((file) => file.type === 'asset' && file.fileName.endsWith('.html'))
        .forEach((file) => {
          const originalName = file.fileName;
          let source =
            typeof file.source === 'string' ? file.source : new TextDecoder().decode(file.source);

          if (originalName.includes('/')) {
            source = source.replaceAll('../../', './');
          }

          source = source.replace(/\.\/js\/main\d*\.js/g, './js/main.js');
          // file:// blocks module scripts and crossorigin stylesheets.
          source = source
            .replace(
              /<script\s+type="module"(?:\s+crossorigin(?:=(?:"[^"]*"|'[^']*'|[^\s>]+))?)?\s+src="([^"]+)"\s*>\s*<\/script>/g,
              '<script defer src="$1"></script>',
            )
            .replace(/\s+crossorigin(?:=(?:"[^"]*"|'[^']*'|[^\s>]+))?/g, '')
            .replace(/<link\s+rel="modulepreload"[^>]*>\s*/g, '');

          Object.entries(pageOutputNames).forEach(([from, to]) => {
            source = source.replaceAll(from, to);
          });

          file.source = source;

          const nextName = pageOutputNames[originalName];

          if (!nextName) {
            return;
          }

          delete bundle[originalName];
          file.fileName = nextName;
          bundle[nextName] = file;
        });
    },
  };
}

export default defineConfig({
  root,
  publicDir: 'public',
  base: './',
  assetsInclude: ['**/*.otf'],
  plugins: [localBundleLinks(), emitPagesAtDistRoot()],
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    cssCodeSplit: false,
    modulePreload: false,
    rollupOptions: {
      input: {
        index: resolve(root, 'index.html'),
      },
      output: {
        entryFileNames: 'js/main.js',
        chunkFileNames: 'js/[name].js',
        assetFileNames: ({ name = '' }) => {
          if (name.endsWith('.css')) {
            return 'style.css';
          }

          return 'assets/[name][extname]';
        },
      },
    },
  },
  css: {
    preprocessorOptions: {
      scss: {
        api: 'modern',
      },
    },
  },
});
