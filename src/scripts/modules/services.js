import { gsap, ScrollTrigger } from './gsap.js';

const TOUCH = 36;
const SAMPLES = 140;
const FADE_MS = 680;

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const finePointer = () => window.matchMedia('(hover: hover) and (pointer: fine)').matches;

const toScreen = (svg, x, y) => {
  const ctm = svg.getScreenCTM();

  if (!ctm) {
    return null;
  }

  const point = svg.createSVGPoint();

  point.x = x;
  point.y = y;

  return point.matrixTransform(ctm);
};

const distanceToBox = (x, y, box) => {
  const dx = Math.max(box.left - x, 0, x - box.right);
  const dy = Math.max(box.top - y, 0, y - box.bottom);

  return Math.hypot(dx, dy);
};

const firstContact = (svg, path, media) => {
  const length = path.getTotalLength();
  let closest = null;

  for (let step = 0; step <= SAMPLES; step += 1) {
    const distance = (length * step) / SAMPLES;
    const at = path.getPointAtLength(distance);
    const screen = toScreen(svg, at.x, at.y);

    if (!screen) {
      return null;
    }

    const gap = distanceToBox(screen.x, screen.y, media.getBoundingClientRect());

    if (gap <= TOUCH) {
      return distance;
    }

    if (!closest || gap < closest.gap) {
      closest = { gap, distance };
    }
  }

  if (closest && closest.gap <= TOUCH * 2) {
    return closest.distance;
  }

  return null;
};

const playMedia = (media) => {
  const video = media.querySelector('video');

  if (!(video instanceof HTMLVideoElement)) {
    return;
  }

  media.classList.add('is-playing');
  video.play().catch(() => {});
};

const stopMedia = (media) => {
  const video = media.querySelector('video');

  if (!(video instanceof HTMLVideoElement)) {
    return;
  }

  media.classList.remove('is-playing');

  window.setTimeout(() => {
    if (media.classList.contains('is-playing')) {
      return;
    }

    video.pause();

    try {
      video.currentTime = 0;
    } catch {
      /* Media is not seekable yet. */
    }
  }, FADE_MS);
};

const bindTap = (medias) => {
  if (finePointer()) {
    return;
  }

  let active = null;

  medias.forEach((media) => {
    media.addEventListener('click', () => {
      if (active && active !== media) {
        stopMedia(active);
      }

      if (active === media) {
        stopMedia(media);
        active = null;
        return;
      }

      active = media;
      playMedia(media);
    });
  });
};

const pair = (x, y) => `${x.toFixed(1)},${y.toFixed(1)}`;

const line = (points) =>
  points.map((point, index) => `${index === 0 ? 'M' : 'L'}${pair(point.x, point.y)}`).join(' ');

const createLine = (text) => {
  const mask = document.createElement('span');
  const inner = document.createElement('span');

  mask.className = 'services__line';
  inner.className = 'services__line-text';
  inner.textContent = text;
  mask.append(inner);

  return mask;
};

const lineSource = (element) => {
  if (!element.dataset.lineSource) {
    element.dataset.lineSource = element.textContent.replace(/\s+/g, ' ').trim();
  }

  return element.dataset.lineSource;
};

const splitBlock = (element) => {
  const source = lineSource(element);

  if (!source) {
    element.replaceChildren();
    return;
  }

  if (element.classList.contains('services__more')) {
    element.replaceChildren(createLine(source));
    return;
  }

  const probe = document.createElement('span');

  probe.style.display = 'block';

  const words = source.split(' ');
  const pieces = words.map((word, index) => {
    const piece = document.createElement('span');

    piece.style.display = 'inline-block';
    piece.textContent = word;
    probe.append(piece);

    if (index < words.length - 1) {
      probe.append(document.createTextNode(' '));
    }

    return piece;
  });

  element.replaceChildren(probe);

  const tops = pieces.map((piece) => piece.offsetTop);
  const lines = [];
  let bucket = [];
  let lineTop = tops[0] ?? 0;

  words.forEach((word, index) => {
    const top = tops[index];

    if (bucket.length && top - lineTop > 2) {
      lines.push(bucket.join(' '));
      bucket = [];
      lineTop = top;
    }

    bucket.push(word);
  });

  if (bucket.length) {
    lines.push(bucket.join(' '));
  }

  element.replaceChildren(...lines.map((text) => createLine(text)));
};

