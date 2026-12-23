/**
 * Integrasi Telwin CSS.
 *
 * Versi dikunci ke 4.3.0. `entry` adalah path modul CSS resmi di dalam paket
 * Telwin; satu-satunya tempat yang perlu diubah bila distribusi paket berbeda.
 */
export interface TelwinConfig {
  version: string;
  entry: string;
  content: string[];
  theme: Record<string, string>;
}

const config: TelwinConfig = {
  version: '4.3.0',
  entry: 'telwincss/dist/telwin.css',
  content: ['resources/ui/**/*.ts', 'routes/**/*.ts'],
  theme: {
    primary: '#2563eb',
    surface: '#ffffff',
    radius: '12px',
  },
};

export default config;
