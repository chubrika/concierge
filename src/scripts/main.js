import '../styles/main.scss';
import './modules/gsap.js';
import { heroFramesReady, preloadRemainingFrames } from './modules/hero-sequence.js';
import { initFooter } from './modules/footer.js';
import { initLoader, loaderHidden } from './modules/loader.js';
import { initNavigation } from './modules/navigation.js';
import { initHome } from './pages/home.js';

if ('scrollRestoration' in window.history) {
  window.history.scrollRestoration = 'manual';
}

window.scrollTo(0, 0);

const page = document.body?.dataset.page ?? 'home';

document.documentElement.dataset.page = page;

initLoader(page === 'home' ? heroFramesReady() : undefined);
initNavigation();
initFooter();

const pages = {
  home: initHome,
};

pages[page]?.();

if (page === 'home') {
  loaderHidden.then(() => {
    preloadRemainingFrames();
  });
}
