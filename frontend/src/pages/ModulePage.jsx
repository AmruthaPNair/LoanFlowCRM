import { useCallback, useEffect, useMemo, useState } from 'react';
import { Download, Plus, RefreshCw, Upload } from 'lucide-react';
import { api } from '../services/api';
import StatusBadge from '../components/common/StatusBadge';
import Modal from '../components/common/Modal';
import Toast from '../components/common/Toast';
import { useAuth } from '../context/AuthContext';

const titles = { assignments: 'Lead Assignment', employees: 'Employees', calls: 'Call Tracking', followups: 'Follow-ups', documents: 'Documents', applications: 'Loan Applications', banks: 'Banks & Schemes', reports: 'Reports', settings: 'Settings', performance: 'My Performance', profile: 'Profile' };
const appStatuses = ['Draft', 'Documents Pending', 'Submitted', 'Under Review', 'Approved', 'Rejected', 'Disbursed', 'Closed'];
const csvCell = value => `"${String(value ?? '').replace(/"/g, '""')}"`;
const idOf = value => value && typeof value === 'object' ? value._id || value.id || '' : value || '';
const labelOf = (value, key = 'fullName') => value && typeof value === 'object' ? value[key] || value.name || value.customerName || value.email || '—' : value || '—';
const dateValue = value => value ? new Date(value).toISOString().slice(0, 10) : '';

