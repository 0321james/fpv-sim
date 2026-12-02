import type { Obstacle, Vec3 } from '../types';
import layout from './kwc.collision.json';
import sitesFile from './sites.collision.json';

interface CityFile {
  offset: Vec3;
  spawn: Vec3;
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  obstacles: Obstacle[];
}

interface SiteFile {
  sites: { id: string; file: string; offset: Vec3; bounds: CityFile['bounds'] }[];
  obstacles: Obstacle[];
}

const city = layout as CityFile;
const sites = sitesFile as SiteFile;

export const EXTRA_SITES = sites.sites;
export const SITE_OBSTACLES: Obstacle[] = sites.obstacles;

/** World translation applied to the exported glTF. The file is already Y-up. */
export const CITY_OFFSET: Vec3 = city.offset;

/** Street-level start on the west road, nose pointing into the city (-Z). */
export const CITY_SPAWN: Vec3 = city.spawn;

export const CITY_BOUNDS = city.bounds;

/** Podium boxes (street level) and tower boxes (from the podium roof up). */
export const CITY_OBSTACLES: Obstacle[] = city.obstacles;

function insideBounds(
  x: number,
  z: number,
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number },
): boolean {
  return x >= bounds.minX && x <= bounds.maxX && z >= bounds.minZ && z <= bounds.maxZ;
}

export function insideCity(x: number, z: number): boolean {
  if (insideBounds(x, z, CITY_BOUNDS)) return true;
  return sites.sites.some((site) => insideBounds(x, z, site.bounds));
}
