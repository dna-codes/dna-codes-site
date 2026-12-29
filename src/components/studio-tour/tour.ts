import { strandOf, type Rung } from '../page-strand/page-strand';
import { demo, RATE, type Trip } from './demo';

// The motion of StudioTour.astro. The window is open from the start, and the strand beside it fills it
// in: a rung leaves the strand, gets as long as the thing it becomes, and opens into its outline. Then
// the real thing stands there, and the drawing goes away.
//
// Nothing that has arrived moves again. The four steps stay where they are, in every layer and on every
// screen. The DNA under them makes room for the places, and those stay too when the cells are drawn around
// the steps. From then on only the data moves: from a place to the first cell, through the cells from left to
// right, and as a film from the last one to the place. The layers follow the scroll, forwards and backwards.
//
// Only a very low window, such as a phone on its side, has no room for that. There it is the still picture,
// as for everybody who asks for less motion.

const TEAL = '45,212,191';
const WARN = '251,191,36';
/** The same as in studio-tour.css. */
const MOVES = '(prefers-reduced-motion: no-preference)';
const STAGE = `${MOVES} and (min-height: 620px), ${MOVES} and (max-width: 719px) and (min-height: 480px)`;

// The timetable, in screens scrolled since the window stuck.
const FILLS = -0.42;
const PLACES = 0.95; // From Operational to Application.
const CELLS = 2.5; // From Application to Technical.
const FLIGHT = 0.36;
/** Where each stop is whole. The menu goes there. */
const RESTS = [0.4, 1.85, 3.05];
/** When each beat of the tour comes. The first refusal stays until somebody scrolls on. */
const BEAT_AT = [0.45, 1.6, 1.6, 1.6, 2.05, 2.05, 2.05, CELLS + 0.24];

const clamp = (t: number) => Math.min(1, Math.max(0, t));
const ease = (t: number) => clamp(t) ** 2 * (3 - 2 * clamp(t));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

type Dot = [number, number];
interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}
/** Something that comes out of the strand. */
interface Part {
  el: HTMLElement;
  /** What it can look like. The first one that this screen shows is its outline. */
  forms: HTMLElement[];
  form: HTMLElement;
  /** When it leaves the strand. */
  from: number;
  round: number;
  /** Its rung in the strand. */
  rung: number;
}

/** The upper half of an outline, from its left end to its right end, and how far along it each corner is. */
function upper(w: number, h: number, round: number) {
  const [x, y] = [w / 2, h / 2];
  const r = Math.min(round, x, y);
  const turn = (cx: number, from: number): Dot[] =>
    [0, 1, 2, 3, 4].map((i) => {
      const angle = from + (i * Math.PI) / 8;
      return [cx + r * Math.cos(angle), -y + r + r * Math.sin(angle)];
    });
  const dots: Dot[] = [[-x, 0], ...turn(-x + r, Math.PI), ...turn(x - r, -Math.PI / 2), [x, 0]];
  let sum = 0;
  const far = dots.map((dot, i) => (sum += i ? Math.hypot(dot[0] - dots[i - 1][0], dot[1] - dots[i - 1][1]) : 0));
  return dots.map(([dx, dy], i) => ({ x: dx, y: dy, along: far[i] / sum }));
}

