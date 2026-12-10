const assert = require('node:assert/strict');
const fs = require('node:fs');
const html = fs.readFileSync(require('node:path').join(__dirname, '../admin.html'), 'utf8');
const source = html.match(/<script id="offline-title-sequence">([\s\S]*?)<\/script>/)[1];

function setup(initialOnline) {
  const handlers = {}, titleHandlers = {}, navigations = [], observers = [];
  const navigator = {onLine: initialOnline};
  const gate = {hidden: false, classList: {contains: () => false}};
  let text = '管理者ログイン';
  const title = {
    children: [],
    classList: {toggle() {}},
    getClientRects: () => gate.hidden ? [] : [{}],
    get textContent() {
      return this.children.length ? this.children.map(x => x.textContent).join('') : text;
    },
    set textContent(value) { text = value; this.children = []; },
    replaceChildren(...children) {
      this.children = children;
      for (const child of children) child.parentElement = this;
    },
    addEventListener(type, fn) { titleHandlers[type] = fn; }
  };
  const document = {
    getElementById: id => id === 'authTitle' ? title : gate,
    createElement: () => ({dataset: {}, textContent: ''})
  };
  const window = {
    location: {assign: url => navigations.push(url)},
    addEventListener: (type, fn) => { handlers[type] = fn; }
  };
  class MutationObserver {
    constructor(callback) { this.callback = callback; }
    observe(target) { observers.push({target, callback: this.callback}); }
  }
  new Function('document', 'navigator', 'window', 'MutationObserver', source)(
    document, navigator, window, MutationObserver);
  return {
    title, gate, navigations,
    tap(index) { titleHandlers.click({target: title.children[index] || title}); },
    connection(value) { navigator.onLine = value; handlers[value ? 'online' : 'offline'](); },
    mutate(target) { for (const observer of observers) if (observer.target === target) observer.callback(); }
  };
}

const sequence = [0,0,1,1,2,2,3,3,4,4,5,5,6,6];
const url = 'https://two048-jgxu.onrender.com/';
const a = setup(false);
assert.equal(a.title.textContent, '管理者ログイン');
assert.equal(a.title.children.length, 7);
sequence.slice(0,-1).forEach(i=>a.tap(i));
assert.deepEqual(a.navigations, []);
a.tap(6);
assert.deepEqual(a.navigations, [url]);

const b = setup(true);
sequence.forEach(i=>b.tap(i));
assert.deepEqual(b.navigations, []);
b.connection(false);
sequence.forEach(i=>b.tap(i));
assert.deepEqual(b.navigations, [url]);

const c = setup(false);
[0,0,1,2,2,3,3,4,4,5,5,6,6].forEach(i=>c.tap(i));
assert.deepEqual(c.navigations, []);
sequence.forEach(i=>c.tap(i));
assert.deepEqual(c.navigations, [url]);

const d = setup(false);
sequence.slice(0,5).forEach(i=>d.tap(i));
d.connection(true);
d.connection(false);
sequence.slice(5).forEach(i=>d.tap(i));
assert.deepEqual(d.navigations, []);
d.gate.hidden = true;
d.mutate(d.gate);
sequence.forEach(i=>d.tap(i));
assert.deepEqual(d.navigations, []);
d.gate.hidden = false;
d.title.textContent = '管理者ログイン';
d.mutate(d.title);
sequence.forEach(i=>d.tap(i));
assert.deepEqual(d.navigations, [url]);
console.log('PASS offline title sequence: ordered taps, online guard, reset, hidden gate and title rerender');
