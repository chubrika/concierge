import { $, $$ } from '../core/dom.js';
import { on } from '../core/events.js';

const CLOSE_MS = 560;

export function initNavigation() {
  const toggle = $('[data-nav-toggle]');
  const nav = $('[data-nav]');

  if (!toggle || !nav) {
    return;
  }

  let closeTimer = 0;

  const finishClose = () => {
    nav.classList.remove('is-closing');
    window.clearTimeout(closeTimer);
    closeTimer = 0;
  };

  const setOpen = (open) => {
    toggle.setAttribute('aria-expanded', String(open));
    toggle.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
    nav.setAttribute('aria-hidden', String(!open));
    document.documentElement.classList.toggle('is-nav-open', open);
    document.body.classList.toggle('is-nav-open', open);

    if (open) {
      finishClose();
      nav.classList.add('is-open');
      return;
    }

    if (!nav.classList.contains('is-open') && !nav.classList.contains('is-closing')) {
      return;
    }

    nav.classList.remove('is-open');
    nav.classList.add('is-closing');
    window.clearTimeout(closeTimer);
    closeTimer = window.setTimeout(finishClose, CLOSE_MS);
  };

  on(nav, 'transitionend', (event) => {
    if (
      event.target === nav &&
      event.propertyName === 'transform' &&
      nav.classList.contains('is-closing')
    ) {
      finishClose();
    }
  });

  on(toggle, 'click', () => {
    setOpen(toggle.getAttribute('aria-expanded') !== 'true');
  });

  on(nav, 'click', (event) => {
    if (event.target.closest('[data-nav-link]')) {
      setOpen(false);
    }
  });

  const languages = $$('[data-lang]', nav);
  const diamond = $('[data-lang-diamond]', nav);

  const slideDiamond = (button) => {
    if (!diamond || !(button instanceof HTMLElement)) {
      return;
    }

    diamond.style.translate = `${button.offsetLeft}px 0`;
  };

  languages.forEach((button) => {
    on(button, 'click', () => {
      languages.forEach((item) => {
        const current = item === button;

        item.classList.toggle('is-current', current);
        item.setAttribute('aria-pressed', String(current));
      });
      slideDiamond(button);
    });
  });

  slideDiamond(languages.find((button) => button.classList.contains('is-current')));

  on(document, 'keydown', (event) => {
    if (event.key === 'Escape') {
      setOpen(false);
    }
  });
}
