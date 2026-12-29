import { strandOf, type Rung } from '../page-strand/page-strand';
import { demo, RATE, SHELF } from './demo';

// The motion of StudioTour.astro. The window is open from the start, and the strand beside it fills it
// in: a rung leaves the strand, gets as long as the thing it becomes, and opens into its outline. Then
// the real thing stands there, and the drawing goes away.
//
// With room, the window stays in place and the three stops take turns in it. What one stop ends with, the
// next one begins with: the step "Press Play" closes into a rung, which becomes five, one for each place
// where somebody can press it. Then the places themselves get small and go to where the films arrive, and
// the strand brings a cell for each step. A press goes from a player to the cells, and the film comes back. All of it follows the scroll, forwards and backwards.
//
// On a phone, or on a low screen, the stops stand under each other in the window, and a part opens when it
// comes up the screen.

const TEAL = '45,212,191';
const WARN = '251,191,36';
/** The covers on the shelf, as in studio-tour.css. */
const COVERS = ['#f2784b', '#b2386e', '#d98a2b', '#2f86ac', '#35895b', '#7a5cc2'];
/** The same as in studio-tour.css. */
const STAGE = '(prefers-reduced-motion: no-preference) and (min-width: 900px) and (min-height: 620px)';
const CALM = '(prefers-reduced-motion: reduce)';

// The timetable, in screens scrolled since the window stuck.
const FILLS = -0.42;
const SPLIT = 0.98; // From Operational to Application.
const SHRINK = 2.62; // From Application to Technical.
const CELLS = SHRINK + 0.2;
const FLIGHT = 0.36;
/** Where each stop is whole. The menu goes there. */
const RESTS = [0.6, 2.05, 3.8];
const BEAT_AT = [0.62, 1.86, 1.86, 1.86, 1.86, 1.86, 3.36];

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
interface Part {
  el: HTMLElement;
  form: HTMLElement;
  stop: number;
  order: number;
  hex: boolean;
  round: number;
  /** Its rung in the strand, and the one it goes back to. */
  rung: number;
  back: number;
  /** A step that comes and goes with a switch, and not with the scroll. */
  late: boolean;
  was: string;
}
/** A place that is large in one stop and small in the next. */
interface Place {
  large: Part;
  small: Part;
  object: HTMLElement;
  mini: HTMLElement;
  button: HTMLElement;
  /** How it gets from the one to the other. It is measured when it starts. */
  way?: { x: number; y: number; w: number; h: number };
}

/** The upper half of an outline, from its left end to its right end, and how far along it each corner is. */
function upper(w: number, h: number, hex: boolean, round: number) {
  const [x, y] = [w / 2, h / 2];
  const r = Math.min(round, x, y);
  const turn = (cx: number, from: number): Dot[] =>
    [0, 1, 2, 3, 4].map((i) => {
      const angle = from + (i * Math.PI) / 8;
      return [cx + r * Math.cos(angle), -y + r + r * Math.sin(angle)];
    });
  const dots: Dot[] = hex
    ? [
        [-x, 0],
        [-x / 2, -y],
        [x / 2, -y],
        [x, 0],
      ]
    : [[-x, 0], ...turn(-x + r, Math.PI), ...turn(x - r, -Math.PI / 2), [x, 0]];
  let sum = 0;
  const far = dots.map((dot, i) => (sum += i ? Math.hypot(dot[0] - dots[i - 1][0], dot[1] - dots[i - 1][1]) : 0));
  return dots.map(([dx, dy], i) => ({ x: dx, y: dy, along: far[i] / sum }));
}

