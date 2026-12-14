const FRAME_COUNT = 432;
const FRAME_START = 92087;
const INTRO_FRAME = 92154;
const STORY_FRAME = 92285;
const HANDOFF_FRAME = 92490;

const frameIndex = (frame) => Math.min(FRAME_COUNT - 1, Math.max(0, frame - FRAME_START));
const READY_COUNT = 100;
const MAX_DPR = 2;
const AHEAD = 40;
const BEHIND = 40;
const IDLE_MS = 180;

const blobs = new Array(FRAME_COUNT);
const frames = new Array(FRAME_COUNT);
const queue = [];
const queued = new Set();
const inflight = new Set();

let base = '';
let canvas = null;
let context = null;
let cover = null;
let playhead = 0;
let painted = -1;
let direction = 1;
let decoding = 0;
let scrubbing = false;
let started = false;
let bound = false;
let idleTimer = 0;
let loadStartedAt = 0;

let finishReady = () => {};

const elapsed = () => Math.round(performance.now() - loadStartedAt);

const ready = new Promise((resolve) => {
  finishReady = () => {
    finishReady = () => {};
    resolve();
  };
});

const framesBase = () => {
  const src = document.querySelector('script[src*="main.js"]')?.getAttribute('src') ?? '';

  if (src.includes('/src/scripts/')) {
    return '/hero-images/';
  }

  if (src.includes('dist/js/')) {
    return 'public/hero-images/';
  }

  return 'hero-images/';
};

const frameUrl = (index) => `${base}toba_webp${String(FRAME_START + index).padStart(8, '0')}.webp`;

const windowFor = (index) => ({
  start: Math.max(0, index - BEHIND),
  end: Math.min(FRAME_COUNT - 1, index + AHEAD),
});

const inWindow = (index) => {
  const range = windowFor(playhead);

  return index >= range.start && index <= range.end;
};

const release = (source) => {
  if (source && typeof source.close === 'function') {
    source.close();
  }
};

const pool = (count, limit, task) => {
  let next = 0;

  const run = () => {
    if (next >= count) {
      return Promise.resolve();
    }

    const index = next;

    next += 1;

    return Promise.resolve()
      .then(() => task(index))
      .then(run);
  };

  return Promise.all(Array.from({ length: Math.min(limit, count) }, () => run()));
};

const layout = (source) => {
  const scale = Math.max(canvas.width / source.width, canvas.height / source.height);
  const width = source.width * scale;
  const height = source.height * scale;

  cover = {
    sourceWidth: source.width,
    sourceHeight: source.height,
    x: (canvas.width - width) / 2,
    y: (canvas.height - height) / 2,
    width,
    height,
  };
};

const paint = (index) => {
  const source = frames[index];

  if (!context || !source || index === painted) {
    return;
  }

  if (
    !cover ||
    cover.sourceWidth !== source.width ||
    cover.sourceHeight !== source.height ||
    cover.canvasWidth !== canvas.width ||
    cover.canvasHeight !== canvas.height
  ) {
    layout(source);
    cover.canvasWidth = canvas.width;
    cover.canvasHeight = canvas.height;
  }

  context.drawImage(source, cover.x, cover.y, cover.width, cover.height);
  painted = index;
};

const paintNearest = (index) => {
  if (frames[index]) {
    paint(index);
    return;
  }

  const span = Math.max(AHEAD, BEHIND);

  for (let step = 1; step <= span; step += 1) {
    const before = index - step;
    const after = index + step;
    const behindReady = before >= 0 && frames[before];
    const aheadReady = after < FRAME_COUNT && frames[after];

    if (direction < 0 && aheadReady) {
      paint(after);
      return;
    }

    if (direction > 0 && behindReady) {
      paint(before);
      return;
    }

    if (behindReady) {
      paint(before);
      return;
    }

    if (aheadReady) {
      paint(after);
      return;
    }
  }
};

const evict = () => {
  const range = windowFor(playhead);

  for (let index = 0; index < FRAME_COUNT; index += 1) {
    const source = frames[index];

    if (source && index !== painted && (index < range.start || index > range.end)) {
      release(source);
      frames[index] = null;
    }
  }
};

const fetchBlob = (index) => {
  if (blobs[index]) {
    return Promise.resolve();
  }

  return fetch(frameUrl(index), {
    priority: index < READY_COUNT ? 'high' : 'low',
  })
    .then((response) => {
      if (!response.ok) {
        throw new Error(`Frame ${index + 1} failed`);
      }

      return response.blob();
    })
    .then((blob) => {
      blobs[index] = blob;

      if (index >= READY_COUNT) {
        console.log(`[hero] frame ${index + 1}/${FRAME_COUNT} loaded +${elapsed()}ms`);
      }
    });
};

const decodeWithImage = (blob) =>
  new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const image = new Image();

    image.onload = () => {
      URL.revokeObjectURL(url);
      resolve(image);
    };

    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Frame decode failed'));
    };

    image.src = url;
  });

const takeNext = () => {
  let index = queue.shift();

  while (index !== undefined && (frames[index] || !blobs[index] || !inWindow(index))) {
    queued.delete(index);
    index = queue.shift();
  }

  if (index === undefined) {
    return undefined;
  }

  queued.delete(index);
  return index;
};

