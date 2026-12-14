import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../auth/AuthContext.jsx';
import { useApi } from '../../components/hooks.js';
import Locations from './pricing/Locations.jsx';
import Categories from './pricing/Categories.jsx';
import RoutesPrices from './pricing/RoutesPrices.jsx';

const TABS = [['routes', 'Routes and prices'], ['locations', 'Locations'], ['categories', 'Parcel types']];

/**
 * Prices only appear once locations and parcel types exist, so the page opens with a
 * three-step guide that shows what is done and jumps straight to the next step.
 */
export default function Pricing() {
  const { can } = useAuth();
  const canEdit = can('pricing.manage');
  const locs = useApi('/admin/pricing/locations');
  const cats = useApi('/admin/pricing/categories');
  const routes = useApi('/admin/pricing/routes?page=1&pageSize=1');
  const [tab, setTab] = useState(null);

  const nLocs = locs.data?.locations?.length ?? 0;
  const nCats = cats.data?.categories?.length ?? 0;
  const nRoutes = Number(routes.data?.total ?? 0);
  const ready = locs.data && cats.data && routes.data;

  // Open on the first step that still needs doing.
  useEffect(() => {
    if (!ready || tab) return;
    setTab(nLocs === 0 ? 'locations' : nCats === 0 ? 'categories' : 'routes');
  }, [ready, tab, nLocs, nCats]);

  const go = (t) => { setTab(t); locs.reload(); cats.reload(); routes.reload(); };
  const steps = [
    ['locations', 'Add your areas', nLocs ? `${nLocs} added` : 'Pickup and delivery areas, e.g. Rumuola, Trans-Amadi, Lekki', nLocs > 0],
    ['categories', 'Add parcel types', nCats ? `${nCats} added` : 'Sizes or kinds you charge differently, e.g. Small, Medium, Large', nCats > 0],
    ['routes', 'Set your prices', nRoutes ? `${nRoutes} route${nRoutes === 1 ? '' : 's'}. Type a price, press Save` : 'Add a route, then type the price for each parcel type', nRoutes > 0],
  ];
  const current = tab ?? 'routes';

  return (
    <>
      <h1>Pricing</h1>
      {!canEdit && (
        <p className="banner"><b>You can view prices but not change them.</b> Only a Super Admin can edit prices. A Super Admin can sign in to edit them, or give your role the “Edit locations, routes and prices” permission under <Link to="/admin/roles">Roles and permissions</Link>.</p>
      )}
      <ol className="setup" aria-label="How to set prices">
        {steps.map(([key, title, sub, done], i) => (
          <li key={key}>
            <button type="button" className={`setup-step${done ? ' done' : ''}${current === key ? ' on' : ''}`} aria-pressed={current === key} onClick={() => go(key)}>
              <span className="setup-num" aria-hidden="true">{done ? '✓' : i + 1}</span>
              <span><b>{title}</b><small>{sub}</small></span>
            </button>
          </li>
        ))}
      </ol>
      <p className="muted" style={{ fontSize: 15 }}>Customers can only book a route that is active, between active locations, with an active price for the parcel type. Changing a price never changes bookings already made. Every change is recorded in the audit log.</p>
      <div className="tabs" role="group" aria-label="Pricing sections">{TABS.map(([k, l]) => <button key={k} aria-pressed={current === k} onClick={() => go(k)}>{l}</button>)}</div>
      {current === 'routes' && <RoutesPrices canEdit={canEdit} onChange={routes.reload} onGoTo={go} />}
      {current === 'locations' && <Locations canEdit={canEdit} />}
      {current === 'categories' && <Categories canEdit={canEdit} />}
    </>
  );
}
