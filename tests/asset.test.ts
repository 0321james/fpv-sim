import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const glbUrl = new URL('../public/models/drone.glb', import.meta.url);
const metaUrl = new URL('../public/models/drone.meta.json', import.meta.url);

describe('drone asset', () => {
  it('ships a glb larger than 50kb that names all four props', () => {
    const buf = readFileSync(glbUrl);
    expect(buf.byteLength).toBeGreaterThan(50000);
    const text = buf.toString('latin1');
    expect(text).toContain('PropFR');
    expect(text).toContain('PropRR');
    expect(text).toContain('PropRL');
    expect(text).toContain('PropFL');
  });

  it('records a y prop axis and the four prop names in order', () => {
    const meta = JSON.parse(readFileSync(metaUrl, 'utf8')) as {
      propAxis: string;
      propNames: string[];
    };
    expect(meta.propAxis).toBe('y');
    expect(meta.propNames).toEqual(['PropFR', 'PropRR', 'PropRL', 'PropFL']);
  });
});