export default function ModulePage({ section }) {
  const { user, updateUser } = useAuth();
  const [rows, setRows] = useState([]);
  const [related, setRelated] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);
  const [selected, setSelected] = useState([]);
  const [employeeId, setEmployeeId] = useState('');
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [category, setCategory] = useState('All');
  const [reportType, setReportType] = useState('All');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [employeeProfile, setEmployeeProfile] = useState(null);
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState('');
  const [preferences, setPreferences] = useState(() => {
    try { return JSON.parse(localStorage.getItem('loanflow_preferences') || '{"emailNotifications":true,"compactTables":false,"defaultPageSize":20}'); } catch { return {}; }
  });
  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      let result = [], extra = {};
      if (section === 'assignments') {
        const [leads, employees, workload, history] = await Promise.all([
          api('/leads?limit=100'), api('/employees?status=Active'),
          api('/leads/assignments/workload').catch(() => []), api('/leads/assignments/history').catch(() => [])
        ]);
        result = leads.items || [];
        extra.employees = Array.isArray(employees) ? employees : [];
        extra.workload = Array.isArray(workload) ? workload : workload?.items || workload?.workload || [];
        extra.history = Array.isArray(history) ? history : history?.items || history?.history || [];
      } else if (section === 'employees') result = await api('/employees');
      else if (['calls','followups','documents','applications'].includes(section)) {
        const path = { calls: '/calls', followups: '/followups', documents: '/documents', applications: '/applications' }[section];
        result = await api(section === 'followups' && ['Today','Overdue','Upcoming'].includes(category)
          ? `${path}?bucket=${{Today:'today',Overdue:'overdue',Upcoming:'upcoming'}[category]}`
          : path);
        if (['calls','followups','applications'].includes(section)) {
          const leads = await api('/leads?limit=100'); extra.leads = leads.items || [];
        }
        if (section === 'applications') {
          const [banks, schemes] = await Promise.all([api('/banks'), api('/schemes')]);
          extra.banks = banks || []; extra.schemes = schemes || [];
          if (user.role === 'Admin') extra.employees = await api('/employees?status=Active');
        }
      } else if (section === 'banks') {
        const [banks, schemes] = await Promise.all([api('/banks'), api('/schemes')]);
        result = [...(banks || []).map(x => ({ ...x, _kind: 'bank' })), ...(schemes || []).map(x => ({ ...x, _kind: 'scheme' }))];
        extra.schemes = schemes || []; extra.banks = banks || [];
      } else if (section === 'reports') {
        const reportEndpoints = { Performance:'/reports/performance', Calls:'/reports/calls', Leads:'/reports/leads', Conversion:'/reports/conversion', Applications:'/reports/applications', Disbursements:'/reports/disbursements', 'Follow-ups':'/reports/followups' };
        const query = new URLSearchParams(); if (fromDate) query.set('from', fromDate); if (toDate) query.set('to', toDate);
        const queryString = query.toString();
        const names = reportType === 'All' ? Object.keys(reportEndpoints) : [reportType];
        const reports = await Promise.all(names.map(async name => {
          try {
            const value = await api(`${reportEndpoints[name]}${queryString ? `?${queryString}` : ''}`);
            const list = Array.isArray(value) ? value : Array.isArray(value?.items) ? value.items : value && typeof value === 'object' ? [value] : [];
            return { name, list: list.map(item => ({ ...item, report: name })) };
          } catch (e) { return { name, list: [], error: e.message }; }
        }));
        result = reports.flatMap(report => report.list);
        const unavailable = reports.filter(report => report.error).map(report => report.name);
        if (unavailable.length) setError(`Reports unavailable from API: ${unavailable.join(', ')}`);
      } else if (section === 'settings') {
        const value = await api('/settings');
        const settings = value?.settings || value || {};
        setPreferences(current => {
          const next = { ...current, ...settings };
          localStorage.setItem('loanflow_preferences', JSON.stringify(next));
          document.documentElement.classList.toggle('compact-tables', Boolean(next.compactTables));
          return next;
        });
      } else if (section === 'performance') result = await api('/dashboard/staff');
      else if (section === 'profile') result = [await api('/auth/me')];
      setRows(Array.isArray(result) ? result : result && typeof result === 'object' ? [result] : []);
      setRelated(extra);
    } catch (e) { setError(e.message || 'Unable to load this page'); }
    finally { setLoading(false); }
  }, [section, reload, user.role, category, reportType, fromDate, toDate]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { setSelected([]); setStatusFilter(''); setQuery(''); setCategory('All'); setReportType('All'); setFromDate(''); setToDate(''); setEditing(null); setOpen(false); }, [section]);

  const notifyFailure = e => setError(e.message || 'The action could not be completed');
  const update = async (path, method, body) => {
    setBusy(true); setFormError('');
    try {
      await api(path, { method, body: body instanceof FormData ? body : JSON.stringify(body) });
      setOpen(false); setEditing(null); setToast('Changes saved successfully'); await load();
    } catch (e) { setFormError(e.message || 'Unable to save changes'); }
    finally { setBusy(false); }
  };
  const openNew = (initial = {}) => { setEditing(initial._id || initial._newScheme ? initial : null); setFormError(''); setOpen(true); };
  const assign = async () => {
    if (!selected.length || !employeeId) { setError('Select at least one lead and an employee'); return; }
    try { await api('/leads/assign', { method: 'POST', body: JSON.stringify({ leadIds: selected, employeeId }) }); setSelected([]); setToast('Leads assigned successfully'); await load(); }
    catch (e) { notifyFailure(e); }
  };
  const statusAction = async (path, status, extra = {}) => {
    try { await api(path, { method: 'PUT', body: JSON.stringify({ status, ...extra }) }); setToast(`Updated to ${status}`); await load(); }
    catch (e) { notifyFailure(e); }
  };
  const exportRows = (items = rows, name = section) => {
    if (!items.length) { setError('There are no records to export'); return; }
    const keys = [...new Set(items.flatMap(Object.keys))].filter(k => !['_id','__v','password','filePath','timeline'].includes(k));
    const content = [keys.join(','), ...items.map(item => keys.map(k => csvCell(item[k] && typeof item[k] === 'object' ? labelOf(item[k]) : item[k])).join(','))].join('\r\n');
    const link = document.createElement('a'); link.href = URL.createObjectURL(new Blob([content], { type: 'text/csv;charset=utf-8' })); link.download = `loanflow-${name}.csv`; link.click(); URL.revokeObjectURL(link.href);
  };
  const saveForm = event => {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    const values = Object.fromEntries([...formData.entries()].filter(([key]) => key !== 'file'));
    if (section === 'settings') {
      const next = { ...preferences, emailNotifications: formData.has('emailNotifications'), compactTables: formData.has('compactTables'), defaultPageSize: Number(values.defaultPageSize) || 20 };
      setPreferences(next); localStorage.setItem('loanflow_preferences', JSON.stringify(next)); setOpen(false); setToast('Settings saved on this device'); return;
    }
    if (section === 'documents') {
      const body = new FormData(); body.append('lead', values.lead); body.append('documentType', values.documentType);
      const file = formData.get('file'); if (file) body.append('file', file);
      update('/documents/upload', 'POST', body); return;
    }
    if (section === 'employees') {
      if (!editing && !values.password) { setFormError('A temporary password is required'); return; }
      if (editing) delete values.password;
      values.dailyCallTarget = Number(values.dailyCallTarget || 100);
      update(editing ? `/employees/${editing._id}` : '/employees', editing ? 'PUT' : 'POST', values); return;
    }
    if (section === 'followups') {
      if (values.date) values.date = new Date(`${values.date}T${values.time || '09:00'}:00`).toISOString();
      update(editing ? `/followups/${editing._id}` : '/followups', editing ? 'PUT' : 'POST', values); return;
    }
    if (section === 'calls') {
      values.duration = Number(values.duration || 0);
      if (values.nextFollowUpDate) values.nextFollowUpDate = new Date(values.nextFollowUpDate).toISOString();
      update('/calls', 'POST', values); return;
    }
    if (section === 'applications') {
      values.loanAmount = Number(values.loanAmount);
      values.applicationDate = values.applicationDate ? new Date(values.applicationDate).toISOString() : undefined;
      update(editing ? `/applications/${editing._id}` : '/applications', editing ? 'PUT' : 'POST', values); return;
    }
    if (section === 'banks') {
      if (values.interestRate !== undefined && values.interestRate !== '') values.interestRate = Number(values.interestRate);
      for (const key of ['minimumAmount','maximumAmount']) if (values[key]) values[key] = Number(values[key]);
      const isScheme = formData.has('isScheme') || editing?._kind === 'scheme' || editing?._newScheme;
      delete values.isScheme;
      if (isScheme && !values.bank) { setFormError('Select the bank for this scheme'); return; }
      if (!isScheme) { delete values.bank; delete values.loanType; delete values.interestRate; delete values.minimumAmount; delete values.maximumAmount; delete values.tenure; delete values.eligibility; }
      const kind = isScheme ? 'schemes' : 'banks';
      update(editing?._id ? `/${kind}/${editing._id}` : `/${kind}`, editing?._id ? 'PUT' : 'POST', values); return;
    }
  };
  const saveSettings = async value => {
    setBusy(true); setError('');
    try {
      const saved = await api('/settings', { method: 'PUT', body: JSON.stringify(value) });
      const next = { ...value, ...(saved?.settings || saved || {}) };
      setPreferences(next); localStorage.setItem('loanflow_preferences', JSON.stringify(next)); document.documentElement.classList.toggle('compact-tables', Boolean(next.compactTables)); setToast('Settings saved successfully');
    } catch (e) { setError(e.message || 'Unable to save settings'); }
    finally { setBusy(false); }
  };

  const filtered = useMemo(() => {
    const term = query.trim().toLowerCase();
    return rows.filter(row => {
      const text = Object.entries(row).filter(([key]) => !['timeline','password'].includes(key)).map(([,value]) => value && typeof value === 'object' ? Object.values(value).join(' ') : String(value ?? '')).join(' ').toLowerCase();
      const status = row.status || '';
      let categoryMatch = true;
      if (section === 'followups') {
        const date = row.date ? new Date(row.date) : null, today = new Date(); today.setHours(0,0,0,0);
        const tomorrow = new Date(today.getTime() + 86400000);
        if (category === 'Today') categoryMatch = status === 'Pending' && date && date >= today && date < tomorrow;
        if (category === 'Overdue') categoryMatch = status === 'Pending' && date && date < today;
        if (category === 'Upcoming') categoryMatch = status === 'Pending' && date && date >= tomorrow;
        if (category === 'Completed' || category === 'Cancelled') categoryMatch = status === category;
      }
      return (!term || text.includes(term)) && (!statusFilter || status === statusFilter) && categoryMatch;
    });
  }, [rows, query, statusFilter, category, section]);

  if (section === 'settings') return <SettingsPage user={user} preferences={preferences} onSave={saveSettings} toast={toast} setToast={setToast} error={error} busy={busy} />;
  const canCreate = ['employees','calls','followups','documents','applications','banks'].includes(section);
  const actionLabel = ({ employees:'Add employee', calls:'Log a call', followups:'Schedule follow-up', documents:'Upload document', applications:'New application', banks:'Add bank' })[section];
  return <div><Toast message={toast} onClose={() => setToast('')} />
    <div className="page-heading"><div><p>{user.role === 'Admin' ? 'Administration' : 'Staff portal'}</p><h1>{titles[section] || section}</h1></div>
      <div className="heading-actions"><button className="secondary-button compact" onClick={load} disabled={loading}><RefreshCw />Refresh</button>
        {section === 'reports' && <button className="secondary-button" onClick={() => exportRows(filtered,'reports')}><Download />Export CSV</button>}
        {canCreate && section === 'banks' && <button className="secondary-button compact" onClick={() => openNew({ _newScheme: true, _kind: 'scheme' })}><Plus />Add scheme</button>}
        {canCreate && <button className="primary-button compact" onClick={() => openNew()}><Plus />{actionLabel}</button>}
      </div>
    </div>
    {error && <div className="form-error" role="alert"><span>{error}</span><button className="secondary-button" onClick={() => setReload(x => x + 1)}>Retry</button></div>}
    {section === 'assignments' && <div className="assignment-toolbar panel"><label>Assign selected leads to<select value={employeeId} onChange={e => setEmployeeId(e.target.value)}><option value="">Select an employee</option>{(related.employees || []).map(e => <option value={e._id} key={e._id}>{e.fullName} · {e.dailyCallTarget || 100} daily target</option>)}</select></label><button className="primary-button" disabled={!selected.length || !employeeId} onClick={assign}>Assign {selected.length || ''} lead{selected.length === 1 ? '' : 's'}</button><span className="workload-note">{(related.employees || []).length} active employees · workload data from API</span></div>}
    {section === 'followups' && <div className="category-tabs">{['All','Today','Overdue','Upcoming','Completed','Cancelled'].map(x => <button key={x} className={category === x ? 'active' : ''} onClick={() => setCategory(x)}>{x}</button>)}</div>}
    {section === 'reports' && <div className="filter-bar report-filters"><div className="search-box"><input aria-label="Search reports" placeholder="Search report rows" value={query} onChange={e => setQuery(e.target.value)} /></div><select className="standalone-select" aria-label="Report type" value={reportType} onChange={e => setReportType(e.target.value)}><option>All</option>{['Performance','Calls','Leads','Conversion','Applications','Disbursements','Follow-ups'].map(x => <option key={x}>{x}</option>)}</select><label className="report-date">From<input type="date" value={fromDate} onChange={e => setFromDate(e.target.value)} /></label><label className="report-date">To<input type="date" value={toDate} onChange={e => setToDate(e.target.value)} /></label></div>}
    {['calls','followups','documents','applications','employees','banks'].includes(section) && <div className="filter-bar"><div className="search-box"><input aria-label={`Search ${section}`} placeholder={`Search ${titles[section].toLowerCase()}…`} value={query} onChange={e => setQuery(e.target.value)} /></div>
      {section !== 'calls' && <select className="standalone-select" aria-label="Filter by status" value={statusFilter} onChange={e => setStatusFilter(e.target.value)}><option value="">All statuses</option>{(section === 'applications' ? appStatuses : section === 'followups' ? ['Pending','Completed','Cancelled'] : ['Active','Inactive','Pending','Verified','Rejected']).map(x => <option key={x}>{x}</option>)}</select>}
    </div>}
    {section === 'assignments' ? <Assignment rows={filtered} employees={related.employees || []} workload={related.workload || []} history={related.history || []} selected={selected} setSelected={setSelected} loading={loading} /> :
      section === 'performance' ? <Performance data={rows[0]} loading={loading} /> :
      section === 'profile' ? <Profile data={rows[0]} loading={loading} onSaved={updateUser} /> :
      <ModuleTable section={section} rows={filtered} loading={loading} onEdit={openNew} onAction={statusAction} onToast={setToast} onFail={notifyFailure} onProfile={setEmployeeProfile} reload={load} onExport={exportRows} user={user} />}
    <ModuleDialog section={section} open={open} editing={editing} related={related} user={user} onClose={() => setOpen(false)} onSubmit={saveForm} busy={busy} error={formError} />
    <Modal title="Employee profile & performance" open={Boolean(employeeProfile)} onClose={() => setEmployeeProfile(null)} footer={<button className="secondary-button" onClick={() => setEmployeeProfile(null)}>Close</button>}>
      {employeeProfile && <><dl className="details-grid">{[['Name',employeeProfile.employee?.fullName],['Employee ID',employeeProfile.employee?.employeeId],['Email',employeeProfile.employee?.email],['Phone',employeeProfile.employee?.phone],['Department',employeeProfile.employee?.department],['Designation',employeeProfile.employee?.designation],['Status',employeeProfile.employee?.status],['Daily target',employeeProfile.employee?.dailyCallTarget]].map(([label,value]) => <div key={label}><dt>{label}</dt><dd>{value || '—'}</dd></div>)}</dl><div className="profile-counts"><div><span>Assigned leads</span><strong>{employeeProfile.leadCount ?? 0}</strong></div><div><span>Call logs</span><strong>{employeeProfile.callCount ?? 0}</strong></div></div></>}
    </Modal>
  </div>;
}

