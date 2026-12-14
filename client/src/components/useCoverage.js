import { useEffect, useState } from 'react';
import { api } from '../api.js';

/**
 * The routes customers can book right now, from the live price list:
 * regions (each with its locations) and lanes (region to region).
 */
export function useCoverage() {
  const [data, setData] = useState(null);
  useEffect(() => {
    let live = true;
    api('/pricing/options').then((o) => {
      if (!live) return;
      const byId = new Map(o.locations.map((l) => [l.id, l]));
      const used = new Set(o.routes.flatMap((r) => [r.pickupLocationId, r.destinationLocationId]));
      const regions = new Map();
      for (const l of o.locations) {
        if (!used.has(l.id)) continue;
        if (!regions.has(l.serviceArea)) regions.set(l.serviceArea, []);
        regions.get(l.serviceArea).push(l.name);
      }
      const lanes = new Map();
      for (const r of o.routes) {
        const a = byId.get(r.pickupLocationId)?.serviceArea; const b = byId.get(r.destinationLocationId)?.serviceArea;
        if (a && b && a !== b) lanes.set(`${a}|${b}`, [a, b]);
      }
      setData({ regions: [...regions.entries()], lanes: [...lanes.values()] });
    }).catch(() => live && setData({ regions: [], lanes: [] }));
    return () => { live = false; };
  }, []);
  return data;
}
