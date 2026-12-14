import '../styles/main.scss';
import './modules/gsap.js';
import { heroFramesReady } from './modules/hero-sequence.js';
import { initFooter } from './modules/footer.js';
import { initLoader } from './modules/loader.js';
import { initNavigation } from './modules/navigation.js';
import { initHome } from './pages/home.js';

const page = document.body?.dataset.page ?? 'home';

document.documentElement.dataset.page = page;

initLoader(page === 'home' ? heroFramesReady() : undefined);
initNavigation();
initFooter();

const pages = {
  home: initHome,
};

pages[page]?.();