function Assignment({ rows, employees, workload, history, selected, setSelected, loading }) {
  if (loading) return <div className="panel loading-card" role="status">Loading leads and employees…</div>;
  const unassigned = rows.filter(row => !row.assignedTo);
  const workloadById = Object.fromEntries(workload.map(item => [String(item.employee?._id || item.employee || item.employeeId?._id || item.employeeId || item.staff?._id || item.staff || item._id || item.id), item]));
  return <div className="assignment-layout"><div className="panel"><div className="panel-head"><h3>Unassigned leads</h3><span className="count-chip">{unassigned.length}</span></div>{unassigned.length ? unassigned.map(row => <label className="lead-row" key={row._id}><input type="checkbox" checked={selected.includes(row._id)} onChange={e => setSelected(value => e.target.checked ? [...value,row._id] : value.filter(id => id !== row._id))} /><div><strong>{row.customerName || 'Unnamed customer'}</strong><span>{row.loanType || 'Loan'} · ₹{(Number(row.requestedAmount)||0).toLocaleString('en-IN')}</span></div><StatusBadge value={row.priority || 'Medium'} /></label>) : <div className="empty-state"><h3>No unassigned leads</h3><p>All leads on this page currently have an owner.</p></div>}</div><div className="panel"><div className="panel-head"><div><h3>Employee workload</h3><p>Assigned leads and capacity</p></div></div>{employees.length ? employees.map(employee => { const stats = workloadById[String(employee._id)] || employee; return <div className="workload-row" key={employee._id}><strong>{employee.fullName}</strong><span>{stats.leadCount ?? stats.assignedLeads ?? stats.totalLeads ?? stats.leads ?? '—'} leads · {stats.dailyCallTarget ?? stats.capacity ?? employee.dailyCallTarget ?? '—'} target</span></div>; }) : <div className="empty-state"><p>No employee workload data.</p></div>}</div><div className="panel assignment-history"><div className="panel-head"><h3>Recent assignments</h3></div>{history.length ? history.slice(0,8).map((entry,i) => <div className="workload-row" key={entry._id || i}><strong>{labelOf(entry.employee || entry.assignedTo || entry.employeeId)}</strong><span>{entry.leadCount || entry.count || (entry.lead ? labelOf(entry.lead,'customerName') : 'Lead assignment')} · {entry.createdAt ? new Date(entry.createdAt).toLocaleDateString() : ''}</span></div>) : <div className="empty-state"><p>No assignment history yet.</p></div>}</div></div>;
}

