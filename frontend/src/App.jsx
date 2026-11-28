import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import Login from './pages/Login';
import AppLayout from './layouts/AppLayout';
import Dashboard from './pages/Dashboard';
import Leads from './pages/Leads';
import ModulePage from './pages/ModulePage';

function Protected({ children, role }) {
  const { user,loading } = useAuth();
  if (loading) return <div className="loading-page">Loading workspace…</div>;
  if (!user) return <Navigate to="/login" replace />;
  if (role && user.role !== role) return <Navigate to={user.role === 'Admin' ? '/admin' : '/staff'} replace />;
  return children;
}
function Portal({ mobile=false }) {
  const location = useLocation();
  const segment = location.pathname.replace(mobile ? '/mobile-admin' : '/admin','').replace(/^\/|\/$/g,'') || 'dashboard';
  const staffSegment = location.pathname.replace('/staff','').replace(/^\/|\/$/g,'') || 'dashboard';
  const key = mobile ? segment : location.pathname.startsWith('/staff') ? staffSegment : segment;
  let page;
  if (key === 'dashboard') page = <Dashboard />;
  else if (key === 'leads') page = <Leads />;
  else if (key === 'schemes') page = <ModulePage section="banks" />;
  else page = <ModulePage section={key} />;
  return <AppLayout mobile={mobile}>{page}</AppLayout>;
}
export default function App() {
  return <AuthProvider><Routes><Route path="/login" element={<Login/>}/>
    <Route path="/admin/*" element={<Protected role="Admin"><Portal /></Protected>}/>
    <Route path="/staff/*" element={<Protected role="Staff"><Portal /></Protected>}/>
    <Route path="/mobile-admin/*" element={<Protected role="Admin"><Portal mobile /></Protected>}/>
    <Route path="/" element={<RootRedirect/>}/><Route path="*" element={<Navigate to="/login" replace/>}/>
  </Routes></AuthProvider>;
}
function RootRedirect(){ const {user,loading}=useAuth(); if(loading)return null; return <Navigate to={!user?'/login':user.role==='Admin'?'/admin':'/staff'} replace/>; }
