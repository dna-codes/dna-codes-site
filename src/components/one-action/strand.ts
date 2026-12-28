// The motion of OneAction.astro, and its demo.
//
// The strand is two rails with rungs. Where a surface stands, the rails lie flat and wide, and the
// parts of the Action sit on the rungs between them. Between two surfaces the strand winds up, from
// the top down, and opens again as the next one. The place on the page decides everything, so a
// reader can stop, go back, or jump, and nothing here touches their scrolling.

/** The same question as the stage's media query in one-action.css. Change both. */
const MAY = '(prefers-reduced-motion: no-preference) and (scripting: enabled)';
const PLAYS = `${MAY} and (min-height: 620px), ${MAY} and (min-height: 540px) and (min-width: 900px)`;

const STEP = 6; // The strand is worked out every 6 pixels.
const GAP = 11; // From a card to its rails.
const TURN = 230; // The height of one full turn.
const RUNG = 23;
const REACH = 96; // How far past a card the rails come together again.
const TEAL = [45, 212, 191];
const PAGE = [10, 15, 30];
const PANEL = [16, 24, 43];

const clamp = (t: number) => Math.min(1, Math.max(0, t));
const ease = (t: number) => clamp(t) ** 2 * (3 - 2 * clamp(t));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const blend = (a: number[], b: number[], t: number) => `rgb(${a.map((v, i) => Math.round(mix(v, b[i], t))).join()})`;
const teal = (alpha: number) => `rgb(${TEAL.join()},${alpha.toFixed(3)})`;

interface Row {
  el: HTMLElement;
  y: number;
}
/** Where a surface stands on the stage. */
interface Shape {
  el: HTMLElement;
  x: number;
  half: number;
  top: number;
  bottom: number;
  rows: Row[];
  rungs: { y: number; label: string }[];
}
/** The strand at one height: its half width, how far it has turned, and how open it is. */
interface Slice {
  wide: number;
  turn: number;
  open: number;
}

export function mount(root: HTMLElement) {
  const strand = playStrand(root);
  playPress(root, strand.pulse);
}

