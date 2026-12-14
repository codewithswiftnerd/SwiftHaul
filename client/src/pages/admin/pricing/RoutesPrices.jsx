import { useState } from 'react';
import { api, naira } from '../../../api.js';
import { useApi, fieldErrors } from '../../../components/hooks.js';
import { useToast } from '../../../components/Toast.jsx';
import { Alert, Loading, Empty, Dialog, Field, Pager } from '../../../components/ui.jsx';
import { ActiveBadge, ActiveToggle } from '../../../components/admin.jsx';
import { nairaToKobo, koboToNairaText } from '../../../components/validate.js';

/** One price cell: type an amount in naira, save, or switch the price off. */
function PriceCell({ route, category, price, canEdit, onSaved }) {
  const toast = useToast();
  const [text, setText] = useState(koboToNairaText(price?.priceKobo));
  const [busy, setBusy] = useState(false);
  const label = `Price in naira for ${category.name}, ${route.origin.name} to ${route.destination.name}`;
  if (!canEdit) return price ? <span>{naira(price.priceKobo)}{!price.isActive && ' (off)'}</span> : <span className="muted">Not set</span>;
  const save = async (isActive = true) => {
    const priceKobo = nairaToKobo(text);
    if (!priceKobo) { toast('Enter a price greater than zero, e.g. 2500 or 2500.50', 'err'); return; }
    setBusy(true);
    try { await api(`/admin/pricing/routes/${route.id}/prices/${category.id}`, { method: 'PUT', body: { priceKobo, isActive } }); toast('Price saved'); onSaved(); }
    catch (x) { toast(x.message, 'err'); } finally { setBusy(false); }
  };
  const dirty = nairaToKobo(text) !== (price?.priceKobo ?? null);
  return (
    <div className="price-cell">
      <span aria-hidden="true">₦</span>
      <input aria-label={label} inputMode="decimal" value={text} onChange={(e) => setText(e.target.value)} placeholder="Not set" />
      <button className="btn sm" disabled={busy || !dirty || !text} onClick={() => save(price ? price.isActive : true)}>Save</button>
      {price && !dirty && <button className="btn ghost sm" disabled={busy} onClick={() => save(!price.isActive)}>{price.isActive ? 'Turn off' : 'Turn on'}</button>}
    </div>
  );
}

export default function RoutesPrices({ canEdit, onChange, onGoTo }) {
  const toast = useToast();
  const [page, setPage] = useState(1);
  const routes = useApi(`/admin/pricing/routes?page=${page}&pageSize=25`);
  const cats = useApi('/admin/pricing/categories');
  const locs = useApi('/admin/pricing/locations');
  const [dlg, setDlg] = useState(false);
  const [f, setF] = useState({ originLocationId: '', destinationLocationId: '', both: true });
  const [fe, setFe] = useState({});
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const create = async (e) => {
    e.preventDefault(); setBusy(true); setErr(''); setFe({});
    const o = Number(f.originLocationId); const d = Number(f.destinationLocationId);
    try {
      await api('/admin/pricing/routes', { method: 'POST', body: { originLocationId: o, destinationLocationId: d } });
      if (f.both && o !== d) {
        try { await api('/admin/pricing/routes', { method: 'POST', body: { originLocationId: d, destinationLocationId: o } }); }
        catch (x) { if (x.code !== 'route_exists') throw x; }
      }
      toast('Route added. Now type a price in each box and press Save.'); setDlg(false); routes.reload(); onChange?.();
    } catch (x) { setFe(fieldErrors(x)); setErr(x.message); } finally { setBusy(false); }
  };
  const toggle = async (r, isActive) => {
    try { await api(`/admin/pricing/routes/${r.id}`, { method: 'PATCH', body: { isActive } }); routes.reload(); } catch (x) { toast(x.message, 'err'); }
  };

  const categories = cats.data?.categories ?? [];
  const locations = locs.data?.locations ?? [];
  const data = routes.data;
  const area = (l) => `${l.name} (${l.areaLabel})`;
  return (
    <section>
      {canEdit && <p><button className="btn" onClick={() => { setErr(''); setFe({}); setDlg(true); }} disabled={locations.length === 0}>Add route</button>
        {locations.length === 0 && !locs.loading && <span className="muted"> First add your areas in <button type="button" className="linkish" onClick={() => onGoTo?.('locations')}>Locations</button>.</span>}</p>}
      <Alert>{routes.error || cats.error}</Alert>
      {(routes.loading && !data) || cats.loading ? <Loading /> : !data || data.rows.length === 0 ? <Empty title="No routes yet">A route is one direction between two areas, for example Rumuola to Trans-Amadi. {canEdit ? 'Press “Add route”, then a price box appears for each parcel type.' : ''}</Empty> : (
        <>
          {categories.length === 0 && <p className="banner">Add at least one parcel type before setting prices. <button type="button" className="linkish" onClick={() => onGoTo?.('categories')}>Go to Parcel types</button></p>}
          {canEdit && categories.length > 0 && <p className="hint-line">To change a price: click the amount, type the new price in naira, then press <b>Save</b>.</p>}
          <div className="scroll"><table>
            <thead><tr><th>Route</th><th>Status</th>{categories.map((c) => <th key={c.id}>{c.name}{!c.isActive && ' (inactive)'}</th>)}</tr></thead>
            <tbody>{data.rows.map((r) => (
              <tr key={r.id} className={r.isActive ? '' : 'muted-row'}>
                <td><b>{r.origin.name} to {r.destination.name}</b><br /><small className="muted">{r.kindLabel}</small>
                  {canEdit && <div style={{ marginTop: 6 }}><ActiveToggle active={r.isActive} what={`${r.origin.name} to ${r.destination.name}`} onChange={(v) => toggle(r, v)} /></div>}</td>
                <td><ActiveBadge active={r.isActive} /></td>
                {categories.map((c) => { const p = r.prices.find((x) => x.categoryId === c.id); return <td key={c.id}><PriceCell key={`${p?.priceKobo}-${p?.isActive}`} route={r} category={c} price={p} canEdit={canEdit} onSaved={routes.reload} /></td>; })}
              </tr>))}
            </tbody></table>
            <Pager page={data.page} pageSize={data.pageSize} total={data.total} onPage={setPage} />
          </div>
        </>
      )}
      <Dialog open={dlg} onClose={() => setDlg(false)} title="Add route">
        <form onSubmit={create}>
          <Alert>{err}</Alert>
          <Field label="From (pickup location)" error={fe.originLocationId}><select value={f.originLocationId} onChange={(e) => setF({ ...f, originLocationId: e.target.value })} required>
            <option value="">Choose…</option>{locations.map((l) => <option key={l.id} value={l.id}>{area(l)}</option>)}</select></Field>
          <Field label="To (destination)" error={fe.destinationLocationId}><select value={f.destinationLocationId} onChange={(e) => setF({ ...f, destinationLocationId: e.target.value })} required>
            <option value="">Choose…</option>{locations.map((l) => <option key={l.id} value={l.id}>{area(l)}</option>)}</select></Field>
          <label className="perm"><input type="checkbox" checked={f.both} onChange={(e) => setF({ ...f, both: e.target.checked })} /><span>Also add the return route<small>Routes are one-way. The return trip can have a different price.</small></span></label>
          <div className="actions"><button type="button" className="btn ghost" onClick={() => setDlg(false)}>Cancel</button><button className="btn" disabled={busy}>{busy ? 'Saving…' : 'Add route'}</button></div>
        </form>
      </Dialog>
    </section>
  );
}
