import { useState } from 'react';
import { api, fmtDate } from '../../api.js';
import { useApi } from '../../components/hooks.js';
import { useToast } from '../../components/Toast.jsx';
import { Alert, Loading, Empty, Pager, Field } from '../../components/ui.jsx';

const KIND = { quote: 'Quote request', shipment: 'About a shipment', question: 'Question' };
const STATUS = { new: 'New', replied: 'Replied', closed: 'Closed' };

/** Messages sent through the website's contact form. Staff reply by email, then mark them replied or closed. */
export default function Messages() {
  const toast = useToast();
  const [status, setStatus] = useState('new');
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const { data, error, loading, reload } = useApi(`/admin/enquiries?${new URLSearchParams({ page, pageSize: 25, ...(status ? { status } : {}) })}`);

  const pick = (m) => { setOpen(open?.id === m.id ? null : m); setNote(m.staffNote || ''); setErr(''); };
  const mark = async (m, next) => {
    setBusy(true); setErr('');
    try {
      await api(`/admin/enquiries/${m.id}`, { method: 'PATCH', body: { status: next, staffNote: note } });
      toast(next === 'replied' ? 'Marked as replied' : next === 'closed' ? 'Closed' : 'Moved back to new');
      setOpen(null); reload?.();
    } catch (x) { setErr(x.message); } finally { setBusy(false); }
  };
  const subject = (m) => encodeURIComponent(m.kind === 'quote' ? `Your shipping quote${m.from && m.to ? `: ${m.from} to ${m.to}` : ''}` : m.kind === 'shipment' ? `Your shipment ${m.trackingRef}`.trim() : 'Your message');

  return (
    <>
      <h1>Messages{data?.unread ? ` (${data.unread} new)` : ''}</h1>
      <p className="muted" style={{ marginTop: -6 }}>Sent through the contact form on the website. Reply by email, then mark the message as replied.</p>
      <div className="seg" role="tablist" aria-label="Filter messages">
        {[['new', 'New'], ['replied', 'Replied'], ['closed', 'Closed'], ['', 'All']].map(([v, l]) => (
          <button key={l} type="button" role="tab" aria-selected={status === v} className={status === v ? 'on' : ''} onClick={() => { setStatus(v); setPage(1); setOpen(null); }}>{l}</button>
        ))}
      </div>
      <Alert>{error}</Alert>
      {loading && !data ? <Loading /> : !data || data.rows.length === 0 ? <Empty title={status === 'new' ? 'No new messages' : 'Nothing here'}>New messages from the website appear here.</Empty> : (
        <div className="msgs">
          {data.rows.map((m) => (
            <article key={m.id} className={`msg${open?.id === m.id ? ' open' : ''}${m.status === 'new' ? ' unread' : ''}`}>
              <button type="button" className="msg-head" onClick={() => pick(m)} aria-expanded={open?.id === m.id}>
                <b>{m.fullName}</b>
                <span className="msg-kind">{KIND[m.kind]}{m.kind === 'quote' && m.from && m.to ? `: ${m.from} to ${m.to}` : ''}{m.kind === 'shipment' && m.trackingRef ? `: ${m.trackingRef}` : ''}</span>
                <span className="msg-when">{fmtDate(m.createdAt)}</span>
              </button>
              {open?.id === m.id && (
                <div className="msg-body">
                  <p className="msg-text">{m.message}</p>
                  <dl className="kv">
                    <dt>Email</dt><dd><a href={`mailto:${m.email}?subject=${subject(m)}`}>{m.email}</a></dd>
                    {m.phone && <><dt>Phone</dt><dd>{m.phone}</dd></>}
                    {m.cargo && <><dt>Cargo</dt><dd>{m.cargo}</dd></>}
                    {m.trackingRef && <><dt>Tracking number</dt><dd>{m.trackingRef}</dd></>}
                    <dt>Status</dt><dd>{STATUS[m.status]}{m.handledBy ? `, by ${m.handledBy}` : ''}</dd>
                  </dl>
                  <Alert>{err}</Alert>
                  <Field label="Note for the team (optional)" hint="Only staff see this."><textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} /></Field>
                  <div className="actions" style={{ justifyContent: 'flex-start' }}>
                    <a className="btn" href={`mailto:${m.email}?subject=${subject(m)}`}>Reply by email</a>
                    {m.status !== 'replied' && <button type="button" className="btn ghost" disabled={busy} onClick={() => mark(m, 'replied')}>Mark as replied</button>}
                    {m.status !== 'closed' && <button type="button" className="btn ghost" disabled={busy} onClick={() => mark(m, 'closed')}>Close</button>}
                    {m.status !== 'new' && <button type="button" className="btn ghost" disabled={busy} onClick={() => mark(m, 'new')}>Move back to new</button>}
                  </div>
                </div>
              )}
            </article>
          ))}
          <Pager page={data.page} pageSize={data.pageSize} total={data.total} onPage={setPage} />
        </div>
      )}
    </>
  );
}
