import type { Child } from '@quoravel/ui';
import { h } from '@quoravel/ui';
import { layout } from '../layouts/base';
import { formatPrice } from '../../../app/Support/app';

export interface ProductProps {
  product: { id: number; name: string; description: string; price: number; stock: number };
  user: { name: string; role?: string } | null;
  cartCount: number;
  csrfToken: string;
}

export function ProductPage(props: ProductProps): Child {
  return layout({
    title: props.product.name,
    csrfToken: props.csrfToken,
    user: props.user,
    cartCount: props.cartCount,
    children: h(
      'article',
      { class: 'card product' },
      h('h1', {}, props.product.name),
      h('p', { class: 'muted' }, props.product.description),
      h('p', { class: 'price' }, formatPrice(props.product.price)),
      h('p', { class: 'muted small' }, `Stok tersedia: ${props.product.stock}`),
      h(
        'form',
        { method: 'post', action: '/cart', class: 'row' },
        h('input', { type: 'hidden', name: '_token', value: props.csrfToken }),
        h('input', { type: 'hidden', name: 'product_id', value: String(props.product.id) }),
        h('label', { class: 'field' },
          h('span', {}, 'Jumlah'),
          h('input', { class: 'input qty', type: 'number', name: 'quantity', min: 1, max: 10, value: '1', 'aria-label': 'Jumlah produk' }),
        ),
        h('button', { class: 'btn btn-primary', type: 'submit' }, 'Tambah ke keranjang'),
      ),
      h('a', { href: '/', class: 'btn btn-ghost' }, '← Kembali ke katalog'),
    ),
  });
}
