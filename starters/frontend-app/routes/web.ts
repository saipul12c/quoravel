import type { Router } from '@quoravel/http';
import { HomePage } from '../resources/ui/pages/home';
import { renderPage } from '../app/Support/render';

export function registerWebRoutes(router: Router): void {
  router.get('/', () =>
    renderPage(HomePage({ initial: 0 }), {
      title: 'Frontend Quoravel',
      state: { counter: 0 },
    }),
  );
}
