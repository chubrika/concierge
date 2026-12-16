import { $$ } from '../core/dom.js';
import { gsap, ScrollTrigger } from './gsap.js';

const SCROLL_DURATION = 1.25;

let sections = [];
let links = [];
let scrollingTo = null;
let scrollToken = 0;
let navigateTo = null;

const setActive = (index) => {
  links.forEach((link, linkIndex) => {
    const active = linkIndex === index;

    link.classList.toggle('is-active', active);

    if (active) {
      link.setAttribute('aria-current', 'true');
    } else {
      link.removeAttribute('aria-current');
    }
  });
};

export function setSectionNavigator(navigate) {
  navigateTo = navigate;
}

export function setSectionFromScroll(index) {
  if (scrollingTo !== null || index < 0 || index >= links.length) {
    return;
  }

  setActive(index);
}

export function scrollToSection(target) {
  if (!(target instanceof HTMLElement)) {
    return;
  }

  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const stage = target.closest('[data-hero-stage]');
  const handoff = ScrollTrigger.getById('hero-handoff');
  let y = target;

  if (handoff && stage) {
    const panels = [...stage.querySelectorAll('[data-section]')];
    const panelIndex = panels.indexOf(target);
    const last = Math.max(panels.length - 1, 1);

    if (panelIndex !== -1) {
      y = handoff.start + ((handoff.end - handoff.start) * panelIndex) / last;
    }
  }

  const index = sections.indexOf(target);
  const token = scrollToken + 1;
  const root = document.documentElement;
  const previousScrollBehavior = root.style.scrollBehavior;

  scrollToken = token;
  root.style.scrollBehavior = 'auto';

  if (index !== -1) {
    scrollingTo = index;
    setActive(index);
  }

  const finish = () => {
    if (scrollToken !== token) {
      return;
    }

    scrollingTo = null;
    root.style.scrollBehavior = previousScrollBehavior;
  };

  gsap.to(window, {
    scrollTo: { y, autoKill: false },
    duration: reduceMotion ? 0 : SCROLL_DURATION,
    ease: 'power2.out',
    overwrite: true,
    lazy: false,
    onComplete: finish,
    onInterrupt: finish,
  });
}

export function initSections() {
  sections = $$('[data-section]');
  links = $$('[data-section-link]');

  if (!links.length) {
    return;
  }

  if (sections.length) {
    const observer = new IntersectionObserver(
      (entries) => {
        if (scrollingTo !== null || ScrollTrigger.getById('hero-handoff')?.isActive) {
          return;
        }

        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0];

        if (!visible) {
          return;
        }

        let index = sections.indexOf(visible.target);

        if (visible.target.hasAttribute('data-services')) {
          index = links.length - 1;
        }

        if (index !== -1) {
          setActive(index);
        }
      },
      { threshold: [0.5, 0.75] },
    );

    sections.forEach((section) => {
      if (!section.closest('[data-hero-stage]')) {
        observer.observe(section);
      }
    });
  }

  links.forEach((link, index) => {
    link.addEventListener('click', () => {
      if (navigateTo) {
        navigateTo(index);
        return;
      }

      const section = sections[index];

      if (!section) {
        return;
      }

      scrollToSection(section);
    });
  });
}
