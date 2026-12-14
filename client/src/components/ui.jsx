import { useEffect, useRef } from 'react';

export function Field({ label, error, hint, children }) {
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      {children}
      {hint && !error && <span className="hint">{hint}</span>}
      {error && <span className="err" role="alert">{error}</span>}
    </label>
  );
}
export const Alert = ({ kind = 'err', children }) => (children ? <p className={`alert ${kind}`} role={kind === 'err' ? 'alert' : 'status'}>{children}</p> : null);
export const Loading = ({ label = 'Loading…' }) => <p className="muted pad-s" role="status">{label}</p>;
export const Empty = ({ title, children }) => <div className="empty"><b>{title}</b>{children && <p>{children}</p>}</div>;

/** Modal built on <dialog> so focus trapping and Escape work natively. */
export function Dialog({ open, onClose, title, children, wide }) {
  const ref = useRef(null);
  useEffect(() => {
    const d = ref.current; if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog ref={ref} className={wide ? 'dlg wide' : 'dlg'} onClose={onClose} onClick={(e) => { if (e.target === ref.current) onClose(); }}>
      {open && <div className="dlg-body"><h2>{title}</h2>{children}</div>}
    </dialog>
  );
}

export function ConfirmDialog({ open, title, message, confirmLabel = 'Confirm', danger, busy, onConfirm, onClose }) {
  return (
    <Dialog open={open} onClose={onClose} title={title}>
      <p>{message}</p>
      <div className="actions">
        <button className="btn ghost" onClick={onClose} disabled={busy}>Keep as is</button>
        <button className={`btn ${danger ? 'danger' : ''}`} onClick={onConfirm} disabled={busy}>{busy ? 'Working…' : confirmLabel}</button>
      </div>
    </Dialog>
  );
}

export function Pager({ page, pageSize, total, onPage }) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (pages <= 1) return null;
  return (
    <nav className="pager" aria-label="Pages">
      <button className="btn ghost sm" disabled={page <= 1} onClick={() => onPage(page - 1)}>Previous</button>
      <span>Page {page} of {pages}</span>
      <button className="btn ghost sm" disabled={page >= pages} onClick={() => onPage(page + 1)}>Next</button>
    </nav>
  );
}

export const STATUS_TONE = {
  booking_received: 'grey', payment_confirmed: 'blue', booking_approved: 'blue', awaiting_pickup: 'amber', picked_up: 'amber',
  in_transit: 'amber', arrived_at_destination: 'amber', out_for_delivery: 'amber', delivered: 'green', delivery_failed: 'red', cancelled: 'grey',
};
export const StatusBadge = ({ status, label }) => <span className={`badge ${STATUS_TONE[status] || 'grey'}`}>{label}</span>;