function ModuleTable({ section, rows, loading, onEdit, onAction, onToast, onFail, onProfile, reload, onExport, user }) {
  if (loading) return <div className="panel loading-card" role="status">Loading {titles[section]?.toLowerCase() || 'records'}…</div>;
  if (section === 'banks') return <div className="bank-grid">{rows.map(row => <article className="panel bank-card" key={`${row._kind}-${row._id}`}><div className="panel-head"><div><h3>{row.name}</h3><p>{row._kind === 'scheme' ? `${labelOf(row.bank, 'name')} · ${row.loanType || 'Scheme'}` : row.contactName || row.email || 'Bank'}</p></div><StatusBadge value={row.status} /></div><div className="bank-details"><p>{row._kind === 'scheme' ? `${row.interestRate ?? '—'}% interest · ${row.tenure || 'Flexible tenure'}` : `${row.email || 'No email'}${row.phone ? ` · ${row.phone}` : ''}`}</p><div><button className="table-action" onClick={() => onEdit(row)}>Edit {row._kind}</button><button className="table-action danger-text" onClick={async () => { if (!window.confirm(`Delete ${row._kind} "${row.name}"?`)) return; try { await api(`/${row._kind === 'scheme' ? 'schemes' : 'banks'}/${row._id}`, { method:'DELETE' }); onToast(`${row._kind} deleted`); await reload(); } catch (e) { onFail(e); } }}>Delete</button></div></div></article>)}</div>;
  if (!rows.length) return <Empty section={section} />;
  if (section === 'employees') return <div className="panel"><div className="table-wrap"><table><thead><tr><th>Employee</th><th>Employee ID</th><th>Contact</th><th>Department</th><th>Workload</th><th>Status</th><th>Actions</th></tr></thead><tbody>{rows.map(row => <tr key={row._id}><td><strong>{row.fullName}</strong><span className="cell-sub">{row.designation || 'Loan Executive'}</span></td><td>{row.employeeId || '—'}</td><td>{row.email}<span className="cell-sub">{row.phone || '—'}</span></td><td>{row.department || 'Sales'}</td><td>{typeof row.leadCount === 'number' ? row.leadCount : typeof row.workload === 'number' ? row.workload : '—'} leads<span className="cell-sub">{row.callCount ?? '—'} calls · target {row.dailyCallTarget || 100}</span></td><td><StatusBadge value={row.status} /></td><td className="action-cell"><button className="table-action" onClick={() => onEdit(row)}>Edit</button><button className="table-action" onClick={async () => { try { const result = await api(`/employees/${row._id}`); onProfile(result); } catch (e) { onFail(e); } }}>Profile & performance</button>{row.status === 'Active' && <button className="table-action danger-text" onClick={async () => { if (!window.confirm(`Deactivate ${row.fullName}?`)) return; try { await api(`/employees/${row._id}`, { method:'DELETE' }); onToast('Employee deactivated'); await reload(); } catch (e) { onFail(e); } }}>Deactivate</button>}<button className="table-action" onClick={async () => { const password = window.prompt(`Set a temporary password for ${row.fullName}`); if (!password) return; try { await api(`/employees/${row._id}/reset-password`, { method:'POST', body:JSON.stringify({ password }) }); onToast('Password reset successfully'); } catch (e) { onFail(e); } }}>Reset password</button></td></tr>)}</tbody></table></div></div>;
  if (section === 'documents') return <div className="panel"><div className="table-wrap"><table><thead><tr><th>Document</th><th>Lead</th><th>Type</th><th>Uploaded</th><th>Status</th><th>Actions</th></tr></thead><tbody>{rows.map(row => <tr key={row._id}><td><strong>{row.fileName || 'Document'}</strong></td><td>{labelOf(row.lead, 'customerName')}</td><td>{row.documentType}</td><td>{row.createdAt ? new Date(row.createdAt).toLocaleDateString() : '—'}</td><td><StatusBadge value={row.status || 'Pending'} /></td><td className="action-cell"><button className="table-action" onClick={async () => { try { const token = localStorage.getItem('loanflow_token'); const response = await fetch(`/api/documents/${row._id}/file`, { headers: token ? { Authorization: `Bearer ${token}` } : {} }); if (!response.ok) throw new Error('Unable to open document'); const blob = await response.blob(); const url = URL.createObjectURL(blob); window.open(url, '_blank', 'noopener'); setTimeout(() => URL.revokeObjectURL(url), 60000); } catch (e) { onFail(e); } }}>View file</button>{user.role === 'Admin' && <><button className="table-action" onClick={() => onAction(`/documents/${row._id}/verify`, 'Verified')}>Verify</button><button className="table-action danger-text" onClick={() => { const remarks = window.prompt('Reason for rejection'); if (remarks) onAction(`/documents/${row._id}/verify`, 'Rejected', { verificationRemarks: remarks }); }}>Reject</button></>}</td></tr>)}</tbody></table></div></div>;
  if (section === 'applications') return <div className="panel"><div className="table-wrap"><table><thead><tr><th>Application</th><th>Customer</th><th>Bank / Scheme</th><th>Loan amount</th><th>Status / timeline</th><th>Actions</th></tr></thead><tbody>{rows.map(row => <tr key={row._id}><td><strong>{row.applicationId || 'Application'}</strong><span className="cell-sub">{row.applicationDate ? new Date(row.applicationDate).toLocaleDateString() : ''}</span></td><td>{labelOf(row.lead, 'customerName')}</td><td>{labelOf(row.bank, 'name')}<span className="cell-sub">{labelOf(row.scheme, 'name')}</span></td><td>₹{(Number(row.loanAmount)||0).toLocaleString('en-IN')}</td><td><StatusBadge value={row.status} /><details className="timeline-details"><summary>Timeline ({row.timeline?.length || 0})</summary>{(row.timeline || []).map((item,i) => <p key={i}><strong>{item.status}</strong> · {item.note || 'Updated'} · {item.date ? new Date(item.date).toLocaleDateString() : ''}</p>)}</details></td><td className="action-cell"><button className="table-action" onClick={() => onEdit(row)}>Edit</button>{user.role === 'Admin' && <><button className="table-action" onClick={() => onAction(`/applications/${row._id}`, 'Approved')}>Approve</button><button className="table-action danger-text" onClick={() => onAction(`/applications/${row._id}`, 'Rejected')}>Reject</button><button className="table-action" onClick={() => { const amount = window.prompt('Disbursed amount', String(row.loanAmount || '')); if (amount === null || !amount.trim()) return; onAction(`/applications/${row._id}`, 'Disbursed', { disbursedAmount:Number(amount), disbursementDate:new Date().toISOString() }); }}>Disburse</button><button className="table-action" onClick={() => { const closureReason = window.prompt('Reason for closing this application'); if (closureReason) onAction(`/applications/${row._id}`, 'Closed', { closureReason }); }}>Close</button></>}</td></tr>)}</tbody></table></div></div>;
  if (section === 'calls') return <div className="panel"><div className="table-wrap"><table><thead><tr><th>Call date</th><th>Lead</th><th>Employee</th><th>Duration</th><th>Outcome</th><th>Remarks</th><th>Next follow-up</th></tr></thead><tbody>{rows.map(row => <tr key={row._id}><td>{row.callDate ? new Date(row.callDate).toLocaleString() : '—'}</td><td>{labelOf(row.lead, 'customerName')}</td><td>{labelOf(row.employee)}</td><td>{row.duration || 0} sec</td><td><StatusBadge value={row.outcome} /></td><td>{row.remarks || '—'}</td><td>{row.nextFollowUpDate ? new Date(row.nextFollowUpDate).toLocaleDateString() : '—'}</td></tr>)}</tbody></table></div></div>;
  if (section === 'followups') return <div className="panel"><div className="table-wrap"><table><thead><tr><th>Due</th><th>Lead</th><th>Reason</th><th>Notes</th><th>Status</th><th>Actions</th></tr></thead><tbody>{rows.map(row => <tr key={row._id}><td>{row.date ? new Date(row.date).toLocaleDateString() : '—'}{row.time ? ` · ${row.time}` : ''}</td><td>{labelOf(row.lead, 'customerName')}</td><td>{row.reason}</td><td>{row.notes || '—'}</td><td><StatusBadge value={row.status} /></td><td className="action-cell"><button className="table-action" onClick={() => onEdit(row)}>Edit</button>{row.status === 'Pending' && <><button className="table-action" onClick={() => onAction(`/followups/${row._id}`, 'Completed')}>Complete</button><button className="table-action danger-text" onClick={() => onAction(`/followups/${row._id}`, 'Cancelled')}>Cancel</button></>}</td></tr>)}</tbody></table></div></div>;
  if (section === 'reports') return <div className="panel"><div className="panel-head"><div><h3>Operational summaries</h3><p>Aggregated backend results · date range filters sent to API</p></div></div><div className="table-wrap"><table><thead><tr><th>Report</th><th>Group</th><th>Count</th><th>Amount</th><th>Employee / source</th></tr></thead><tbody>{rows.map((row,i) => <tr key={`${row.report}-${String(row._id)}-${i}`}><td>{row.report}</td><td>{labelOf(row._id)}</td><td>{row.count ?? row.calls ?? '—'}</td><td>{row.amount ? `₹${Number(row.amount).toLocaleString('en-IN')}` : '—'}</td><td>{labelOf(row.employee)}</td></tr>)}</tbody></table></div></div>;
  return <Empty section={section} />;
}

