import { defineComponent, h, signal } from '@quoravel/ui';

interface AIChatResponse {
  ok?: boolean;
  data?: { content?: string };
  error?: string;
}

/** Website starter demo: calls the authenticated server-side QAE endpoint. */
export const AIChat = defineComponent({
  name: 'AIChat',
  props: { csrfToken: { type: 'string', required: true } },
  setup(props) {
    const prompt = signal('');
    const answer = signal('');
    const busy = signal(false);
    const error = signal('');

    const submit = async (event: Event): Promise<void> => {
      event.preventDefault();
      if (!prompt.value.trim() || busy.value) return;
      busy.value = true;
      error.value = '';
      answer.value = '';
      try {
        const response = await fetch('/api/ai/chat', {
          method: 'POST',
          credentials: 'same-origin',
          headers: {
            'content-type': 'application/json',
            'x-csrf-token': String(props.csrfToken),
          },
          body: JSON.stringify({ prompt: prompt.value }),
        });
        const payload = await response.json() as AIChatResponse;
        if (!response.ok || payload.ok !== true || typeof payload.data?.content !== 'string') {
          throw new Error(payload.error ?? 'Permintaan AI gagal.');
        }
        answer.value = payload.data.content;
      } catch (cause) {
        error.value = cause instanceof Error ? cause.message : 'Layanan AI tidak tersedia.';
      } finally {
        busy.value = false;
      }
    };

    return () => h(
      'section',
      { class: 'card' },
      h('h2', {}, 'Asisten AI lokal (QAE)'),
      h('p', { class: 'muted' }, 'Prompt dikirim ke runtime Python lokal melalui endpoint server Quoravel.'),
      h(
        'form',
        { class: 'stack', onSubmit: (event: Event) => { void submit(event); } },
        h('textarea', {
          class: 'input',
          'aria-label': 'Pesan untuk asisten AI lokal',
          rows: 3,
          maxlength: 8000,
          required: true,
          placeholder: 'Tanyakan sesuatu kepada model lokal...',
          value: () => prompt.value,
          onInput: (event: Event) => {
            prompt.value = (event.target as HTMLTextAreaElement).value;
          },
        }),
        h('button', {
          class: 'btn btn-primary',
          type: 'submit',
          disabled: () => busy.value || !prompt.value.trim(),
        }, () => busy.value ? 'Memproses...' : 'Tanya AI'),
      ),
      () => error.value ? h('p', { class: 'alert alert-error', role: 'alert' }, error.value) : null,
      () => answer.value
        ? h('div', { class: 'alert', role: 'status' }, answer.value)
        : null,
    );
  },
});
