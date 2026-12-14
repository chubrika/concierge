import { gsap, ScrollTrigger } from './gsap.js';

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export function initFooter() {
  const footer = document.querySelector('[data-footer]');

  if (!(footer instanceof HTMLElement) || reducedMotion()) {
    return;
  }

  const lines = [...footer.querySelectorAll('.footer__line-text')];

  if (!lines.length) {
    return;
  }

  gsap.set(lines, { y: '110%' });

  ScrollTrigger.create({
    trigger: footer,
    start: 'top 78%',
    once: true,
    onEnter: () => {
      gsap.fromTo(
        lines,
        { y: '110%' },
        { y: '0%', stagger: 0.12, duration: 0.55, ease: 'power2.out' },
      );
    },
  });
}
