import { useEffect, useState } from 'react';
import { api } from '../api.js';

let cache = null;
/** Business contact details and services come from the database, so the owner edits them in Settings, not in code. */
export function useSettings() {
  const [s, setS] = useState(cache);
  useEffect(() => { if (!cache) api('/settings/public').then((d) => { cache = d; setS(d); }).catch(() => {}); }, []);
  return s;
}
