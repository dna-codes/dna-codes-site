// What the tour of StudioTour.astro can do: the rule, the PIN step, six places to press Watch, and a deploy.
//
// The scroll plays it, press by press, and forgets it again on the way back. As soon as somebody changes a
// thing themselves, the scroll leaves that thing to them. Every press gets the answer that the platform's
// rule engine gave, from src/data/starflix/recorded.json.

type State = 'ready' | 'pin' | 'on' | 'refused';
interface Rules {
  [limit: string]: { says: string; answers: { allowed: boolean; policy?: string }[] };
}

const COUNT: Record<number, string> = { 1: 'One screen', 2: 'Two screens', 4: 'Four screens' };
const NAMES: Record<string, string> = {
  tv: 'The TV',
  phone: 'The phone',
  web: 'The web page',
  voice: 'The speaker',
  agent: 'The agent',
  api: 'Your code',
};
/** What a place gets, in megabits a second. */
export const RATE: Record<string, number> = { tv: 25, phone: 4, web: 8, voice: 16, agent: 16, api: 6 };
const CELLS = ['titles', 'watch', 'video', 'agent-tools', 'screens'];

/** The scroll's part, in the order in which it happens. */
const BEATS = ['pin', 'tv', 'phone', 'web', 'limit', 'voice', 'deploy'] as const;
/** How long each of them stays before the next one, so that somebody can see it happen. */
const HOLDS = [500, 900, 900, 2600, 1500, 900, 0];