function Empty({ section }) { return <div className="panel empty-state"><h3>No {titles[section]?.toLowerCase() || 'records'} found</h3><p>There are no records to display. Use the available actions to get started.</p></div>; }

function ModuleDialog({ section, open, editing, related, user, onClose, onSubmit, busy, error }) {
  if (!open) return null;
  const employeeFields = [['fullName','Full name','text',true],['employeeId','Employee ID','text'],['email','Email','email',true],['phone','Phone','tel'],['department','Department','text'],['designation','Designation','text'],['dailyCallTarget','Daily call target','number'],...(editing ? [] : [['password','Temporary password','password',true]])];
  const fields = {
    employees: employeeFields,
    calls: [['lead','Lead','select',true,(related.leads||[]).map(x=>[x._id,x.customerName])],['outcome','Outcome','select',true,['Connected','Not Connected','Busy','No Answer','Interested','Not Interested','Follow-up Required'].map(x=>[x,x])],['duration','Duration (seconds)','number'],['remarks','Remarks','textarea'],['nextFollowUpDate','Next follow-up date','date'],['followUpNotes','Follow-up notes','textarea']],
    followups: [['lead','Lead','select',true,(related.leads||[]).map(x=>[x._id,x.customerName])],['date','Date','date',true],['time','Time','time',true],['reason','Reason','text',true],['notes','Notes','textarea']],
    documents: [['lead','Lead','select',true,(related.leads||[]).map(x=>[x._id,x.customerName])],['documentType','Document type','select',true,['Identity Proof','Address Proof','Income Proof','Bank Statement','Other'].map(x=>[x,x])],['file','PDF, JPG or PNG (max 5 MB)','file',true]],
    applications: [['lead','Lead','select',true,(related.leads||[]).map(x=>[x._id,x.customerName])],['bank','Bank','select',true,(related.banks||[]).map(x=>[x._id,x.name])],['scheme','Scheme','select',true,(related.schemes||[]).map(x=>[x._id,x.name])],['loanType','Loan type','text'],['loanAmount','Loan amount','number',true],['status','Status','select',true,appStatuses.map(x=>[x,x])],['disbursedAmount','Disbursed amount','number'],['closureReason','Closure reason','textarea'],['applicationDate','Application date','date'],['remarks','Remarks','textarea']],
    banks: [['name','Bank / scheme name','text',true],['bank','Bank','select',false,(related.banks || []).map(x=>[x._id,x.name])],['contactName','Contact name','text'],['email','Email','email'],['phone','Phone','tel'],['loanType','Loan type','text'],['interestRate','Interest rate (%)','number'],['minimumAmount','Minimum amount','number'],['maximumAmount','Maximum amount','number'],['tenure','Tenure','text'],['eligibility','Eligibility','textarea'],['status','Status','select',false,['Active','Inactive'].map(x=>[x,x])]]
  }[section] || [];
  const title = editing?._id ? `Edit ${section === 'banks' ? editing._kind : section === 'employees' ? 'employee' : section.slice(0,-1)}` : editing?._newScheme ? 'Add loan scheme' : titles[section];
  const initial = editing?._id || editing?._newScheme ? { ...editing, lead:idOf(editing.lead), bank:idOf(editing.bank), scheme:idOf(editing.scheme), date:dateValue(editing.date), callDate:dateValue(editing.callDate), applicationDate:dateValue(editing.applicationDate), status:editing.status || (section==='applications'?'Draft':undefined) } : { status: section === 'applications' ? 'Draft' : 'Active', dailyCallTarget: 100, duration: 0 };
  return <Modal title={title} open={open} onClose={onClose} footer={<><button type="button" className="secondary-button" onClick={onClose}>Cancel</button><button type="submit" form="module-form" className="primary-button" disabled={busy}>{busy ? 'Saving…' : editing ? 'Save changes' : 'Save'}</button></>}>
    <form id="module-form" className="form-grid" onSubmit={onSubmit}>
      {error && <div className="form-error span-2" role="alert">{error}</div>}
      {fields.filter(([name]) => section !== 'banks' || (initial._kind === 'scheme' || initial._newScheme ? !['contactName','email','phone'].includes(name) : !['bank','loanType','interestRate','minimumAmount','maximumAmount','tenure','eligibility'].includes(name))).map(([name,label,type,required,options]) => <label key={name} className={type==='textarea' || type==='file' || name==='eligibility' ? 'span-2' : ''}>{label}
        {type==='textarea' ? <textarea name={name} defaultValue={initial[name] || ''} /> : type==='select' ? <select name={name} required={required || (name==='bank' && (initial._kind === 'scheme' || initial._newScheme))} defaultValue={initial[name] || ''}><option value="">Select {label.toLowerCase()}</option>{(options||[]).map(([v,text])=><option key={v} value={v}>{text}</option>)}</select> : <input name={name} type={type} required={required} min={type==='number'?'0':undefined} step={name==='interestRate'?'0.01':'1'} defaultValue={initial[name] ?? ''} accept={type==='file'?'.pdf,.jpg,.jpeg,.png':undefined} /> }
      </label>)}
      {section === 'applications' && related.leads?.length === 0 && <p className="form-error span-2">Create or assign a lead before starting an application.</p>}
      {section === 'applications' && user?.role === 'Admin' && <label>Employee<select name="employee" required={!editing?._id} defaultValue={initial.employee ? idOf(initial.employee) : ''}><option value="">Select employee</option>{(related.employees||[]).map(x=><option key={x._id} value={x._id}>{x.fullName}</option>)}</select></label>}
      {section === 'banks' && (initial._kind === 'scheme' || initial._newScheme) && <input type="hidden" name="isScheme" value="true" />}
    </form>
  </Modal>;
}

