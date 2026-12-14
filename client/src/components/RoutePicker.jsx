import { useEffect, useMemo, useState } from 'react';
import { api, naira } from '../api.js';
import { Field, Alert, Loading } from './ui.jsx';

let optionsCache = null;
export const EMPTY_ROUTE = { pickupLocationId: '', destinationLocationId: '', parcelCategoryId: '' };

/**
 * Pickup / destination / parcel type dropdowns built from the active pricing data, with a live price from the server.
 * Only combinations that can actually be booked are offered. `onQuote` receives the server quote, or null.
 */
export default function RoutePicker({ value, onChange, onQuote, errors = {} }) {
  const [opts, setOpts] = useState(optionsCache);
  const [loadErr, setLoadErr] = useState('');
  const [quote, setQuote] = useState(null);
  const [quoteErr, setQuoteErr] = useState('');
  const [quoting, setQuoting] = useState(false);

  useEffect(() => {
    if (optionsCache) return;
    api('/pricing/options').then((d) => { optionsCache = d; setOpts(d); }).catch((x) => setLoadErr(x.message));
  }, []);

  const byId = useMemo(() => new Map((opts?.locations ?? []).map((l) => [l.id, l])), [opts]);
  const pickups = useMemo(() => [...new Set((opts?.routes ?? []).map((r) => r.pickupLocationId))].map((id) => byId.get(id)).filter(Boolean), [opts, byId]);
  const p = Number(value.pickupLocationId); const d = Number(value.destinationLocationId); const c = Number(value.parcelCategoryId);
  const dests = useMemo(() => (opts?.routes ?? []).filter((r) => r.pickupLocationId === p).map((r) => byId.get(r.destinationLocationId)).filter(Boolean), [opts, p, byId]);
  const pair = (opts?.routes ?? []).find((r) => r.pickupLocationId === p && r.destinationLocationId === d);
  const cats = (opts?.categories ?? []).filter((x) => pair?.categoryIds.includes(x.id));

  useEffect(() => {
    setQuote(null); setQuoteErr(''); onQuote?.(null);
    if (!p || !d || !c) return undefined;
    let live = true; setQuoting(true);
    api('/pricing/quote', { method: 'POST', body: { pickupLocationId: p, destinationLocationId: d, parcelCategoryId: c } })
      .then((r) => { if (live) { setQuote(r.quote); onQuote?.(r.quote); } })
      .catch((x) => { if (live) setQuoteErr(x.message); })
      .finally(() => { if (live) setQuoting(false); });
    return () => { live = false; };
  }, [p, d, c]); // eslint-disable-line react-hooks/exhaustive-deps

  const set = (k) => (e) => {
    const next = { ...value, [k]: e.target.value };
    if (k === 'pickupLocationId') { next.destinationLocationId = ''; next.parcelCategoryId = ''; }
    if (k === 'destinationLocationId') next.parcelCategoryId = '';
    onChange(next);
  };
  const grouped = (list) => [...new Set(list.map((l) => l.serviceArea))].map((area) => [area, list.filter((l) => l.serviceArea === area)]);
  const options = (list) => grouped(list).map(([area, l]) => (
    <optgroup key={area} label={l[0].areaLabel}>{l.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</optgroup>));

  if (loadErr) return <Alert>{loadErr}</Alert>;
  if (!opts) return <Loading label="Loading routes…" />;
  if (!opts.routes.length) return <Alert kind="ok">Online booking isn’t open yet because no prices have been set. Contact us for a quote.</Alert>;
  return (
    <div className="route-picker">
      <Field label="From" error={errors.pickupLocationId}>
        <select value={value.pickupLocationId} onChange={set('pickupLocationId')} required><option value="">Choose where it ships from…</option>{options(pickups)}</select>
      </Field>
      <Field label="To" error={errors.destinationLocationId} hint={!p ? 'Choose where it ships from first.' : undefined}>
        <select value={value.destinationLocationId} onChange={set('destinationLocationId')} disabled={!p} required><option value="">Choose where it’s going…</option>{options(dests)}</select>
      </Field>
      <Field label="Cargo type" error={errors.parcelCategoryId} hint={!d ? 'Choose a destination first.' : cats.find((x) => x.id === c)?.description || undefined}>
        <select value={value.parcelCategoryId} onChange={set('parcelCategoryId')} disabled={!d} required><option value="">Choose cargo type…</option>{cats.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
      </Field>
      <div className="quote" aria-live="polite">
        {quoting ? <span className="muted">Getting your quote…</span>
          : quote ? <><small>{quote.kindLabel}, {quote.category.name}</small><b>{naira(quote.priceKobo)}</b></>
            : quoteErr ? <span className="err">{quoteErr}</span> : <span className="muted">Choose all three to see your quote.</span>}
      </div>
    </div>
  );
}