const bindTextLines = (section) => {
  if (reducedMotion()) {
    return;
  }

  const blocks = [...section.querySelectorAll('[data-lines]')];
  const groups = [...section.querySelectorAll('.services__intro, .services__copy')];

  if (!blocks.length || !groups.length) {
    return;
  }

  const played = new WeakSet();
  let triggers = [];

  const arm = () => {
    triggers.forEach((trigger) => {
      trigger.kill();
    });
    triggers = [];

    groups.forEach((group) => {
      const lines = [...group.querySelectorAll('.services__line-text')];

      if (!lines.length) {
        return;
      }

      if (played.has(group)) {
        gsap.set(lines, { y: '0%' });
        return;
      }

      gsap.set(lines, { y: '110%' });

      triggers.push(
        ScrollTrigger.create({
          trigger: group,
          start: 'top 78%',
          once: true,
          onEnter: () => {
            if (played.has(group)) {
              return;
            }

            played.add(group);
            gsap.fromTo(
              lines,
              { y: '110%' },
              { y: '0%', stagger: 0.12, duration: 0.55, ease: 'power2.out' },
            );
          },
        }),
      );
    });
  };

  const rebuild = () => {
    blocks.forEach((block) => {
      splitBlock(block);
    });
    arm();
  };

  const ready = document.fonts?.ready ?? Promise.resolve();

  ready.then(() => {
    rebuild();
  });

  let frame = 0;

  window.addEventListener('resize', () => {
    window.cancelAnimationFrame(frame);
    frame = window.requestAnimationFrame(() => {
      rebuild();
      ScrollTrigger.refresh();
    });
  });
};

