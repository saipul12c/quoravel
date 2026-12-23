// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { defineComponent, onMount, onUnmount } from './component.js';
import { hydrate, render } from './renderer.js';
import { signal } from './signals.js';
import { renderToString } from './ssr.js';
import { For, Show, h, raw } from './vnode.js';

describe('render (DOM)', () => {
  it('mounts elements, attributes and event listeners', () => {
    const container = document.createElement('div');
    const clicks: string[] = [];
    const dispose = render(
      h('button', { class: 'btn', onClick: () => clicks.push('x') }, 'Klik'),
      container,
    );

    const button = container.querySelector('button')!;
    button.click();
    expect(clicks).toEqual(['x']);
    expect(button.className).toBe('btn');

    dispose();
    expect(container.querySelector('button')).toBeNull();
  });

  it('never writes inline event-handler attributes, regardless of casing', () => {
    const container = document.createElement('div');
    render(h('img', { onclick: 'alert(1)', onerror: 'alert(2)' }), container);
    const image = container.querySelector('img')!;
    expect(image.hasAttribute('onclick')).toBe(false);
    expect(image.hasAttribute('onerror')).toBe(false);
  });

  it('updates reactive text and attributes at node level', () => {
    const container = document.createElement('div');
    const count = signal(0);
    render(
      h(
        'div',
        {},
        h('span', { title: () => `n=${count.value}` }, () => String(count.value)),
      ),
      container,
    );

    const span = container.querySelector('span')!;
    expect(span.textContent).toBe('0');
    count.value = 3;
    expect(span.textContent).toBe('3');
    expect(span.getAttribute('title')).toBe('n=3');
  });

  it('re-renders Show and For regions reactively', () => {
    const visible = signal(false);
    const items = signal([1, 2]);
    const container = document.createElement('div');

    render(
      h(
        'div',
        {},
        Show({ when: () => visible.value, children: () => h('b', {}, 'ya') }),
        For({ each: () => items.value, children: (n) => h('i', {}, String(n)) }),
      ),
      container,
    );

    expect(container.querySelector('b')).toBeNull();
    visible.value = true;
    expect(container.querySelector('b')?.textContent).toBe('ya');

    items.value = [3];
    expect([...container.querySelectorAll('i')].map((node) => node.textContent)).toEqual(['3']);
  });

  it('runs component lifecycle hooks', () => {
    const events: string[] = [];
    const Comp = defineComponent({
      setup() {
        onMount(() => events.push('mount'));
        onUnmount(() => events.push('unmount'));
        return () => h('span', {}, 'x');
      },
    });

    const container = document.createElement('div');
    const dispose = render(h(Comp, {}), container);
    expect(events).toEqual(['mount']);
    dispose();
    expect(events).toEqual(['mount', 'unmount']);
  });

  it('allows raw HTML only through raw()', () => {
    const container = document.createElement('div');
    render(h('div', {}, raw('<b>tebal</b>')), container);
    expect(container.querySelector('b')?.textContent).toBe('tebal');
    expect(() => render(h('div', { innerHTML: '<b>x</b>' }), document.createElement('div'))).toThrow(
      /innerHTML/,
    );
  });

  it('applies select value after its options are mounted', () => {
    const container = document.createElement('div');
    render(
      h(
        'select',
        { value: 'b' },
        h('option', { value: 'a' }, 'a'),
        h('option', { value: 'b' }, 'b'),
      ),
      container,
    );

    expect((container.querySelector('select') as HTMLSelectElement).value).toBe('b');
  });
});

describe('hydrate', () => {
  it('hydrates SSR markup and keeps interactivity', () => {
    const count = signal(0);
    const view = () =>
      h(
        'div',
        {},
        h('button', { onClick: () => count.value++ }, 'inc'),
        h('span', {}, () => String(count.value)),
      );

    const container = document.createElement('div');
    container.innerHTML = renderToString(view());
    const dispose = hydrate(view(), container);

    container.querySelector('button')!.click();
    expect(container.querySelector('span')?.textContent).toBe('1');
    dispose();
  });

  it('hydrates Show regions', () => {
    const visible = signal(true);
    const view = () =>
      h(
        'div',
        {},
        Show({
          when: () => visible.value,
          fallback: () => h('i', {}, 'no'),
          children: () => h('b', {}, 'yes'),
        }),
      );

    const container = document.createElement('div');
    container.innerHTML = renderToString(view());
    hydrate(view(), container);

    expect(container.querySelector('b')?.textContent).toBe('yes');
    visible.value = false;
    expect(container.querySelector('i')?.textContent).toBe('no');
  });

  it('falls back to a full render on markup mismatch', () => {
    const originalWarn = console.warn;
    console.warn = () => undefined;

    const container = document.createElement('div');
    container.innerHTML = '<p>berbeda</p>';
    const dispose = hydrate(h('div', {}, 'benar'), container);
    expect(container.textContent).toBe('benar');

    console.warn = originalWarn;
    dispose();
  });
});
