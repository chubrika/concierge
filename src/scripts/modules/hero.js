import { gsap, ScrollTrigger } from './gsap.js';
import {
  heroFrameCount,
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
  const SCROLL_FPS = 120;
  const TRAVEL_FPS = 120;
  const COPY_HOLD_SECONDS = 1;
  const rest = heroIntroProgress;
  const storyFrame = heroStoryProgress;
  const handoffFrame = heroHandoffProgress;

  let motion = null;
  let introToken = 0;
  let introDone = false;
  let awaitUserScroll = false;
  let copyPhase = 'idle';
  let copyLock = null;
  const copyHeld = { cover: false, story: false };
  const copyDismissed = { cover: false, story: false };
  let copyReady = false;
  let copyTravel = false;
  let copyTravelToken = 0;
  let travelIndex = -1;
  let travelCarry = 0;
  let travelBehavior = '';
  let travelZone = null;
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

  const animateOverlay = (panel, shade, showLines, onDone) => {
    const texts = linesIn(panel);

    motion?.kill();

    if (!texts.length && !vignette) {
      onDone?.();
      return;
    }

    let textDuration = 0.4;
    let textEase = 'power2.in';
    let textStagger = 0;
    const shadeDuration = showLines ? 0.65 : 0.4;
    const shadeEase = showLines ? 'power2.out' : 'power2.in';

    if (showLines) {
      textDuration = 0.55;
      textEase = 'power2.out';
      textStagger = 0.12;
    }

    motion = gsap.timeline({
      onComplete: () => {
        onDone?.();
      },
    });

    if (showLines && vignette) {
      motion.to(vignette, {
        opacity: shade ? 1 : 0,
        scale: shade ? 1 : 1.06,
        duration: shadeDuration,
        ease: shadeEase,
      });
    }

    if (texts.length) {
      motion.to(
        texts,
        {
          y: showLines ? '0%' : '110%',
          stagger: textStagger,
          duration: textDuration,
          ease: textEase,
        },
        showLines && vignette ? '>' : 0,
      );
    }

    if (!showLines && vignette) {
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
  };

  let frameTween = null;

  const stopFrames = () => {
    frameTween?.kill();
    frameTween = null;
  };

  const clamp01 = (value) => Math.min(1, Math.max(0, value));

  const frameState = { value: rest };
  const frameWait = stage.querySelector('[data-hero-wait]');
  let shownIndex = -1;
  let scrollVelocity = 0;
  let frameCarry = 0;
  let lastTick = 0;
  let frameBlocked = false;
  let frameLocking = false;
  let frameLockY = 0;
  let frameWaitShow = 0;
  let frameWaitHide = 0;

  const paintFrameWait = (visible) => {
    if (!(frameWait instanceof HTMLElement)) {
      return;
    }

    frameWait.hidden = !visible;
  };

  const setFrameWait = (blocked) => {
    if (frameBlocked === blocked) {
      if (blocked) {
        window.clearTimeout(frameWaitHide);
      }

      return;
    }

    frameBlocked = blocked;

    if (blocked) {
      frameLockY = window.scrollY;
      window.clearTimeout(frameWaitHide);
      frameWaitHide = 0;

      if (!frameWaitShow) {
        frameWaitShow = window.setTimeout(() => {
          frameWaitShow = 0;

          if (frameBlocked) {
            paintFrameWait(true);
          }
        }, 100);
      }

      return;
    }

    window.clearTimeout(frameWaitShow);
    frameWaitShow = 0;

    if (frameWait instanceof HTMLElement && !frameWait.hidden) {
      frameWaitHide = window.setTimeout(() => {
        frameWaitHide = 0;

        if (!frameBlocked) {
          paintFrameWait(false);
        }
      }, 140);

      return;
    }

    paintFrameWait(false);
  };

  const pinFrameWait = () => {
    if (frameLocking || !frameBlocked || Math.abs(window.scrollY - frameLockY) <= 1) {
      return;
    }

    const previous = root.style.scrollBehavior;

    frameLocking = true;
    root.style.scrollBehavior = 'auto';
    window.scrollTo(0, frameLockY);
    root.style.scrollBehavior = previous;
    frameLocking = false;
  };

  const holdFrame = (value, seek = false) => {
    const next = clamp01(value);
    const applied = setHeroFrameProgress(next, seek);

    if (!applied && !seek) {
      return false;
    }

    frameState.value = next;
    shownIndex = Math.round(next * (heroFrameCount - 1));
    return applied;
  };

  const stepToward = (value) => {
    const last = heroFrameCount - 1;
    const target = Math.round(clamp01(value) * last);

    if (shownIndex < 0) {
      holdFrame(0, true);
      return;
    }

    if (target === shownIndex) {
      return;
    }

    holdFrame((shownIndex + (target > shownIndex ? 1 : -1)) / last);
  };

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

  const inBand = (amount, band) => {
    const slop = 2 / (scrollMap().total || 1);

    return amount >= band[0] - slop && amount < band[1];
  };

  const zoneAt = (amount) => {
    const bands = copyBands();

    if (inBand(amount, bands.story)) {
      return 'story';
    }

    if (inBand(amount, bands.cover)) {
      return 'cover';
    }

    return null;
  };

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

  let copyMode = null;

  const bareFrame = () => {
    motion?.kill();
    motion = null;

    panels.forEach((panel) => {
      const lines = linesIn(panel);

      if (lines.length) {
        gsap.set(lines, { y: '110%' });
      }
    });

    if (vignette) {
      gsap.set(vignette, { opacity: 0, scale: 1.06 });
    }

    copyMode = null;
    syncTitles(PANEL.cover, true);
  };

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
        animateOverlay(panel, false, false, onDone);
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

  const frameAt = (amount) => {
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

    return frame;
  };

  const sectionIndex = (amount) => {
    const { ranges } = scrollMap();
    const storyVisible = copyMode === 'story' || (copyPhase === 'show' && copyLock === 'story');
    const coverVisible = copyMode === 'cover' || (copyPhase === 'show' && copyLock === 'cover');

    if (
      storyVisible ||
      amount >= ranges.storyHold[1] ||
      (copyDismissed.story && amount >= ranges.storyHold[0])
    ) {
      return 2;
    }

    if (amount >= ranges.storyHold[0]) {
      return 1;
    }

    if (
      coverVisible ||
      amount >= ranges.coverHold[1] ||
      (copyDismissed.cover && amount >= ranges.coverHold[0])
    ) {
      return 1;
    }

    return 0;
  };

  const renderScroll = (progress) => {
    if (copyPhase === 'hold' || copyPhase === 'show') {
      holdFrame(copyLock === 'story' ? storyFrame : rest, true);
      setSectionFromScroll(sectionIndex(copyProgress));
      return;
    }

    const amount = clamp01(progress);
    const { ranges } = scrollMap();

    if (copyTravel) {
      return;
    }

    const storyOn = !copyDismissed.story && inBand(amount, ranges.storyHold);
    const coverOn = !copyDismissed.cover && inBand(amount, ranges.coverHold);
    let mode = 'none';

    if (storyOn) {
      mode = 'story';
    } else if (coverOn) {
      mode = 'cover';
    }

    setCopy(mode);
    setSectionFromScroll(sectionIndex(amount));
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
      bareFrame();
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
      return false;
    }

    if (!ScrollTrigger.getById('hero-handoff')) {
      return false;
    }

    const other = zone === 'cover' ? 'story' : 'cover';
    const frame = zone === 'story' ? storyFrame : rest;

    copyHeld[other] = false;
    copyDismissed[other] = false;
    bareFrame();
    copyLock = zone;
    copyPhase = 'hold';
    copyHoldCall?.kill();
    pinCopy(zone);
    scrollVelocity = 0;
    frameCarry = 0;
    holdFrame(frame, true);
    setSectionFromScroll(sectionIndex(copyProgress));

    copyHoldCall = gsap.delayedCall(COPY_HOLD_SECONDS, () => {
      copyHoldCall = null;

      if (copyPhase !== 'hold' || copyLock !== zone) {
        return;
      }

      copyPhase = 'show';
      setCopy(zone, () => {
        if (copyPhase !== 'show' || copyLock !== zone) {
          return;
        }

        copyHeld[zone] = true;
        copyPhase = 'idle';
        copyLock = null;
      });
      setSectionFromScroll(sectionIndex(copyProgress));
    });

    return true;
  };

  const finishIntro = () => {
    if (introDone) {
      return;
    }

    const parked = window.scrollY <= 1;

    root.classList.remove('is-hero-intro');
    ScrollTrigger.refresh();

    const trigger = ScrollTrigger.getById('hero-handoff');
    const { ranges } = scrollMap();
    const anchor = (ranges.coverHold[0] + ranges.coverHold[1]) / 2;
    let progress = trigger?.progress ?? anchor;

    if (trigger && parked) {
      const y = trigger.start + (trigger.end - trigger.start) * anchor;
      const previous = root.style.scrollBehavior;

      root.style.scrollBehavior = 'auto';
      window.scrollTo(0, y);
      root.style.scrollBehavior = previous;
      progress = anchor;
    }

    const spot = progressAt(window.scrollY);

    if (spot && (!parked || zoneAt(spot.amount) === 'cover')) {
      progress = spot.amount;
    }

    copyProgress = progress;
    introDone = true;
    renderScroll(progress);
    copyReady = true;

    if (parked) {
      awaitUserScroll = true;
    }

    if (window.scrollY > 1) {
      const landed = progressAt(window.scrollY);

      if (landed) {
        progress = landed.amount;
        holdFrame(frameAt(progress), true);
        copyProgress = progress;
      }

      const zone = zoneAt(progress);

      if (zone) {
        copyHeld[zone] = true;
      }
    }
  };

  const showIntro = () => {
    const token = introToken;

    stepToward(rest);
    copyHoldCall?.kill();
    copyHoldCall = gsap.delayedCall(COPY_HOLD_SECONDS, () => {
      copyHoldCall = null;

      if (token !== introToken || introDone) {
        return;
      }

      syncTitles(PANEL.cover, false);
      showScrolls();
      setSectionFromScroll(1);
      animateOverlay(panels[PANEL.cover], true, true, () => {
        if (token !== introToken || introDone) {
          return;
        }

        copyMode = 'cover';
        copyHeld.cover = true;
        frameState.value = rest;
        finishIntro();
      });
    });
  };

  const cancelIntro = () => {
    introToken += 1;
    stopFrames();
    copyHoldCall?.kill();
    copyHoldCall = null;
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

    holdFrame(0, true);

    frameTween = gsap.to(state, {
      value: rest,
      duration: heroIntroFrames / INTRO_FPS,
      ease: 'none',
      onUpdate: () => {
        if (token !== introToken) {
          return;
        }

        stepToward(state.value);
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

    const zone = (spot ? zoneAt(spot.amount) : null) || travelZone;

    travelZone = null;

    if (zone && beginCopyLock(zone)) {
      return;
    }

    if (spot) {
      holdFrame(frameAt(spot.amount), true);
      renderScroll(spot.amount);
    }
  };

  const finishTravel = (token) => {
    if (token !== copyTravelToken) {
      return;
    }

    root.style.scrollBehavior = travelBehavior;
    travelIndex = -1;
    travelCarry = 0;
    endCopyTravel(token);
  };

  const travelTargetIndex = (progress, absolute) => {
    const last = heroFrameCount - 1;

    if (typeof absolute === 'number' && absolute <= 0 && typeof progress !== 'number') {
      return 0;
    }

    if (typeof progress === 'number') {
      return Math.round(frameAt(progress) * last);
    }

    const spot = typeof absolute === 'number' ? progressAt(absolute) : progressAt(window.scrollY);

    return Math.round(frameAt(spot ? spot.amount : 0) * last);
  };

  const scrollPage = (progress, absolute) => {
    awaitUserScroll = false;
    stopCopyLock();
    bareFrame();
    gsap.killTweensOf(window);
    copyTravelToken += 1;
    copyTravel = true;
    travelIndex = travelTargetIndex(progress, absolute);
    travelCarry = 1;
    travelBehavior = root.style.scrollBehavior;
    travelZone = typeof progress === 'number' ? zoneAt(progress) : null;
    resetCopyVisits();
    root.style.scrollBehavior = 'auto';

    if (shownIndex < 0) {
      holdFrame(0, true);
    }
  };

  layoutRunway();

  if (window.scrollY <= 1) {
    root.classList.add('is-hero-intro');
  }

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
      if (!introDone || awaitUserScroll) {
        return;
      }

      renderScroll(self.progress);
    },
  });

  if (window.scrollY > 1) {
    const spot = progressAt(window.scrollY);

    holdFrame(spot ? frameAt(spot.amount) : 0, true);
  } else {
    holdFrame(0, true);
  }

  window.addEventListener('resize', () => {
    layoutRunway();
    ScrollTrigger.refresh();
  });

  const top = document.querySelector('[data-footer-top]');

  if (top) {
    top.addEventListener('click', () => {
      cancelIntro();
      if (!introDone) {
        holdFrame(rest, true);
        finishIntro();
      }
      const { ranges } = scrollMap();

      scrollPage((ranges.coverHold[0] + ranges.coverHold[1]) / 2);
    });
  }

  setSectionNavigator((index) => {
    cancelIntro();

    if (!introDone) {
      introDone = true;
      copyReady = true;
      awaitUserScroll = false;
      root.classList.remove('is-hero-intro');
      ScrollTrigger.refresh();
    }

    const { ranges } = scrollMap();
    const middle = (band) => (band[0] + band[1]) / 2;

    if (index <= 0) {
      scrollPage(null, 0);
      return;
    }

    if (index === 1) {
      scrollPage(middle(ranges.coverHold));
      return;
    }

    scrollPage(middle(ranges.storyHold));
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

  const amountForIndex = (index) => {
    const { ranges } = scrollMap();
    const last = heroFrameCount - 1;
    const intro = Math.round(rest * last);
    const story = Math.round(storyFrame * last);
    const handoff = Math.round(handoffFrame * last);
    const place = (range, along) => range[0] + (range[1] - range[0]) * clamp01(along);

    if (index <= intro) {
      return place(ranges.rewind, intro ? index / intro : 0);
    }

    if (index <= story) {
      return place(ranges.scrubStory, (index - intro) / (story - intro || 1));
    }

    if (index <= handoff) {
      return place(ranges.scrubClose, (index - story) / (handoff - story || 1));
    }

    return place(ranges.handoff, (index - handoff) / (last - handoff || 1));
  };

  const holdStep = (amount) => {
    const { ranges } = scrollMap();
    const band = [ranges.coverHold, ranges.storyHold].find((item) => inBand(amount, item));

    if (!band) {
      return 0;
    }

    return (band[1] - band[0]) / 8;
  };

  const scrollToAmount = (spot, amount) => {
    const y = spot.trigger.start + handoffSpan(spot.trigger) * amount;
    const previous = root.style.scrollBehavior;

    root.style.scrollBehavior = 'auto';
    window.scrollTo(0, y);
    root.style.scrollBehavior = previous;
  };

  const stepHero = (direction) => {
    const spot = progressAt(window.scrollY);

    if (!spot) {
      return false;
    }

    if (shownIndex < 0) {
      return false;
    }

    const { amount } = spot;
    const delta = holdStep(amount);

    if (delta) {
      const nextAmount = clamp01(amount + direction * delta);

      if (Math.abs(nextAmount - amount) < 0.000001) {
        return false;
      }

      scrollToAmount(spot, nextAmount);
      setFrameWait(false);
      return true;
    }

    const last = heroFrameCount - 1;
    const nextIndex = Math.min(last, Math.max(0, shownIndex + direction));

    if (nextIndex === shownIndex) {
      return false;
    }

    const progress = nextIndex / last;

    if (!setHeroFrameProgress(progress)) {
      if (introDone) {
        setFrameWait(true);
      }

      return false;
    }

    setFrameWait(false);
    shownIndex = nextIndex;
    frameState.value = progress;
    scrollToAmount(spot, amountForIndex(nextIndex));
    return true;
  };

  const noteScrollInput = (delta) => {
    const sample = Math.max(-220, Math.min(220, delta));

    const maxSpeed = Math.min(SCROLL_FPS, 60);

    scrollVelocity += sample * 0.9;
    scrollVelocity = Math.max(-maxSpeed, Math.min(maxSpeed, scrollVelocity));
  };

  const drag = 4.2;

  gsap.ticker.add(() => {
    const now = performance.now();
    const dt = Math.min(0.05, lastTick ? (now - lastTick) / 1000 : 0);

    lastTick = now;

    if (copyTravel) {
      scrollVelocity = 0;
      frameCarry = 0;

      if (!dt || travelIndex < 0) {
        return;
      }

      if (shownIndex === travelIndex) {
        setFrameWait(false);
        finishTravel(copyTravelToken);
        return;
      }

      travelCarry = Math.min(1, travelCarry + TRAVEL_FPS * dt);

      if (travelCarry < 1) {
        return;
      }

      const direction = travelIndex > shownIndex ? 1 : -1;

      if (!stepHero(direction)) {
        return;
      }

      travelCarry -= 1;

      const spot = progressAt(window.scrollY);

      if (spot) {
        setSectionFromScroll(sectionIndex(spot.amount));
      }

      if (shownIndex === travelIndex) {
        setFrameWait(false);
        finishTravel(copyTravelToken);
      }

      return;
    }

    if (!dt || !copyReady || copyPhase !== 'idle') {
      scrollVelocity = 0;
      frameCarry = 0;
      setFrameWait(false);
      return;
    }

    pinFrameWait();

    scrollVelocity *= Math.exp(-drag * dt);

    if (Math.abs(scrollVelocity) < 0.8 && Math.abs(frameCarry) < 1) {
      scrollVelocity = 0;
      frameCarry = 0;
      return;
    }

    frameCarry = Math.max(-1, Math.min(1, frameCarry + scrollVelocity * dt));

    if (Math.abs(frameCarry) < 1) {
      return;
    }

    const direction = frameCarry > 0 ? 1 : -1;

    if (!stepHero(direction)) {
      return;
    }

    frameCarry -= direction;
  });

  const releaseShownCopy = () => {
    const shown = copyMode === 'cover' || copyMode === 'story' ? copyMode : null;

    if (!shown || copyPhase !== 'idle' || !copyHeld[shown] || copyDismissed[shown]) {
      return;
    }

    copyDismissed[shown] = true;
    setCopy('none');
  };

  const driveHeroScroll = (event, delta) => {
    if (!copyReady || copyTravel || delta === 0) {
      return;
    }

    awaitUserScroll = false;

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

    if ((spot.amount <= 0.001 && delta < 0) || (spot.amount >= 0.999 && delta > 0)) {
      return;
    }

    if (event.cancelable) {
      event.preventDefault();
    }

    releaseShownCopy();
    noteScrollInput(delta);
  };

  const onCopyScroll = () => {
    if (frameBlocked) {
      pinFrameWait();
      return;
    }

    if (!copyReady || copyTravel || copyPinning) {
      return;
    }

    const spot = progressAt(window.scrollY);

    if (!spot) {
      return;
    }

    if (awaitUserScroll) {
      copyProgress = spot.amount;
      return;
    }

    if (copyPhase !== 'idle') {
      if (copyLock && Math.abs(window.scrollY - copyLockY) > 1) {
        pinCopy(copyLock);
      }

      return;
    }

    const { amount } = spot;

    if (Math.abs(amount - copyProgress) > 0.001) {
      releaseShownCopy();
    }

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

      driveHeroScroll(event, wheelPixels(event));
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
      driveHeroScroll(event, delta);
    },
    { passive: false },
  );

  const stopScrollInput = () => {
    touchY = null;
  };

  window.addEventListener('touchend', stopScrollInput, { passive: true });

  window.addEventListener('touchcancel', stopScrollInput, { passive: true });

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

    driveHeroScroll(event, delta);
  });

  window.addEventListener('scroll', onCopyScroll, { capture: true, passive: true });

  const bootFromScroll = () => {
    if (introDone || window.scrollY <= 1) {
      return;
    }

    cancelIntro();
    root.classList.remove('is-hero-intro');
    finishIntro();
  };

  window.addEventListener('scroll', bootFromScroll, { passive: true });

  loaderHidden.then(() => {
    if (window.scrollY > 1) {
      bootFromScroll();
      return;
    }

    playIntro();
  });
}