export function mount(root: HTMLElement) {
  const one = <T extends HTMLElement>(query: string, from: HTMLElement = root) => from.querySelector<T>(query)!;
  const track = one('[data-track]');
  const canvas = one<HTMLCanvasElement>('[data-forms]');
  const ctx = canvas.getContext('2d')!;
  const page = root.closest<HTMLElement>('[data-page-strand]')!;
  const strand = strandOf(page);
  const stops = [...root.querySelectorAll<HTMLElement>('[data-stop]')];
  const views = stops.map((stop) => one('[data-view]', stop));
  const words = stops.map((stop) => one('[data-words]', stop));
  const links = [...root.querySelectorAll<HTMLAnchorElement>('.st-side a')];
  const wide = matchMedia(STAGE);
  const calm = matchMedia(CALM);

  const parts: Part[] = stops.flatMap((stop, at) =>
    [...stop.querySelectorAll<HTMLElement>('[data-part]')].map((el, order) => {
      const form = el.dataset.form === undefined ? one('[data-form], [data-object]', el) : el;
      return {
        el,
        form,
        stop: at,
        order,
        hex: form.dataset.form === 'hex',
        round: 11,
        rung: 0,
        back: 0,
        late: 'late' in el.dataset,
        was: '',
      };
    })
  );
  const steps = parts.filter(({ stop }) => stop === 0);
  const play = steps.find(({ el }) => el.dataset.step === 'play')!;
  const pill = one('.st-pic b', play.el);
  const leaving = steps.filter((part) => part !== play).reverse();
  const cells = parts.filter(({ stop, el }) => stop === 2 && el.dataset.end === undefined);
  const places: Place[] = parts
    .filter(({ stop }) => stop === 1)
    .map((large) => {
      const small = parts.find(({ el }) => el.dataset.end === large.el.dataset.place)!;
      return {
        large,
        small,
        object: one('[data-object]', large.el),
        mini: one('[data-object]', small.el),
        button: one('[data-do]', large.el),
      };
    });

  let staged = false;
  let [width, height, tall] = [0, 0, 0];
  let fills = FILLS; // When the first step comes. It is later on a page that starts with the window in sight.
  let p = NaN; // How far the tour is, in screens. It follows the scroll closely.
  let active = 0;
  let pinned = 0; // How far the step with the switch is there.
  let before = 0;
  let frame = 0;
  let inked = false;
  let runs = false; // On a phone: if the cells have started.
  let said: number[] = []; // How much of each stop's words can be seen.
  const gone = new Map<number, number>();
  const give = (rung: number, away: number) => gone.set(rung, Math.max(gone.get(rung) ?? 0, clamp(away)));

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
    for (const el of [track, page, canvas, pill, ...views]) boxOf(el);
    for (const { form } of parts) boxOf(form);
    for (const { button, object, mini, way } of places)
      for (const el of way ? [button] : [button, object, mini]) boxOf(el);
  }

  const show = demo(root, () => ask());

  function measure() {
    staged = wide.matches;
    root.classList.toggle('is-staged', staged);
    [width, height] = [track.clientWidth, innerHeight];
    tall = staged ? height : Math.min(Math.round(height * 1.25), track.offsetHeight);
    const dpr = Math.min(devicePixelRatio || 1, width < 900 ? 2 : 1.5);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(tall * dpr);
    canvas.style.height = staged ? '' : `${tall}px`;
    canvas.style.transform = '';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    inked = false;
    // Which rung becomes which part.
    const above = page.getBoundingClientRect().top;
    const top = track.getBoundingClientRect().top - above;
    fills = Math.max(FILLS, -(top + above + scrollY) / height + 0.1);
    const nearest = (y: number) => strand?.nearest(y) ?? 0;
    for (const part of parts) {
      const box = part.form.getBoundingClientRect();
      part.round = parseFloat(getComputedStyle(part.form.querySelector('.dv-screen') ?? part.form).borderTopLeftRadius);
      const beside = (when: number) => nearest(top + (when + 0.28 + part.order * 0.055) * height);
      part.rung = staged
        ? beside(part.stop === 0 ? fills + part.order * 0.055 : CELLS + part.order * 0.035)
        : nearest(box.top - above + Math.min(box.height / 2, 90));
      part.back = beside(SPLIT + 0.2);
    }
    p = NaN;
  }

  const fade = (part: Part, value: number) => {
    const next = value >= 1 ? '' : value.toFixed(3);
    if (next === part.was) return;
    part.el.style.opacity = part.was = next;
  };

  /** Draws a rung on its way to being a part: `open` is 0 for a rung, and 1 for the whole outline. */
  function ink(at: Rung, box: Box, part: Part, open: number, alpha: number) {
    if (alpha <= 0.01) return;
    const dots = upper(box.width, box.height, part.hex, part.round);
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
    for (const way of [1, -1]) {
      ctx.beginPath();
      ctx.arc(at.x + way * end, at.y, Math.max(0, 4.6 * (1 + 0.3 * way * at.near) * alpha), 0, 7);
      ctx.fillStyle = `rgba(${TEAL},${alpha.toFixed(3)})`;
      ctx.fill();
    }
    inked = true;
  }

  const blend = (a: Rung, b: Rung, t: number): Rung => ({
    x: mix(a.x, b.x, t),
    y: mix(a.y, b.y, t),
    reach: mix(a.reach, b.reach, t),
    near: mix(a.near, b.near, t),
  });
  /** A thing that is as flat as a rung can be. */
  const flat = (box: Box): Rung => ({
    x: box.left + box.width / 2,
    y: box.top + box.height / 2,
    reach: box.width / 2,
    near: 0,
  });

  /** A rung of the strand, on the screen. */
  function source(rung: number, left: number, above: number): Rung {
    const at = strand?.rung(rung) ?? { x: width + 40, y: 0, reach: 20, near: 0 };
    return { ...at, x: at.x - left, y: at.y + above };
  }

  /** Draws a part between where it comes from and where it stands. */
  function fly(part: Part, from: Rung, t: number, alpha = 1) {
    const box = boxOf(part.form);
    if (box.width === 0) return;
    const over = ease((t - 0.74) / 0.26);
    fade(part, over);
    ink(blend(from, flat(box), ease(t / 0.62)), box, part, ease((t - 0.34) / 0.46), alpha * (1 - over));
  }

  /** One of the five rungs that "Press Play" becomes. They stand where the step was, as a short strand. */
  function slot(order: number, step: Box): Rung {
    const pitch = Math.min(34, step.height / (places.length - 1));
    const angle = p * 7 + order * 0.62;
    return {
      x: step.left + step.width / 2,
      y: step.top + step.height / 2 + (order - (places.length - 1) / 2) * pitch,
      reach: Math.cos(angle) * step.width * 0.42,
      near: Math.sin(angle),
    };
  }

  /** The two rails of that short strand. */
  function rails(coil: { rung: Rung; alpha: number }[], wideness: number) {
    for (let i = 1; i < coil.length; i++) {
      const [a, b] = [coil[i - 1], coil[i]];
      const alpha = Math.min(a.alpha, b.alpha);
      if (alpha < 0.02) continue;
      const [from, to] = [a, b].map(({ rung }) => Math.atan2(rung.near, rung.reach / wideness));
      const turn = ((to - from + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
      for (const way of [1, -1]) {
        ctx.beginPath();
        for (let k = 0; k <= 8; k++)
          ctx.lineTo(a.rung.x + way * wideness * Math.cos(from + (turn * k) / 8), mix(a.rung.y, b.rung.y, k / 8));
        ctx.strokeStyle = `rgba(${TEAL},${(alpha * (0.5 + 0.25 * way * Math.sin(from))).toFixed(3)})`;
        ctx.lineWidth = 1.6;
        ctx.stroke();
      }
      inked = true;
    }
  }

  /** The button of the step, on its way to a place: it stays in sight while everything around it changes. */
  function press({ x, y }: Rung, to: DOMRect, t: number, alpha: number) {
    if (alpha <= 0.01) return;
    const from = boxOf(pill);
    const [w, h] = [mix(from.width, to.width, t), mix(from.height, to.height, t)];
    const [cx, cy] = [mix(x, to.left + to.width / 2, t), mix(y, to.top + to.height / 2, t)];
    button('Play', cx, cy, w, h, alpha);
  }
  function button(text: string, x: number, y: number, w: number, h: number, alpha = 1, color = TEAL) {
    ctx.globalAlpha = alpha;
    ctx.beginPath();
    ctx.roundRect(x - w / 2, y - h / 2, w, h, h / 2);
    ctx.fillStyle = `rgb(${color})`;
    ctx.fill();
    ctx.font = `700 ${(h * 0.52).toFixed(1)}px "Inter Variable", system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#042f2a';
    ctx.fillText(text, x, y + 1);
    ctx.globalAlpha = 1;
    inked = true;
  }

  /** Moves a place from where it is large to where it is small. */
  function carry(place: Place, t: number) {
    const { large, small, object, mini } = place;
    if (t <= 0 || t >= 1) {
      if (place.way) {
        object.style.transform = '';
        large.el.style.removeProperty('--st-fore');
        mini.style.opacity = '';
        place.way = undefined;
      }
      if (t <= 0) return fade(small, 0);
      fade(large, 0);
      return fade(small, 1);
    }
    if (!place.way) {
      const [a, b] = [boxOf(object), boxOf(mini)];
      place.way = { x: b.left - a.left, y: b.top - a.top, w: b.width / a.width, h: b.height / a.height };
    }
    const { x, y, w, h } = place.way;
    const m = ease(t);
    object.style.transform = `translate(${(x * m).toFixed(2)}px,${(y * m).toFixed(2)}px) scale(${mix(1, w, m).toFixed(4)},${mix(1, h, m).toFixed(4)})`;
    large.el.style.setProperty('--st-fore', (1 - ease(t / 0.35)).toFixed(3));
    fade(large, 1 - ease((t - 0.9) / 0.1));
    fade(small, ease((t - 0.55) / 0.35));
    mini.style.opacity = ease((t - 0.82) / 0.1).toFixed(3);
  }

  function stage(above: number, left: number) {
    const lit = (from: number) => ease((p - from) / 0.13);
    const shown = [1 - lit(SPLIT + 0.1), lit(SPLIT + 0.25) - lit(SHRINK + 0.1), lit(SHRINK + 0.25)];
    words.forEach((el, i) => {
      if (said[i] === shown[i]) return;
      said[i] = shown[i];
      el.style.opacity = shown[i].toFixed(3);
      el.style.transform = shown[i] === 1 ? '' : `translateY(${((1 - shown[i]) * 14).toFixed(1)}px)`;
    });
    at(p < SPLIT + 0.24 ? 0 : p < SHRINK + 0.24 ? 1 : 2);
    const open = [p < SPLIT + 0.46, p > SPLIT + 0.1 && p < SHRINK + 0.8, p > SHRINK];
    views.forEach((view, i) => {
      if (view.hasAttribute('data-on') !== open[i]) view.toggleAttribute('data-on', open[i]);
      if (view.inert !== (i !== active)) view.inert = i !== active;
    });

    // The steps come out of the strand, and go back into it. Only "Press Play" stays.
    if (open[0])
      for (const part of steps) {
        const comes = part.late ? pinned : clamp((p - fills - part.order * 0.055) / FLIGHT);
        const goes = part === play ? 0 : clamp((p - SPLIT - leaving.indexOf(part) * 0.03) / 0.3);
        if (part.late && pinned === 0) continue;
        if (comes > 0) give(part.rung, comes * 3);
        if (goes > 0) fly(part, source(part.back, left, above), 1 - goes);
        else if (comes <= 0) fade(part, 0);
        else if (comes < 1) fly(part, source(part.rung, left, above), comes);
        else fade(part, 1);
        // Its new place in the strand is free until it is there.
        if (part !== play) give(part.back, 1 - ease((goes - 0.75) / 0.25));
      }
    else for (const part of steps) give(part.rung, 1);

    // The step becomes five rungs, and each of them a place where somebody can press it.
    if (open[1]) {
      const step = boxOf(play.form);
      const folds = clamp((p - SPLIT - 0.17) / 0.16);
      if (open[0] && folds > 0) fly(play, flat(step), 1 - folds, 1 - ease((folds - 0.8) / 0.2));
      const appears = ease((p - SPLIT - 0.25) / 0.06);
      const coil = places.map(({ large }, order) => {
        const from = slot(order, step);
        const comes = clamp((p - SPLIT - 0.27 - order * 0.04) / FLIGHT);
        if (comes < 1) fly(large, from, comes, appears);
        else fade(large, 1);
        return { rung: from, alpha: appears * (1 - ease(comes / 0.3)) };
      });
      rails(coil, step.width * 0.42);
      // The button is there all the time: one in the step, then one on each rung, then one in each place.
      if (folds > 0) {
        const home = flat(boxOf(pill));
        const apart = ease((p - SPLIT - 0.2) / 0.12);
        places.forEach(({ button }, order) => {
          const comes = clamp((p - SPLIT - 0.27 - order * 0.04) / FLIGHT);
          press(blend(home, coil[order].rung, apart), boxOf(button), ease(comes / 0.78), 1 - ease((comes - 0.8) / 0.2));
        });
      }
    }

    // The places get small and go to where the films arrive, and the strand brings the cells.
    places.forEach((place, order) => carry(place, clamp((p - SHRINK - order * 0.03) / 0.5)));
    for (const part of cells) {
      const comes = clamp((p - CELLS - part.order * 0.04) / FLIGHT);
      if (comes > 0) give(part.rung, comes * 3);
      if (comes <= 0) fade(part, 0);
      else if (comes < 1) fly(part, source(part.rung, left, above), comes);
      else fade(part, 1);
    }
  }

  /** Which stop the menu shows. */
  function at(stop: number) {
    if (stop === active) return;
    active = stop;
    links.forEach((link, i) =>
      i === stop ? link.setAttribute('aria-current', 'step') : link.removeAttribute('aria-current')
    );
  }

  /** The stops under each other: a part opens when it comes up the screen. */
  function flow(above: number, left: number) {
    // The players open together, so that somebody sees the cells above them and all that goes between the two.
    const { top: row, height: high } = boxOf(places[0].small.form);
    for (const part of parts) {
      const box = boxOf(part.form);
      const last = part.stop === 2 && part.order >= places[0].small.order;
      const y = last ? row + high / 2 : box.top + Math.min(box.height / 2, 90) + (part.order % 3) * 14;
      const up = clamp((0.96 * height - y) / (0.27 * height));
      const t = part.late ? Math.min(up, pinned) : up;
      if (t > 0 && t < 1) fly(part, source(part.rung, left, above), t);
      else fade(part, t);
      if (t > 0 && y > -height) give(part.rung, t * 3);
    }
  }

  /** Which beats are over, from how far each stop has come up. */
  function beats() {
    if (staged) return BEAT_AT.filter((when) => p >= when).length;
    const up = (view: HTMLElement) => {
      const box = boxOf(view);
      return (0.72 * height - box.top) / box.height;
    };
    const second = up(views[1]);
    // The cells start when the players stand under them, and go on until those are far down again.
    const { top: row } = boxOf(places[0].small.form);
    runs = places.every(({ small }) => small.was === '') || (runs && row < 0.9 * height);
    // The PIN step is there from the start, so that nothing under it moves while somebody reads.
    return 1 + 5 * Number(second > 0.42) + Number(runs);
  }

  /** What goes between the cells and the players: the films to pick from, each press, and each film. */
  function run({ shelf, trips, films }: ReturnType<typeof show.work>, now: number) {
    const box = (mark: string, id: string) => boxOf(one(`[data-${mark}="${id}"] [data-form]`));
    const [titles, checks, video] = ['titles', 'play', 'video'].map((id) => box('cell', id));
    const ends = [...places].map(({ small }) => small.el.dataset.end!);
    const beside = box('end', ends[0]).left > video.right;
    const calmly = calm.matches;

    /** The line for the presses. It runs under the cells, or on a phone at their left, and to every player. */
    const line = (place: string, cell: DOMRect): Dot[] => {
      const end = box('end', place);
      if (beside) {
        const [y, x, low] = [end.top + end.height * 0.7, end.left - 20, checks.bottom + 24];
        const middle = cell.left + cell.width / 2;
        return [
          [end.left, y],
          [x, y],
          [x, low],
          [middle, low],
          [middle, cell.bottom],
        ];
      }
      const [x, y, side] = [end.left + end.width * 0.3, end.top - 5, checks.left - 6];
      return [
        [x, end.top],
        [x, y],
        [side, y],
        [side, cell.top + cell.height / 2],
        [cell.left, cell.top + cell.height / 2],
      ];
    };
    const trace = (dots: Dot[]) => {
      ctx.moveTo(...dots[0]);
      for (let i = 1; i < dots.length - 1; i++) {
        const [a, b, c] = [dots[i - 1], dots[i], dots[i + 1]];
        const short = Math.min(Math.hypot(b[0] - a[0], b[1] - a[1]), Math.hypot(c[0] - b[0], c[1] - b[1]));
        ctx.arcTo(...b, ...c, Math.min(9, short / 2));
      }
      ctx.lineTo(...dots.at(-1)!);
    };
    const along = (dots: Dot[], t: number): Dot => {
      const far = dots.slice(1).map((dot, i) => Math.hypot(dot[0] - dots[i][0], dot[1] - dots[i][1]));
      let left = clamp(t) * far.reduce((sum, length) => sum + length, 0);
      const i = far.findIndex((length, at) => left <= length || at === far.length - 1 || ((left -= length), false));
      const part = far[i] ? left / far[i] : 0;
      return [mix(dots[i][0], dots[i + 1][0], part), mix(dots[i][1], dots[i + 1][1], part)];
    };
    const stroke = (color: string, size: number) => {
      ctx.strokeStyle = color;
      ctx.lineWidth = size;
      ctx.stroke();
    };
    const dot = ([x, y]: Dot, size: number, color: string) => {
      ctx.beginPath();
      ctx.arc(x, y, size, 0, 7);
      ctx.fillStyle = color;
      ctx.fill();
    };
    inked = true;

    // Everything goes behind the players and the cells that stand in its way.
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, -height, width, height * 3);
    for (const { el, form, hex } of parts) {
      if (el.dataset.end === undefined && !hex) continue;
      const { left, top, width: w, height: h } = boxOf(form);
      if (!hex) ctx.rect(left, top, w, h);
      else {
        ctx.moveTo(left, top + h / 2);
        for (const [x, y] of [
          [0.25, 0],
          [0.75, 0],
          [1, 0.5],
          [0.75, 1],
          [0.25, 1],
        ])
          ctx.lineTo(left + w * x, top + h * y);
        ctx.closePath();
      }
    }
    ctx.clip('evenodd');

    ctx.beginPath();
    trace(line(ends[0], titles));
    for (const place of ends) trace(line(place, checks));
    stroke(`rgba(${TEAL},0.2)`, 1.2);

    for (const [place, since] of films) {
      const end = box('end', place);
      const grown = calmly ? 1 : clamp((now - since) / 700);
      const a: Dot = beside
        ? [video.right - 4, video.top + video.height / 2]
        : [video.left + video.width / 2, video.bottom - 4];
      const b: Dot = beside ? [end.left, end.top + end.height * 0.4] : [end.left + end.width * 0.6, end.top];
      const far = beside ? (b[0] - a[0]) * 0.55 : (b[1] - a[1]) * 0.55;
      const c: Dot = beside ? [a[0] + far, a[1]] : [a[0], a[1] + far];
      const d: Dot = beside ? [b[0] - far, b[1]] : [b[0], b[1] - far];
      ctx.beginPath();
      ctx.moveTo(...a);
      ctx.bezierCurveTo(...c, ...d, ...b);
      stroke(`rgba(${TEAL},${(0.36 * grown).toFixed(3)})`, 2 + RATE[place] / 10);
      const many = 3 + Math.round(RATE[place] / 5);
      const run = (now - since) / 1900;
      for (let k = 0; k < many; k++) {
        // The first ones set out from the cell when the film starts.
        if (!calmly && run < k / many) continue;
        const t = calmly ? (k + 0.5) / many : (run - k / many) % 1;
        dot(
          [0, 1].map(
            (i) => (1 - t) ** 3 * a[i] + 3 * (1 - t) ** 2 * t * c[i] + 3 * (1 - t) * t ** 2 * d[i] + t ** 3 * b[i]
          ) as Dot,
          2.4,
          'rgb(190,255,244)'
        );
      }
    }
    if (shelf) {
      ends.forEach((place, i) => {
        const way = line(place, titles).reverse();
        for (const k of [0, 1, 2]) {
          const t = ((now - shelf) / SHELF - i * 0.05 - k * 0.07) / 0.66;
          if (t <= 0 || t >= 1) continue;
          const [x, y] = along(way, ease(t));
          ctx.fillStyle = COVERS[(i * 2 + k) % COVERS.length];
          ctx.beginPath();
          ctx.roundRect(x - 6, y - 8.5, 12, 17, 2.5);
          ctx.fill();
        }
      });
    }
    ctx.restore();

    for (const { place, leg, since, lasts } of trips) {
      const t = clamp((now - since) / lasts);
      const way = line(place, checks);
      if (leg === 'send') {
        // Play says yes to Video.
        const [from, to]: Dot[] = beside
          ? [
              [checks.right, checks.top + checks.height / 2],
              [video.left, video.top + video.height / 2],
            ]
          : [
              [checks.left + checks.width / 2, checks.bottom],
              [video.left + video.width / 2, video.top],
            ];
        const at: Dot = [mix(from[0], to[0], ease(t)), mix(from[1], to[1], ease(t))];
        dot(at, 9, `rgba(${TEAL},0.25)`);
        dot(at, 5, `rgb(${TEAL})`);
        continue;
      }
      if (leg !== 'check') {
        ctx.beginPath();
        trace(way);
        stroke(`rgba(${leg === 'back' ? WARN : TEAL},${(0.75 * Math.min(1, (1 - t) * 4)).toFixed(3)})`, 2);
      }
      const at = along(way, leg === 'ask' ? ease(t) : leg === 'back' ? 1 - ease(t) : 1);
      const alpha = leg === 'check' ? 1 - ease(t / 0.3) : Math.min(1, t * 8);
      if (leg === 'back') button('No', ...at, 34, 20, alpha, WARN);
      else button('Play', ...at, 44, 20, alpha);
    }
  }

  function tick(now: number) {
    frame = 0;
    const passed = Math.min(now - before, 50);
    before = now;
    look();
    const [box, base] = [boxOf(track), boxOf(page)];
    const goal = -box.top / height;
    p = Number.isNaN(p) || Math.abs(goal - p) > 1.5 ? goal : mix(p, goal, 1 - 0.8 ** (passed / 16.7));
    if (Math.abs(goal - p) < 0.0006) p = goal;
    const near = box.top < height * 1.3 && box.bottom > -height * 0.3;

    if (inked) ctx.clearRect(0, 0, width, tall);
    inked = false;
    gone.clear();
    let top = 0;
    if (!staged) {
      top = Math.round(Math.min(Math.max(-box.top - (tall - height) / 2, 0), track.offsetHeight - tall));
      canvas.style.transform = `translateY(${top}px)`;
    }
    ctx.save();
    ctx.translate(-box.left, -(staged ? boxOf(canvas).top : box.top + top));

    let moves = p !== goal;
    // The menu says which stop is under the settings.
    if (!staged) at(Math.max(0, views.filter((view) => boxOf(view).top < height * 0.5).length - 1));
    if (!calm.matches) {
      if (near) show.play(beats());
      const want = Number(show.pin());
      if (pinned !== want) {
        // It leaves from the rung beside it, wherever the page is now.
        const step = steps.find(({ late }) => late)!;
        if (pinned === 0 || pinned === 1) {
          const { top: y } = boxOf(step.form);
          step.rung = strand?.nearest(y - base.top + 30) ?? 0;
        }
        pinned = near ? clamp(pinned + Math.sign(want - pinned) * (passed / 850)) : want;
        moves = true;
      }
      if (staged) stage(base.top, base.left);
      else flow(base.top, base.left);
      strand?.give(new Map(gone));
      if (near && steps.every(({ late, was }) => late || was === '')) show.walk();
    }
    // It all runs when the cells and the players stand.
    const there =
      near &&
      (!staged || active === 2) &&
      parts.every(({ stop, form, el, was }) => stop !== 2 || !(form.dataset.form === 'hex' || el.dataset.end) || !was);
    const work = there ? show.work() : undefined;
    if (work) run(work, now);
    const busy = work && (work.films.length > 0 || work.trips.length > 0 || work.shelf > 0);
    ctx.restore();
    if (moves || (busy && !calm.matches)) ask();
  }
  const ask = () => {
    frame ||= requestAnimationFrame(tick);
  };

  const listening = new AbortController();
  const { signal } = listening;
  const again = () => {
    for (const place of places) carry(place, 0);
    for (const part of parts) fade(part, 1);
    for (const el of words) el.style.cssText = '';
    said = [];
    for (const view of views) {
      view.inert = false;
      view.toggleAttribute('data-on', true);
    }
    if (calm.matches) show.still();
    measure();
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
  calm.addEventListener('change', again, { signal });
  let size = '';
  const sizes = new ResizeObserver(() => {
    // The address bar of a phone comes and goes, and that is no new size.
    const now = `${track.clientWidth} ${wide.matches ? innerHeight : track.offsetHeight}`;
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
  show.play(0, true);
  again();
}
