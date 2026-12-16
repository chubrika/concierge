const FRAME_COUNT = 432;
const FRAME_START = 92087;
const INTRO_FRAME = 92154;
const STORY_FRAME = 92285;
const HANDOFF_FRAME = 92490;

const frameIndex = (frame) => Math.min(FRAME_COUNT - 1, Math.max(0, frame - FRAME_START));
const MAX_DPR = 1.25;
const DECODE_AHEAD = 16;
const DECODE_BEHIND = 4;
const FETCH_AHEAD = 120;
const FETCH_BEHIND = 60;
const DECODE_LIMIT = 3;
const FETCH_LIMIT = 6;

const blobs = new Array(FRAME_COUNT);
const frames = new Array(FRAME_COUNT);
const failed = new Set();
const retries = [];
const retryAfter = [];
const queue = [];
const queued = new Set();
const inflight = new Set();
const blobInflight = new Set();

let base = '';
let canvas = null;
let context = null;
let cover = null;
let playhead = 0;
let focus = 0;
let painted = -1;
let direction = 1;
let decoding = 0;
let pendingSeek = -1;
let gate = -1;
let started = false;
let bound = false;

let finishReady = () => {};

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

const span = (center, behind, ahead) => ({
  start: Math.max(0, center - behind),
  end: Math.min(FRAME_COUNT - 1, center + ahead),
});

const inside = (index, range) => index >= range.start && index <= range.end;

const release = (source) => {
  if (source && typeof source.close === 'function') {
    source.close();
  }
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
  playhead = index;
};

const decodeWidth = () => {
  const cssWidth = Math.max(canvas?.clientWidth || 0, 960);
  const dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR);

  return Math.max(1, Math.round(cssWidth * dpr));
};

