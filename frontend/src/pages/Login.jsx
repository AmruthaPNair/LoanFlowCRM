import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { Building2, LockKeyhole, Mail } from 'lucide-react';

export default function Login() {
  const [form,setForm] = useState({email:'',password:''});
  const [error,setError] = useState('');
  const [loading,setLoading] = useState(false);
  const { login } = useAuth();
  const navigate = useNavigate();
  const submit = async e => {
    e.preventDefault(); setLoading(true); setError('');
    try { await login(form.email,form.password); navigate(form.email === 'admin@loanflow.local' ? '/admin' : '/staff'); }
    catch (e) { setError(e.message); } finally { setLoading(false); }
  };
  return <div className="login-page"><div className="login-brand"><div className="brand-mark large">LF</div><h1>LoanFlow <span>CRM</span></h1><p>Loan Sales & Call Centre Platform</p></div><form className="login-card" onSubmit={submit}><h2>Welcome back</h2><p>Sign in to continue to your workspace</p>{error && <div className="form-error">{error}</div>}<label>Email address<div className="input-icon"><Mail/><input type="email" required value={form.email} onChange={e=>setForm({...form,email:e.target.value})} placeholder="name@company.com"/></div></label><label>Password<div className="input-icon"><LockKeyhole/><input type="password" required value={form.password} onChange={e=>setForm({...form,password:e.target.value})} placeholder="Enter password"/></div></label><button className="primary-button" disabled={loading}>{loading?'Signing in…':'Sign in'}</button><div className="login-footer"><Building2/>Secure CRM access</div></form></div>;
}