function playStrand(root: HTMLElement) {
  const track = root.querySelector<HTMLElement>('[data-track]')!;
  const canvas = root.querySelector<HTMLCanvasElement>('[data-strand]')!;
  const ctx = canvas.getContext('2d')!;
  const surfaces = [...root.querySelectorAll<HTMLElement>('[data-surface]')];
  const words = [...root.querySelectorAll<HTMLElement>('[data-words]')];
  const links = [...root.querySelectorAll<HTMLAnchorElement>('.oa-nav a')];
  const plays = matchMedia(PLAYS);
  const last = surfaces.length - 1;

  let shapes: Shape[] = [];
  let width = 0;
  let height = 0;
  let pinned: number[] = []; // Where the words end when they stick.
  let small = false;
  let at = NaN; // Where the picture is, in steps. It follows the page closely, so a wheel does not jerk it.
  let frame = 0;
  let pulse: { y: number; from: number } | undefined;

  function measure() {
    for (const { rows } of shapes) for (const { el } of rows) el.style.cssText = '';
    const stage = canvas.getBoundingClientRect();
    width = stage.width;
    height = stage.height;
    small = innerWidth < 900;
    const dpr = Math.min(devicePixelRatio || 1, 2);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    pinned = words.map((el) => parseFloat(getComputedStyle(el).top) + el.offsetHeight);
    shapes = surfaces.map((el) => {
      // The canvas and the surfaces stick at the same height, so one can be measured by the other.
      const top = el.getBoundingClientRect().top;
      const card = el.querySelector<HTMLElement>('[data-card]')!.getBoundingClientRect();
      const x = card.left - stage.left + card.width / 2;
      const rungs: Shape['rungs'] = [];
      const rows = [...el.querySelectorAll<HTMLElement>('[data-rung], [data-row]')].map((row) => {
        const box = row.getBoundingClientRect();
        const y = box.top - top + box.height / 2;
        if (row.dataset.rung !== undefined) rungs.push({ y, label: row.dataset.rung });
        row.style.transformOrigin = `${x + stage.left - box.left}px 50%`;
        return { el: row, y };
      });
      return { el, x, half: card.width / 2 + GAP, top: card.top - top, bottom: card.bottom - top, rows, rungs };
    });
  }

  /** The step that the page is at: 0 when the stage sticks, and 1 more for each row of the track. */
  const place = () => {
    const box = track.getBoundingClientRect();
    return -box.top / (box.height / surfaces.length);
  };

  function draw(step: number) {
    // Before the first surface the strand is wound, and the Action comes out of it.
    const k = Math.min(last, Math.max(-1, Math.floor(step)));
    const [from, to] = small ? [0.46, 0.94] : [0.34, 0.8];
    const p = k === last ? 0 : k < 0 ? 0.5 + clamp((step + 0.62) / 0.5) / 2 : clamp((step - k - from) / (to - from));
    const before = p < 0.5 && k >= 0;
    const shape = shapes[before ? k : k + 1];
    const other = shapes[before ? Math.min(last, k + 1) : Math.max(0, k)];
    const x = before ? mix(shape.x, other.x, ease(p * 1.4 - 0.2)) : mix(other.x, shape.x, ease(p * 1.4 - 0.2));

    /** Where the words of a step end, at most as low as they end when they stick. */
    const ends = (i: number) =>
      Math.min(words[i].getBoundingClientRect().bottom - canvas.getBoundingClientRect().top, pinned[i]);
    const veil = small
      ? mix(ends(Math.max(0, k)), ends(Math.min(last, k + 1)), ease(p * 1.3 - 0.15))
      : step < 1
        ? ends(0)
        : 0;

    /** How open the strand is at a height on the card. It winds and unwinds from the top down. */
    const openAt = (v: number) => (before ? 1 - ease(p * 2.8 - 0.4 * v) : ease((p - 0.5) * 2.8 - 0.4 * v));
    const thin = small ? 34 : 44;
    const count = Math.ceil(height / STEP) + 1;
    const middle = Math.round((shape.top + shape.bottom) / 2 / STEP);
    const slices: Slice[] = Array.from({ length: count }, (_, i) => {
      const y = i * STEP;
      const past = Math.max(shape.top - y, y - shape.bottom, 0);
      const open = openAt(clamp((y - shape.top) / (shape.bottom - shape.top))) * (1 - ease(past / REACH));
      return { open, wide: mix(thin, shape.half, open), turn: 0 };
    });
    // A flat stretch does not turn. The rest of the strand turns away from it, up and down.
    const pitch = (STEP * 2 * Math.PI) / TURN;
    const settled = Math.PI * (k + ease(p));
    slices[middle].turn = settled;
    for (let i = middle + 1; i < count; i++) slices[i].turn = slices[i - 1].turn + pitch * (1 - slices[i].open);
    for (let i = middle - 1; i >= 0; i--) slices[i].turn = slices[i + 1].turn - pitch * (1 - slices[i].open);
    const slice = (y: number): Slice => {
      const i = Math.min(count - 2, Math.max(0, Math.floor(y / STEP)));
      const t = clamp(y / STEP - i);
      const [a, b] = [slices[i], slices[i + 1]];
      return { open: mix(a.open, b.open, t), wide: mix(a.wide, b.wide, t), turn: mix(a.turn, b.turn, t) };
    };

    // --- The surface ---
    const resting = p === 0 || p === 1;
    surfaces.forEach((el) => el.toggleAttribute('data-on', el === shape.el));
    shape.el.style.setProperty('--oa-panel', String(before ? 1 - ease(p / 0.07) : ease((p - 0.93) / 0.07)));
    for (const { el, y } of shape.rows) {
      const { wide, turn } = slice(y);
      const seen = (Math.abs(Math.cos(turn)) * wide) / shape.half;
      el.style.transform = resting ? '' : `translateX(${(x - shape.x).toFixed(1)}px) scaleX(${seen.toFixed(4)})`;
      el.style.opacity = resting ? '' : ease((seen - 0.35) / 0.45).toFixed(3);
    }

    // --- The strand ---
    ctx.clearRect(0, 0, width, height);
    // The panel, as a ribbon between the rails.
    if (!resting)
      slices.forEach(({ open, wide, turn }, i) => {
        if (open < 0.02) return;
        const reach = Math.abs(Math.cos(turn)) * wide;
        ctx.fillStyle = blend(PAGE, PANEL, open);
        ctx.fillRect(x - reach, i * STEP, reach * 2, STEP + 1);
      });
    for (const side of [1, -1]) {
      for (let i = 1; i < count; i++) {
        const [a, b] = [slices[i - 1], slices[i]];
        ctx.beginPath();
        ctx.moveTo(x + side * Math.cos(a.turn) * a.wide, (i - 1) * STEP);
        ctx.lineTo(x + side * Math.cos(b.turn) * b.wide, i * STEP);
        ctx.strokeStyle = teal(mix(0.42 + 0.3 * side * Math.sin(b.turn), 0.7, b.open));
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
    }

    const nodes: { x: number; y: number; near: number; size: number; bright: number }[] = [];
    const rung = (y: number, alpha: number, size: number, bright: number) => {
      const { open, wide, turn } = slice(y);
      const reach = Math.cos(turn) * wide;
      const line = (from: number, to: number, strength: number) => {
        ctx.beginPath();
        ctx.moveTo(x + from, y);
        ctx.lineTo(x + to, y);
        ctx.strokeStyle = teal(strength * (0.35 + 0.4 * Math.abs(Math.cos(turn)) + bright * 0.25));
        ctx.lineWidth = bright ? 2 : 1.2;
        ctx.stroke();
      };
      // On an open card a rung holds the row at its two ends, and does not cross the words.
      const hold = bright ? Math.sign(reach) * GAP : 0;
      line(hold - reach, reach - hold, alpha * (bright ? 1 - ease((open - 0.35) / 0.35) : 1));
      if (hold) for (const side of [1, -1]) line(side * (reach - hold), side * reach, alpha);
      const near = Math.sin(turn);
      if (alpha > 0.05)
        nodes.push(
          { x: x + reach, y, near, size: size * alpha, bright },
          { x: x - reach, y, near: -near, size: size * alpha, bright }
        );
    };
    // The strand runs with the page. On a surface, only the rungs of the Action are left.
    const run = (((-step * 210) % RUNG) + RUNG) % RUNG;
    for (let y = run - RUNG; y < height + RUNG; y += RUNG) rung(y, ease(1 - slice(y).open * 1.6), 4, 0);

    // The rungs of the Action go with it, from surface to surface, with their names.
    const travel = ease(p * 1.3 - 0.15);
    const [here, next] = before ? [shape, other] : [other, shape];
    const most = Math.max(here.rungs.length, next.rungs.length);
    const roomAtRest = shape.x - shape.half > 78;
    ctx.font = '500 13px "Inter Variable", system-ui, sans-serif';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    for (let i = 0; i < most; i++) {
      const [a, b] = [here.rungs[i], next.rungs[i]];
      const y = mix((a ?? b).y, (b ?? a).y, travel);
      rung(y, k < 0 ? ease(p * 2 - 0.9) : 1, 5.5, 1);
      const label = (before ? a : b)?.label;
      if (!label) continue;
      const { open, wide } = slice(y);
      const alpha = Math.max(roomAtRest ? open : 0, ease(1 - open * 1.8)) * (k < 0 ? open : 1);
      ctx.fillStyle = `rgb(160,174,196,${alpha.toFixed(3)})`;
      ctx.fillText(label, x - wide - 16, y);
    }

    nodes.sort((a, b) => a.near - b.near);
    for (const { x: nx, y, near, size, bright } of nodes) {
      ctx.beginPath();
      ctx.arc(nx, y, Math.max(0.5, size * (1 + near * 0.4)), 0, 7);
      ctx.fillStyle = blend(PAGE, TEAL, bright ? 0.75 + near * 0.25 : 0.35 + 0.5 * ((near + 1) / 2) ** 2);
      ctx.fill();
      ctx.strokeStyle = teal(0.55 + 0.35 * near);
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }

    // The strand stands back behind words that are over it: the first ones, and all of them on a phone.
    if (veil > 0) {
      const soft = ctx.createLinearGradient(0, veil - 8, 0, veil + 44);
      soft.addColorStop(0, '#000');
      soft.addColorStop(1, 'transparent');
      ctx.globalCompositeOperation = 'destination-out';
      ctx.fillStyle = soft;
      ctx.fillRect(0, 0, width, veil + 44);
      ctx.globalCompositeOperation = 'source-over';
    }

    // A press runs along the rails, from its own rung to all the others.
    if (pulse) {
      const t = (performance.now() - pulse.from) / 750;
      for (const way of [-1, 1]) {
        const y = pulse.y + way * ease(t) * (shape.bottom - shape.top);
        if (y < shape.top - REACH || y > shape.bottom + REACH) continue;
        const { wide, turn } = slice(y);
        for (const side of [1, -1]) {
          ctx.beginPath();
          ctx.arc(x + side * Math.cos(turn) * wide, y, 5 + 4 * (1 - t), 0, 7);
          ctx.fillStyle = teal(0.95 * (1 - t * 0.5));
          ctx.shadowColor = teal(1);
          ctx.shadowBlur = 18;
          ctx.fill();
          ctx.shadowBlur = 0;
        }
      }
      if (t >= 1) pulse = undefined;
    }

    // --- The words and the links ---
    const current = before || k === last ? k : p === 0 ? k : k + 1;
    const leaving = small ? 1 - ease(p / 0.3) : 1 - ease((p - 0.25) / 0.3);
    const coming = small ? ease((p - 0.72) / 0.28) : ease((p - 0.5) / 0.3);
    words.forEach((el, i) => {
      // On a phone the words stand over the strand, so only one of them is seen at a time. On a wide
      // screen that is so between the first two, while the strand moves out of the middle.
      const alone = k >= 0 && !resting && (small || k === 0);
      const seen = !alone ? 1 : i === k ? leaving : i === k + 1 ? coming : 0;
      el.style.setProperty('--oa-words', (small && !alone && k >= 0 && i !== current ? 0 : seen).toFixed(3));
    });
    links.forEach((link, i) => {
      if (i === current) link.setAttribute('aria-current', 'step');
      else link.removeAttribute('aria-current');
    });
  }

  function tick() {
    frame = 0;
    const goal = place();
    // Far from the stage there is nothing to see.
    if (goal < -1.2 || goal > surfaces.length + 0.2) return;
    at = Number.isNaN(at) || Math.abs(goal - at) > 1.5 ? goal : mix(at, goal, 0.24);
    if (Math.abs(goal - at) < 0.0008) at = goal;
    draw(at);
    if (at !== goal || pulse) ask();
  }
  const ask = () => {
    frame ||= requestAnimationFrame(tick);
  };

  let listening: AbortController | undefined;
  function change() {
    listening?.abort();
    cancelAnimationFrame(frame);
    frame = 0;
    if (!plays.matches) {
      // Back to the still pictures.
      delete root.dataset.playing;
      for (const { el, rows } of shapes) {
        el.style.cssText = '';
        for (const row of rows) row.el.style.cssText = '';
      }
      words.forEach((el) => el.style.removeProperty('--oa-words'));
      return;
    }
    root.dataset.playing = '';
    listening = new AbortController();
    const { signal } = listening;
    const again = () => {
      measure();
      ask();
    };
    addEventListener('scroll', ask, { passive: true, signal });
    const sizes = new ResizeObserver(again);
    sizes.observe(canvas);
    signal.addEventListener('abort', () => sizes.disconnect());
    // Rows are measured in the site's own font.
    void document.fonts?.ready.then(() => !signal.aborted && again());
    // ClientRouter swaps the page without a reload.
    document.addEventListener('astro:before-swap', () => listening?.abort(), { once: true, signal });
    again();
  }
  plays.addEventListener('change', change);
  change();

  return {
    /** Runs a press along the strand. Gives how long it takes to reach each row, in milliseconds. */
    pulse(row: HTMLElement): (other: HTMLElement) => number {
      const shape = shapes[last];
      const y = shape?.rows.find(({ el }) => el === row)?.y;
      if (!plays.matches || y === undefined) return () => 0;
      pulse = { y, from: performance.now() };
      ask();
      const span = shape.bottom - shape.top;
      return (other) => 750 * Math.sqrt(Math.abs((shape.rows.find(({ el }) => el === other)?.y ?? y) - y) / span / 2);
    },
  };
}

/** The demo: press the Action on any surface, and each of them answers in its own words. */
function playPress(root: HTMLElement, pulse: (row: HTMLElement) => (other: HTMLElement) => number) {
  const press = root.querySelector<HTMLElement>('[data-press]')!;
  const places = [...press.querySelectorAll<HTMLElement>('[data-place]')];
  const buttons = places.map((row) => row.querySelector<HTMLButtonElement>('[data-do]')!);
  const said = places.map((row) => row.querySelector<HTMLElement>('[data-said]')!);
  const approve = press.querySelector<HTMLButtonElement>('[data-approve]')!;
  const lead = press.querySelector<HTMLElement>('[data-lead]')!;
  const live = press.querySelector<HTMLElement>('[data-live]')!;
  const leadRow = approve.closest<HTMLElement>('[data-rung]')!;
  const [ready, idle] = [said[0].textContent!, lead.textContent!];

  /** Each row changes when the press reaches it. */
  function tell(from: HTMLElement, state: 'held' | 'done') {
    const reach = pulse(from);
    const spoken = [...said, lead];
    spoken.forEach((el, i) =>
      setTimeout(
        () => {
          el.textContent = el.dataset[state]!;
          el.dataset.now = state;
        },
        reach(places[i] ?? leadRow)
      )
    );
    press.dataset.state = state;
    live.textContent = state === 'held' ? `${said[0].dataset.held} ${lead.dataset.held}` : said[0].dataset.done!;
  }

  buttons.forEach((button, i) =>
    button.addEventListener('click', () => {
      tell(places[i], 'held');
      buttons.forEach((one) => (one.disabled = true));
      approve.disabled = false;
      // The pressed button is off now, so a keyboard goes on from the next thing to do.
      approve.focus({ preventScroll: true });
    })
  );
  approve.addEventListener('click', () => {
    if (press.dataset.state === 'held') {
      tell(leadRow, 'done');
      approve.textContent = 'Start again';
      return;
    }
    press.dataset.state = 'ready';
    said.forEach((el) => (el.textContent = ready));
    lead.textContent = idle;
    [...said, lead].forEach((el) => delete el.dataset.now);
    live.textContent = '';
    approve.textContent = 'Approve';
    buttons.forEach((one) => (one.disabled = false));
    buttons[0].focus({ preventScroll: true });
    approve.disabled = true;
  });
}