function Performance({ data, loading }) {
  if (loading) return <div className="panel loading-card">Loading performance…</div>;
  if (!data?.stats) return <Empty section="performance" />;
  const stats = data.stats;
  const percent = stats.dailyTarget ? Math.min(100, Math.round(stats.callsToday / stats.dailyTarget * 100)) : 0;
  return <div className="performance-grid"><div className="panel"><div className="panel-head"><h3>Daily call progress</h3></div><div className="progress-wrap"><div className="progress-ring" style={{ '--progress': `${percent}%` }}><strong>{percent}%</strong></div><div><h2>{stats.callsToday} / {stats.dailyTarget}</h2><p>Calls completed today</p></div></div></div><div className="panel performance-stats">{[['Assigned leads',stats.assigned],['Interested',stats.interested],['Follow-ups due',stats.followupsDue],['Applications in progress',stats.inProgress]].map(([label,value])=><div key={label}><span>{label}</span><strong>{value ?? 0}</strong></div>)}</div></div>;
}

function Profile({ data, loading, onSaved }) {
  const [fullName, setFullName] = useState(data?.fullName || '');
  const [phone, setPhone] = useState(data?.phone || '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  useEffect(() => {
    setFullName(data?.fullName || '');
    setPhone(data?.phone || '');
  }, [data]);
  if (loading) return <div className="panel loading-card">Loading profile…</div>;
  if (!data) return <Empty section="profile" />;
  const save = async event => {
    event.preventDefault();
    setSaving(true); setError(''); setSuccess('');
    try {
      const updated = await api('/auth/me', { method: 'PUT', body: JSON.stringify({ fullName, phone }) });
      onSaved(updated);
      setSuccess('Profile updated successfully.');
    } catch (e) {
      setError(e.message || 'Unable to update profile.');
    } finally {
      setSaving(false);
    }
  };
  return <div className="panel profile-details"><div className="panel-head"><div><h3>{fullName}</h3><p>Account profile</p></div></div><dl className="details-grid">{[['Email',data.email],['Role',data.role],['Employee ID',data.employeeId],['Department',data.department],['Designation',data.designation],['Joined',data.dateJoined ? new Date(data.dateJoined).toLocaleDateString() : '—']].map(([label,value])=><div key={label}><dt>{label}</dt><dd>{value || '—'}</dd></div>)}</dl><form className="settings-content" onSubmit={save}><label>Full name<input name="fullName" autoComplete="name" required value={fullName} onChange={event => setFullName(event.target.value)} /></label><label>Phone<input name="phone" type="tel" autoComplete="tel" value={phone} onChange={event => setPhone(event.target.value)} /></label>{error && <p className="form-error" role="alert">{error}</p>}{success && <p role="status">{success}</p>}<button className="primary-button" type="submit" disabled={saving}>{saving ? 'Saving…' : 'Save profile'}</button></form></div>;
}