const bindScrollLines = (section) => {
  const svg = section.querySelector('.services__lines');
  const paths = [...(svg?.querySelectorAll('path') ?? [])];
  const medias = [...section.querySelectorAll('[data-service-media]')];

  if (!(svg instanceof SVGSVGElement) || !svg.querySelector('g') || medias.length < 2) {
    return;
  }

  bindTap(medias);

  const layoutLines = () => {
    if (getComputedStyle(svg).display === 'none') {
      return false;
    }

    const bounds = section.getBoundingClientRect();
    const { width, height } = bounds;

    if (width < 1 || height < 1) {
      return false;
    }

    const boxOf = (media) => {
      const rect = media.getBoundingClientRect();

      return {
        l: rect.left - bounds.left,
        t: rect.top - bounds.top,
        r: rect.right - bounds.left,
        w: rect.width,
        h: rect.height,
      };
    };

    const boxes = medias.map(boxOf);
    const first = boxes[0];
    const headY = first.t * 0.4558;
    const rightX = width * 0.9099;
    const segments = [
      [
        { x: width * 0.2224, y: -2 },
        { x: rightX, y: headY },
        { x: rightX - width * 0.0078, y: headY + first.t * 0.3066 },
        {
          x: Math.min(first.r + first.w * 0.1884, width - 16),
          y: first.t + first.h * 0.1034,
        },
        { x: first.l + first.w * 0.7793, y: first.t + first.h * 0.3353 },
      ],
    ];

    boxes.slice(1).forEach((to, index) => {
      const from = boxes[index];
      const towardLeft = to.l < from.l;

      if (index === 0) {
        segments.push([
          { x: from.l + from.w * 0.265, y: from.t + from.h * 0.0236 },
          {
            x: Math.max(to.l - to.w * 0.0766, 12),
            y: to.t + to.h * 0.1965,
          },
          { x: to.l + to.w * 0.0166, y: to.t + to.h * 0.127 },
        ]);
        return;
      }

      if (index === 2) {
        segments.push([
          { x: from.r - from.w * 0.18, y: from.t + from.h },
          { x: to.l + to.w * 0.1, y: to.t + to.h * 0.08 },
        ]);
        return;
      }

      const gap = Math.max(to.t - (from.t + from.h), 48);
      const intoThird = index === 1;
      const drop = gap * (intoThird ? 1.02 : 0.78);
      const exitX = towardLeft ? from.l + from.w * 0.42 : from.r - from.w * 0.42;
      const exitY = from.t + from.h;
      const joinX = towardLeft ? to.r - to.w * 0.08 : to.l + to.w * 0.08;
      const joinY = intoThird ? to.t + to.h * 0.16 : exitY + drop + gap * 0.28;

      segments.push([
        { x: exitX, y: exitY },
        { x: exitX, y: exitY + drop },
        { x: joinX, y: joinY },
      ]);
    });

    const group = svg.querySelector('g');

    if (!group) {
      return false;
    }

    while (paths.length < segments.length) {
      const path = document.createElementNS(svg.namespaceURI, 'path');

      path.setAttribute('vector-effect', 'non-scaling-stroke');
      path.setAttribute('pathLength', '1');
      group.append(path);
      paths.push(path);
    }

    segments.forEach((points, index) => {
      paths[index].setAttribute('d', line(points));
    });

    const fade = svg.querySelector('#services-line-fade');

    if (fade) {
      const from = segments[0][0];
      const along = segments[0][1];
      const lengthen = 1.75;

      fade.setAttribute('x1', from.x.toFixed(1));
      fade.setAttribute('y1', from.y.toFixed(1));
      fade.setAttribute('x2', (from.x + (along.x - from.x) * lengthen).toFixed(1));
      fade.setAttribute('y2', (from.y + (along.y - from.y) * lengthen).toFixed(1));
    }

    svg.setAttribute('viewBox', `0 0 ${width.toFixed(1)} ${height.toFixed(1)}`);

    return true;
  };

  if (reducedMotion()) {
    layoutLines();

    if (typeof ResizeObserver !== 'undefined') {
      const observer = new ResizeObserver(() => {
        layoutLines();
      });

      observer.observe(section);
    }

    return;
  }

  const playing = new Set();
  let contacts = [];

  const centerY = (media) => {
    const rect = media.getBoundingClientRect();

    return rect.top + rect.height / 2;
  };

  const applyDraw = () => {
    const vh = window.innerHeight;
    const joinAt = vh * 0.62;
    const emergeAt = vh * 0.78;
    const centers = medias.map(centerY);
    const originY = section.getBoundingClientRect().top;

    paths.forEach((path, index) => {
      const end = centers[index] ?? joinAt;
      let local;

      if (index === 0) {
        const span = emergeAt - joinAt + (end - originY);

        local = span ? (emergeAt - originY) / span : 1;
      } else {
        const start = centers[index - 1];
        const span = start - end || 1;

        local = (start - joinAt) / span;
      }

      path.style.strokeDashoffset = `${1 - Math.min(Math.max(local, 0), 1)}`;
    });
  };

  const measure = () => {
    if (!layoutLines()) {
      contacts = [];
      return;
    }

    contacts = medias.map((media, index) => {
      const path = paths[index];
      const length = path?.getTotalLength() || 1;
      const hit = path ? firstContact(svg, path, media) : null;

      return { media, at: hit == null ? 0.92 : hit / length };
    });
  };

  const render = () => {
    applyDraw();

    contacts.forEach(({ media, at }, index) => {
      const path = paths[index];
      const local = path ? 1 - parseFloat(path.style.strokeDashoffset || '1') : 0;
      const on = local >= at;

      if (on === playing.has(media)) {
        return;
      }

      if (on) {
        playing.add(media);
        playMedia(media);
        return;
      }

      playing.delete(media);
      stopMedia(media);
    });
  };

  measure();

  ScrollTrigger.create({
    trigger: section,
    start: 'top bottom',
    end: 'bottom top',
    invalidateOnRefresh: true,
    onUpdate: render,
    onRefresh: () => {
      measure();
      render();
    },
  });
  render();

  if (typeof ResizeObserver !== 'undefined') {
    const observer = new ResizeObserver(() => {
      measure();
      render();
    });

    observer.observe(section);
  }

  ScrollTrigger.refresh();
};

export function initServices() {
  const section = document.querySelector('[data-services]');

  if (!(section instanceof HTMLElement)) {
    return;
  }

  bindTextLines(section);
  bindScrollLines(section);
}
