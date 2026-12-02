/** Public file URL. Vite's base is `/` locally and `/repo/` on GitHub Pages. */
export function publicAsset(path: string): string {
  const relative = path.startsWith('/') ? path.slice(1) : path;
  return import.meta.env.BASE_URL + relative;
}