export function mount(root: HTMLElement) {
  const one = <T extends HTMLElement>(query: string, from: HTMLElement = root) => from.querySelector<T>(query)!;
  const many = (query: string, from: HTMLElement = root) => [...from.querySelectorAll<HTMLElement>(query)];
  const track = one('[data-track]');
  const canvas = one<HTMLCanvasElement>('[data-forms]');
  const ctx = canvas.getContext('2d')!;
  const page = root.closest<HTMLElement>('[data-page-strand]')!;
  const strand = strandOf(page);
  const words = many('[data-words]');
  const links = [...root.querySelectorAll<HTMLAnchorElement>('.st-side a')];
  const [dna, places, cells, line] = ['dna', 'places', 'cells', 'line'].map((name) => one(`[data-${name}]`));
  const cell = Object.fromEntries(many('[data-cell]').map((el) => [el.dataset.cell!, el]));
  const wide = matchMedia(STAGE);

  const parts = (query: string, from: number, apart: number): Part[] =>
    many(query).map((el, i) => {
      const forms = [...many('[data-object], [data-form]', el), el];
      return { el, forms, form: forms[0], from: from + i * apart, round: 11, rung: 0 };
    });
  const steps = parts('.st-steps [data-part]', 0, 0.055);
  const says = parts('.st-dna [data-part]', 0.24, 0.04);
  const stands = parts('.st-places [data-part]', PLACES + 0.2, 0.05);
  const all = [...steps, ...says, ...stands];

  let staged = false;
  let [width, height] = [0, 0];
  let fills = FILLS; // When the first step comes. It is later on a page that starts with the window in sight.
  let p = NaN; // How far the tour is, in screens. It follows the scroll closely.
  let active = 0;
  let before = 0;
  let frame = 0;
  let inked = false;
  const gone = new Map<number, number>();

  /** Where things are in this frame. All of it is read before anything is written, so that the browser lays the
      page out once, and not once for each part. */
  const seen = new Map<Element, DOMRect>();
  const boxOf = (el: Element) => {
    let box = seen.get(el);
    if (!box) seen.set(el, (box = el.getBoundingClientRect()));
    return box;
  };
  function look() {
    seen.clear();
    for (const el of [track, page, canvas, ...Object.values(cell), ...all.map(({ form }) => form)]) boxOf(el);
  }

  const show = demo(
    root,
    () => !staged,
    () => ask()
  );

  function measure() {
    staged = wide.matches;
    root.classList.toggle('is-staged', staged);
    // The height that CSS gives the scene does not change when the address bar of a phone goes away.
    [width, height] = [track.clientWidth, staged ? canvas.offsetHeight : innerHeight];
    p = NaN;
    if (!staged) return;
    const dpr = Math.min(devicePixelRatio || 1, width < 900 ? 2 : 1.5);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    inked = false;
    // Which rung becomes which part.
    const above = page.getBoundingClientRect().top;
    const top = track.getBoundingClientRect().top - above;
    fills = Math.max(FILLS, -(top + above + scrollY) / height + 0.1);
    for (const part of all) {
      part.form = part.forms.find((form) => form.offsetWidth > 0) ?? part.el;
      part.round = parseFloat(getComputedStyle(part.form.querySelector('.dv-screen') ?? part.form).borderTopLeftRadius);
      const when = part.from + (stands.includes(part) ? 0 : fills);
      part.rung = strand?.nearest(top + (when + 0.28) * height) ?? 0;
    }
  }

  /** What was written to a thing last, so that it is written only when it changes. */
  const was = new Map<HTMLElement, string>();
  const fade = (el: HTMLElement, value: number) => {
    const next = value >= 1 ? '1' : value.toFixed(3);
    if (next === was.get(el)) return;
    was.set(el, next);
    el.style.opacity = next;
  };

  // --- Out of the strand ---

  /** Draws a rung on its way to being a part: `open` is 0 for a rung, and 1 for the whole outline. */
  function ink(at: Rung, box: Box, round: number, open: number, alpha: number) {
    if (alpha <= 0.01) return;
    const dots = upper(box.width, box.height, round);
    // Each corner starts on the rung, as far along it as it is along the outline.
    const xs = dots.map(({ x, along }) => at.x + mix((2 * along - 1) * at.reach, x, open));
    ctx.beginPath();
    dots.forEach(({ y }, i) => ctx.lineTo(xs[i], at.y + y * open));
    for (let i = dots.length - 1; i >= 0; i--) ctx.lineTo(xs[i], at.y - dots[i].y * open);
    ctx.closePath();
    ctx.fillStyle = `rgba(10,16,20,${(0.92 * open * alpha).toFixed(3)})`;
    ctx.fill();
    ctx.strokeStyle = `rgba(${TEAL},${(mix(0.95, 0.75, open) * alpha).toFixed(3)})`;
    ctx.lineWidth = 1.8;
    ctx.stroke();
    const end = mix(Math.abs(at.reach), box.width / 2, open);
    for (const way of [1, -1])
      dot([at.x + way * end, at.y], Math.max(0, 4.6 * (1 + 0.3 * way * at.near) * alpha), `rgba(${TEAL},${alpha})`);
    inked = true;
  }
  /** Brings a part from the strand to where it stands. */
  function comes(part: Part, from: number, base: Box) {
    const t = clamp((p - from) / FLIGHT);
    if (t > 0) gone.set(part.rung, Math.max(gone.get(part.rung) ?? 0, clamp(t * 3)));
    const box = boxOf(part.form);
    if (t <= 0 || t >= 1 || box.width === 0) return fade(part.el, t);
    const rung = strand?.rung(part.rung) ?? { x: width + 40, y: 0, reach: 20, near: 0 };
    const over = ease((t - 0.74) / 0.26);
    const far = ease(t / 0.62);
    const at: Rung = {
      x: mix(rung.x - base.left, box.left + box.width / 2, far),
      y: mix(rung.y + base.top, box.top + box.height / 2, far),
      reach: mix(rung.reach, box.width / 2, far),
      near: mix(rung.near, 0, far),
    };
    fade(part.el, over);
    ink(at, box, part.round, ease((t - 0.34) / 0.46), 1 - over);
  }

  // --- The layers ---

  /** Which stop the menu shows. */
  function at(stop: number) {
    if (stop === active) return;
    active = stop;
    root.dataset.at = String(stop);
    links.forEach((link, i) =>
      i === stop ? link.setAttribute('aria-current', 'step') : link.removeAttribute('aria-current')
    );
  }
  function stage() {
    const lit = (from: number, over = 0.14) => ease((p - from) / over);
    const base = boxOf(page);
    [1 - lit(PLACES), lit(PLACES + 0.14) - lit(CELLS), lit(CELLS + 0.14)].forEach((value, i) => fade(words[i], value));
    at(p < PLACES + 0.14 ? 0 : p < CELLS + 0.14 ? 1 : 2);

    for (const part of steps) comes(part, fills + part.from, base);
    for (const part of says) comes(part, fills + part.from, base);
    for (const part of stands) comes(part, part.from, base);
    // The DNA goes, and the places come where it was.
    const left = 1 - lit(PLACES, 0.24);
    fade(dna, left);
    fade(line, lit(PLACES + 0.3));
    fade(cells, lit(CELLS + 0.08, 0.2));
    for (const [el, on] of [
      [dna, left > 0],
      [places, p > PLACES + 0.2],
    ] as const)
      if (el.hasAttribute('data-on') !== on) el.toggleAttribute('data-on', on);
    const asleep = active === 0;
    if (places.inert !== asleep) places.inert = asleep;
  }

  // --- The data ---

  const stroke = (color: string, size: number) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = size;
    ctx.stroke();
  };
  function dot([x, y]: Dot, size: number, color: string) {
    ctx.beginPath();
    ctx.arc(x, y, size, 0, 7);
    ctx.fillStyle = color;
    ctx.fill();
  }
  /** What a request looks like on its way. */
  function packet(where: Dot, alpha: number, color = TEAL) {
    dot(where, 10, `rgba(${color},${(0.28 * alpha).toFixed(3)})`);
    dot(where, 5.5, `rgba(${color},${alpha.toFixed(3)})`);
  }
  function trace(dots: Dot[]) {
    ctx.beginPath();
    ctx.moveTo(...dots[0]);
    for (let i = 1; i < dots.length - 1; i++) {
      const [a, b, c] = [dots[i - 1], dots[i], dots[i + 1]];
      const short = Math.min(Math.hypot(b[0] - a[0], b[1] - a[1]), Math.hypot(c[0] - b[0], c[1] - b[1]));
      ctx.arcTo(...b, ...c, Math.min(9, short / 2));
    }
    ctx.lineTo(...dots.at(-1)!);
  }
  function along(dots: Dot[], t: number): Dot {
    const far = dots.slice(1).map((to, i) => Math.hypot(to[0] - dots[i][0], to[1] - dots[i][1]));
    let left = clamp(t) * far.reduce((sum, length) => sum + length, 0);
    const i = far.findIndex((length, at) => left <= length || at === far.length - 1 || ((left -= length), false));
    const part = far[i] ? left / far[i] : 0;
    return [mix(dots[i][0], dots[i + 1][0], part), mix(dots[i][1], dots[i + 1][1], part)];
  }

  /** The ways between the cells and the places, and what goes along them. */
  function run({ trips, films }: ReturnType<typeof show.work>, now: number) {
    const [titles, checks, video] = ['titles', 'play', 'video'].map((id) => boxOf(cell[id]));
    const boxes = stands.map(({ form }) => boxOf(form));
    const under = titles.bottom;
    /** Where the first row of places begins. A phone has a second one, and its ways go between the places above. */
    const row = Math.min(...boxes.map(({ top }) => top));
    const foot = boxes[0].bottom;
    const slots = new Map(
      stands.map(({ el }, i) => {
        const box = boxes[i];
        const low = box.top > foot;
        const x = low ? (boxes[i - 3].right + boxes[i - 2].left) / 2 : box.left + box.width / 2;
        return [el.dataset.place!, { x, top: box.top, low, apart: low ? 2.5 : Math.min(9, box.width * 0.13) }];
      })
    );
    const high = row - under;
    const mid = titles.top + titles.height / 2;
    /** From a place to the first cell. */
    const ask = (place: string): Dot[] => {
      const { x, top, apart } = slots.get(place)!;
      const [from, to, bus] = [x - apart, titles.left + titles.width / 2, under + high * 0.36];
      return [
        [from, top],
        [from, bus],
        [to, bus],
        [to, under],
      ];
    };
    /** From the cell that says no, back to the place. */
    const back = (place: string): Dot[] => {
      const { x, top, apart } = slots.get(place)!;
      const [from, bus] = [checks.left + checks.width * 0.75, under + high * 0.62];
      return [
        [from, under],
        [from, bus],
        [x + apart, bus],
        [x + apart, top],
      ];
    };
    inked = true;
    const shows = Number(was.get(cells) ?? 1);

    // All ways go behind the places and the cells.
    ctx.save();
    ctx.globalAlpha = shows;
    ctx.beginPath();
    ctx.rect(0, -height, width, height * 3);
    for (const { left, top, width: w, height: h } of [titles, checks, video, ...boxes]) ctx.rect(left, top, w, h);
    ctx.clip('evenodd');
    for (const place of slots.keys()) {
      trace(ask(place));
      stroke(`rgba(${TEAL},0.2)`, 1.2);
    }
    for (const [place, since] of films) {
      const { x, top, low, apart } = slots.get(place)!;
      const end: Dot = [x + apart, low ? row : top];
      const start: Dot = [video.left + video.width / 2, under - 4];
      const bend = (end[1] - start[1]) * 0.6;
      const [c, d]: Dot[] = [
        [start[0], start[1] + bend],
        [end[0], end[1] - bend],
      ];
      const grown = clamp((now - since) / 700);
      ctx.beginPath();
      ctx.moveTo(...start);
      ctx.bezierCurveTo(...c, ...d, ...end);
      ctx.lineTo(end[0], top);
      stroke(`rgba(${TEAL},${(0.36 * grown).toFixed(3)})`, 2 + RATE[place] / 10);
      const count = 3 + Math.round(RATE[place] / 5);
      const time = (now - since) / 1900;
      // How much of the way is the bend.
      const share = (end[1] - start[1]) / (top - start[1]);
      for (let k = 0; k < count; k++) {
        // The first ones set out from the cell when the film starts.
        if (time < k / count) continue;
        const t = (time - k / count) % 1;
        const s = t / share;
        const where: Dot =
          s > 1
            ? [end[0], mix(end[1], top, (t - share) / (1 - share))]
            : ([0, 1].map(
                (i) =>
                  (1 - s) ** 3 * start[i] + 3 * (1 - s) ** 2 * s * c[i] + 3 * (1 - s) * s ** 2 * d[i] + s ** 3 * end[i]
              ) as Dot);
        dot(where, 2.4, 'rgb(190,255,244)');
      }
    }
    for (const { place, leg, since, lasts } of trips) {
      const t = clamp((now - since) / lasts);
      if (leg !== 'ask' && leg !== 'back') continue;
      const way = leg === 'ask' ? ask(place) : back(place);
      trace(way);
      stroke(`rgba(${leg === 'back' ? WARN : TEAL},${(0.8 * Math.min(1, (1 - t) * 4)).toFixed(3)})`, 2);
      if (leg === 'ask') packet(along(way, ease(t)), 1);
    }
    ctx.restore();

    const between: Partial<Record<Trip['leg'], [DOMRect, DOMRect]>> = { pass: [titles, checks], send: [checks, video] };
    for (const { place, leg, since, lasts } of trips) {
      const t = clamp((now - since) / lasts);
      const pair = between[leg];
      if (pair) packet([mix(pair[0].right, pair[1].left, ease(t)), mid], 1);
      if (leg === 'back') no(along(back(place), ease(t)));
    }
  }
  function no([x, y]: Dot) {
    ctx.beginPath();
    ctx.roundRect(x - 16, y - 10, 32, 20, 10);
    ctx.fillStyle = `rgb(${WARN})`;
    ctx.fill();
    ctx.font = '700 11px "Inter Variable", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#291d00';
    ctx.fillText('No', x, y + 1);
  }

  function tick(now: number) {
    frame = 0;
    const passed = Math.min(now - before, 50);
    before = now;
    if (!staged) {
      // The menu says which stop has come up.
      return at(Math.max(0, words.filter((el) => el.getBoundingClientRect().top < height * 0.5).length - 1));
    }
    look();
    const box = boxOf(track);
    const goal = -box.top / height;
    p = Number.isNaN(p) || Math.abs(goal - p) > 1.5 ? goal : mix(p, goal, 1 - 0.8 ** (passed / 16.7));
    if (Math.abs(goal - p) < 0.0006) p = goal;
    const near = box.top < height * 1.3 && box.bottom > -height * 0.3;

    if (inked) ctx.clearRect(0, 0, width, height);
    inked = false;
    gone.clear();
    ctx.save();
    ctx.translate(-box.left, -boxOf(canvas).top);
    if (near) show.play(BEAT_AT.filter((when) => p >= when).length);
    stage();
    strand?.give(new Map(gone));
    if (near && [...steps, ...says].every(({ el }) => was.get(el) === '1')) show.walk();
    const work = near && active === 2 ? show.work() : undefined;
    if (work) run(work, now);
    ctx.restore();
    if (p !== goal || (work && work.films.length + work.trips.length > 0)) ask();
  }
  const ask = () => {
    frame ||= requestAnimationFrame(tick);
  };

  const listening = new AbortController();
  const { signal } = listening;
  const again = () => {
    for (const el of was.keys()) el.style.opacity = '';
    was.clear();
    places.inert = false;
    const still = !staged;
    measure();
    if (!staged) {
      strand?.give(new Map());
      show.still();
    } else if (still) show.play(0, true);
    ask();
  };

  // A link of the menu goes to where its stop is whole.
  root.addEventListener(
    'click',
    (event) => {
      const link = (event.target as Element).closest<HTMLAnchorElement>('.st-side a');
      if (!link || !staged) return;
      event.preventDefault();
      const y = track.getBoundingClientRect().top + scrollY + RESTS[links.indexOf(link)] * height;
      scrollTo({ top: y, behavior: 'smooth' });
    },
    { signal }
  );
  addEventListener('scroll', ask, { passive: true, signal });
  wide.addEventListener('change', again, { signal });
  let size = '';
  const sizes = new ResizeObserver(() => {
    // The address bar of a phone comes and goes, and that is no new size.
    const now = `${track.clientWidth} ${track.offsetHeight}`;
    if (now === size) return;
    size = now;
    again();
  });
  sizes.observe(track);
  signal.addEventListener('abort', () => {
    sizes.disconnect();
    cancelAnimationFrame(frame);
    show.stop();
  });
  // ClientRouter swaps the page without a reload.
  document.addEventListener('astro:before-swap', () => listening.abort(), { once: true, signal });
  root.dataset.on = '';
  again();
}
