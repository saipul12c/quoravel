/**
 * Integrasi Tailwind CSS.
 *
 * Versi dipin ke 4.3.0. Entry mengarah ke stylesheet publik paket Tailwind CSS.
 */
export interface TailwindConfig {
  version: string;
  entry: string;
  content: string[];
  theme: Record<string, string>;
}

const config: TailwindConfig = {
  version: '4.3.0',
  entry: 'tailwindcss',
  content: ['resources/ui/**/*.ts', 'routes/**/*.ts'],
  theme: {
    primary: '#2563eb',
    surface: '#ffffff',
    radius: '12px',
  },
};

export default config;
