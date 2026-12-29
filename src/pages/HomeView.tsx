import { useQueryClient } from '@tanstack/react-query';
import { reportsQueryOptions, summaryQueryOptions } from '../services/reportQueries';
import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { 
  FileText, 
  Plus, 
  Clock, 
  LogOut,
  ChevronRight,
  TrendingDown,
  TrendingUp,
  Wallet,
  Briefcase,
  Building2, 
  Users, 
  HardHat, 
  Mail, 
  ClipboardList, 
  User as UserIcon, 
  HelpCircle,
  Sparkles,
} from 'lucide-react';
import { db } from '../services/dbService';
import { authService } from '../services/authService';
import { extraCostUndecidedLabel, reportExtraHours } from '../services/extraWork';
import { User } from '../types';
import { useTranslation, localeMap } from '../contexts/LanguageContext';
import { useSubscription } from '../hooks/useSubscription';
import SuperAdminDashboard from '../components/SuperAdminDashboard';
import FirstStepsChecklist from '../components/FirstStepsChecklist';
import { supabase } from '../services/supabase';

// --- Compact Dashboard component ---
const CompactDashboard: React.FC<{ user: User }> = ({ user }) => {
  const queryClient = useQueryClient();
  const { t, lang } = useTranslation();
  const [loading, setLoading] = useState(true);
  const [stats, setStats] = useState({
    activeProjects: 0,
    pendingReports: 0,
    pendingHours: 0,
    totalPersonnelCost: 0,
    totalExpenses: 0,
    totalCost: 0,
    totalWorkValue: 0,
    pendingMargin: 0,
    hasUndecidedExtraPay: false
  });

  useEffect(() => {
    const loadStats = async () => {
      const compId = db.getCompanyIdSafe();
      if (!compId) return;
      
      setLoading(true);
      try {
        if (!authService.canAccessAdmin(user)) {
          const [rs, ps] = await Promise.all([
            queryClient.fetchQuery(reportsQueryOptions(compId,user.id)),
            queryClient.fetchQuery({queryKey:['projects',compId,user.id],queryFn:()=>db.getProjects(),staleTime:30_000})
          ]);
          const pending=rs.filter(r=>r.operationalCanEdit===true);
          setStats(s=>({...s,activeProjects:ps.filter(p=>['attivo','active'].includes(p.status?.toLowerCase())).length,pendingReports:pending.length,pendingHours:pending.reduce((sum,r)=>sum+(r.totalHours||0)+(r.additionalWorkers||[]).reduce((a,w)=>a+(w.totalHours||0),0),0)}));
          return;
        }
        const [summary, allProjects] = await Promise.all([
          queryClient.fetchQuery(summaryQueryOptions(queryClient, compId, user.id)),
          queryClient.fetchQuery({ queryKey: ['projects', compId, user.id], queryFn: () => db.getProjects(), staleTime: 30_000 })
        ]);

        const activeProjectsCount = allProjects.filter((p: any) => p.status?.toUpperCase() === 'ATTIVO' || p.status?.toLowerCase() === 'active').length;
        const pendingData = summary.filter((s: any) => (s.invoiceStatus || 'Pending') === 'Pending');

        const pendingReports = new Set(pendingData.map((s: any) => s.id.split('_')[0])).size;
        const pendingHours = pendingData.reduce((acc: number, s: any) => acc + (s.totalHours || 0), 0);
        
        // MARGINE: Calcolato su TUTTO il lavoro effettivamente svolto
        const totalPersonnelCost = summary.reduce((acc: number, s: any) => acc + (s.personnelCost ?? s.cost ?? 0), 0);
        const totalExpenses = summary.reduce((acc: number, s: any) => acc + (s.totalExpenses || 0), 0);
        const totalCost = summary.reduce((acc: number, s: any) => acc + (s.cost || 0) + (s.totalExpenses || 0), 0);
        const fixedProjects = new Set<string>();
        const totalWorkValue = summary.reduce((acc: number, row: any) => {
          if (row.isExtraWork) return acc + (row.revenue || 0);
          const project = allProjects.find((p: any) => p.id === row.projectId);
          if (project?.isInternal) return acc;
          if (project?.financialAgreement === 'fixed') {
            if (fixedProjects.has(row.projectId)) return acc;
            fixedProjects.add(row.projectId);
            return acc + (Number(project.sellingPrice) || 0);
          }
          return acc + (row.revenue || 0);
        }, 0);
        const totalMargin = totalWorkValue - totalCost;

        setStats({
          activeProjects: activeProjectsCount,
          pendingReports,
          pendingHours,
          totalPersonnelCost,
          totalExpenses,
          totalCost,
          totalWorkValue,
          pendingMargin: totalMargin,
          hasUndecidedExtraPay: summary.some((row: any) => row.extraCompensationUndecided)
        });
      } catch (err) {
        console.error("Error loading stats:", err);
      } finally {
        setLoading(false);
      }
    };
    loadStats();
  }, [db.getCompanyIdSafe(), user.id, user.role]);

  const SmallStat = ({ label, value, to, valueColor = "text-slate-900", isLoading, icon: Icon }: { label: string, value: string | number, to: string, valueColor?: string, isLoading?: boolean, icon: React.ElementType }) => (
    <Link to={to} className="flex flex-col justify-between p-2.5 sm:p-3 bg-white border border-slate-200 rounded-xl sm:rounded-2xl hover:border-blue-400 shadow-sm hover:shadow-md transition-all group active:scale-[0.98]">
      <div className="flex items-center gap-1.5 mb-1">
        <div className="p-1 bg-slate-50 text-slate-400 rounded-md sm:rounded-lg group-hover:text-blue-600 group-hover:bg-blue-50 transition-colors shrink-0">
          <Icon size={14} />
        </div>
        <span className="text-[10px] sm:text-[11px] font-bold text-slate-500 uppercase tracking-tight leading-tight">{label}</span>
      </div>
      {isLoading ? (
        <span className="inline-block w-16 h-5 bg-slate-100 animate-pulse rounded mt-0.5" />
      ) : (
        <span className={`text-base sm:text-lg font-bold tracking-tight truncate ${valueColor}`} title={String(value)}>{value}</span>
      )}
    </Link>
  );

  const formatNum = (val: number) => val.toLocaleString(localeMap[lang], { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  return (
    <div className="mb-3 animate-in fade-in slide-in-from-bottom-4 duration-700">
      <div className="flex items-center gap-2 mb-1.5 ml-1">
        <h2 className="text-[11px] font-black text-slate-700 uppercase tracking-wider">{t('dashboard.worksInProgress')}</h2>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-2 sm:gap-2.5">
        <SmallStat label={t('dashboard.homeActiveProjects')} value={stats.activeProjects} to="/projects" icon={Briefcase} isLoading={loading} />
        <SmallStat label={t('dashboard.homePendingReports')} value={stats.pendingReports} to="/reports" icon={FileText} isLoading={loading} />
        <SmallStat label={t('dashboard.homePendingHours')} value={stats.pendingHours.toLocaleString(localeMap[lang], { maximumFractionDigits: 1 })} to="/reports" icon={Clock} isLoading={loading} />
      </div>
      {authService.canAccessAdmin(user) && <details className="mt-2">
        <summary className="cursor-pointer text-xs font-semibold text-blue-700">{t('dashboard.homeShowFinancial')}</summary>
        <p className="mt-2 text-xs text-slate-600">{t('dashboard.homeAllPeriods')}</p>
        <div className="mt-2 grid grid-cols-2 md:grid-cols-4 gap-2 sm:gap-2.5">
        <SmallStat label={t('reports.summaryPersonnelCost')} value={formatNum(stats.totalPersonnelCost)} to="/work-summary" valueColor="text-amber-600" icon={Users} isLoading={loading} />
        <SmallStat label={t('reports.totalExpenses')} value={formatNum(stats.totalExpenses)} to="/work-summary" valueColor="text-rose-600" icon={TrendingDown} isLoading={loading} />
        <SmallStat label={t('reports.summaryTotalGeneral')} value={formatNum(stats.totalCost)} to="/work-summary" valueColor="text-red-600" icon={Wallet} isLoading={loading} />
        <SmallStat label={t('reports.workValue')} value={formatNum(stats.totalWorkValue)} to="/work-summary" valueColor="text-blue-600" icon={Briefcase} isLoading={loading} />
        <SmallStat label={t('dashboard.margin')} value={formatNum(stats.pendingMargin)} to="/work-summary" valueColor={stats.pendingMargin >= 0 ? "text-emerald-600" : "text-rose-600"} icon={TrendingUp} isLoading={loading} />
        </div>
      </details>}
      {authService.canAccessAdmin(user) && stats.hasUndecidedExtraPay && <p className="mt-2 text-xs text-amber-800">{extraCostUndecidedLabel(lang)}</p>}
    </div>
  );
};

// --- Pending Hours Card for Workers ---
const PendingHoursCard: React.FC<{ user: User }> = ({ user }) => {
  const queryClient = useQueryClient();
  const { t, lang } = useTranslation();
  const [hours, setHours] = useState<number | null>(null);

  useEffect(() => {
    if (!user.companyId) return;
    queryClient.fetchQuery(reportsQueryOptions(user.companyId, user.id)).then(reports => {
      const filtered = reports.filter(r => (r.invoiceStatus || 'Pending') === 'Pending');
      const total = filtered.reduce((sum: number, r: any) => {
        let h = 0;
        if (r.userId === user.id) h += (r.totalHours || 0);
        const aw = r.additionalWorkers?.find((w: any) => w.userId === user.id);
        if (aw) h += (aw.totalHours || 0);
        h += reportExtraHours(r.extraWork, user.id);
        return sum + h;
      }, 0);
      setHours(total);
    }).catch(console.error);
  }, [queryClient, user.companyId, user.id, user.role]);

  if (hours === null) return null;

  return (
    <div className="bg-slate-50/70 p-3 rounded-2xl border border-slate-100/50 mb-3 flex items-center justify-between group hover:bg-slate-50 transition-all">
      <div className="flex items-center gap-3">
        <div className="w-9 h-9 bg-amber-500/10 rounded-full flex items-center justify-center text-amber-600 transition-transform group-hover:scale-105">
          <Clock size={16} />
        </div>
        <div>
          <h3 className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">{t('common.pendingHoursSummary')}</h3>
          <p className="text-[11px] font-medium text-slate-400 mt-0.5 leading-tight">{t('reports.pendingStatusSubtitle')}</p>
        </div>
      </div>
      <div className="text-xl font-black text-amber-600">
        {hours.toLocaleString(localeMap[lang], { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
        <span className="text-[11px] font-bold ml-0.5 text-slate-400 uppercase">h</span>
      </div>
    </div>
  );
};

interface HomeViewProps {
  user: User;
  isSuperAdmin: boolean;
}

const HomeView: React.FC<HomeViewProps> = ({ user, isSuperAdmin }) => {
  const { t } = useTranslation();
  const getNavLinks = (t: any, user: User | null) => {
    const isSA = user?.role?.toLowerCase() === 'superadmin';
    const isOperator = authService.isOperator(user);

    const links = [
      { name: t('dashboard.companiesManagement'), path: '/companies', icon: Building2, show: isSA, color: 'bg-blue-600' },
      { name: t('common.clients'), path: '/clients', icon: Users, show: !isSA && (user?.role === 'admin' || user?.role === 'supervisor'), color: 'bg-emerald-500' },
      { name: t('common.personnel'), path: '/personnel', icon: HardHat, show: !isSA && (user?.role === 'admin' || user?.role === 'supervisor'), color: 'bg-rose-500' },
      { name: t('common.projects'), path: '/projects', icon: Briefcase, show: !isSA && authService.can(user, 'read', 'projects'), color: 'bg-amber-500' },
      { 
        name: t('common.internalCommMenu'), 
        path: '/communications', 
        icon: Mail, 
        show: !isSA && authService.can(user, 'read', 'communications'), 
        color: 'bg-blue-600'
      },
      { name: t('common.subcontractors'), path: '/subcontractors', icon: Building2, show: !isSA && authService.can(user, 'read', 'subcontractors'), color: 'bg-cyan-500' },
      { name: t('common.reports'), path: '/reports', icon: FileText, show: !isSA && authService.can(user, 'read', 'reports'), color: 'bg-blue-500' },
      { name: t('common.workSummary'), path: '/work-summary', icon: ClipboardList, show: !isSA && !authService.isOperator(user), color: 'bg-indigo-500' },
      { name: t('auth.profile'), path: '/profile', icon: UserIcon, show: !!user && !isOperator, color: 'bg-slate-600' },
      { name: t('common.help'), path: '/help', icon: HelpCircle, show: !isSA && !!user && !isOperator, color: 'bg-blue-600' }
    ];
    return links.filter(l => l.show);
  };

  const { status } = useSubscription(user.companyId);
  const actions = getNavLinks(t, user);
  const isOperator = authService.isOperator(user);

  const handleManualLogout = async () => {
    try {
      // 1. Set specific app status to prevent resolution loops during logout
      db.setCompanyId(null);
      localStorage.removeItem('ws_auth');
      localStorage.removeItem('ws_auth_admin');
      
      // 2. Perform server-side sign out (await to ensure storage is cleared)
      await supabase.auth.signOut();
    } catch (err) {
      console.warn("SignOut error (ignoring to proceed with local cleanup):", err);
    } finally {
      // 3. Force full reload to clean memory state
      window.location.href = '/';
    }
  };

  return (
    <div className="max-w-5xl mx-auto py-2 sm:py-3 px-2 sm:px-4 animate-in fade-in duration-500">
      <div className="mb-2.5 sm:mb-3 flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-1 border-b border-slate-100 pb-1.5">
        <div>
          <h1 className="text-base sm:text-lg font-black text-slate-800 tracking-tight">
            {t('common.welcome')}, {user.name}
          </h1>
          <p className="text-[9px] font-bold text-slate-400 uppercase tracking-widest mt-0.5 flex items-center gap-2">
            <span>{isSuperAdmin ? 'System Administration Console' : t('reports.activityManagement')}</span>
            {!isSuperAdmin && authService.canAccessAdmin(user) && status?.planCode && (
              <div className="flex items-center gap-2">
                <span className={`px-1.5 py-0.5 rounded text-[9px] tracking-widest ${status.planCode === 'free' ? 'bg-slate-200 text-slate-600' : 'bg-blue-100 text-blue-700 border border-blue-200'}`}>
                  {t('common.plan')} {status.planCode}
                </span>
              </div>
            )}
          </p>
        </div>
      </div>

      {!isSuperAdmin && (
        <nav aria-label={t('dashboard.homeActions')} className="mb-3 grid grid-cols-1 gap-2 sm:grid-cols-3">
          {authService.can(user, 'create', 'reports') && <Link to="/reports?start=new" className="flex items-center justify-between rounded-xl bg-blue-600 px-4 py-3 text-sm font-bold text-white hover:bg-blue-700"><span className="flex items-center gap-2"><Plus size={18} />{t('reports.new')}</span><ChevronRight size={16} /></Link>}
          {authService.can(user, 'read', 'projects') && <Link to="/projects" className="flex items-center justify-between rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-800 hover:border-blue-400"><span className="flex items-center gap-2"><Briefcase size={18} />{t('common.projects')}</span><ChevronRight size={16} /></Link>}
          {authService.can(user, 'approve', 'reports') && <Link to="/work-summary" className="flex items-center justify-between rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-800 hover:border-blue-400"><span className="flex items-center gap-2"><ClipboardList size={18} />{t('common.workSummary')}</span><ChevronRight size={16} /></Link>}
        </nav>
      )}

      {!isSuperAdmin && user.role === 'admin' && user.companyId && (
        <FirstStepsChecklist key={user.companyId + ':' + user.id} companyId={user.companyId} userId={user.id} />
      )}

      {!isSuperAdmin && authService.canAccessAdmin(user) && (
        <div className="bg-slate-50/90 border border-slate-200/80 rounded-2xl p-3 sm:p-3.5 mb-3 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 shadow-xs">
          <div className="flex items-start gap-2.5">
            <div className="p-1.5 bg-blue-100/70 text-blue-600 rounded-lg shrink-0 mt-0.5 sm:mt-0">
              <Sparkles size={16} />
            </div>
            <div>
              <h4 className="text-xs font-bold text-slate-800 tracking-tight">
                {t('dashboard.freeSupportBanner.title')}
              </h4>
              <p className="text-[11px] text-slate-600 font-medium mt-0.5 leading-relaxed">
                {t('dashboard.freeSupportBanner.description')}
              </p>
            </div>
          </div>
          <a
            href="mailto:jobsreportadmin@gmail.com?subject=Jobs-Report"
            className="shrink-0 px-3.5 py-1.5 bg-white hover:bg-blue-600 text-blue-600 hover:text-white border border-blue-200 hover:border-blue-600 rounded-xl text-xs font-bold transition-all shadow-xs"
          >
            {t('dashboard.freeSupportBanner.button')}
          </a>
        </div>
      )}

      {isSuperAdmin ? <SuperAdminDashboard /> : (!authService.isOperator(user) ? <CompactDashboard user={user} /> : (
        <div className="space-y-3">
          <PendingHoursCard user={user} />
        </div>
      ))}

      <div className="mt-3 sm:mt-4">
        <h3 className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-1 px-1">
          {isSuperAdmin ? 'Strumenti Rapidi' : t('common.quickMenu')}
        </h3>

        <nav className="grid grid-cols-2 sm:grid-cols-5 md:grid-cols-5 lg:grid-cols-5 gap-2.5 sm:gap-3 mt-2">
          {actions.map((link) => (
            <Link
              key={link.path}
              to={link.path}
              className="flex flex-col items-center justify-center w-full h-22 sm:h-24 bg-white border border-slate-100 rounded-2xl shadow-[0_2px_10px_rgba(0,0,0,0.03)] hover:shadow-[0_8px_20px_rgba(0,0,0,0.08)] hover:-translate-y-0.5 transition-all group cursor-pointer p-2"
            >
              <div className="mb-1 text-blue-600 group-hover:scale-110 transition-transform duration-300">
                <link.icon size={26} strokeWidth={2} />
              </div>
              <span className="text-xs sm:text-[13px] font-bold text-slate-800 text-center leading-tight whitespace-nowrap px-1">{link.name}</span>
            </Link>
          ))}

          {!isOperator && (
            <button
              onClick={handleManualLogout}
              className="flex flex-col items-center justify-center w-full h-22 sm:h-24 bg-white border border-slate-100 rounded-2xl shadow-[0_2px_10px_rgba(0,0,0,0.03)] hover:shadow-[0_8px_20px_rgba(0,0,0,0.08)] hover:-translate-y-0.5 transition-all group cursor-pointer p-2"
            >
              <div className="mb-1 text-slate-400 group-hover:text-red-500 group-hover:scale-110 transition-all duration-300">
                <LogOut size={26} strokeWidth={2} />
              </div>
              <span className="text-xs sm:text-[13px] font-bold text-slate-800 text-center leading-tight whitespace-nowrap px-1">{t('common.logout')}</span>
            </button>
          )}
        </nav>
      </div>

    </div>
  );
};

export default HomeView;

