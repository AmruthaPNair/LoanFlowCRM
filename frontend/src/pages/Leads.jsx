import { useCallback, useEffect, useState } from 'react';
import { Download, Filter, Plus, Search, Upload, Users } from 'lucide-react';
import { api } from '../services/api';
import { useAuth } from '../context/AuthContext';
import StatusBadge from '../components/common/StatusBadge';
import Modal from '../components/common/Modal';
import Toast from '../components/common/Toast';

const emptyLead = { customerName: '', phone: '', alternatePhone: '', email: '', city: '', state: '', address: '', employmentType: '', monthlyIncome: '', loanType: 'Personal Loan', requestedAmount: '', leadSource: 'Website', priority: 'Medium', remarks: '' };
const statuses = ['New', 'Assigned', 'Contacted', 'Interested', 'Not Interested', 'Follow-up', 'Documents Pending', 'Application Submitted', 'Approved', 'Rejected', 'Disbursed'];
const csv = value => `"${String(value ?? '').replace(/"/g, '""')}"`;

export default function Leads() {
  const { user } = useAuth();
  const [data, setData] = useState({ items: [], total: 0, pages: 0 });
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [loanType, setLoanType] = useState('');
  const [priority, setPriority] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize] = useState(() => {
    try { return Number(JSON.parse(localStorage.getItem('loanflow_preferences') || '{}').defaultPageSize) || 20; } catch { return 20; }
  });
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [viewing, setViewing] = useState(null);
  const [form, setForm] = useState(emptyLead);
  const [toast, setToast] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [formError, setFormError] = useState('');

  const loadLeads = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const query = new URLSearchParams({ search, status, loanType, priority, page: String(page), limit: String(pageSize) });
      const result = await api(`/leads?${query}`);
      if (!result || !Array.isArray(result.items)) throw new Error('The leads response was not in the expected format');
      setData({ items: result.items, total: Number(result.total) || 0, pages: Number(result.pages) || 0 });
    } catch (e) { setError(e.message || 'Unable to load leads'); }
    finally { setLoading(false); }
  }, [search, status, loanType, priority, page, pageSize]);
  useEffect(() => { loadLeads(); }, [loadLeads]);
  useEffect(() => { setPage(1); }, [search, status, loanType, priority]);

  const updateStatus = async (lead, nextStatus) => {
    try { await api(`/leads/${lead._id}`, { method: 'PUT', body: JSON.stringify({ status: nextStatus }) }); setToast('Lead updated'); await loadLeads(); }
    catch (e) { setError(e.message || 'Unable to update lead'); }
  };
  const openForm = (lead = null) => {
    setEditing(lead);
    setForm(lead ? { ...emptyLead, ...lead, monthlyIncome: lead.monthlyIncome ?? '', requestedAmount: lead.requestedAmount ?? '' } : emptyLead);
    setFormError(''); setOpen(true);
  };
  const submit = async event => {
    event.preventDefault(); setFormError(''); setBusy(true);
    try {
      const { _id, assignedTo, createdAt, updatedAt, __v, ...leadFields } = form;
      const body = { ...leadFields, monthlyIncome: form.monthlyIncome ? Number(form.monthlyIncome) : undefined, requestedAmount: Number(form.requestedAmount) };
      await api(editing ? `/leads/${editing._id}` : '/leads', { method: editing ? 'PUT' : 'POST', body: JSON.stringify(body) });
      setOpen(false); setToast(editing ? 'Lead updated successfully' : 'Lead created successfully'); await loadLeads();
    } catch (e) { setFormError(e.message || 'Unable to save lead'); }
    finally { setBusy(false); }
  };
  const remove = async lead => {
    if (!window.confirm(`Delete the lead for ${lead.customerName || 'this customer'}?`)) return;
    try { await api(`/leads/${lead._id}`, { method: 'DELETE' }); setToast('Lead deleted'); await loadLeads(); }
    catch (e) { setError(e.message || 'Unable to delete lead'); }
  };
  const exportCsv = async () => {
    try {
      const token = localStorage.getItem('loanflow_token');
      const response = await fetch('/api/leads/export.csv', { headers: token ? { Authorization: `Bearer ${token}` } : {} });
      if (!response.ok) {
        const result = await response.json().catch(() => ({}));
        throw new Error(result.message || 'Unable to export leads');
      }
      const blob = await response.blob();
      const link = document.createElement('a'); link.href = URL.createObjectURL(blob); link.download = 'loanflow-leads.csv'; link.click(); URL.revokeObjectURL(link.href);
    } catch (e) { setError(e.message || 'Unable to export leads'); }
  };
  const exportPageCsv = () => {
    const columns = ['customerName', 'phone', 'email', 'loanType', 'requestedAmount', 'status', 'priority', 'city', 'state'];
    const content = [columns.join(','), ...data.items.map(row => columns.map(key => csv(row[key])).join(','))].join('\r\n');
    const link = document.createElement('a'); link.href = URL.createObjectURL(new Blob([content], { type: 'text/csv;charset=utf-8' })); link.download = 'loanflow-leads.csv'; link.click(); URL.revokeObjectURL(link.href);
  };
  const uploadCsv = async event => {
    const file = event.target.files?.[0]; event.target.value = '';
    if (!file) return;
    const body = new FormData(); body.append('file', file);
    try { await api('/leads/bulk-upload', { method: 'POST', body }); setToast('CSV uploaded'); await loadLeads(); }
    catch (e) { setError(e.message || 'CSV upload failed'); }
  };

  return <div>
    <Toast message={toast} onClose={() => setToast('')} />
    <div className="page-heading"><div><p>Lead management</p><h1>{user.role === 'Admin' ? 'All Leads' : 'My Leads'}</h1></div>
      {user.role === 'Admin' && <button className="primary-button compact" onClick={() => openForm()}><Plus />Add lead</button>}
    </div>
    <div className="filter-bar">
      <div className="search-box"><Search /><input aria-label="Search leads" placeholder="Search name, phone or email" value={search} onChange={e => setSearch(e.target.value)} /></div>
      <div className="filter-select"><Filter /><select aria-label="Filter leads by status" value={status} onChange={e => setStatus(e.target.value)}><option value="">All statuses</option>{statuses.map(x => <option key={x}>{x}</option>)}</select></div>
      <select className="standalone-select" aria-label="Filter by loan type" value={loanType} onChange={e => setLoanType(e.target.value)}><option value="">All loan types</option>{['Personal Loan','Home Loan','Business Loan','Vehicle Loan','Education Loan','Other'].map(x => <option key={x}>{x}</option>)}</select>
      <select className="standalone-select" aria-label="Filter by priority" value={priority} onChange={e => setPriority(e.target.value)}><option value="">All priorities</option>{['Low','Medium','High'].map(x => <option key={x}>{x}</option>)}</select>
      <button className="secondary-button" onClick={user.role === 'Admin' ? exportCsv : exportPageCsv}><Download />{user.role === 'Admin' ? 'Export all' : 'Export page'}</button>
      {user.role === 'Admin' && <label className="secondary-button upload-button"><Upload />Upload CSV<input type="file" accept=".csv,text/csv" onChange={uploadCsv} /></label>}
    </div>
    {error && <div className="form-error" role="alert"><span>{error}</span><button className="secondary-button" onClick={loadLeads}>Retry</button></div>}
    <div className="panel"><div className="table-wrap">
      {loading ? <div className="loading-card" role="status">Loading leads…</div> : error ? null : data.items.length === 0 ?
        <div className="empty-state"><Users /><h3>No leads found</h3><p>{search || status || loanType || priority ? 'Try adjusting your search or filters.' : 'Add a lead to get started.'}</p></div> :
        <table><thead><tr><th>Customer</th><th>Loan type</th><th>Amount</th><th>Status</th><th>Assigned to</th><th>Priority</th><th>Actions</th></tr></thead><tbody>
          {data.items.map(lead => <tr key={lead._id}>
            <td><button className="text-button" onClick={() => setViewing(lead)}><strong>{lead.customerName || 'Unnamed customer'}</strong></button><span className="cell-sub">{lead.phone || 'No phone'}{lead.email ? ` · ${lead.email}` : ''}</span></td>
            <td>{lead.loanType || '—'}</td><td>₹{(Number(lead.requestedAmount) || 0).toLocaleString('en-IN')}</td><td><StatusBadge value={lead.status} /></td>
            <td>{lead.assignedTo?.fullName || 'Unassigned'}</td><td><span className={`priority priority-${lead.priority?.toLowerCase() || 'medium'}`}>{lead.priority || 'Medium'}</span></td>
            <td className="action-cell">{user.role === 'Staff' ? <select className="table-select" aria-label={`Update status for ${lead.customerName}`} value={lead.status || 'Assigned'} onChange={e => updateStatus(lead, e.target.value)}>{statuses.filter(x => !['New','Approved','Rejected','Disbursed'].includes(x)).map(x => <option key={x}>{x}</option>)}</select> : <><button className="table-action" onClick={() => openForm(lead)}>Edit</button><button className="table-action" onClick={() => setViewing(lead)}>View</button><button className="table-action danger-text" onClick={() => remove(lead)}>Delete</button></>}</td>
          </tr>)}
        </tbody></table>}
    </div></div>
    <div className="pagination"><span>{data.total} leads · Page {page}{data.pages ? ` of ${data.pages}` : ''}</span><div><button className="secondary-button" disabled={page <= 1 || loading} onClick={() => setPage(v => Math.max(1, v - 1))}>Previous</button><button className="secondary-button" disabled={loading || page >= data.pages} onClick={() => setPage(v => v + 1)}>Next</button></div></div>
    <Modal title={editing ? 'Edit lead' : 'Create new lead'} open={open} onClose={() => setOpen(false)} footer={<><button className="secondary-button" onClick={() => setOpen(false)}>Cancel</button><button type="submit" form="lead-form" className="primary-button" disabled={busy}>{busy ? 'Saving…' : editing ? 'Save changes' : 'Create lead'}</button></>}>
      <form id="lead-form" className="form-grid" onSubmit={submit}>
        {formError && <div className="form-error span-2" role="alert">{formError}</div>}
        {[['customerName','Customer name','text'],['phone','Phone number','tel'],['email','Email','email'],['alternatePhone','Alternate phone','tel'],['city','City','text'],['state','State','text'],['monthlyIncome','Monthly income','number'],['requestedAmount','Requested amount','number']].map(([key,label,type]) => <label key={key}>{label}<input type={type} required={['customerName','phone','requestedAmount'].includes(key)} min={type==='number'?'0':undefined} value={form[key] ?? ''} onChange={e => setForm(v => ({ ...v, [key]: e.target.value }))} /></label>)}
        <label className="span-2">Address<textarea value={form.address || ''} onChange={e => setForm(v => ({ ...v, address: e.target.value }))} /></label>
        <label>Loan type<select value={form.loanType} onChange={e => setForm(v => ({ ...v, loanType: e.target.value }))}>{['Personal Loan','Home Loan','Business Loan','Vehicle Loan','Education Loan','Other'].map(x => <option key={x}>{x}</option>)}</select></label>
        <label>Priority<select value={form.priority} onChange={e => setForm(v => ({ ...v, priority: e.target.value }))}>{['Low','Medium','High'].map(x => <option key={x}>{x}</option>)}</select></label>
        <label>Status<select value={form.status || 'New'} onChange={e => setForm(v => ({ ...v, status: e.target.value }))}>{statuses.map(x => <option key={x}>{x}</option>)}</select></label>
        <label>Lead source<input value={form.leadSource || ''} onChange={e => setForm(v => ({ ...v, leadSource: e.target.value }))} /></label>
      </form>
    </Modal>
    <Modal title="Lead details" open={Boolean(viewing)} onClose={() => setViewing(null)} footer={<button className="secondary-button" onClick={() => setViewing(null)}>Close</button>}>
      {viewing && <dl className="details-grid">{[['Customer',viewing.customerName],['Phone',viewing.phone],['Email',viewing.email],['Loan type',viewing.loanType],['Amount',`₹${Number(viewing.requestedAmount || 0).toLocaleString('en-IN')}`],['Status',viewing.status],['Priority',viewing.priority],['Assigned to',viewing.assignedTo?.fullName || 'Unassigned'],['Address',[viewing.address,viewing.city,viewing.state].filter(Boolean).join(', ')],['Remarks',viewing.remarks]].map(([k,v]) => <div key={k}><dt>{k}</dt><dd>{v || '—'}</dd></div>)}</dl>}
    </Modal>
  </div>;
}
