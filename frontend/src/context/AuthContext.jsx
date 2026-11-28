import { createContext, useContext, useEffect, useState } from 'react';
import { api } from '../services/api';
const AuthContext = createContext(null);
export function AuthProvider({ children }) {
  const [user,setUser] = useState(() => JSON.parse(localStorage.getItem('loanflow_user') || 'null'));
  const [loading,setLoading] = useState(true);
  useEffect(() => {
    if (!localStorage.getItem('loanflow_token')) { setLoading(false); return; }
    api('/auth/me').then(setUser).catch(() => { localStorage.clear(); setUser(null); }).finally(() => setLoading(false));
  }, []);
  const login = async (email,password) => {
    const data = await api('/auth/login',{ method:'POST', body: JSON.stringify({email,password}) });
    localStorage.setItem('loanflow_token', data.token); localStorage.setItem('loanflow_user', JSON.stringify(data.user)); setUser(data.user);
  };
  const updateUser = updates => {
    const updated = { ...user, ...updates };
    localStorage.setItem('loanflow_user', JSON.stringify(updated));
    setUser(updated);
    return updated;
  };
  const logout = () => { localStorage.removeItem('loanflow_token'); localStorage.removeItem('loanflow_user'); setUser(null); };
  return <AuthContext.Provider value={{user,loading,login,logout,updateUser}}>{children}</AuthContext.Provider>;
}
export const useAuth = () => useContext(AuthContext);
