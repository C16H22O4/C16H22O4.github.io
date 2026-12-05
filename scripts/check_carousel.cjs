// Run the actual carousel controller with a virtual clock and DOM events.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(process.argv[2] || path.join(__dirname, '../app.js'), 'utf8');
const controller = source.slice(source.indexOf('function initHomeCarousel('), source.indexOf('async function loadCompetitionOptions('));

function fixture({ reduced = false, hovered = false, count = 2 } = {}) {
  let now = 0, nextId = 0;
  const animations = [];
  const tasks = new Map();
  const schedule = (fn, delay, repeat = false) => {
    const id = ++nextId;
    tasks.set(id, { fn, at: now + delay, delay, repeat });
    return id;
  };
  const advance = (ms) => {
    const end = now + ms;
    while (true) {
      const next = [...tasks].filter(([, task]) => task.at <= end).sort((a, b) => a[1].at - b[1].at)[0];
      if (!next) break;
      const [id, task] = next;
      now = task.at;
      if (task.repeat) task.at += task.delay;
      else tasks.delete(id);
      task.fn();
    }
    now = end;
  };
  class Element {
    constructor(parent = null) {
      this.parent = parent;
      this.listeners = new Map();
      this.attributes = {};
      this.dataset = {};
      this.children = [];
      this.focusVisible = false;
    }
    addEventListener(type, fn) {
      if (!this.listeners.has(type)) this.listeners.set(type, []);
      this.listeners.get(type).push(fn);
    }
    emit(type, extra = {}) {
      for (const fn of this.listeners.get(type) || []) fn({ target: this, ...extra });
    }
    contains(element) {
      for (; element; element = element.parent) if (element === this) return true;
      return false;
    }
    matches(selector) { return selector === ':hover' ? hovered : this.focusVisible; }
    setAttribute(key, value) { this.attributes[key] = value; }
    querySelector(selector) { return selector === '.promo-tab-fill' ? this : null; }
    animate(keyframes, options) {
      const animation = { keyframes, options, time: now, cancelled: false, cancel() { this.cancelled = true; } };
      animations.push(animation);
      return animation;
    }
    closest() { return this.dataset.slide === undefined ? null : this; }
    set innerHTML(html) {
      this.children = [...html.matchAll(/data-slide="(\d+)"/g)].map(([, slide]) => {
        const element = new Element(this);
        element.dataset.slide = slide;
        return element;
      });
    }
  }
  const carousel = new Element();
  const track = new Element(carousel);
  const slides = Array.from({ length: count }, () => new Element(track));
  slides.forEach((slide, i) => { slide.dataset.title = ['备赛视频', '省赛模拟', '牛客寒假营'][i]; slide.id = `slide-${i}`; });
  const navigation = new Element(carousel);
  const dots = new Element(navigation);
  const pause = new Element(navigation);
  const announcement = new Element();
  const prev = new Element(navigation), next = new Element(navigation);
  const outside = new Element(), link = new Element(slides[0]);
  const document = new Element();
  document.activeElement = outside;
  document.hidden = false;
  document.querySelector = selector => ({
    '#home-promo': carousel, '#promo-track': track, '#promo-navigation': navigation,
    '#promo-dots': dots, '#promo-pause': pause, '#promo-prev': prev, '#promo-next': next, '#promo-announcement': announcement,
  })[selector];
  track.querySelectorAll = () => slides;
  track.clientWidth = 350.66667;
  track.scrollLeft = 0;
  const transitions = [];
  track.scrollTo = options => {
    assert(Number.isFinite(options.left), 'scroll target must stay finite after hiding the homepage');
    track.scrollLeft = options.left;
    transitions.push({ time: now, ...options });
    track.emit('scroll');
  };
  const media = new Element();
  media.matches = reduced;
  const window = new Element();
  Object.assign(window, {
    matchMedia: () => media,
    setInterval: (fn, delay) => schedule(fn, delay, true),
    clearInterval: id => tasks.delete(id),
    setTimeout: (fn, delay) => schedule(fn, delay),
  });
  const state = { mode: 'home' };
  vm.runInNewContext(`${controller}\ninitHomeCarousel();`, { document, window, state });
  const focus = (element, keyboard = false) => {
    document.activeElement.focusVisible = false;
    document.activeElement = element;
    element.focusVisible = keyboard;
    carousel.emit(carousel.contains(element) ? 'focusin' : 'focusout', { target: element });
    advance(0);
  };
  const click = element => {
    focus(element);
    if (element.parent === dots) dots.emit('click', { target: element });
    else element.emit('click');
  };
  return { advance, focus, click, track, slides, navigation, dots, pause, prev, next, outside, link,
    carousel, document, media, window, state, transitions, announcement, animations, index: () => Math.round(track.scrollLeft / track.clientWidth) };
}