const decodeBlob = (blob) =>
  typeof createImageBitmap === 'function'
    ? createImageBitmap(blob).catch(() => decodeWithImage(blob))
    : decodeWithImage(blob);

let pump = () => {};

const finishDecode = (index, source) => {
  inflight.delete(index);
  decoding -= 1;

  if (!source) {
    pump();
    return;
  }

  if (!inWindow(index)) {
    release(source);
  } else {
        frames[index] = source;
        paintNearest(playhead);
  }

  pump();
};

pump = () => {
  const limit = scrubbing ? 1 : 2;

  const startOne = () => {
    if (decoding >= limit) {
      return;
    }

    const index = takeNext();

    if (index === undefined) {
      return;
    }

    decoding += 1;
    inflight.add(index);

    decodeBlob(blobs[index])
      .then((source) => {
        finishDecode(index, source);
      })
      .catch(() => {
        finishDecode(index, null);
      });
  };

  startOne();
  startOne();
};

const enqueueIndex = (index) => {
  if (frames[index] || !blobs[index] || queued.has(index) || inflight.has(index)) {
    return;
  }

  queue.push(index);
  queued.add(index);
};

const enqueueWindow = () => {
  const range = windowFor(playhead);

  queue.length = 0;
  queued.clear();
  enqueueIndex(playhead);

  if (direction < 0) {
    for (let index = playhead - 1; index >= range.start; index -= 1) {
      enqueueIndex(index);
    }

    for (let index = playhead + 1; index <= range.end; index += 1) {
      enqueueIndex(index);
    }
  } else {
    for (let index = playhead + 1; index <= range.end; index += 1) {
      enqueueIndex(index);
    }

    for (let index = playhead - 1; index >= range.start; index -= 1) {
      enqueueIndex(index);
    }
  }

  pump();
};

const settle = () => {
  scrubbing = false;
  evict();
  enqueueWindow();
};

const noteScrub = () => {
  scrubbing = true;
  window.clearTimeout(idleTimer);
  idleTimer = window.setTimeout(settle, IDLE_MS);
};

const fitCanvas = () => {
  if (!canvas) {
    return;
  }

  const rect = canvas.getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR);
  const width = Math.max(1, Math.round(rect.width * dpr));
  const height = Math.max(1, Math.round(rect.height * dpr));

  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
    cover = null;
    painted = -1;
  }

  paintNearest(playhead);
};

let resizeTimer = 0;

const scheduleResize = () => {
  window.clearTimeout(resizeTimer);
  resizeTimer = window.setTimeout(fitCanvas, 150);
};

const fetchRest = (index) => {
  if (index >= FRAME_COUNT) {
    const fetched = blobs.filter(Boolean).length;

    console.log(`[hero] background fetch done ${fetched}/${FRAME_COUNT} in ${elapsed()}ms`);
    return Promise.resolve();
  }

  const batch = [];

  for (let offset = 0; offset < 3 && index + offset < FRAME_COUNT; offset += 1) {
    batch.push(index + offset);
  }

  return Promise.all(batch.map((frame) => fetchBlob(frame).catch(() => undefined))).then(() => {
    enqueueWindow();
    return fetchRest(index + batch.length);
  });
};

export const heroIntroFrames = frameIndex(INTRO_FRAME);

export const heroIntroProgress = heroIntroFrames / (FRAME_COUNT - 1);

export const heroStoryProgress = frameIndex(STORY_FRAME) / (FRAME_COUNT - 1);

export const heroHandoffProgress = frameIndex(HANDOFF_FRAME) / (FRAME_COUNT - 1);

export function heroFramesReady() {
  if (started) {
    return ready;
  }

  started = true;
  base = framesBase();
  loadStartedAt = performance.now();

  const timeout = window.setTimeout(finishReady, 20000);

  pool(READY_COUNT, 6, (index) =>
    fetchBlob(index)
      .then(() => decodeBlob(blobs[index]))
      .then((source) => {
        frames[index] = source;
      })
      .catch(() => undefined),
  )
    .then(() => {
      const readyCount = frames.slice(0, READY_COUNT).filter(Boolean).length;

      console.log(`[hero] first ${readyCount}/${READY_COUNT} frames ready in ${elapsed()}ms`);
      paintNearest(playhead);
      fetchRest(READY_COUNT);
      window.clearTimeout(timeout);
      finishReady();
    })
    .catch(() => {
      window.clearTimeout(timeout);
      finishReady();
    });

  return ready;
}

export function initHeroSequence() {
  const node = document.querySelector('[data-hero-sequence]');

  if (!(node instanceof HTMLCanvasElement) || bound) {
    return;
  }

  bound = true;
  canvas = node;
  context =
    canvas.getContext('2d', { alpha: false, desynchronized: true }) ||
    canvas.getContext('2d', { alpha: false });

  if (!context) {
    return;
  }

  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = 'medium';
  new ResizeObserver(scheduleResize).observe(canvas);
  fitCanvas();
}

export function setHeroFrameProgress(progress) {
  const index = Math.round(Math.min(1, Math.max(0, progress)) * (FRAME_COUNT - 1));

  if (index === playhead && painted !== -1) {
    return;
  }

  if (index !== playhead) {
    direction = index < playhead ? -1 : 1;
  }

  playhead = index;
  paintNearest(index);
  noteScrub();
  enqueueWindow();
}