const fetchBlob = (index) => {
  if (blobs[index]) {
    return Promise.resolve();
  }

  return fetch(frameUrl(index), {
    priority: Math.abs(index - focus) < 3 ? 'high' : 'low',
  }).then((response) => {
    if (!response.ok) {
      throw new Error(`Frame ${index + 1} failed`);
    }

    return response.blob();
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

const decodeBlob = (blob) => {
  if (typeof createImageBitmap !== 'function') {
    return decodeWithImage(blob);
  }

  return createImageBitmap(blob, {
    resizeWidth: decodeWidth(),
    resizeQuality: 'medium',
  }).catch(() => createImageBitmap(blob).catch(() => decodeWithImage(blob)));
};

const takeNext = () => {
  let index = queue.shift();

  while (index !== undefined && (frames[index] || !blobs[index] || failed.has(index))) {
    queued.delete(index);
    index = queue.shift();
  }

  if (index === undefined) {
    return undefined;
  }

  queued.delete(index);
  return index;
};

let pump = () => {};
let enqueueWindow = () => {};

const openGate = (index) => {
  if (index !== gate) {
    return;
  }

  gate = -1;
  finishReady();
};

const finishDecode = (index, source) => {
  inflight.delete(index);
  decoding -= 1;

  if (!source) {
    failed.add(index);
    openGate(index);
    pump();
    return;
  }

  const visible = span(focus, DECODE_BEHIND, DECODE_AHEAD);

  if (!inside(index, visible) && index !== pendingSeek && index !== gate) {
    release(source);
  } else {
    frames[index] = source;

    if (index === pendingSeek || index === gate) {
      pendingSeek = index === pendingSeek ? -1 : pendingSeek;
      paint(index);
      openGate(index);
    }else if (index === focus && painted >= 0) {
      // სამიზნე კადრი სქროლის დასრულების შემდეგ მოვიდა: ახლავე დავხატოთ
      paint(index);
    }
  }

  pump();
};

pump = () => {
  const startOne = () => {
    if (decoding >= DECODE_LIMIT) {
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
  if (
    index < 0 ||
    index >= FRAME_COUNT ||
    frames[index] ||
    !blobs[index] ||
    failed.has(index) ||
    queued.has(index) ||
    inflight.has(index)
  ) {
    return;
  }

  queue.push(index);
  queued.add(index);
};

const ensureBlob = (index) => {
  if (
    index < 0 ||
    index >= FRAME_COUNT ||
    blobs[index] ||
    failed.has(index) ||
    blobInflight.has(index) ||
    blobInflight.size >= FETCH_LIMIT ||
    performance.now() < (retryAfter[index] || 0)
  ) {
    return;
  }

  blobInflight.add(index);

  fetchBlob(index)
    .then((blob) => {
      blobs[index] = blob;
    })
    .catch(() => {
      retries[index] = (retries[index] || 0) + 1;

      if (retries[index] >= 3) {
        failed.add(index);
        openGate(index);
        return;
      }

      const delay = 500 * retries[index];

      retryAfter[index] = performance.now() + delay;
      window.setTimeout(() => enqueueWindow(), delay);
    })
    .finally(() => {
      blobInflight.delete(index);
      enqueueWindow();
    });
};

const evict = () => {
  const decoded = span(focus, DECODE_BEHIND, DECODE_AHEAD);

  for (let index = 0; index < FRAME_COUNT; index += 1) {
    const source = frames[index];

    if (source && index !== painted && !inside(index, decoded)) {
      release(source);
      frames[index] = null;
    }
  }
};

enqueueWindow = () => {
  const center = focus;
  const decoded = span(center, DECODE_BEHIND, DECODE_AHEAD);
  const fetched = span(center, FETCH_BEHIND, FETCH_AHEAD);

  evict();
  queue.length = 0;
  queued.clear();

  const order = [center];

  for (let step = 1; step <= Math.max(DECODE_AHEAD, FETCH_AHEAD); step += 1) {
    const forward = center + direction * step;
    const back = center - direction * step;

    if (forward !== back) {
      order.push(forward, back);
    }
  }

  order.forEach((index) => {
    if (!inside(index, fetched)) {
      return;
    }

    if (!blobs[index]) {
      ensureBlob(index);
      return;
    }

    if (inside(index, decoded)) {
      enqueueIndex(index);
    }
  });

  pump();
};

const fitCanvas = () => {
  if (!canvas) {
    return;
  }

  const rect = canvas.getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR);
  const width = Math.max(1, Math.round(rect.width * dpr));
  const height = Math.max(1, Math.round(rect.height * dpr));
  const resized =
  Math.abs(canvas.width - width) > canvas.width * 0.1 ||
  Math.abs(canvas.height - height) > canvas.height * 0.1;

  if (!resized) {
    return;
  }

  const keep = painted;

  canvas.width = width;
  canvas.height = height;
  cover = null;

  for (let index = 0; index < FRAME_COUNT; index += 1) {
    release(frames[index]);
    frames[index] = null;
  }

  painted = -1;

  if (keep >= 0) {
    pendingSeek = keep;
    focus = keep;
    playhead = keep;
    enqueueWindow();
  }
};

let resizeTimer = 0;

const scheduleResize = () => {
  window.clearTimeout(resizeTimer);
  resizeTimer = window.setTimeout(fitCanvas, 150);
};

export const heroFrameCount = FRAME_COUNT;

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
  window.setTimeout(finishReady, 8000);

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

const progressIndex = (progress) =>
  Math.round(Math.min(1, Math.max(0, progress)) * (FRAME_COUNT - 1));

export function heroFrameReady(progress) {
  return Boolean(frames[progressIndex(progress)]);
}

export function setHeroFrameProgress(progress, seek = false) {
  const index = progressIndex(progress);

  if (!started) {
    base = framesBase();
    started = true;
  }

  if (gate < 0 && painted < 0 && pendingSeek < 0) {
    gate = index;
  }

  if (!seek && painted < 0) {
    return false;
  }

  if (seek) {
    focus = index;
    pendingSeek = index;
    direction = index < playhead ? -1 : 1;
    enqueueWindow();

    if (!frames[index]) {
      return false;
    }

    pendingSeek = -1;
    paint(index);
    openGate(index);
    return true;
  }

  const step = index > painted ? 1 : -1;
  let next = -1;

  // სამიზნე კადრიდან პირდაპირ მიმდინარისკენ ვეძებთ უახლოეს მზა კადრს
  for (let i = index; i !== painted; i -= step) {
    if (frames[i]) {
      next = i;
      break;
    }
  }

  focus = index;
  direction = step;
  enqueueWindow();

  if (next < 0) {
    return false;
  }

  paint(next);
  return true;
}
