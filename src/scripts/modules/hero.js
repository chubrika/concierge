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
  const COPY_HOLD_SECONDS = 2;
  const rest = heroIntroProgress;
  const storyFrame = heroStoryProgress;
  const handoffFrame = heroHandoffProgress;

  let motion = null;
  let introToken = 0;
  let introDone = false;
  let copyPhase = 'idle';
  let copyLock = null;
  const copyHeld = { cover: false, story: false };
  const copyDismissed = { cover: false, story: false };
  let copyReady = false;
  let copyTravel = false;
  let copyTravelToken = 0;
  let copyHoldCall = null;
  let copyLockY = 0;
  let copyProgress = 0;
  let copyPinning = false;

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

  const animateOverlay = (panel, shade, showLines, onDone, slowHide = false) => {
    const texts = linesIn(panel);

    motion?.kill();

    const canMove = texts.length > 0 || Boolean(vignette);
    let textY = '110%';
    let textDuration = 0.38;
    let textEase = 'power2.in';
    let textStagger = 0.07;
    let shadeDuration = 0.6;
    let shadeEase = 'power2.out';

    if (showLines) {
      textY = '0%';
      textDuration = 0.55;
      textEase = 'power2.out';
      textStagger = 0.12;
    } else if (slowHide) {
      textDuration = 1.5;
      textEase = 'power2.inOut';
      textStagger = 0.04;
      shadeDuration = 1.5;
      shadeEase = 'power2.inOut';
    }

    motion = gsap.timeline({
      onComplete: () => {
        onDone?.();
      },
    });

    if (texts.length) {
      motion.to(
        texts,
        {
          y: textY,
          stagger: textStagger,
          duration: textDuration,
          ease: textEase,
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
          duration: shadeDuration,
          ease: shadeEase,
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

  const copyBands = () => {
    const { ranges } = scrollMap();

    return {
      cover: ranges.coverHold,
      story: ranges.storyHold,
    };
  };

  const inBand = (amount, band) => amount >= band[0] && amount < band[1];

  const crossesBand = (from, to, band) =>
    (from < band[0] && to >= band[1]) || (from >= band[1] && to < band[0]);

  const bandAnchor = (band) => (band[0] + band[1]) / 2;

  const zoneOnPath = (from, to) => {
    const bands = copyBands();
    const names = to >= from ? ['cover', 'story'] : ['story', 'cover'];

    return (
      names.find((name) => {
        if (copyHeld[name]) {
          return false;
        }

        const band = bands[name];

        return inBand(from, band) || inBand(to, band) || crossesBand(from, to, band);
      }) || null
    );
  };

  const handoffSpan = (trigger) => trigger.end - trigger.start || 1;

  const progressAt = (y) => {
    const trigger = ScrollTrigger.getById('hero-handoff');

    if (!trigger) {
      return null;
    }

    return {
      trigger,
      amount: clamp01((y - trigger.start) / handoffSpan(trigger)),
    };
  };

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

  const setCopy = (mode, onDone) => {
    if (mode === copyMode) {
      onDone?.();
      return;
    }

    const previous = copyMode;

    copyMode = mode;

    if (mode === 'none') {
      const panel = previous === 'story' ? panels[PANEL.story] : panels[PANEL.cover];

      syncTitles(PANEL.cover, true);

      if (previous) {
        animateOverlay(panel, false, false, onDone, previous === 'cover' || previous === 'story');
      } else {
        onDone?.();
      }

      return;
    }

    const active = mode === 'story' ? PANEL.story : PANEL.cover;
    const other = mode === 'story' ? PANEL.cover : PANEL.story;

    gsap.set(linesIn(panels[other]), { y: '110%' });
    syncTitles(active, false);
    animateOverlay(panels[active], true, true, onDone);
  };

  const renderScroll = (progress) => {
    if (copyPhase === 'show') {
      glideFrame(copyLock === 'story' ? storyFrame : rest);

      if (copyLock) {
        setCopy(copyLock);
      }

      setSectionFromScroll(copyLock === 'story' ? 1 : 0);
      return;
    }

    const amount = clamp01(progress);
    const { ranges } = scrollMap();
    let frame = mix(0, rest, unit(amount, ranges.rewind));

    if (amount >= ranges.handoff[0]) {
      frame = mix(handoffFrame, 1, unit(amount, ranges.handoff));
    } else if (amount >= ranges.scrubClose[0]) {
      frame = mix(storyFrame, handoffFrame, unit(amount, ranges.scrubClose));
    } else if (amount >= ranges.scrubStory[0]) {
      frame =
        amount < ranges.storyHold[0]
          ? mix(rest, storyFrame, unit(amount, ranges.scrubStory))
          : storyFrame;
    } else if (amount >= ranges.coverHold[0]) {
      frame = rest;
    }

    glideFrame(frame);

    const storyOn =
      !copyDismissed.story && amount >= ranges.storyHold[0] && amount < ranges.storyHold[1];
    const coverOn =
      !copyDismissed.cover && amount >= ranges.coverHold[0] && amount < ranges.coverHold[1];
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

  const pinCopy = (zone) => {
    if (copyPinning) {
      return;
    }

    const spot = progressAt(window.scrollY);
    const band = copyBands()[zone];

    if (!spot || !band) {
      return;
    }

    const anchor = bandAnchor(band);
    const nextY = spot.trigger.start + handoffSpan(spot.trigger) * anchor;
    const previous = root.style.scrollBehavior;

    copyPinning = true;
    copyLockY = nextY;
    copyProgress = anchor;
    root.style.scrollBehavior = 'auto';
    window.scrollTo(0, nextY);
    root.style.scrollBehavior = previous;
    copyPinning = false;
  };

  const stopCopyLock = () => {
    copyHoldCall?.kill();
    copyHoldCall = null;

    if (copyPhase !== 'idle') {
      motion?.kill();
    }

    copyPhase = 'idle';
    copyLock = null;
  };

  const resetCopyVisits = () => {
    copyHeld.cover = false;
    copyHeld.story = false;
    copyDismissed.cover = false;
    copyDismissed.story = false;
  };

  const beginCopyLock = (zone) => {
    if (copyPhase !== 'idle' || !zone || copyHeld[zone] || copyTravel || !copyReady) {
      return;
    }

    if (!ScrollTrigger.getById('hero-handoff')) {
      return;
    }

    const panel = panels[PANEL[zone]];
    const other = zone === 'cover' ? 'story' : 'cover';

    if (copyMode !== zone) {
      gsap.set(linesIn(panel), { y: '110%' });
    }

    copyHeld[other] = false;
    copyDismissed[other] = false;
    copyLock = zone;
    copyPhase = 'show';
    copyHoldCall?.kill();
    pinCopy(zone);
    renderScroll(bandAnchor(copyBands()[zone]));

    copyHoldCall = gsap.delayedCall(COPY_HOLD_SECONDS, () => {
      copyHoldCall = null;

      if (copyPhase !== 'show') {
        return;
      }

      copyHeld[zone] = true;
      copyDismissed[zone] = true;
      copyPhase = 'idle';
      copyLock = null;
      setCopy('none');
    });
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
      const previous = root.style.scrollBehavior;

      root.style.scrollBehavior = 'auto';
      window.scrollTo(0, y);
      root.style.scrollBehavior = previous;
      progress = anchor;
    }

    copyProgress = progress;
    renderScroll(progress);
    copyReady = true;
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

  const endCopyTravel = (token) => {
    if (token !== copyTravelToken) {
      return;
    }

    copyTravel = false;
    resetCopyVisits();

    const spot = progressAt(window.scrollY);

    copyProgress = spot?.amount ?? copyProgress;

    if (spot) {
      renderScroll(spot.amount);
    }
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

    stopCopyLock();
    copyTravelToken += 1;
    const token = copyTravelToken;

    copyTravel = true;
    resetCopyVisits();
    root.style.scrollBehavior = 'auto';

    gsap.to(window, {
      scrollTo: { y, autoKill: false },
      duration: 1.25,
      ease: 'power2.out',
      overwrite: true,
      lazy: false,
      onComplete: () => {
        root.style.scrollBehavior = previous;
        endCopyTravel(token);
      },
      onInterrupt: () => {
        root.style.scrollBehavior = previous;
        endCopyTravel(token);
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

  const wheelPixels = (event) => {
    let delta = event.deltaY;

    if (event.deltaMode === 1) {
      delta *= 16;
    } else if (event.deltaMode === 2) {
      delta *= window.innerHeight || 1;
    }

    return delta;
  };

  const keyScrollDelta = (event) => {
    const page = window.innerHeight || 1;

    switch (event.key) {
      case 'ArrowDown':
        return 48;
      case 'ArrowUp':
        return -48;
      case 'PageDown':
        return page;
      case 'PageUp':
        return -page;
      case ' ':
        return event.shiftKey ? -page : page;
      case 'Home':
        return -page * 50;
      case 'End':
        return page * 50;
      default:
        return 0;
    }
  };

  const blockCopyScroll = (event, delta) => {
    if (!copyReady || copyTravel || delta === 0) {
      return;
    }

    if (copyPhase !== 'idle') {
      if (event.cancelable) {
        event.preventDefault();
      }

      if (copyLock) {
        pinCopy(copyLock);
      }

      return;
    }

    const spot = progressAt(window.scrollY);

    if (!spot) {
      return;
    }

    const next = clamp01(spot.amount + delta / handoffSpan(spot.trigger));
    const zone = zoneOnPath(spot.amount, next);

    if (!zone) {
      return;
    }

    if (event.cancelable) {
      event.preventDefault();
    }

    beginCopyLock(zone);
  };

  const onCopyScroll = () => {
    if (!copyReady || copyTravel || copyPinning) {
      return;
    }

    const spot = progressAt(window.scrollY);

    if (!spot) {
      return;
    }

    if (copyPhase !== 'idle') {
      if (copyLock && Math.abs(window.scrollY - copyLockY) > 1) {
        pinCopy(copyLock);
      }

      return;
    }

    const { amount } = spot;
    const zone = zoneOnPath(copyProgress, amount);

    if (zone) {
      beginCopyLock(zone);
      return;
    }

    const bands = copyBands();

    ['cover', 'story'].forEach((name) => {
      if (!inBand(amount, bands[name])) {
        copyHeld[name] = false;
        copyDismissed[name] = false;
      }
    });

    copyProgress = amount;
  };

  window.addEventListener(
    'wheel',
    (event) => {
      if (event.ctrlKey || event.metaKey) {
        return;
      }

      blockCopyScroll(event, wheelPixels(event));
    },
    { passive: false },
  );

  let touchY = null;

  window.addEventListener(
    'touchstart',
    (event) => {
      touchY = event.touches[0]?.clientY ?? null;
    },
    { passive: true },
  );

  window.addEventListener(
    'touchmove',
    (event) => {
      if (touchY === null) {
        return;
      }

      const y = event.touches[0]?.clientY ?? touchY;
      const delta = touchY - y;

      touchY = y;
      blockCopyScroll(event, delta);
    },
    { passive: false },
  );

  window.addEventListener(
    'touchend',
    () => {
      touchY = null;
    },
    { passive: true },
  );

  window.addEventListener(
    'touchcancel',
    () => {
      touchY = null;
    },
    { passive: true },
  );

  window.addEventListener('keydown', (event) => {
    if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) {
      return;
    }

    const { target } = event;

    if (
      target instanceof Element &&
      target.closest('a, button, input, textarea, select, [contenteditable="true"]')
    ) {
      return;
    }

    const delta = keyScrollDelta(event);

    if (!delta) {
      return;
    }

    blockCopyScroll(event, delta);
  });

  window.addEventListener('scroll', onCopyScroll, { capture: true, passive: true });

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
