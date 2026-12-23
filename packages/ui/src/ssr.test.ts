import { describe, expect, it } from 'vitest';
import { defineComponent } from './component.js';
import { signal } from './signals.js';
import { renderDocument, renderToString, serializeState } from './ssr.js';
import { For, Show, h, raw } from './vnode.js';

describe('renderToString', () => {
  it('escapes text and attributes', () => {
    expect(renderToString(h('div', { title: '"<&>' }, '<script>alert(1)</script>'))).toBe(
      '<div title="&quot;&lt;&amp;&gt;">&lt;script&gt;alert(1)&lt;/script&gt;</div>',
    );
  });

  it('renders void elements without a closing tag', () => {
    expect(renderToString(h('input', { type: 'text', required: true }))).toBe(
      '<input type="text" required>',
    );
  });

  it('skips event handlers and serializes class/style objects', () => {
    const html = renderToString(
      h(
        'button',
        {
          onClick: () => undefined,
          class: { active: true, hidden: false },
          style: { backgroundColor: 'red', marginTop: '2px' },
        },
        'Klik',
      ),
    );
    expect(html).toBe(
      '<button class="active" style="background-color: red; margin-top: 2px">Klik</button>',
    );
  });

  it('never serializes inline event-handler attributes, regardless of casing', () => {
    expect(renderToString(h('img', { onclick: 'alert(1)', onerror: 'alert(2)' }))).toBe('<img>');
  });

  it('blocks executable URL schemes and iframe srcdoc attributes', () => {
    expect(renderToString(h('a', { href: 'java\\nscript:alert(1)' }, 'tautan'))).toBe('<a>tautan</a>');
    expect(renderToString(h('iframe', { srcdoc: '<script>alert(1)</script>' }))).toBe('<iframe></iframe>');
    expect(renderToString(h('img', { src: 'data:image/png;base64,AAAA' }))).toBe('<img src="data:image/png;base64,AAAA">');
    expect(renderToString(h('a', { href: 'https://example.test' }, 'aman'))).toBe('<a href="https://example.test">aman</a>');
  });

  it('rejects injected attribute names and malformed tag names', () => {
    const props = { ['title" onmouseover="alert(1)']: 'x' };
    expect(renderToString(h('div', props))).toBe('<div></div>');
    expect(() => renderToString(h('div><script', {}, 'x'))).toThrow(/Nama tag HTML tidak valid/);
  });

  it('renders components with props and defaults', () => {
    const Greeting = defineComponent({
      props: { name: { type: 'string', required: true }, greeting: { type: 'string', default: 'Halo' } },
      setup: (props) => () => h('p', {}, `${props.greeting as string} ${props.name as string}`),
    });

    expect(renderToString(h(Greeting, { name: 'Quoravel' }))).toBe('<p>Halo Quoravel</p>');
  });

  it('renders Show and For inside hydration markers', () => {
    const visible = signal(true);
    const html = renderToString(
      h(
        'div',
        {},
        Show({
          when: () => visible.value,
          fallback: () => h('span', {}, 'sembunyi'),
          children: () => h('em', {}, 'terlihat'),
        }),
        For({ each: () => [1, 2], children: (n) => h('i', {}, String(n)) }),
      ),
    );

    expect(html).toContain('<!--q--><em>terlihat</em><!--/q-->');
    expect(html).toContain('<!--q--><i>1</i><i>2</i><!--/q-->');

    visible.value = false;
    expect(renderToString(Show({ when: () => visible.value, fallback: () => h('span', {}, 'sembunyi'), children: () => h('em', {}, 'terlihat') }))).toContain(
      '<span>sembunyi</span>',
    );
  });

  it('renders raw HTML only through raw()', () => {
    expect(renderToString(h('div', {}, raw('<b>tebal</b>')))).toBe('<div><b>tebal</b></div>');
    expect(() => renderToString(h('div', { innerHTML: '<b>x</b>' }))).toThrow(/innerHTML/);
  });

  it('catches component errors, reports them and keeps rendering siblings', () => {
    const errors: unknown[] = [];
    const Broken = defineComponent({
      setup: () => () => {
        throw new Error('komponen rusak');
      },
    });

    const html = renderToString(
      h('div', {}, h(Broken, {}), h('span', {}, 'setelah')),
      { onError: (error) => errors.push(error) },
    );

    expect(html).toContain('<!--q-error-->');
    expect(html).toContain('<span>setelah</span>');
    expect(errors).toHaveLength(1);
    expect((errors[0] as Error).message).toBe('komponen rusak');
  });
});

describe('serializeState', () => {
  it('escapes script-breaking characters and stays valid JSON', () => {
    const state = { html: '</script><script>alert(1)</script>', line: '\u2028\u2029', amp: '&' };
    const serialized = serializeState(state);

    expect(serialized).not.toContain('</script><script>');
    expect(serialized).toContain('\\u003c/script\\u003e');
    expect(serialized).toContain('\\u2028');

    const json = serialized.replace(/^<script[^>]*>/, '').replace(/<\/script>$/, '');
    expect(JSON.parse(json)).toEqual(state);
  });
});

describe('renderDocument', () => {
  it('builds a full document with escaped title and state', () => {
    const document = renderDocument({ title: '<Halo>', body: '<p>isi</p>', state: { a: 1 } });
    expect(document).toContain('<!doctype html>');
    expect(document).toContain('<title>&lt;Halo&gt;</title>');
    expect(document).toContain('<div id="app"><p>isi</p></div>');
    expect(document).toContain('id="__QUORAVEL_STATE__"');
    expect(document).toContain('{"a":1}');
  });
});
