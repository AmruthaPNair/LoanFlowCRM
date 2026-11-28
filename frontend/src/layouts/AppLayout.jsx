import { NavLink, useNavigate } from 'react-router-dom';
import { LayoutDashboard, Users, UserCheck, PhoneCall, CalendarClock, FileText, Landmark, BarChart3, Settings, BriefcaseBusiness, LogOut, Menu, X, UserRound } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';

const adminLinks = [
  ['Dashboard','dashboard',LayoutDashboard], ['Leads','leads',Users], ['Lead Assignment','assignments',UserCheck], ['Employees','employees',BriefcaseBusiness],
  ['Call Tracking','calls',PhoneCall], ['Follow-ups','followups',CalendarClock], ['Documents','documents',FileText], ['Loan Applications','applications',Landmark],
  ['Banks & Schemes','banks',Landmark], ['Reports','reports',BarChart3], ['Settings','settings',Settings]
];
const staffLinks = [
  ['Dashboard','dashboard',LayoutDashboard], ['My Leads','leads',Users], ['My Follow-ups','followups',CalendarClock], ['Call History','calls',PhoneCall],
  ['Documents','documents',FileText], ['Loan Applications','applications',Landmark], ['My Performance','performance',BarChart3], ['Profile','profile',UserRound]
];
export default function AppLayout({ children, mobile=false }) {
  const { user, logout } = useAuth();
  const [open,setOpen] = useState(false);
  const navigate = useNavigate();
  const isAdmin = user?.role === 'Admin';
  const prefix = mobile ? '/mobile-admin' : (isAdmin ? '/admin' : '/staff');
  const links = isAdmin ? adminLinks : staffLinks;
  useEffect(() => {
    try { document.documentElement.classList.toggle('compact-tables', Boolean(JSON.parse(localStorage.getItem('loanflow_preferences') || '{}').compactTables)); } catch {}
  }, []);
  const signOut = () => { logout(); navigate('/login'); };
  return <div className={mobile ? 'mobile-shell' : 'app-shell'}>
    {!mobile && <aside className={`sidebar ${open?'open':''}`}>
      <div className="brand"><div className="brand-mark">LF</div><div><strong>LoanFlow</strong><span>CRM</span></div><button className="sidebar-close" onClick={()=>setOpen(false)}><X /></button></div>
      <nav>{links.map(([label,key,Icon]) => <NavLink key={key} to={key === 'dashboard' ? prefix : `${prefix}/${key}`} end={key==='dashboard'}><Icon/><span>{label}</span></NavLink>)}</nav>
      <button className="signout" onClick={signOut}><LogOut/><span>Sign out</span></button>
    </aside>}
    <div className="main-area">
      <header className="topbar">
        {mobile ? <button className="icon-button" onClick={()=>setOpen(true)}><Menu/></button> : <button className="icon-button desktop-menu" onClick={()=>setOpen(!open)}><Menu/></button>}
        <div className="topbar-title"><strong>{mobile ? 'LoanFlow Admin' : 'LoanFlow CRM'}</strong></div>
        <div className="profile-chip"><div className="avatar">{user?.fullName?.[0] || 'U'}</div><div><strong>{user?.fullName}</strong><span>{user?.role}</span></div></div>
      </header>
      {mobile && open && <><div className="drawer-backdrop" onClick={()=>setOpen(false)} /><aside className="mobile-drawer"><div className="brand"><div className="brand-mark">LF</div><strong>LoanFlow CRM</strong><button className="sidebar-close" onClick={()=>setOpen(false)}><X/></button></div><nav>{links.map(([label,key,Icon]) => <NavLink key={key} to={key==='dashboard'?'/mobile-admin':`/mobile-admin/${key}`} onClick={()=>setOpen(false)}><Icon/><span>{label}</span></NavLink>)}</nav></aside></>}
      <main className="content">{children}</main>
    </div>
  </div>;
}
