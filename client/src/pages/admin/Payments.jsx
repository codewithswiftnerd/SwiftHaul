import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api, naira, fmtDate } from '../../api.js';
import { useAuth } from '../../auth/AuthContext.jsx';
import { useToast } from '../../components/Toast.jsx';
import { ConfirmDialog } from '../../components/ui.jsx';
import { useApi } from '../../components/hooks.js';
import { Alert, Loading, Empty, Pager } from '../../components/ui.jsx';
import { SearchForm } from '../../components/admin.jsx';

const FILTERS = [['', 'All'], ['problems', 'Needs attention'], ['success', 'Successful'], ['initialized', 'Started'], ['failed', 'Failed'], ['abandoned', 'Abandoned'], ['needs_refund', 'Refund needed']];
const TONE = { success: 'green', failed: 'red', abandoned: 'red', initialized: 'grey' };

export default function Payments() {
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const { can } = useAuth();
  const toast = useToast();
  const [refund, setRefund] = useState(null);
  const [busy, setBusy] = useState(false);
  const { data, error, loading, reload } = useApi(`/admin/payments?${new URLSearchParams({ page, pageSize: 25, ...(q ? { q } : {}), ...(status ? { status } : {}) })}`);
  const mode = useApi('/admin/payments/config');
  return (
    <>
      <h1>Payments</h1>
      {mode.data && !mode.data.configured && <p className="banner">Online payment is not configured (PAYSTACK_SECRET_KEY is missing). Customers cannot pay online until it is set.</p>}
      {mode.data?.mode === 'test' && <p className="banner">Paystack is in TEST mode. No real money is collected.</p>}
      <SearchForm placeholder="Reference, tracking number, name or phone" onSearch={(v) => { setPage(1); setQ(v); }}>
        <select aria-label="Payment status" value={status} onChange={(e) => { setPage(1); setStatus(e.target.value); }} style={{ width: 'auto' }}>{FILTERS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
      </SearchForm>
      <Alert>{error}</Alert>
      {loading && !data ? <Loading /> : !data || data.rows.length === 0 ? <Empty title="No payments found" /> : (
        <div className="scroll"><table>
          <thead><tr><th>Reference</th><th>Booking</th><th>Customer</th><th>Amount</th><th>Status</th><th>Date</th></tr></thead>
          <tbody>{data.rows.map((p) => (
            <tr key={p.id} className={p.isProblem ? 'problem' : ''}>
              <td><code>{p.reference}</code><br /><small className="muted">{p.method.replace('_', ' ')}{p.channel ? ` · ${p.channel}` : ''}</small></td>
              <td><Link to={`/admin/orders/${p.order.id}`}>{p.order.trackingNumber}</Link><br /><small className="muted">booking: {p.order.paymentStatus.replace('_', ' ')}</small></td>
              <td>{p.customer.name}<br /><small className="muted">{p.customer.phone}</small></td>
              <td>{naira(p.amountKobo)}</td>
              <td><span className={`badge ${TONE[p.status] || 'grey'}`}>{p.status}</span>{p.needsRefund && <> <span className="badge red">{p.refundedAt ? 'refunded' : 'refund needed'}</span></>}
                {p.needsRefund && !p.refundedAt && can('payments.manage') && <><br /><button className="btn ghost sm" style={{ marginTop: 6 }} onClick={() => setRefund(p)}>Mark refunded</button></>}
                {p.failureReason && <><br /><small className="muted">{p.failureReason}</small></>}</td>
              <td>{fmtDate(p.paidAt || p.createdAt)}</td></tr>))}</tbody>
        </table><Pager page={data.page} pageSize={data.pageSize} total={data.total} onPage={setPage} /></div>
      )}
      <ConfirmDialog open={!!refund} busy={busy} title="Mark this payment as refunded?" message="Only after you have refunded it in the Paystack dashboard or by transfer. This is recorded in the audit log."
        confirmLabel="Mark refunded" onClose={() => setRefund(null)} onConfirm={async () => {
          setBusy(true);
          try { await api(`/admin/payments/${refund.id}/mark-refunded`, { method: 'POST' }); toast('Marked as refunded'); setRefund(null); reload(); }
          catch (x) { toast(x.message, 'err'); } finally { setBusy(false); }
        }} />
    </>
  );
}
