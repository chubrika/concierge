import { gsap } from './gsap.js';
import { initHeroSequence, setHeroFrameProgress } from './hero-sequence.js';
import { setSectionFromScroll, setSectionNavigator } from './sections.js';

const WHEEL_THRESHOLD = 40;
const SWIPE_THRESHOLD = 48;

const linesIn = (panel) => [...(panel?.querySelectorAll('.hero__line-text') ?? [])];

export function initHeroHandoff() {
  const stage = document.querySelector('[data-hero-stage]');

  if (!(stage instanceof HTMLElement)) {
    return;
  }

  initHeroSequence();

  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const root = document.documentElement;

  if (reduceMotion) {
    const observer = new IntersectionObserver(([entry]) => {
      root.classList.toggle('is-section-nav', entry.isIntersecting);
    });

    observer.observe(stage);
    return;
  }

  const panels = [...stage.querySelectorAll('[data-section]')];
  const vignette = stage.querySelector('[data-hero-vignette]');

  if (panels.length < 4) {
    return;
  }

  const PANEL = { cover: 0, story: 1, film: 2, close: 3 };

  let current = 0;
  let locked = false;
  let motion = null;
  let touchStart = 0;

  panels.forEach((panel, index) => {
    if (index === 0) {
      return;
    }

    const lines = linesIn(panel);

    if (lines.length) {
      gsap.set(lines, { y: '110%' });
    }
  });

  const syncTitles = (index, hidden = false) => {
    panels.forEach((panel, panelIndex) => {
      const title = panel.querySelector('.hero__title');

      if (!title) {
        return;
      }

      if (panelIndex === index && !hidden) {
        title.removeAttribute('aria-hidden');
      } else {
        title.setAttribute('aria-hidden', 'true');
      }
    });
  };

  const animateOverlay = (shade, showLines) => {
    const texts = linesIn(panels[current]);

    motion?.kill();

    const canMove = texts.length > 0 || Boolean(vignette);

    locked = canMove;

    motion = gsap.timeline({
      onComplete: () => {
        locked = false;
      },
    });

    if (texts.length) {
      motion.to(
        texts,
        {
          y: showLines ? '0%' : '110%',
          stagger: showLines ? 0.12 : 0.07,
          duration: showLines ? 0.55 : 0.38,
          ease: showLines ? 'power2.out' : 'power2.in',
        },
        0,
      );
    }

    if (vignette) {
      motion.to(
        vignette,
        {
          opacity: shade ? 1 : 0,
          scale: shade ? 1 : 1.06,
          duration: 0.6,
          ease: 'power2.out',
        },
        0,
      );
    }

    if (!canMove) {
      locked = false;
    }
  };

  const goTo = (index, options = {}) => {
    if (index < 0 || index >= panels.length) {
      return;
    }

    const showShade = options.shade ?? panels[index].hasAttribute('data-hero-copy');
    const showLines = options.lines ?? showShade;

    if (index === current) {
      syncTitles(index, !showLines);
      animateOverlay(showShade, showLines);
      return;
    }

    motion?.kill();

    const from = current;

    current = index;
    locked = true;
    setSectionFromScroll(index);
    syncTitles(index, !showLines);

    const leaving = linesIn(panels[from]);
    const entering = linesIn(panels[index]);

    motion = gsap.timeline({
      onComplete: () => {
        locked = false;
      },
    });

    if (leaving.length) {
      motion.to(
        leaving,
        { y: '110%', stagger: 0.07, duration: 0.38, ease: 'power2.in' },
        0,
      );
    }

    if (showLines && entering.length) {
      motion.fromTo(
        entering,
        { y: '110%' },
        { y: '0%', stagger: 0.12, duration: 0.55, ease: 'power2.out' },
        leaving.length ? 0.16 : 0,
      );
    } else if (entering.length) {
      gsap.set(entering, { y: '110%' });
    }

    if (vignette) {
      motion.to(
        vignette,
        {
          opacity: showShade ? 1 : 0,
          scale: showShade ? 1 : 1.06,
          duration: 0.6,
          ease: 'power2.out',
        },
        0,
      );
    }
  };

  const scrollLength = () => Math.max(window.innerHeight * 3.2, 2000);

  let phase = 'cover';
  let progress = 0;
  let frameTarget = 0;
  let overscroll = 0;
  let frameTween = null;
  const shown = { value: 0 };

  const stopFrames = () => {
    frameTween?.kill();
    frameTween = null;
  };

  const holdFrame = (value) => {
    progress = Math.min(1, Math.max(0, value));
    frameTarget = progress;
    shown.value = progress;
    setHeroFrameProgress(progress);
  };

  const glideFrames = () => {
    frameTween = gsap.to(shown, {
      value: frameTarget,
      duration: 0.4,
      ease: 'power1.out',
      overwrite: true,
      onUpdate: () => {
        progress = shown.value;
        setHeroFrameProgress(progress);
      },
    });
  };

  const playFrames = (destination) => {
    stopFrames();

    const state = { value: progress };

    frameTween = gsap.to(state, {
      value: destination,
      duration: Math.max(0.45, Math.abs(destination - progress) * 1.6),
      ease: 'none',
      onUpdate: () => {
        holdFrame(state.value);
      },
    });
  };

  holdFrame(0);

  const wheelPixels = (event) => {
    if (event.deltaMode === 1) {
      return event.deltaY * 16;
    }

    if (event.deltaMode === 2) {
      return event.deltaY * window.innerHeight;
    }

    return event.deltaY;
  };

  let passed = false;
  let toppedAt = 0;

  const capturePage = () => {
    passed = false;
    root.classList.remove('is-page-scroll');
    root.classList.add('is-hero-step', 'is-section-nav');
  };

  const releasePage = () => {
    passed = true;
    toppedAt = performance.now();
    root.classList.remove('is-hero-step', 'is-section-nav');
    root.classList.add('is-page-scroll');
  };

  const atTop = () => window.scrollY <= 1;

  const readyToReturn = () => performance.now() - toppedAt > 160;

  const step = (dir) => {
    overscroll = 0;

    if (phase === 'cover') {
      if (dir < 0) {
        return;
      }

      phase = 'bare';
      holdFrame(0);
      syncTitles(current, true);
      animateOverlay(false, false);
      return;
    }

    if (phase === 'bare') {
      stopFrames();
      holdFrame(0);

      if (dir > 0) {
        phase = 'story';
        goTo(PANEL.story);
        return;
      }

      phase = 'cover';
      syncTitles(current, false);
      animateOverlay(true, true);
      return;
    }

    if (phase === 'story') {
      stopFrames();
      holdFrame(0);

      if (dir > 0) {
        phase = 'sequence';
        goTo(PANEL.film);
        return;
      }

      phase = 'bare';
      goTo(PANEL.cover, { shade: false, lines: false });
      return;
    }

    if (phase === 'sequence') {
      if (dir > 0) {
        if (progress < 1) {
          playFrames(1);
          return;
        }

        stopFrames();
        phase = 'close';
        holdFrame(1);
        goTo(PANEL.close);
        return;
      }

      if (progress > 0) {
        playFrames(0);
        return;
      }

      stopFrames();
      phase = 'story';
      holdFrame(0);
      goTo(PANEL.story);
      return;
    }

    if (dir > 0) {
      releasePage();
      return;
    }

    stopFrames();
    phase = 'sequence';
    holdFrame(1);
    goTo(PANEL.film);
  };

  const nudge = (delta, threshold) => {
    if (locked || delta === 0) {
      return;
    }

    if (phase === 'sequence') {
      const atEnd = delta > 0 && frameTarget >= 1;
      const atStart = delta < 0 && frameTarget <= 0;

      if (atEnd || atStart) {
        if ((delta > 0 && overscroll < 0) || (delta < 0 && overscroll > 0)) {
          overscroll = 0;
        }

        overscroll += delta;

        if (atEnd && overscroll >= threshold) {
          step(1);
        }

        if (atStart && overscroll <= -threshold) {
          step(-1);
        }

        return;
      }

      overscroll = 0;
      frameTarget = Math.min(1, Math.max(0, frameTarget + delta / scrollLength()));
      glideFrames();
      return;
    }

    if ((delta > 0 && overscroll < 0) || (delta < 0 && overscroll > 0)) {
      overscroll = 0;
    }

    overscroll += delta;

    const tripped = delta > 0 ? overscroll >= threshold : overscroll <= -threshold;

    if (tripped) {
      step(delta > 0 ? 1 : -1);
    }
  };

  const settleHero = () => {
    if (atTop()) {
      capturePage();
      return;
    }

    releasePage();
  };

  window.addEventListener(
    'scroll',
    () => {
      if (!atTop()) {
        if (!passed) {
          releasePage();
        }

        return;
      }

      if (passed) {
        toppedAt = performance.now();
      }
    },
    { passive: true },
  );

  const returnHome = () => {
    const finish = () => {
      capturePage();
      stopFrames();
      overscroll = 0;
      phase = 'cover';
      holdFrame(0);

      if (current !== PANEL.cover) {
        goTo(PANEL.cover);
      } else {
        animateOverlay(true, true);
      }
    };

    if (atTop()) {
      finish();
      return;
    }

    const previousScrollBehavior = root.style.scrollBehavior;

    root.style.scrollBehavior = 'auto';

    gsap.to(window, {
      scrollTo: { y: 0, autoKill: false },
      duration: 1.25,
      ease: 'power2.out',
      overwrite: true,
      lazy: false,
      onComplete: () => {
        root.style.scrollBehavior = previousScrollBehavior;
        finish();
      },
    });
  };

  if (document.readyState === 'complete') {
    settleHero();
  } else {
    window.addEventListener(
      'load',
      () => {
        window.requestAnimationFrame(() => {
          window.requestAnimationFrame(settleHero);
        });
      },
      { once: true },
    );
  }

  window.addEventListener('pageshow', settleHero);

  const top = document.querySelector('[data-footer-top]');

  if (top) {
    top.addEventListener('click', returnHome);
  }

  const showClose = () => {
    overscroll = 0;
    stopFrames();
    phase = 'close';
    holdFrame(1);

    if (current !== PANEL.close) {
      goTo(PANEL.close);
    } else {
      animateOverlay(true, true);
    }
  };

  setSectionNavigator((index) => {
    overscroll = 0;
    stopFrames();

    if (!atTop()) {
      window.scrollTo(0, 0);
    }

    capturePage();

    if (index <= PANEL.cover) {
      phase = 'cover';
      holdFrame(0);

      if (current !== PANEL.cover) {
        goTo(PANEL.cover);
      } else {
        syncTitles(PANEL.cover, false);
        animateOverlay(true, true);
      }

      return;
    }

    if (index === PANEL.story) {
      phase = 'story';
      holdFrame(0);
      goTo(PANEL.story);
      return;
    }

    if (index === PANEL.film) {
      phase = 'sequence';
      holdFrame(current === PANEL.close ? 1 : 0);

      if (current !== PANEL.film) {
        goTo(PANEL.film);
      }

      return;
    }

    showClose();
  });

  window.addEventListener(
    'wheel',
    (event) => {
      if (root.classList.contains('is-nav-open')) {
        return;
      }

      const delta = wheelPixels(event);

      if (passed) {
        if (atTop() && delta < 0 && readyToReturn()) {
          event.preventDefault();
          capturePage();
          showClose();
        }

        return;
      }

      event.preventDefault();
      nudge(delta, WHEEL_THRESHOLD);
    },
    { passive: false },
  );

  window.addEventListener(
    'touchstart',
    (event) => {
      touchStart = event.touches[0]?.clientY ?? 0;
    },
    { passive: true },
  );

  window.addEventListener(
    'touchmove',
    (event) => {
      const y = event.touches[0]?.clientY ?? touchStart;
      const delta = touchStart - y;

      touchStart = y;

      if (root.classList.contains('is-nav-open') || delta === 0) {
        return;
      }

      if (passed) {
        if (atTop() && delta < 0 && readyToReturn()) {
          event.preventDefault();
          capturePage();
          showClose();
        }

        return;
      }

      event.preventDefault();
      nudge(delta, SWIPE_THRESHOLD);
    },
    { passive: false },
  );

  window.addEventListener('keydown', (event) => {
    const down = event.key === 'ArrowDown' || event.key === 'PageDown';
    const up = event.key === 'ArrowUp' || event.key === 'PageUp';

    if ((!down && !up) || root.classList.contains('is-nav-open')) {
      return;
    }

    if (passed) {
      if (up && atTop() && readyToReturn()) {
        event.preventDefault();
        capturePage();
        showClose();
      }

      return;
    }

    if (down && phase === 'close') {
      releasePage();
      return;
    }

    if (locked || frameTween?.isActive()) {
      event.preventDefault();
      return;
    }

    event.preventDefault();
    step(down ? 1 : -1);
  });
}
