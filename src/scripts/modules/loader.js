import { $ } from '../core/dom.js';
import { gsap } from './gsap.js';

const MIN_VISIBLE_MS = 500;
const FADE_SECONDS = 0.8;

let markLoaderHidden = () => {};

export const loaderHidden = new Promise((resolve) => {
  markLoaderHidden = resolve;
});

export function initLoader(ready) {
  const loader = $('[data-loader]');
  const root = document.documentElement;
  const main = $('#main');

  if (!loader) {
    root.classList.remove('is-loading');
    markLoaderHidden();
    return;
  }

  if (main) {
    main.setAttribute('aria-hidden', 'true');
  }

  const started = performance.now();

  const finish = () => {
    loader.hidden = true;
    root.classList.remove('is-loading');
    main?.removeAttribute('aria-hidden');
    markLoaderHidden();
  };

  const hide = () => {
    const remaining = Math.max(0, MIN_VISIBLE_MS - (performance.now() - started));

    window.setTimeout(() => {
      const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

      if (reduceMotion) {
        finish();
        return;
      }

      gsap.to(loader, {
        autoAlpha: 0,
        duration: FADE_SECONDS,
        ease: 'power2.inOut',
        onComplete: finish,
      });
    }, remaining);
  };

  const pageReady =
    ready ??
    new Promise((resolve) => {
      if (document.readyState === 'complete') {
        resolve();
      } else {
        window.addEventListener('load', resolve, { once: true });
      }
    });

  Promise.resolve(pageReady).then(hide);
}
