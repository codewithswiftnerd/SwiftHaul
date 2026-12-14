import { useCallback, useEffect, useState } from 'react';
import { api } from '../api.js';

/** Load JSON from the API. Returns { data, error, loading, reload, setData }. Pass null as path to skip loading. */
export function useApi(path) {
  const [state, setState] = useState({ data: null, error: '', loading: !!path });
  const reload = useCallback(async () => {
    if (!path) return;
    setState((s) => ({ ...s, loading: true, error: '' }));
    try { const data = await api(path); setState({ data, error: '', loading: false }); }
    catch (x) { setState((s) => ({ ...s, error: x.message, loading: false })); }
  }, [path]);
  useEffect(() => { reload(); }, [reload]);
  return { ...state, reload, setData: (data) => setState((s) => ({ ...s, data })) };
}

/** Turn an ApiError's field details into { field: message } for <Field error>. */
export const fieldErrors = (x) => Object.fromEntries((x?.details ?? []).map((d) => [d.field, d.message]));
