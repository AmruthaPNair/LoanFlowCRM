import { useEffect,useState } from 'react';
import { Users,PhoneCall,Target,Heart,CalendarClock,Landmark,CheckCircle2,Ban,IndianRupee } from 'lucide-react';
import { AreaChart,Area,XAxis,YAxis,Tooltip,ResponsiveContainer,PieChart,Pie,Cell,BarChart,Bar } from 'recharts';
import { api } from '../services/api';
import { useAuth } from '../context/AuthContext';
import StatusBadge from '../components/common/StatusBadge';

const colors=['#2f6fed','#16a085','#f59e0b','#ef5b5b','#8b5cf6','#64748b'];
export default function Dashboard(){
 const {user}=useAuth(); const [data,setData]=useState(null); const [error,setError]=useState('');
 useEffect(()=>{api(user.role==='Admin'?'/dashboard/admin':'/dashboard/staff').then(setData).catch(e=>setError(e.message));},[user.role]);
 if(error)return <div className="form-error">{error}</div>; if(!data)return <div className="loading-card">Loading dashboard…</div>;
 const stats=user.role==='Admin'?[
  ['Total leads',data.stats.totalLeads,Users],['Assigned today',data.stats.todaysAssigned,Target],['Calls today',data.stats.callsToday,PhoneCall],['Daily target',data.stats.dailyTarget,Target],
  ['Interested',data.stats.interested,Heart],['Follow-ups due',data.stats.followupsDue,CalendarClock],['Applications',data.stats.inProgress,Landmark],['Approved',data.stats.approved,CheckCircle2],
  ['Disbursed',data.stats.disbursed,IndianRupee],['Rejected',data.stats.rejected,Ban]
 ]:[['Assigned leads',data.stats.assigned,Users],['Calls completed',data.stats.callsToday,PhoneCall],['Daily target',data.stats.dailyTarget,Target],['Remaining calls',Math.max(0,data.stats.dailyTarget-data.stats.callsToday),Target],['Interested',data.stats.interested,Heart],['Follow-ups today',data.stats.followupsDue,CalendarClock],['Applications',data.stats.inProgress,Landmark]];
 return <div><div className="page-heading"><div><p>Overview</p><h1>{user.role==='Admin'?'Admin Dashboard':'My Dashboard'}</h1></div><span className="today-chip">Today</span></div>
 <div className="stats-grid">{stats.map(([label,value,Icon])=><div className="stat-card" key={label}><div className="stat-icon"><Icon/></div><div><span>{label}</span><strong>{value}</strong></div></div>)}</div>
 {user.role==='Admin'?<div className="chart-grid"><div className="panel chart-wide"><div className="panel-head"><div><h3>Employee performance</h3><p>Calls completed today</p></div></div><div className="chart-box"><ResponsiveContainer><BarChart data={data.employeePerformance.slice(0,10)}><XAxis dataKey="name" tickFormatter={v=>v.split(' ')[0]}/><YAxis/><Tooltip/><Bar dataKey="calls" fill="#2f6fed" radius={[5,5,0,0]}/></BarChart></ResponsiveContainer></div></div>
 <div className="panel"><div className="panel-head"><div><h3>Lead status</h3><p>Current distribution</p></div></div><div className="chart-box"><ResponsiveContainer><PieChart><Pie data={data.leadStatuses} dataKey="value" nameKey="name" innerRadius={55} outerRadius={82}>{data.leadStatuses.map((_,i)=><Cell key={i} fill={colors[i%colors.length]}/>)}</Pie><Tooltip/></PieChart></ResponsiveContainer></div></div></div>:<div className="panel"><div className="panel-head"><h3>Target progress</h3></div><div className="progress-wrap"><div className="progress-ring" style={{'--progress':`${Math.min(100,Math.round(data.stats.callsToday/data.stats.dailyTarget*100))}%`}}><strong>{Math.min(100,Math.round(data.stats.callsToday/data.stats.dailyTarget*100))}%</strong></div><div><h2>{data.stats.callsToday} / {data.stats.dailyTarget} calls</h2><p>{Math.max(0,data.stats.dailyTarget-data.stats.callsToday)} calls remaining today</p></div></div></div>}
 <div className="bottom-grid"><div className="panel"><div className="panel-head"><div><h3>{user.role==='Admin'?'Recent leads':'Recent calls'}</h3><p>Latest workspace activity</p></div></div><div className="table-wrap"><table><thead><tr><th>{user.role==='Admin'?'Customer':'Lead'}</th><th>Status / Outcome</th><th>Date</th></tr></thead><tbody>{(user.role==='Admin'?data.recentLeads:data.recentCalls).map((row,i)=><tr key={row._id||i}><td>{row.customerName||row.lead?.customerName||'Lead'}</td><td><StatusBadge value={row.status||row.outcome}/></td><td>{new Date(row.createdAt||row.callDate).toLocaleDateString()}</td></tr>)}</tbody></table></div></div></div></div>;
}