export function demo(root: HTMLElement, changed: () => void) {
  const all = (query: string) => [...root.querySelectorAll<HTMLElement>(query)];
  const again = root.querySelector<HTMLElement>('[data-again]')!;
  const rules = JSON.parse(root.querySelector('[data-rules]')!.textContent!) as Rules;
  const voice = root.querySelector('[data-live]')!;
  const timers = new Map<string, ReturnType<typeof setTimeout>>();

  let beat = 0; // How many of the beats are over.
  let goal = 0; // How many the scroll has asked for.
  let next: ReturnType<typeof setTimeout> | undefined;
  /** What somebody changed themselves. */
  let own: { limit?: number; pin?: boolean; pressed?: string[]; deployed?: boolean } = {};
  let where = 'production';
  const shown: Record<string, State> = {};
  /** What a place becomes when its PIN is in. */
  const due = new Map<string, State>();
  const cells: Record<string, 'waiting' | 'starting' | 'running'> = {};
  let live: boolean | undefined; // What was asked of the cells.
  let walked = false; // If the work has gone through the steps yet.
  let hadPin: boolean | undefined;

  const over = (name: (typeof BEATS)[number]) => beat > BEATS.indexOf(name);
  const limit = () => own.limit ?? (over('limit') ? 4 : 2);
  const pin = () => own.pin ?? over('pin');
  const pressed = () => own.pressed ?? (['tv', 'phone', 'web', 'voice'] as const).filter(over);
  const running = () => where === 'staging' || CELLS.every((id) => cells[id] === 'running');

  /** The work goes through the steps, one after the other, and stops at the end. */
  function walk(from = 0, wait = 0) {
    walked = true;
    const steps = all('[data-step]').filter((step) => pin() || step.dataset.late === undefined);
    const go = (now: number) => {
      for (const step of all('[data-step]')) step.toggleAttribute('data-now', step === steps[now]);
      if (now < steps.length) later(() => go(now + 1), 850);
    };
    const later = (then: () => void, ms: number) => {
      clearTimeout(timers.get('walk'));
      timers.set('walk', setTimeout(then, ms));
    };
    later(() => go(from), wait);
  }

  /** Everybody who pressed Watch, in turn, under the rule as it is now. */
  function answers() {
    const result: Record<string, State> = {};
    let playing = 0;
    for (const place of pressed()) {
      const { allowed } = rules[limit()].answers[playing];
      result[place] = allowed ? 'on' : 'refused';
      if (allowed) playing++;
    }
    return { result, playing };
  }

  const says = (place: string, state: State) => {
    const rule = rules[limit()].says;
    if (place === 'voice')
      return { ready: 'Listening.', pin: 'What is your PIN?', on: 'Playing in the bedroom.', refused: rule }[state];
    if (place === 'agent')
      return { ready: '', pin: 'What is your PIN?', on: 'It is on the projector. Enjoy.', refused: rule }[state];
    return { ready: '', pin: 'PIN first', on: '200 started', refused: '403 screens-at-once' }[state];
  };

  function show(place: string, state: State) {
    shown[place] = state;
    for (const el of all(`[data-place="${place}"], [data-end="${place}"]`)) el.dataset.state = state;
    const card = root.querySelector<HTMLElement>(`[data-place="${place}"]`)!;
    const label = card.querySelector<HTMLElement>('[data-label]')!;
    const verb = card.querySelector<HTMLElement>('[data-do]')!.dataset.verb ?? 'Watch';
    label.textContent = { ready: verb, pin: 'Wait', on: 'Stop', refused: 'Retry' }[state];
    for (const el of card.querySelectorAll('.sf-no')) el.textContent = rules[limit()].says;
    for (const el of card.querySelectorAll('[data-says]')) el.textContent = says(place, state);
    for (const el of card.querySelectorAll('[data-tool]'))
      el.textContent = state === 'pin' ? 'movies-enter-pin' : 'movies-watch';
    rates();
  }

  function rates() {
    for (const [place, state] of Object.entries(shown))
      for (const el of all(`[data-end="${place}"] [data-rate]`)) {
        const text =
          state === 'on' ? (running() ? `${RATE[place]} Mb/s` : 'Waits') : state === 'refused' ? 'Refused' : 'Off';
        if (el.textContent !== text) el.textContent = text;
      }
  }

  /** Brings the page to what is true now. A place that starts asks for the PIN first, when there is one. */
  function sync(quick = false) {
    const { result, playing } = answers();
    root.dataset.pin = pin() ? 'on' : 'off';
    for (const el of all('[data-limit]')) el.setAttribute('aria-pressed', String(Number(el.dataset.limit) === limit()));
    for (const el of all('[data-pin][role="switch"]')) el.setAttribute('aria-checked', String(pin()));
    for (const el of all('[data-count="screens"]')) el.textContent = COUNT[limit()];
    for (const el of all('[data-count="limit"]')) el.textContent = String(limit());
    if (walked && pin() !== hadPin && !quick) walk(pin() ? 1 : 0, 450);
    hadPin = pin();
    again.hidden = Object.keys(own).length === 0;
    for (const place of Object.keys(NAMES)) {
      const next = result[place] ?? 'ready';
      if (next === (due.get(place) ?? shown[place])) {
        // The same answer, but maybe with other words: the rule has changed.
        if (next === 'refused' && !due.has(place)) show(place, next);
        continue;
      }
      clearTimeout(timers.get(place));
      due.delete(place);
      if (next === 'ready' || quick || !pin()) show(place, next);
      else {
        show(place, 'pin');
        due.set(place, next);
        timers.set(
          place,
          setTimeout(() => {
            due.delete(place);
            show(place, next);
            changed();
          }, 650)
        );
      }
    }
    deploy(own.deployed ?? over('deploy'), quick);
    changed();
    return playing;
  }

  function cell(id: string, state: (typeof cells)[string]) {
    cells[id] = state;
    paint();
  }
  function paint() {
    let up = 0;
    for (const id of CELLS) {
      const state = where === 'staging' ? 'running' : cells[id];
      if (state === 'running') up++;
      for (const el of all(`[data-cell="${id}"]`)) {
        el.dataset.state = state;
        el.querySelector('[data-status]')!.textContent = { waiting: 'Ready', starting: 'Starting', running: 'Running' }[
          state
        ];
      }
    }
    for (const el of all('[data-runs]')) el.toggleAttribute('data-idle', up < CELLS.length);
    for (const el of all('[data-running]')) el.textContent = `${up} of ${CELLS.length} cells running`;
    for (const el of all('[data-where]')) el.setAttribute('aria-pressed', String(el.dataset.where === where));
    rates();
    changed();
  }
  /** One cell after the other. */
  function deploy(on: boolean, quick = false) {
    if (live === on) return;
    live = on;
    CELLS.forEach((id, i) => {
      clearTimeout(timers.get(`cell ${id}`));
      if (!on || quick) return cell(id, on ? 'running' : 'waiting');
      cell(id, 'waiting');
      const later = (state: 'starting' | 'running', ms: number) =>
        timers.set(
          `cell ${id}`,
          setTimeout(() => {
            cell(id, state);
            if (state === 'starting') later('running', 520);
          }, ms)
        );
      later('starting', 120 + i * 230);
    });
  }

  function press(event: Event) {
    const button = (event.target as Element).closest<HTMLElement>('button');
    if (!button) return;
    const { do: place, limit: to, where: env } = button.dataset;
    if (place) {
      if (shown[place] === 'pin') return;
      const others = pressed().filter((id) => id !== place);
      // Who was refused has to ask again when a screen comes free.
      own.limit ??= limit();
      own.pressed = shown[place] === 'on' ? others.filter((id) => shown[id] === 'on') : [...others, place];
      const playing = sync();
      const { result } = answers();
      const what = { on: 'plays The Long Orbit', refused: `is refused. ${rules[limit()].says}`, ready: 'stops' }[
        (result[place] ?? 'ready') as 'on' | 'refused' | 'ready'
      ];
      voice.textContent = `${NAMES[place]} ${what}${what.endsWith('.') ? '' : '.'} ${playing} of ${limit()} playing.`;
    } else if (to) {
      own.limit = Number(to);
      const playing = sync();
      voice.textContent = `${rules[to].says} ${playing} playing.`;
    } else if (button.getAttribute('role') === 'switch') {
      own.pin = !pin();
      sync();
      voice.textContent = own.pin ? 'Enter the PIN is a step now.' : 'The PIN step is gone.';
    } else if (env) {
      where = env;
      paint();
    } else if (button.dataset.deploy !== undefined) {
      where = 'production';
      own.deployed = true;
      live = undefined;
      deploy(true);
      sync();
      voice.textContent = 'Five cells are starting in production.';
    } else if (button.dataset.again !== undefined) {
      own = {};
      where = 'production';
      sync();
      voice.textContent = 'The tour is as it was.';
      // The button is gone now, so the focus goes to the stop that is open.
      root.querySelector<HTMLElement>('[aria-current]')?.focus({ preventScroll: true });
    }
  }
  root.addEventListener('click', press);

  return {
    /** The scroll says how far the tour is. It goes on by itself, one beat after the other, until it is there. */
    play(to: number, quick = false) {
      if (to === goal && !quick) return;
      goal = to;
      clearTimeout(next);
      // On the way back, and past the places, there is nobody to watch it happen.
      const jump = quick || to < beat || to === BEATS.length;
      if (jump) beat = to === BEATS.length ? to - 1 : to;
      if (jump) sync(true);
      const step = () => {
        if (beat >= goal) return;
        beat++;
        sync();
        next = setTimeout(step, HOLDS[beat - 1]);
      };
      step();
    },
    /** The still picture: two screens play, the others meet the rule, and everything runs. */
    still() {
      beat = BEATS.length;
      own = { limit: 2 };
      sync(true);
      again.hidden = true;
    },
    pin,
    walk() {
      if (!walked) walk();
    },
    streams: () => (running() ? Object.keys(shown).filter((place) => shown[place] === 'on') : []),
    stop() {
      root.removeEventListener('click', press);
      clearTimeout(next);
      for (const timer of timers.values()) clearTimeout(timer);
    },
  };
}
