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

  it('blocks executable URL schemes and srcdoc in the live DOM', () => {
    const container = document.createElement('div');
    render(
      h('div', {},
        h('a', { href: 'javascript:alert(1)' }, 'unsafe'),
        h('iframe', { srcdoc: '<script>alert(1)</script>' }),
        h('img', { src: 'data:image/png;base64,AAAA' }),
      ),
      container,
    );
    expect(container.querySelector('a')?.hasAttribute('href')).toBe(false);
    expect(container.querySelector('iframe')?.hasAttribute('srcdoc')).toBe(false);
    expect(container.querySelector('img')?.getAttribute('src')).toBe('data:image/png;base64,AAAA');
  });

  it('ignores injected attribute names and rejects malformed tag names', () => {
    const container = document.createElement('div');
    render(h('div', { ['title" onmouseover="alert(1)']: 'x' }), container);
    expect(container.querySelector('div')?.hasAttribute('onmouseover')).toBe(false);
    expect(() => render(h('div><script', {}, 'x'), container)).toThrow(/Nama tag HTML tidak valid/);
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


  it('preserves keyed DOM nodes when items are reordered', () => {
    const items = signal([{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }, { id: 'c', label: 'C' }]);
    const container = document.createElement('div');
    render(For({
      each: () => items.value,
      key: (item) => item.id,
      children: (item) => h('input', { 'data-id': item.id, value: item.label }),
    }), container);

    const originalA = container.querySelector('[data-id="a"]');
    const originalB = container.querySelector('[data-id="b"]');
    const originalC = container.querySelector('[data-id="c"]');
    items.value = [{ id: 'c', label: 'C' }, { id: 'a', label: 'A' }, { id: 'b', label: 'B' }];

    const reordered = [...container.querySelectorAll('input')];
    expect(reordered).toEqual([originalC, originalA, originalB]);
    expect(reordered[0]).toBe(originalC);
  });

  it('removes only deleted keyed items and disposes their children', () => {
    const items = signal([{ id: 1 }, { id: 2 }]);
    const container = document.createElement('div');
    render(For({
      each: () => items.value,
      key: (item) => item.id,
      children: (item) => h('button', { 'data-id': item.id }, String(item.id)),
    }), container);
    const kept = container.querySelector('[data-id="2"]');
    items.value = [{ id: 2 }];
    expect(container.querySelectorAll('button')).toHaveLength(1);
    expect(container.querySelector('[data-id="2"]')).toBe(kept);
  });

  it('rejects duplicate keys instead of rendering ambiguous identities', () => {
    const container = document.createElement('div');
    expect(() => render(For({
      each: [{ id: 1 }, { id: 1 }],
      key: (item) => item.id,
      children: (item) => h('i', {}, String(item.id)),
    }), container)).toThrow(/key duplikat/);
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


  it('hydrates keyed For items and preserves nodes after reordering', () => {
    const items = signal([{ id: 'a' }, { id: 'b' }]);
    const view = () => For({
      each: () => items.value,
      key: (item) => item.id,
      children: (item) => h('input', { 'data-id': item.id }),
    });
    const container = document.createElement('div');
    container.innerHTML = renderToString(view());
    const originalA = container.querySelector('[data-id="a"]');
    const originalB = container.querySelector('[data-id="b"]');
    hydrate(view(), container);
    items.value = [{ id: 'b' }, { id: 'a' }];
    expect([...container.querySelectorAll('input')]).toEqual([originalB, originalA]);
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
