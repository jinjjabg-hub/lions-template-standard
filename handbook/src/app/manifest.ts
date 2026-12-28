import type { MetadataRoute } from 'next';
export default (): MetadataRoute.Manifest => ({
  name: '회원수첩', short_name: '회원수첩', lang: 'ko', start_url: '/', scope: '/', display: 'standalone', background_color: '#F1F4F9', theme_color: '#14315E',
  icons: [{ src: '/icon-192.png', sizes: '192x192', type: 'image/png' }, { src: '/icon-512.png', sizes: '512x512', type: 'image/png' }, { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }],
});