const cases = {
  'named navigation exposes all three promotions and completes a full loop'() {
    const f = fixture({ count: 3 });
    assert.equal(f.dots.children.length, 3);
    f.advance(3000); assert.equal(f.index(), 1);
    f.advance(3000); assert.equal(f.index(), 2);
    f.advance(3000); assert.equal(f.index(), 0);
    f.click(f.dots.children[2]);
    assert.equal(f.announcement.textContent, '牛客寒假营，第 3 条，共 3 条');
  },
  'visible countdown resets after selection and stops with explicit pause'() {
    const f = fixture();
    assert.equal(f.animations.at(-1).options.duration, 3000);
    f.advance(1500); f.click(f.next);
    assert.equal(f.animations.at(-1).time, 1500);
    f.click(f.pause);
    assert.equal(f.pause.dataset.paused, 'true');
    assert(f.animations.every(animation => animation.cancelled));
    const count = f.animations.length;
    f.advance(6000); assert.equal(f.animations.length, count);
    f.click(f.pause); assert.equal(f.pause.dataset.paused, 'false');
    assert.equal(f.animations.at(-1).cancelled, false);
  },
  'reduced motion never animates the countdown even after resuming'() {
    const f = fixture({ reduced: true });
    f.click(f.pause); f.advance(3000);
    assert.equal(f.index(), 1);
    assert.equal(f.animations.length, 0);
  },
  'automatically advances every 3 seconds, including while hovered'() {
    const f = fixture({ hovered: true });
    f.advance(2999); assert.equal(f.index(), 0);
    f.advance(1); assert.equal(f.index(), 1);
    f.advance(3000); assert.equal(f.index(), 0);
  },
  'next and dots reset the countdown without trapping playback in focused controls'() {
    const f = fixture();
    f.advance(2200); f.click(f.next); assert.equal(f.index(), 1);
    f.advance(2999); assert.equal(f.index(), 1);
    f.advance(1); assert.equal(f.index(), 0);
    f.click(f.dots.children[1]); assert.equal(f.index(), 1);
    f.advance(3000); assert.equal(f.index(), 0);
  },
  'touch and pointer gestures wait until release then restart a full three seconds'() {
    const f = fixture();
    f.advance(2500); f.carousel.emit('pointerdown');
    f.track.scrollLeft = f.track.clientWidth; f.track.emit('scroll');
    f.advance(6000); assert.equal(f.index(), 1); assert.equal(f.transitions.length, 0);
    f.document.emit('pointerup');
    f.advance(2999); assert.equal(f.index(), 1);
    f.advance(1); assert.equal(f.index(), 0);
  },
  'wheel and inertial scrolling restart from the last manual movement'() {
    const f = fixture();
    f.advance(2500); f.track.emit('wheel');
    f.track.scrollLeft = f.track.clientWidth; f.track.emit('scroll');
    f.advance(2500); assert.equal(f.index(), 1);
    f.track.emit('scroll');
    f.advance(2999); assert.equal(f.index(), 1);
    f.advance(1); assert.equal(f.index(), 0);
  },
  'cancelled gestures resume the countdown without overriding explicit pause'() {
    const f = fixture();
    f.carousel.emit('pointerdown'); f.document.emit('pointercancel');
    f.advance(2999); assert.equal(f.index(), 0);
    f.advance(1); assert.equal(f.index(), 1);
    f.click(f.pause); f.carousel.emit('pointerdown'); f.document.emit('pointerup');
    f.track.emit('wheel'); f.track.emit('scroll');
    f.advance(9000); assert.equal(f.index(), 1);
  },
  'keyboard arrow navigation starts a fresh three-second countdown'() {
    const f = fixture();
    f.advance(2500);
    f.track.emit('keydown', { key: 'ArrowRight', preventDefault() {} });
    assert.equal(f.index(), 1);
    f.advance(2999); assert.equal(f.index(), 1);
    f.advance(1); assert.equal(f.index(), 0);
  },
  'pause and resume work while the pause button retains focus'() {
    const f = fixture();
    f.click(f.pause); assert.equal(f.pause.attributes['aria-label'], '继续轮播');
    f.advance(15000); assert.equal(f.transitions.length, 0);
    f.click(f.pause); assert.equal(f.pause.attributes['aria-label'], '暂停轮播');
    f.advance(3000); assert.equal(f.index(), 1);
  },
  'keyboard reading pauses until focus leaves the slide'() {
    const f = fixture();
    f.focus(f.link, true); f.advance(10000); assert.equal(f.index(), 0);
    f.focus(f.outside); f.advance(3000); assert.equal(f.index(), 1);
    assert.equal(f.slides[0].inert, true); assert.equal(f.slides[1].inert, false);
    assert.equal(f.dots.children[1].attributes['aria-current'], 'true');
  },
  'reduced motion is visibly paused and explicit resume uses instant transitions'() {
    const f = fixture({ reduced: true });
    assert.equal(f.pause.attributes['aria-label'], '继续轮播');
    f.advance(10000); assert.equal(f.transitions.length, 0);
    f.click(f.pause); f.advance(3000); assert.equal(f.index(), 1);
    assert.equal(f.transitions.at(-1).behavior, 'instant');
  },
  'background tabs and non-home routes stop and restore playback'() {
    const f = fixture();
    f.document.hidden = true; f.document.emit('visibilitychange');
    f.advance(10000); assert.equal(f.transitions.length, 0);
    f.document.hidden = false; f.document.emit('visibilitychange');
    f.advance(3000); assert.equal(f.index(), 1);
    f.state.mode = 'person'; f.carousel.emit('homevisibility');
    f.advance(10000); assert.equal(f.index(), 1);
    f.state.mode = 'home'; f.carousel.emit('homevisibility');
    f.advance(3000); assert.equal(f.index(), 0);
  },
  'hidden zero-width slides cannot corrupt the current slide index'() {
    const f = fixture();
    f.advance(3000); assert.equal(f.index(), 1);
    const width = f.track.clientWidth;
    f.track.clientWidth = 0; f.track.emit('scroll'); f.window.emit('resize');
    f.advance(3000);
    f.track.clientWidth = width; f.window.emit('resize');
    f.advance(3000); assert.equal(f.index(), 0);
  },
  'one slide hides the controls and does not start a timer'() {
    const f = fixture({ count: 1 });
    assert.equal(f.navigation.hidden, true);
    f.advance(15000); assert.equal(f.transitions.length, 0);
  },
};
let failures = 0;
for (const [name, run] of Object.entries(cases)) {
  try { run(); console.log(`PASS: ${name}`); }
  catch (error) { failures++; console.error(`FAIL: ${name}\n${error.message}`); }
}
if (failures) process.exitCode = 1;