function SettingsPage({ user, preferences, onSave, toast, setToast, error, busy }) {
  return <div><Toast message={toast} onClose={() => setToast('')} /><div className="page-heading"><div><p>Workspace preferences</p><h1>Settings</h1></div></div>{error && <div className="form-error" role="alert">{error}</div>}<form key={JSON.stringify(preferences)} className="panel settings-form" onSubmit={event => { event.preventDefault(); const f = new FormData(event.currentTarget); onSave({ ...preferences, emailNotifications:f.has('emailNotifications'), compactTables:f.has('compactTables'), defaultPageSize:Number(f.get('defaultPageSize')) || 20 }); }}><div className="panel-head"><div><h3>Preferences</h3><p>Workspace settings synced with your account</p></div></div><div className="settings-content"><p>Signed in as <strong>{user.fullName}</strong> ({user.role})</p><label className="setting-row"><span><strong>Email notifications</strong><small>Enable email notifications for activity and reminders.</small></span><input name="emailNotifications" type="checkbox" defaultChecked={preferences.emailNotifications !== false} /></label><label className="setting-row"><span><strong>Compact tables</strong><small>Use denser spacing when viewing record lists.</small></span><input name="compactTables" type="checkbox" defaultChecked={Boolean(preferences.compactTables)} /></label><label className="setting-row"><span><strong>Default page size</strong><small>Preferred number of records per page.</small></span><select name="defaultPageSize" defaultValue={preferences.defaultPageSize || 20}><option value="10">10</option><option value="20">20</option><option value="50">50</option><option value="100">100</option></select></label><button className="primary-button" type="submit" disabled={busy}>{busy ? 'Saving…' : 'Save settings'}</button></div></form></div>;
}
