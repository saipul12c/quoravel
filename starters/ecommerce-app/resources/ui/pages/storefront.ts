import type { Child } from '@quoravel/ui';
import { h } from '@quoravel/ui';
import { layout } from '../layouts/base';
import { formatPrice } from '../../../app/Support/app';

export interface StorefrontProps {
  products: Array<{ id: number; name: string; description: string; price: number; stock: number }>;
  user: { name: string; role?: string } | null;
  cartCount: number;
  csrfToken: string;
}

export function StorefrontPage(props: StorefrontProps): Child {
  return layout({
    title: 'Toko',
    csrfToken: props.csrfToken,
    user: props.user,
    cartCount: props.cartCount,
    children: [
      h(
        'section',
        { class: 'hero' },
        h('p', { class: 'eyebrow' }, 'create-quoravel-ecommerce'),
        h('h1', {}, 'Merch Quoravel'),
        h('p', { class: 'lead' }, 'Katalog, keranjang berbasis sesi, checkout, dan riwayat pesanan dalam satu starter.'),
      ),
      h(
        'section',
        { class: 'grid' },
        props.products.map((product) =>
          h(
            'article',
            { class: 'card' },
            h('h2', {}, product.name),
            h('p', { class: 'muted' }, product.description),
            h('p', { class: 'price' }, formatPrice(product.price)),
            h('p', { class: 'muted small' }, `Stok ${product.stock}`),
            h('a', { href: `/products/${product.id}`, class: 'btn btn-primary' }, 'Lihat produk'),
          ),
        ),
      ),
    ],
  });
}
