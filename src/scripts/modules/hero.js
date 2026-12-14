import { gsap, ScrollTrigger } from './gsap.js';
import {
  heroHandoffProgress,
  heroIntroFrames,
  heroIntroProgress,
  heroStoryProgress,
  initHeroSequence,
  setHeroFrameProgress,
} from './hero-sequence.js';
import { loaderHidden } from './loader.js';
import { setSectionFromScroll, setSectionNavigator } from './sections.js';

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
    setHeroFrameProgress(heroIntroProgress);

    const observer = new IntersectionObserver(([entry]) => {
      root.classList.toggle('is-section-nav', entry.isIntersecting);
    });

    observer.observe(stage);
    return;
  }

  const panels = [...stage.querySelectorAll('[data-section]')];
  const vignette = stage.querySelector('[data-hero-vignette]');
  const fade = stage.querySelector('[data-hero-fade]');
  const services = document.querySelector('[data-services]');
  const scrolls = [...stage.querySelectorAll('.hero__scroll')];

  if (panels.length < 2) {
    return;
  }

  const PANEL = { cover: 0, story: 1 };
  const INTRO_FPS = 24;
  const rest = heroIntroProgress;
  const storyFrame = heroStoryProgress;
  const handoffFrame = heroHandoffProgress;

  let motion = null;
  let introToken = 0;
  let introDone = false;

  panels.forEach((panel) => {
    const lines = linesIn(panel);

    if (lines.length) {
      gsap.set(lines, { y: '110%' });
    }
  });

  if (vignette) {
    gsap.set(vignette, { opacity: 0, scale: 1.06 });
  }

  if (scrolls.length) {
    gsap.set(scrolls, { autoAlpha: 0 });
  }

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

  syncTitles(PANEL.cover, true);

  const showScrolls = () => {
    if (!scrolls.length) {
      return;
    }

    gsap.to(scrolls, {
      autoAlpha: 1,
      duration: 0.6,
      ease: 'power2.out',
      overwrite: true,
    });
  };

  const animateOverlay = (panel, shade, showLines, onDone) => {
    const texts = linesIn(panel);

    motion?.kill();

    const canMove = texts.length > 0 || Boolean(vignette);

    motion = gsap.timeline({
      onComplete: () => {
        onDone?.();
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
      onDone?.();
    }
  };

  let frameTween = null;

  const stopFrames = () => {
    frameTween?.kill();
    frameTween = null;
  };

  const holdFrame = (value) => {
    setHeroFrameProgress(Math.min(1, Math.max(0, value)));
  };

  const clamp01 = (value) => Math.min(1, Math.max(0, value));

  const segmentSizes = () => {
    const viewport = window.innerHeight;

    return [
      ['rewind', viewport * 0.95],
      ['coverHold', viewport * 0.55],
      ['scrubStory', viewport * 1.7],
      ['storyHold', viewport * 0.55],
      ['scrubClose', viewport * 1.85],
      ['handoff', viewport * 1.35],
    ];
  };

  const scrollMap = () => {
    const parts = segmentSizes();
    const total = parts.reduce((sum, part) => sum + part[1], 0);
    let cursor = 0;
    const ranges = {};

    parts.forEach(([name, size]) => {
      ranges[name] = [cursor / total, (cursor + size) / total];
      cursor += size;
    });

    return { total, ranges };
  };

  const unit = (progress, range) => {
    const span = range[1] - range[0];

    if (span <= 0) {
      return 0;
    }

    return clamp01((progress - range[0]) / span);
  };

  const mix = (from, to, amount) => from + (to - from) * amount;

  const runway = document.createElement('div');
  const shell = document.createElement('div');

  runway.className = 'hero-runway';
  stage.before(runway);
  runway.appendChild(stage);

  if (services instanceof HTMLElement) {
    shell.className = 'services-shell';
    services.before(shell);

    if (fade instanceof HTMLElement) {
      shell.appendChild(fade);
    }

    shell.appendChild(services);
  }

  const layoutRunway = () => {
    const { total } = scrollMap();

    runway.style.height = `${window.innerHeight + total}px`;

    if (services instanceof HTMLElement) {
      services.style.marginTop = '';
      shell.style.marginTop = `${-window.innerHeight}px`;
    }
  };

  const frameState = { value: rest };

  const glideFrame = gsap.quickTo(frameState, 'value', {
    duration: 0.55,
    ease: 'power2.out',
    onUpdate: () => {
      setHeroFrameProgress(frameState.value);
    },
  });

  let copyMode = null;

  const setCopy = (mode) => {
    if (mode === copyMode) {
      return;
    }

    const previous = copyMode;

    copyMode = mode;

    if (mode === 'none') {
      const panel = previous === 'story' ? panels[PANEL.story] : panels[PANEL.cover];

      syncTitles(PANEL.cover, true);

      if (previous) {
        animateOverlay(panel, false, false);
      }

      return;
    }

    const active = mode === 'story' ? PANEL.story : PANEL.cover;
    const other = mode === 'story' ? PANEL.cover : PANEL.story;

    gsap.set(linesIn(panels[other]), { y: '110%' });
    syncTitles(active, false);
    animateOverlay(panels[active], true, true);
  };

  const renderScroll = (progress) => {
    const amount = clamp01(progress);
    const { ranges } = scrollMap();
    let frame = mix(0, rest, unit(amount, ranges.rewind));

    if (amount >= ranges.handoff[0]) {
      frame = mix(handoffFrame, 1, unit(amount, ranges.handoff));
    } else if (amount >= ranges.scrubClose[0]) {
      frame = mix(storyFrame, handoffFrame, unit(amount, ranges.scrubClose));
    } else if (amount >= ranges.scrubStory[0]) {
      frame = amount < ranges.storyHold[0] ? mix(rest, storyFrame, unit(amount, ranges.scrubStory)) : storyFrame;
    } else if (amount >= ranges.coverHold[0]) {
      frame = rest;
    }

    glideFrame(frame);

    const storyOn = amount >= ranges.storyHold[0] && amount < ranges.storyHold[1];
    const coverOn = amount >= ranges.coverHold[0] && amount < ranges.coverHold[1];
    let mode = 'none';

    if (storyOn) {
      mode = 'story';
    } else if (coverOn) {
      mode = 'cover';
    }

    setCopy(mode);

    if (amount >= ranges.handoff[0]) {
      setSectionFromScroll(2);
      return;
    }

    if (storyOn) {
      setSectionFromScroll(1);
      return;
    }

    setSectionFromScroll(0);
  };

  const finishIntro = () => {
    if (introDone) {
      return;
    }

    introDone = true;
    root.classList.remove('is-hero-intro');
    ScrollTrigger.refresh();

    const trigger = ScrollTrigger.getById('hero-handoff');
    const { ranges } = scrollMap();
    const anchor = (ranges.coverHold[0] + ranges.coverHold[1]) / 2;
    let progress = trigger?.progress ?? anchor;

    if (trigger && window.scrollY <= 1) {
      const y = trigger.start + (trigger.end - trigger.start) * anchor;

      window.scrollTo(0, y);
      progress = anchor;
    }

    renderScroll(progress);
  };

  const showIntro = () => {
    holdFrame(rest);
    syncTitles(PANEL.cover, false);
    showScrolls();
    animateOverlay(panels[PANEL.cover], true, true, () => {
      copyMode = 'cover';
      frameState.value = rest;
      finishIntro();
    });
  };

  const cancelIntro = () => {
    introToken += 1;
    stopFrames();
    motion?.kill();
    showScrolls();
  };

  const playIntro = () => {
    if (introDone) {
      return;
    }

    introToken += 1;
    const token = introToken;
    const state = { value: 0 };

    holdFrame(0);

    frameTween = gsap.to(state, {
      value: rest,
      duration: heroIntroFrames / INTRO_FPS,
      ease: 'none',
      onUpdate: () => {
        if (token !== introToken) {
          return;
        }

        holdFrame(state.value);
      },
      onComplete: () => {
        if (token !== introToken) {
          return;
        }

        frameTween = null;
        showIntro();
      },
    });
  };

  const scrollPage = (progress, absolute) => {
    const trigger = ScrollTrigger.getById('hero-handoff');
    const previous = root.style.scrollBehavior;
    let y = absolute;

    if (typeof progress === 'number' && trigger) {
      y = trigger.start + (trigger.end - trigger.start) * clamp01(progress);
    }

    if (typeof y !== 'number') {
      return;
    }

    root.style.scrollBehavior = 'auto';

    gsap.to(window, {
      scrollTo: { y, autoKill: false },
      duration: 1.25,
      ease: 'power2.out',
      overwrite: true,
      lazy: false,
      onComplete: () => {
        root.style.scrollBehavior = previous;
      },
      onInterrupt: () => {
        root.style.scrollBehavior = previous;
      },
    });
  };

  layoutRunway();
  root.classList.add('is-hero-intro');

  ScrollTrigger.create({
    id: 'hero-handoff',
    trigger: runway,
    start: 'top top',
    end: 'bottom bottom',
    invalidateOnRefresh: true,
    onToggle: (self) => {
      root.classList.toggle('is-section-nav', self.isActive);
    },
    onUpdate: (self) => {
      if (!introDone) {
        return;
      }

      renderScroll(self.progress);
    },
  });

  window.addEventListener('resize', () => {
    layoutRunway();
    ScrollTrigger.refresh();
  });

  const top = document.querySelector('[data-footer-top]');

  if (top) {
    top.addEventListener('click', () => {
      cancelIntro();
      if (!introDone) {
        holdFrame(rest);
        finishIntro();
      }
      const { ranges } = scrollMap();

      scrollPage((ranges.coverHold[0] + ranges.coverHold[1]) / 2);
    });
  }

  setSectionNavigator((index) => {
    cancelIntro();

    if (!introDone) {
      holdFrame(rest);
      finishIntro();
    }

    const { ranges } = scrollMap();

    if (index <= PANEL.cover) {
      scrollPage((ranges.coverHold[0] + ranges.coverHold[1]) / 2);
      return;
    }

    if (index === PANEL.story) {
      scrollPage(ranges.storyHold[0]);
      return;
    }

    if (services instanceof HTMLElement) {
      scrollPage(null, shell.getBoundingClientRect().top + window.scrollY);
      return;
    }

    scrollPage(ranges.handoff[0]);
  });

  loaderHidden.then(() => {
    if (window.scrollY > 1) {
      cancelIntro();
      holdFrame(rest);
      finishIntro();
      return;
    }

    playIntro();
  });
}
