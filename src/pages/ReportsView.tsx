import { AmountInput } from '../components/AmountInput';
import { TotalHoursInput } from '../components/TotalHoursInput';
import { getWorkerCompensation } from '../services/workerCompensation';
import { reportWorkText, toggleReportActivity, type ReportActivity } from '../utils/reportActivities';
import { CompletedQuantityField } from '../components/CompletedQuantityField';
import { ExtraWorkEditor } from '../components/ExtraWorkEditor';
import type { ExtraWork } from '../services/extraWork';
import { reportExtraHours } from '../services/extraWork';
import React, { useState, useEffect, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
// Triggering Vercel rebuild for professional email flow restoration - 2026-05-15
import { 
  Plus, 
  Pencil, 
  Trash2, 
  X, 
  Clock, 
  FileText, 
  Users, 
  User as UserIcon, 
  FileDown, 
  FileSpreadsheet, 
  Filter, 
  Search, 
  Copy
} from 'lucide-react';
import { useTranslation, localeMap } from '../contexts/LanguageContext';
import { db } from '../services/dbService';
import { authService } from '../services/authService';
import { User, Project, WorkReport, AdditionalWorker, Expense } from '../types';
import { useReports } from '../hooks/useReports';
import { useProjects } from '../hooks/useProjects';
import { useClients } from '../hooks/useClients';
import { useUsers } from '../hooks/useUsers';
import { reportPeriod } from '../utils/reportPeriod';
import { useComplianceReportController } from '../hooks/useComplianceReportController';
import { 
  exportToPDF, 
  exportToExcel, 
  exportWorkerToPDF, 
  exportWorkerToExcel, 
  WorkerExportRow, 
  generateInterventionPDF 
} from '../services/exportService';
import { 
  inputClasses, 
  filterInputClasses, 
  modalClasses, 
  FullWidthField, 
  canUserAccessProject 
} from '../App';
import { UpgradeModal } from '../components/UpgradeModal';
import { ComplianceReportModal } from '../components/ComplianceReportModal';
import { InterventionReportModal } from '../components/InterventionReportModal';
const OutputSamplesModal = React.lazy(() => import('../components/OutputSamplesModal').then(m => ({ default: m.OutputSamplesModal })));
const completedActivitiesLabel: Record<string, string> = {
  it: 'Attività svolte', en: 'Completed activities', es: 'Actividades realizadas',
  da: 'Udførte opgaver', pl: 'Wykonane zadania', tr: 'Tamamlanan görevler'
};
const customActivityLabels: Record<string, { placeholder: string; add: string }> = {
  it: { placeholder: 'Attività aggiuntiva per questo intervento', add: 'Aggiungi attività' },
  en: { placeholder: 'Additional activity for this visit', add: 'Add activity' },
  es: { placeholder: 'Actividad adicional para esta intervención', add: 'Añadir actividad' },
  da: { placeholder: 'Ekstra aktivitet for dette besøg', add: 'Tilføj aktivitet' },
  pl: { placeholder: 'Dodatkowa czynność dla tej wizyty', add: 'Dodaj czynność' },
  tr: { placeholder: 'Bu ziyaret için ek etkinlik', add: 'Etkinlik ekle' }
};

interface ReportsViewProps {
  user: User;
}

const ReportsView: React.FC<ReportsViewProps> = ({ user }) => {
  const { lang, t } = useTranslation();
  const [searchParams, setSearchParams] = useSearchParams();
  const [filters, setFilters] = useState({
    projectId: '',
    userId: '',
    search: '',
    dateRange: (searchParams.get('report') ? 'all' : searchParams.get('date') ? 'custom' : 'month') as 'all' | 'today' | 'week' | 'month' | 'custom',
    dateFrom: searchParams.get('date') || '',
    dateTo: searchParams.get('date') || ''
  });
  const period = reportPeriod(filters.dateRange, filters.dateFrom, filters.dateTo);
  const { data: reports = [], isLoading: reportsLoading, error: reportsError, refetch: refetchReports, createReport, updateReport, deleteReport } = useReports(user?.companyId ?? undefined, user?.id, period.dateFrom, period.dateTo);
  const { data: projects = [] } = useProjects(user?.companyId ?? undefined, user?.id);
  const { data: clients = [] } = useClients(user?.companyId ?? undefined, user?.id);
  const { data: allPersonnel = [] } = useUsers(user?.companyId ?? undefined, user?.id);
  const personnel = useMemo(() => allPersonnel.filter(usr => usr.status === 'active'), [allPersonnel]);
  const canManageExtraPrices = authService.canAccessAdmin(user);
  const isSupervisor = user.role?.toLowerCase() === 'supervisor';
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [customActivity, setCustomActivity] = useState('');

  const [isUpgradeModalOpen, setIsUpgradeModalOpen] = useState(false);
  const [upgradeFeature, setUpgradeFeature] = useState<'communications' | 'compliance' | 'generic'>('generic');

  const [selectedReportIds, setSelectedReportIds] = useState<string[]>([]);
  const [isInterventionModalOpen, setIsInterventionModalOpen] = useState(false);
  const [isSamplesModalOpen, setIsSamplesModalOpen] = useState(false);

  const selectedReports = useMemo(() => {
    return reports.filter(r => selectedReportIds.includes(r.id));
  }, [reports, selectedReportIds]);

  const activeInterventionProject = useMemo(() => {
    if (selectedReports.length === 0) return undefined;
    return projects.find(p => p.id === selectedReports[0].projectId);
  }, [selectedReports, projects]);

  const activeInterventionClient = useMemo(() => {
    if (!activeInterventionProject) return undefined;
    return clients.find(c => c.id === activeInterventionProject.clientId);
  }, [activeInterventionProject, clients]);

  const toggleSelectReport = (reportId: string) => {
    if (selectedReportIds.includes(reportId)) {
      setSelectedReportIds(prev => prev.filter(id => id !== reportId));
    } else {
      if (selectedReportIds.length > 0) {
        const currentProjectId = selectedReports[0]?.projectId;
        const targetReport = reports.find(r => r.id === reportId);
        if (targetReport && targetReport.projectId !== currentProjectId) {
          alert(t('reports.selectSameProjectWarning'));
          return;
        }
      }
      setSelectedReportIds(prev => [...prev, reportId]);
    }
  };

  const toggleSelectAll = (visibleReports: WorkReport[]) => {
    if (visibleReports.length === 0) return;
    const currentProjectId = selectedReports.length > 0 ? selectedReports[0].projectId : visibleReports[0].projectId;
    const eligibleReports = visibleReports.filter(r => r.projectId === currentProjectId);
    const eligibleIds = eligibleReports.map(r => r.id);

    const allSelected = eligibleIds.length > 0 && eligibleIds.every(id => selectedReportIds.includes(id));
    if (allSelected) {
      setSelectedReportIds(prev => prev.filter(id => !eligibleIds.includes(id)));
    } else {
      setSelectedReportIds(prev => Array.from(new Set([...prev, ...eligibleIds])));
    }
  };

  const [formData, setFormData] = useState({
    completedQuantity: undefined as number | undefined,
    projectId: '',
    userId: user.id,
    date: new Date().toISOString().split('T')[0],
    startTime: '08:00',
    endTime: '17:00',
    breakHours: 1,
    manualTotalHours: undefined as number | undefined,
    overtimeHours: 0,
    festiveHours: 0,
    nightHours: 0,
    description: '',
    notes: '',
    completedActivities: [] as ReportActivity[],
    extraWork: [] as ExtraWork[],
    expenses: [] as Expense[],
    additionalWorkers: [] as AdditionalWorker[],
    activityType: 'work' as 'work' | 'sickness' | 'holiday' | 'internal'
  });

  useEffect(() => {
    if (searchParams.get('start') !== 'internal') return;
    const internal = projects.find(p => p.isInternal && p.status === 'active');
    if (!internal) return;
    setFormData(f => ({ ...f, activityType: 'internal', projectId: internal.id }));
    setEditingId(null);
    setIsModalOpen(true);
    setSearchParams({}, { replace: true });
  }, [searchParams, setSearchParams, projects]);

  const handleNewReport = () => {
    setCustomActivity('');
    setEditingId(null);
    setFormData({
      completedQuantity: undefined,
      projectId: '',
      userId: user.id,
      date: new Date().toISOString().split('T')[0],
      startTime: '08:00',
      endTime: '17:00',
      breakHours: 1,
      manualTotalHours: undefined,
      overtimeHours: 0,
      festiveHours: 0,
      nightHours: 0,
      description: '',
      notes: '',
      completedActivities: [],
      extraWork: [],
      expenses: [],
      additionalWorkers: [],
      activityType: 'work'
    });
    setIsModalOpen(true);
  };

  useEffect(() => {
    if (searchParams.get('start') !== 'new' || !authService.can(user, 'create', 'reports')) return;
    handleNewReport();
    const next = new URLSearchParams(searchParams);
    next.delete('start');
    setSearchParams(next, { replace: true });
  }, [searchParams, setSearchParams, user.id]);

  const {
    complianceReportToSign,
    closeComplianceReport,
    handleGenerateCompliance
  } = useComplianceReportController(user, projects, clients, personnel, lang);



  const canEditReport = (_r: WorkReport) => {
    return authService.can(user, 'update', 'reports') && (!isSupervisor || _r?.operationalCanEdit !== false);
  };
  const [showFilters, setShowFilters] = useState(false);


  const filteredReports = useMemo(() => {
    const isWorker = authService.isOperator(user);

    return reports.filter((r: WorkReport) => {
      // Per il ruolo Worker/Operator: mostra solo i rapportini con ore personali > 0
      if (isWorker) {
        let personalHours = 0;
        if (r.userId === user.id && (r.totalHours || 0) > 0) {
          personalHours = r.totalHours || 0;
        } else {
          const aw = (r.additionalWorkers || []).find((w: AdditionalWorker) => w.userId === user.id && (w.totalHours || 0) > 0);
          if (aw) {
            personalHours = aw.totalHours || 0;
          }
        }
        personalHours += reportExtraHours(r.extraWork, user.id);
        const personalEntry = r.userId === user.id ? r : r.additionalWorkers?.find(w => w.userId === user.id);
        const extraParticipant = (r.extraWork || []).some(extra => extra.workers.some(worker => worker.workerId === user.id));
        const nonHourly = getWorkerCompensation(projects.find(p => p.id === r.projectId), user.id).method !== 'HOURLY';
        if (personalHours <= 0 && !((personalEntry || extraParticipant) && nonHourly)) return false;
      } else if (filters.userId) {
        const isAuthor = r.userId === filters.userId;
        const isHelper = (r.additionalWorkers || []).some((aw: AdditionalWorker) => aw.userId === filters.userId);
        const isExtraWorker = (r.extraWork || []).some(extra => extra.workers.some(worker => worker.workerId === filters.userId));
        if (!isAuthor && !isHelper && !isExtraWorker) return false;
      }

      if (filters.projectId && r.projectId !== filters.projectId) return false;

      if (filters.search) {
        const s = filters.search.toLowerCase();
        const inDesc = r.description.toLowerCase().includes(s) || (r.extraWork || []).some(extra => extra.description.toLowerCase().includes(s));
        const inNotes = (r.notes || '').toLowerCase().includes(s);
        const projName = projects.find((p: Project) => p.id === r.projectId)?.name.toLowerCase() || '';
        if (!inDesc && !inNotes && !projName.includes(s)) return false;
      }
      return true;
    });
  }, [reports, filters, projects, user]);

  const sortedReports = useMemo(() => [...filteredReports].sort((a, b) => b.date.localeCompare(a.date)), [filteredReports]);
  const [visibleCount, setVisibleCount] = useState(50);
  useEffect(() => { setVisibleCount(50); setSelectedReportIds([]); }, [filters]);
  const visibleReports = sortedReports.slice(0, visibleCount);

  const addWorker = () => {
    setFormData({
      ...formData,
      additionalWorkers: [{
        userId: '',
        startTime: formData.startTime,
        endTime: formData.endTime,
        breakHours: formData.breakHours,
        totalHours: 0,
        overtimeHours: 0,
        festiveHours: 0,
        nightHours: 0,
        hourlyRate: 0,
        totalCost: 0,
        personName: '',
        personRole: '',
        membershipType: 'Interno',
        subcontractorId: undefined,
        isManualOverride: false
      } as AdditionalWorker, ...formData.additionalWorkers]
    });
  };
  const removeWorker = (index: number) => {
    const newWorkers = [...formData.additionalWorkers];
    newWorkers.splice(index, 1);
    setFormData({ ...formData, additionalWorkers: newWorkers });
  };

  const updateWorker = (index: number, updates: Partial<AdditionalWorker>) => {
    setFormData(prev => {
      const currentWorker = prev.additionalWorkers[index];
      if (!currentWorker) return prev;
      const next = { ...currentWorker, ...updates };
      const worker = personnel.find(u => u.id === next.userId);
      const totalHours = db.calculateTotalHours(next.startTime, next.endTime, next.breakHours, next.manualTotalHours);
      const ordinaryHours = Math.max(0, totalHours - (next.overtimeHours || 0) - (next.festiveHours || 0) - (next.nightHours || 0));
      const updatedWorker: AdditionalWorker = {
        ...next,
        totalHours,
        ordinaryHours,
        hourlyRate: worker?.hourlyRate || 0,
        totalCost: totalHours * (worker?.hourlyRate || 0),
        personName: worker?.name || '',
        personRole: worker?.role || '',
        membershipType: worker?.subcontractorId ? 'Subappalto' : 'Interno',
        subcontractorId: worker?.subcontractorId,
        isManualOverride: next.manualTotalHours !== undefined && next.manualTotalHours !== null
      };
      return { ...prev, additionalWorkers: prev.additionalWorkers.map((w, i) => i === index ? updatedWorker : w) };
    });
  };
  const currentMainWorkerHours = db.calculateTotalHours(formData.startTime, formData.endTime, formData.breakHours, formData.manualTotalHours);

  const selectedProject = projects.find(p => p.id === formData.projectId);
  const availablePersonnel = useMemo(() => {
    if (!selectedProject || !selectedProject.assignedWorkerIds || selectedProject.assignedWorkerIds.length === 0) {
      return personnel;
    }
    return personnel.filter(u => selectedProject.assignedWorkerIds?.includes(u.id));
  }, [selectedProject, personnel]);

  const currentHelpersTotalHours = formData.additionalWorkers.reduce((sum, aw) => sum + db.calculateTotalHours(aw.startTime, aw.endTime, aw.breakHours, aw.manualTotalHours), 0);
  const globalTotalHours = currentMainWorkerHours + currentHelpersTotalHours + formData.extraWork.reduce((sum, extra) => sum + extra.workers.reduce((workerSum, worker) => workerSum + (Number(worker.hours) || 0), 0), 0);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (editingId && !canEditReport(reports.find(r => r.id === editingId)!)) return;
    const payload = { ...formData, teamTotalHours: globalTotalHours,
      extraWork: isSupervisor && editingId ? undefined : formData.extraWork,
      expenses: isSupervisor && editingId ? undefined : formData.expenses,
      completedQuantity: getWorkerCompensation(selectedProject, formData.userId).method === 'PER_UNIT' ? formData.completedQuantity : undefined,
      additionalWorkers: formData.additionalWorkers.map(w => ({
        ...w,
        completedQuantity: getWorkerCompensation(selectedProject, w.userId).method === 'PER_UNIT' ? w.completedQuantity : undefined
      }))
    };
    try {
      if (editingId) await updateReport.mutateAsync({ id: editingId, data: payload as any }); else await createReport.mutateAsync(payload as any);
      setIsModalOpen(false);
    } catch (err: any) {
      console.error(err);
      alert(t('common.saveError') + JSON.stringify(err));
    }
  };

  const handleEdit = (r: WorkReport) => {
    setCustomActivity('');
    setEditingId(r.id);
    setFormData({
      completedQuantity: r.completedQuantity,
      projectId: r.projectId,
      userId: r.userId,
      date: r.date,
      startTime: r.startTime,
      endTime: r.endTime,
      breakHours: r.breakHours,
      manualTotalHours: r.manualTotalHours,
      overtimeHours: r.overtimeHours || 0,
      festiveHours: r.festiveHours || 0,
      nightHours: r.nightHours || 0,
      description: r.description,
      notes: r.notes || '',
      completedActivities: [...(r.completedActivities || [])],
      extraWork: (r.extraWork || []).map(extra => ({ ...extra, workers: extra.workers.map(worker => ({ ...worker })) })),
      expenses: [...(r.expenses || [])],
      additionalWorkers: [...(r.additionalWorkers || [])],
      activityType: r.activityType || 'work'
    });
    setIsModalOpen(true);
  };

  const handleDelete = async (id: string) => {
    if (confirm(t('common.confirmDelete'))) {
      await deleteReport.mutateAsync(id);
      if (editingId === id) {
        setIsModalOpen(false);
        setEditingId(null);
      }
    }
  };

  const handleDuplicate = (r: WorkReport) => {
    setCustomActivity('');
    setEditingId(null);

    // Check if the current logged-in user is one of the additional workers in the copied report
    const awIndex = (r.additionalWorkers || []).findIndex(aw => aw.userId === user.id);

    let newUserId = user.id; // Default to current user
    let newStartTime = r.startTime;
    let newEndTime = r.endTime;
    let newBreakHours = r.breakHours;
    let newManualTotalHours = r.manualTotalHours;
    let newOvertimeHours = r.overtimeHours || 0;
    let newFestiveHours = r.festiveHours || 0;
    let newNightHours = r.nightHours || 0;
    let newAdditionalWorkers: AdditionalWorker[] = [];

    if (awIndex !== -1) {
      // The current user was a helper in the original report.
      // Swap the current user to be the main worker, and move the original main worker to additional workers.
      const myOriginalDetails = r.additionalWorkers[awIndex];
      newStartTime = myOriginalDetails.startTime;
      newEndTime = myOriginalDetails.endTime;
      newBreakHours = myOriginalDetails.breakHours;
      newManualTotalHours = myOriginalDetails.manualTotalHours;
      newOvertimeHours = myOriginalDetails.overtimeHours || 0;
      newFestiveHours = myOriginalDetails.festiveHours || 0;
      newNightHours = myOriginalDetails.nightHours || 0;

      // Filter out current user from helpers
      const otherHelpers = r.additionalWorkers.filter((_, idx) => idx !== awIndex);

      // Add the original main worker as a helper
      const originalMainUser = personnel.find(u => u.id === r.userId);
      const originalMainAsHelper: AdditionalWorker = {
        userId: r.userId,
        startTime: r.startTime,
        endTime: r.endTime,
        breakHours: r.breakHours,
        manualTotalHours: r.manualTotalHours,
        totalHours: r.totalHours,
        hourlyRate: originalMainUser?.hourlyRate || 0,
        totalCost: r.totalHours * (originalMainUser?.hourlyRate || 0),
        personName: originalMainUser?.name || '',
        personRole: originalMainUser?.role || '',
        membershipType: originalMainUser?.subcontractorId ? 'Subappalto' : 'Interno',
        subcontractorId: originalMainUser?.subcontractorId,
        isManualOverride: r.manualTotalHours !== undefined,
        overtimeHours: r.overtimeHours || 0,
        festiveHours: r.festiveHours || 0,
        nightHours: r.nightHours || 0
      };

      newAdditionalWorkers = [originalMainAsHelper, ...otherHelpers];
    } else if (r.userId !== user.id) {
      // The current user was not in the report at all, and is not the original main worker.
      // Make current user the main worker (with the original main worker's hours),
      // and move the original main worker to additional workers.
      const originalMainUser = personnel.find(u => u.id === r.userId);
      const originalMainAsHelper: AdditionalWorker = {
        userId: r.userId,
        startTime: r.startTime,
        endTime: r.endTime,
        breakHours: r.breakHours,
        manualTotalHours: r.manualTotalHours,
        totalHours: r.totalHours,
        hourlyRate: originalMainUser?.hourlyRate || 0,
        totalCost: r.totalHours * (originalMainUser?.hourlyRate || 0),
        personName: originalMainUser?.name || '',
        personRole: originalMainUser?.role || '',
        membershipType: originalMainUser?.subcontractorId ? 'Subappalto' : 'Interno',
        subcontractorId: originalMainUser?.subcontractorId,
        isManualOverride: r.manualTotalHours !== undefined,
        overtimeHours: r.overtimeHours || 0,
        festiveHours: r.festiveHours || 0,
        nightHours: r.nightHours || 0
      };

      newAdditionalWorkers = [originalMainAsHelper, ...(r.additionalWorkers || [])];
    } else {
      // The current user was already the main worker of the original report.
      // Keep everything as is.
      newAdditionalWorkers = [...(r.additionalWorkers || [])];
    }

    setFormData({
      completedQuantity: undefined,
      projectId: r.projectId,
      userId: newUserId,
      date: new Date().toISOString().split('T')[0],
      startTime: newStartTime,
      endTime: newEndTime,
      breakHours: newBreakHours,
      manualTotalHours: newManualTotalHours,
      overtimeHours: newOvertimeHours,
      festiveHours: newFestiveHours,
      nightHours: newNightHours,
      description: r.description,
      notes: r.notes || '',
      completedActivities: [],
      extraWork: [],
      expenses: [...(r.expenses || []).map(e => ({ ...e, id: '' }))],
      additionalWorkers: newAdditionalWorkers.map(w => ({ ...w, completedQuantity: undefined })),
      activityType: r.activityType || 'work'
    });
    setIsModalOpen(true);
  };

  const getWorkerExportRows = (): WorkerExportRow[] => {
    return filteredReports
      .map<WorkerExportRow | null>(r => {
        let ordinaryHours = 0;
        let overtimeHours = 0;
        let festiveHours = 0;
        let nightHours = 0;
        let totalHours = 0;

        if (r.userId === user.id && (r.totalHours || 0) > 0) {
          totalHours = r.totalHours || 0;
          overtimeHours = r.overtimeHours || 0;
          festiveHours = r.festiveHours || 0;
          nightHours = r.nightHours || 0;
          ordinaryHours = Math.max(0, totalHours - overtimeHours - festiveHours - nightHours);
        } else {
          const aw = (r.additionalWorkers || []).find((w: AdditionalWorker) => w.userId === user.id && (w.totalHours || 0) > 0);
          if (aw) {
            totalHours = aw.totalHours || 0;
            overtimeHours = aw.overtimeHours || 0;
            festiveHours = aw.festiveHours || 0;
            nightHours = aw.nightHours || 0;
            ordinaryHours = Math.max(0, totalHours - overtimeHours - festiveHours - nightHours);
          }
        }

        const personalEntry = r.userId === user.id ? r : r.additionalWorkers?.find(w => w.userId === user.id);
        const extraParticipant = (r.extraWork || []).some(extra => extra.workers.some(worker => worker.workerId === user.id));
        const extraWorkHours = reportExtraHours(r.extraWork, user.id);
        totalHours += extraWorkHours;
        const terms = getWorkerCompensation(projects.find(p => p.id === r.projectId), user.id);
        if ((!personalEntry && !extraParticipant) || (totalHours <= 0 && terms.method === 'HOURLY')) return null;

        const proj = projects.find(p => p.id === r.projectId);
        const client = clients.find(c => c.id === proj?.clientId);

        let dateFormatted = r.date;
        if (r.date && r.date.includes('-')) {
          const [y, m, d] = r.date.split('-');
          if (y && m && d) {
            dateFormatted = `${d.padStart(2, '0')}/${m.padStart(2, '0')}/${y}`;
          }
        }

        return {
          date: r.date,
          dateFormatted,
          completedQuantity: terms.method === 'PER_UNIT' ? personalEntry?.completedQuantity ?? 0 : undefined,
          unitName: terms.unitName,
          clientName: client?.name || '---',
          projectName: proj?.name || '---',
          description: [reportWorkText(r.description || '', r.completedActivities, r.notes), ...(r.extraWork || []).filter(extra => extra.workers.some(worker => worker.workerId === user.id)).map(extra => `Extra: ${extra.description}`)].filter(Boolean).join('\n'),
          ordinaryHours: Math.round(ordinaryHours * 100) / 100,
          overtimeHours: Math.round(overtimeHours * 100) / 100,
          festiveHours: Math.round(festiveHours * 100) / 100,
          nightHours: Math.round(nightHours * 100) / 100,
          extraWorkHours: Math.round(extraWorkHours * 100) / 100,
          totalHours: Math.round(totalHours * 100) / 100
        };
      })
      .filter((r): r is WorkerExportRow => r !== null)
      .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  };

  const getExportPeriodText = (rows: WorkerExportRow[]): string => {
    if (filters.dateRange === 'today') {
      const [y, m, d] = new Date().toISOString().split('T')[0].split('-');
      return `${d}/${m}/${y}`;
    }
    if (filters.dateRange === 'custom' && (filters.dateFrom || filters.dateTo)) {
      const fromFormatted = filters.dateFrom ? filters.dateFrom.split('-').reverse().join('/') : '';
      const toFormatted = filters.dateTo ? filters.dateTo.split('-').reverse().join('/') : '';
      return `${fromFormatted || '...'} - ${toFormatted || '...'}`;
    }
    if (rows.length > 0) {
      return `${rows[0].dateFormatted} - ${rows[rows.length - 1].dateFormatted}`;
    }
    return '---';
  };

  const handleExportPDF = () => {
    const isWorker = authService.isOperator(user);
    const companyName = user.companyName || user.availableCompanies?.find(c => c.id === user.companyId)?.name || '';
    if (isWorker) {
      const workerRows = getWorkerExportRows();
      const periodText = getExportPeriodText(workerRows);
      exportWorkerToPDF(workerRows, lang, user.name, periodText, companyName);
    } else {
      const personalRows = filteredReports.map(r => {
        const pours = (r.userId === user.id ? r.totalHours : (r.additionalWorkers?.find(aw => aw.userId === user.id)?.totalHours || 0)) + reportExtraHours(r.extraWork, user.id);
        const [y, m, d] = (r.date || '').split('-');
        return {
          date: y && m && d ? `${d}/${m}/${y.substring(2)}` : r.date,
          projectName: projects.find(p => p.id === r.projectId)?.name || '---',
          clientName: clients.find(c => c.id === projects.find(p => p.id === r.projectId)?.clientId)?.name || '---',
          workerName: user.name,
          completedQuantity: getWorkerCompensation(projects.find(p => p.id === r.projectId), user.id).method === 'PER_UNIT' ? (r.userId === user.id ? r.completedQuantity : r.additionalWorkers?.find(w => w.userId === user.id)?.completedQuantity) ?? 0 : undefined,
          unitName: getWorkerCompensation(projects.find(p => p.id === r.projectId), user.id).unitName,
          description: reportWorkText(r.description || '', r.completedActivities, r.notes),
          hours: pours,
          hourlyCost: 0, cost: 0, expenses: 0, hourlyRevenue: 0, revenue: 0,
          paid: null
        };
      });
      exportToPDF(personalRows, lang, user.name);
    }
  };

  const handleExportExcel = () => {
    const isWorker = authService.isOperator(user);
    const companyName = user.companyName || user.availableCompanies?.find(c => c.id === user.companyId)?.name || '';
    if (isWorker) {
      const workerRows = getWorkerExportRows();
      const periodText = getExportPeriodText(workerRows);
      exportWorkerToExcel(workerRows, lang, user.name, periodText, companyName);
    } else {
      const personalRows = filteredReports.map(r => {
        const pours = (r.userId === user.id ? r.totalHours : (r.additionalWorkers?.find(aw => aw.userId === user.id)?.totalHours || 0)) + reportExtraHours(r.extraWork, user.id);
        return {
          date: new Date(r.date).toLocaleDateString(localeMap[lang]),
          projectName: projects.find(p => p.id === r.projectId)?.name || '---',
          clientName: clients.find(c => c.id === projects.find(p => p.id === r.projectId)?.clientId)?.name || '---',
          workerName: user.name,
          completedQuantity: getWorkerCompensation(projects.find(p => p.id === r.projectId), user.id).method === 'PER_UNIT' ? (r.userId === user.id ? r.completedQuantity : r.additionalWorkers?.find(w => w.userId === user.id)?.completedQuantity) ?? 0 : undefined,
          unitName: getWorkerCompensation(projects.find(p => p.id === r.projectId), user.id).unitName,
          description: reportWorkText(r.description || '', r.completedActivities, r.notes),
          hours: pours,
          hourlyCost: 0, cost: 0, expenses: 0, hourlyRevenue: 0, revenue: 0,
          paid: null
        };
      });
      exportToExcel(personalRows, lang);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <h1 className="text-2xl font-bold text-slate-900">{t('reports.title')}</h1>
        <div className="flex flex-wrap gap-2 justify-end">
          {user.role !== 'admin' && (
            <div className="flex gap-2 w-full sm:w-auto">
              <button
                onClick={handleExportPDF}
                className="flex-1 sm:flex-none inline-flex items-center justify-center px-3 py-2 bg-indigo-600 text-white text-[10px] font-black rounded-xl shadow-md hover:bg-indigo-700 transition-all uppercase tracking-tight"
                title={t('reports.personalExportPDF')}
              >
                <FileDown size={14} className="mr-1.5" /> {t('reports.personalExportPDF')}
              </button>
              <button
                onClick={handleExportExcel}
                className="flex-1 sm:flex-none inline-flex items-center justify-center px-3 py-2 bg-emerald-600 text-white text-[10px] font-black rounded-xl shadow-md hover:bg-emerald-700 transition-all uppercase tracking-tight"
                title={t('reports.personalExportExcel')}
              >
                <FileSpreadsheet size={14} className="mr-1.5" /> {t('reports.personalExportExcel')}
              </button>
            </div>
          )}
        </div>
      </div>

      <div className="flex flex-col sm:flex-row items-center gap-4 bg-white p-4 rounded-2xl shadow-sm border border-slate-100">
        <div className="flex bg-slate-100 p-1 rounded-xl w-full sm:w-auto">
          <button onClick={() => setFilters({ ...filters, dateRange: 'today' })} className={`flex-1 sm:flex-none px-4 py-1.5 text-[10px] font-black rounded-lg transition-all ${filters.dateRange === 'today' ? 'bg-white text-blue-600 shadow-sm' : 'text-slate-400'}`}>{t('common.today')}</button>
          <button onClick={() => setFilters({ ...filters, dateRange: 'week' })} className={`flex-1 sm:flex-none px-4 py-1.5 text-[10px] font-black rounded-lg transition-all ${filters.dateRange === 'week' ? 'bg-white text-blue-600 shadow-sm' : 'text-slate-400'}`}>{t('common.thisWeek')}</button>
          <button onClick={() => setFilters({ ...filters, dateRange: 'month' })} className={`flex-1 sm:flex-none px-4 py-1.5 text-[10px] font-black rounded-lg transition-all ${filters.dateRange === 'month' ? 'bg-white text-blue-600 shadow-sm' : 'text-slate-400'}`}>{t('common.thisMonth')}</button>
          <button onClick={() => setFilters({ ...filters, dateRange: 'custom' })} className={`flex-1 sm:flex-none px-4 py-1.5 text-[10px] font-black rounded-lg transition-all ${filters.dateRange === 'custom' ? 'bg-white text-blue-600 shadow-sm' : 'text-slate-400'}`}>{t('common.customRange')}</button>
        </div>
        <button onClick={() => setShowFilters(!showFilters)} className={`p-2 rounded-xl border transition-all ${showFilters ? 'bg-blue-50 border-blue-200 text-blue-600 shadow-inner' : 'bg-white border-slate-200 text-slate-600 shadow-sm hover:border-slate-300'}`} title={t('reports.filters')}><Filter size={20} /></button>
        <button
          onClick={() => {
            if (selectedReportIds.length === 0) {
              alert(t('reports.selectAtLeastOneReport'));
              return;
            }
            setIsInterventionModalOpen(true);
          }}
          className={`px-3 py-2 rounded-xl text-xs font-black transition-all flex items-center gap-1.5 shadow-sm border ${
            selectedReportIds.length > 0
              ? 'bg-indigo-600 text-white border-indigo-700 hover:bg-indigo-700 shadow-indigo-100'
              : 'bg-white text-slate-700 border-slate-200 hover:border-slate-300'
          }`}
          title={t('reports.generateInterventionReport')}
        >
          <FileText size={16} className={selectedReportIds.length > 0 ? 'text-white' : 'text-indigo-600'} />
          <span className="hidden sm:inline">{t('reports.interventionReport')}</span>
          {selectedReportIds.length > 0 && (
            <span className="bg-indigo-500 text-white px-1.5 py-0.5 rounded-full text-[10px] font-black">
              {selectedReportIds.length}
            </span>
          )}
        </button>
        <button onClick={handleNewReport} data-onboarding="new-report-btn" className="px-4 py-2 bg-blue-600 text-white font-bold rounded-xl shadow-lg hover:bg-blue-700 transition-all"><Plus size={16} className="mr-2 inline" /><span className="hidden sm:inline">{t('reports.new')}</span><span className="sm:hidden">{t('common.addBtn')}</span></button>
      </div>

      {showFilters && (
        <div className="bg-white p-3 rounded-2xl border border-slate-200 shadow-sm space-y-3 animate-in fade-in slide-in-from-top-2 duration-200">
          <div className="flex items-center justify-between mb-1">
            <h3 className="text-[9px] font-black text-slate-400 uppercase tracking-widest flex items-center gap-1.5"><Search size={12} /> {t('reports.filters')}</h3>
            <button onClick={() => setFilters({ projectId: '', userId: '', search: '', dateRange: 'all', dateFrom: '', dateTo: '' })} className="text-[9px] items-center font-extrabold px-2 py-0.5 bg-slate-50 text-slate-400 rounded-md hover:bg-slate-100 transition-colors uppercase">{t('reports.clearFilters')}</button>
          </div>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 sm:gap-3">
            <div className="flex flex-col gap-0.5">
              <label className="text-[9px] font-extrabold text-slate-400 uppercase ml-1 tracking-tight">{t('reports.headerProject')}</label>
              <select value={filters.projectId} onChange={e => setFilters({ ...filters, projectId: e.target.value })} className={filterInputClasses}>
                <option value="">{t('reports.allProjects')}</option>
                {projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </div>
            {!authService.isOperator(user) && (
              <div className="flex flex-col gap-0.5">
                <label className="text-[9px] font-extrabold text-slate-400 uppercase ml-1 tracking-tight">{t('reports.worker')}</label>
                <select value={filters.userId} onChange={e => setFilters({ ...filters, userId: e.target.value })} className={filterInputClasses}>
                  <option value="">{t('reports.allWorkers')}</option>
                  {personnel.map(u => <option key={u.id} value={u.id}>{u.name}</option>)}
                </select>
              </div>
            )}
            <div className="flex flex-col gap-0.5">
              <label className="text-[9px] font-extrabold text-slate-400 uppercase ml-1 tracking-tight">{t('reports.filterByRange')}</label>
              <select value={filters.dateRange} onChange={e => setFilters({ ...filters, dateRange: e.target.value as any })} className={filterInputClasses}>
                <option value="all">{t('common.statusAll')}</option>
                <option value="today">{t('common.today')}</option>
                <option value="week">{t('common.thisWeek')}</option>
                <option value="month">{t('common.thisMonth')}</option>
                <option value="custom">{t('common.customRange')}</option>
              </select>
            </div>
            <div className="flex flex-col gap-0.5">
              <label className="text-[9px] font-extrabold text-slate-400 uppercase ml-1 tracking-tight">{t('reports.filters')}</label>
              <div className="relative">
                <input type="text" value={filters.search} onChange={e => setFilters({ ...filters, search: e.target.value })} placeholder={t('common.search')} className={filterInputClasses + " pl-7"} />
                <Search size={12} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
              </div>
            </div>
            {filters.dateRange === 'custom' && (
              <div className="col-span-2 lg:col-span-4 grid grid-cols-2 gap-2 bg-slate-50/50 p-2 rounded-xl border border-slate-100 animate-in fade-in slide-in-from-top-1 duration-200">
                <div className="flex flex-col gap-0.5">
                  <label className="text-[9px] font-extrabold text-slate-400 uppercase ml-1 tracking-tight">{t('reports.dateFrom')}</label>
                  <input type="date" value={filters.dateFrom} onChange={e => setFilters({ ...filters, dateFrom: e.target.value })} className={filterInputClasses} />
                </div>
                <div className="flex flex-col gap-0.5">
                  <label className="text-[9px] font-extrabold text-slate-400 uppercase ml-1 tracking-tight">{t('reports.dateTo')}</label>
                  <input type="date" value={filters.dateTo} onChange={e => setFilters({ ...filters, dateTo: e.target.value })} className={filterInputClasses} />
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-sm">
        <div className="sm:hidden divide-y divide-slate-100">
          {visibleReports.map(r => {
            const proj = projects.find(p => p.id === r.projectId);
            const formattedDate = new Intl.DateTimeFormat(localeMap[lang as string] || 'it-IT', { weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date(r.date));
            const totalWorkersCount = new Set([r.userId, ...(r.additionalWorkers || []).map(worker => worker.userId), ...(r.extraWork || []).flatMap(extra => extra.workers.map(worker => worker.workerId))].filter(Boolean)).size;
            const teamTotalHours = ((r.totalHours || 0) + (r.additionalWorkers?.reduce((sum: number, aw: any) => sum + (aw.totalHours || 0), 0) || 0) + reportExtraHours(r.extraWork)).toFixed(2);
            const personalHours = r.userId === user.id
              ? (r.totalHours || 0)
              : (r.additionalWorkers?.find((aw: any) => aw.userId === user.id)?.totalHours || 0);
            const displayedPersonalHours = personalHours + reportExtraHours(r.extraWork, user.id);
            return (
              <div key={r.id} className="p-4 space-y-3 active:bg-slate-50 transition-colors">
                <div className="flex justify-between items-start">
                  <div className="flex items-start gap-3">
                    <input
                      type="checkbox"
                      checked={selectedReportIds.includes(r.id)}
                      onChange={() => toggleSelectReport(r.id)}
                      className="mt-1 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer w-4 h-4"
                    />
                    <div className="space-y-1">
                      <div className="text-xs font-bold text-blue-600 capitalize flex items-center gap-2">{formattedDate}{r.activityType && r.activityType !== 'work' && <span className="bg-amber-100 text-amber-700 px-1.5 py-0.5 rounded text-[10px] font-black uppercase">{t(`reports.activity${r.activityType.charAt(0).toUpperCase() + r.activityType.slice(1)}` as any)}</span>}</div>
                      <div className="text-sm font-bold text-slate-900">{proj?.name || '---'}</div>
                      <div className="text-xs font-semibold text-slate-600 mt-0.5 flex items-center gap-1"><UserIcon size={12} className="text-slate-400" />{personnel.find(u => u.id === r.userId)?.name || t('reports.mainWorker')}{totalWorkersCount > 1 && <span className="text-[10px] bg-slate-100 px-1 rounded text-slate-500">+{totalWorkersCount - 1}</span>}</div>
                      {r.description && <div className="text-xs text-slate-500 line-clamp-2 mt-1" title={r.description}>{r.description}</div>}
                      {(r.extraWork || []).map(extra => <div key={extra.id} className="text-xs text-amber-800">Extra: {extra.description}</div>)}
                    </div>
                  </div>
                  <div className="flex gap-1.5">
                    <button onClick={() => handleDuplicate(r)} className="p-2 text-emerald-600 bg-emerald-50 active:bg-emerald-100 rounded-lg transition-colors border border-emerald-100" title={t('common.duplicate')}><Copy size={16} /></button>
                    {canEditReport(r) && (
                      <><button onClick={() => handleEdit(r)} className="p-2 text-blue-600 bg-blue-50 active:bg-blue-100 rounded-lg transition-colors border border-blue-100" title={t('common.edit')}><Pencil size={16} /></button><button onClick={() => handleDelete(r.id)} className="p-2 text-red-600 bg-red-50 active:bg-red-100 rounded-lg transition-colors border border-red-100" title={t('common.delete')}><Trash2 size={16} /></button></>
                    )}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2 text-xs pl-7">
                  <div className="flex items-center gap-1.5 text-slate-500 bg-slate-50 px-2 py-1 rounded-md border border-slate-100"><Users size={12} /> <span className="font-bold">{totalWorkersCount}</span></div>
                  <div className="flex items-center gap-1.5 text-blue-600 bg-blue-50 px-2 py-1 rounded-md border border-blue-100"><Clock size={12} /> <span className="font-bold">{teamTotalHours}h</span></div>
                  {displayedPersonalHours > 0 && (
                    <div className="flex items-center gap-1.5 text-indigo-600 bg-indigo-50 px-2 py-1 rounded-md border border-indigo-100" title={t('reports.personalHours')}><Clock size={12} /> <span className="font-bold">{t('reports.personalHours')}: {displayedPersonalHours.toFixed(2)}h</span></div>
                  )}
                  <div className="ml-auto"></div>
                </div>
              </div>
            );
          })}
          {!reportsLoading && !reportsError && filteredReports.length === 0 && <div className="p-8 text-center text-slate-500 text-sm">{t('common.noData')}</div>}
        </div>

        <div className="hidden sm:block overflow-x-auto">
          <table className="w-full text-left border-collapse table-fixed">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 text-[10px] uppercase tracking-widest">
                <th className="px-2 py-2 text-center w-8">
                  <input
                    type="checkbox"
                    checked={filteredReports.length > 0 && selectedReportIds.length > 0 && filteredReports.filter(r => r.projectId === (selectedReports[0]?.projectId || filteredReports[0]?.projectId)).every(r => selectedReportIds.includes(r.id))}
                    onChange={() => toggleSelectAll(filteredReports)}
                    className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                    title={t('reports.selectReportsForIntervention')}
                  />
                </th>
                <th className="px-3 py-2 font-black w-32">{t('reports.headerDate')}</th>
                <th className="px-3 py-2 font-black">{t('reports.headerProject')}</th>
                <th className="px-3 py-2 font-black">{t('reports.worker')}</th>
                <th className="px-3 py-2 font-black hidden lg:table-cell">{t('reports.description')}</th>
                <th className="px-3 py-2 font-black text-center w-24">{t('reports.people')}</th>
                <th className="px-3 py-2 font-black text-center w-24">{t('reports.headerTotal')}</th>
                <th className="px-3 py-2 font-black text-right w-36">{t('common.actions')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {visibleReports.map(r => {
                const proj = projects.find(p => p.id === r.projectId);
                const formattedDate = new Intl.DateTimeFormat(localeMap[lang as string] || 'it-IT', { weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date(r.date));
                const totalWorkersCount = new Set([r.userId, ...(r.additionalWorkers || []).map(worker => worker.userId), ...(r.extraWork || []).flatMap(extra => extra.workers.map(worker => worker.workerId))].filter(Boolean)).size;
                const teamTotalHours = ((r.totalHours || 0) + (r.additionalWorkers?.reduce((sum: number, aw: any) => sum + (aw.totalHours || 0), 0) || 0) + reportExtraHours(r.extraWork)).toFixed(2);
                const personalHours = r.userId === user.id
                  ? (r.totalHours || 0)
                  : (r.additionalWorkers?.find((aw: any) => aw.userId === user.id)?.totalHours || 0);
                const displayedPersonalHours = personalHours + reportExtraHours(r.extraWork, user.id);
                return (
                  <tr key={r.id} className="hover:bg-slate-50 transition-colors group">
                    <td className="px-2 py-1.5 text-center">
                      <input
                        type="checkbox"
                        checked={selectedReportIds.includes(r.id)}
                        onChange={() => toggleSelectReport(r.id)}
                        className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                      />
                    </td>
                    <td className="px-3 py-1.5 text-xs font-bold text-blue-600 whitespace-nowrap capitalize">{formattedDate}</td>
                    <td className="px-3 py-1.5 text-xs font-medium text-slate-900 truncate max-w-[150px]" title={proj?.name}>{proj?.name || '---'}</td>
                    <td className="px-3 py-1.5 text-xs text-slate-700 truncate max-w-[120px]">{personnel.find(u => u.id === r.userId)?.name || t('reports.mainWorker')}{totalWorkersCount > 1 && <span className="ml-1 text-[10px] bg-slate-100 px-1 rounded text-slate-500">+{totalWorkersCount - 1}</span>}</td>
                    <td className="px-3 py-1.5 text-xs text-slate-600 max-w-[150px] hidden lg:table-cell" title={r.description}><div className="truncate">{r.description || '---'}</div>{(r.extraWork || []).map(extra => <div key={extra.id} className="text-amber-800 truncate">Extra: {extra.description}</div>)}</td>
                    <td className="px-3 py-1.5 text-center"><span className="inline-flex items-center justify-center bg-slate-100 text-slate-700 font-bold px-2 py-0.5 rounded-md text-[10px]">{totalWorkersCount}</span></td>
                    <td className="px-3 py-1.5 text-center">
                      <div className="flex flex-col items-center justify-center gap-1">
                        <span className="inline-flex items-center justify-center bg-blue-50 text-blue-700 font-bold px-2 py-0.5 rounded-md text-[10px] border border-blue-100" title={t('reports.teamTotalLabel')}>{teamTotalHours}h</span>
                        {displayedPersonalHours > 0 && (
                          <span className="inline-flex items-center justify-center bg-indigo-50 text-indigo-700 font-medium px-1.5 py-0.25 rounded-md text-[9px] border border-indigo-100" title={t('reports.personalHours')}>
                            {`${displayedPersonalHours.toFixed(2)}h (${t('reports.personalHours')})`}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-3 py-1.5 text-right whitespace-nowrap">
                      <div className="flex gap-1.5 justify-end">
                        <button onClick={() => handleDuplicate(r)} className="p-1.5 text-emerald-600 bg-emerald-50 hover:bg-emerald-100 rounded-lg transition-colors" title={t('common.duplicate')}><Copy size={14} /></button>
                        {canEditReport(r) && (
                          <><button onClick={() => handleEdit(r)} className="p-1.5 text-blue-600 bg-blue-50 hover:bg-blue-100 rounded-lg transition-colors" title={t('common.edit')}><Pencil size={14} /></button><button onClick={() => handleDelete(r.id)} className="p-1.5 text-red-600 bg-red-50 hover:bg-red-100 rounded-lg transition-colors" title={t('common.delete')}><Trash2 size={14} /></button></>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
              {!reportsLoading && !reportsError && filteredReports.length === 0 && <tr><td colSpan={8} className="p-6 text-center text-slate-500 text-xs">{t('common.noData')}</td></tr>}
            </tbody>
          </table>
        </div>
      </div>

      {reportsError && <div role="alert" className="p-3 text-red-700">{t('common.connectionErrorDescription')} <button type="button" onClick={() => refetchReports()}>{t('common.retryConnection')}</button></div>}
      {reportsLoading && <p role="status" className="p-3 text-center text-slate-500">{t('common.loading')}</p>}
      {visibleCount < sortedReports.length && <button type="button" onClick={() => setVisibleCount(n => n + 50)} className="px-4 py-2 rounded-xl border border-slate-200 bg-white text-blue-700">{t('common.loadMore')} ({Math.min(visibleCount, sortedReports.length)}/{sortedReports.length})</button>}

      {isModalOpen && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
          <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm" onClick={() => setIsModalOpen(false)}></div>
          <div className={modalClasses}>
            <div className="flex justify-between items-center mb-4 border-b pb-2">
              <h2 className="text-xl font-bold text-slate-900">{projects.find(p => p.id === formData.projectId)?.isInternal ? (editingId ? t('reports.edit') : t('reports.newInternal')) : (editingId ? t('reports.edit') : t('reports.new'))}</h2>
              <button onClick={() => setIsModalOpen(false)} className="text-slate-400 hover:text-slate-600"><X size={20} /></button>
            </div>
            <form onSubmit={handleSubmit} className="space-y-4">
              <fieldset disabled={!!editingId && !authService.can(user, 'update', 'reports')} className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-3">
                <FullWidthField label={t('reports.activityType')} className="md:col-span-2">
                  <div className="flex bg-slate-100 p-1 rounded-xl w-full max-w-xs">
                    <button type="button" onClick={() => { if (formData.activityType !== 'work') setFormData({ ...formData, activityType: 'work', projectId: '', startTime: '08:00', endTime: '17:00', breakHours: 1, manualTotalHours: undefined }); }} className={`flex-1 px-4 py-1.5 text-[10px] font-black rounded-lg transition-all ${formData.activityType === 'work' ? 'bg-white text-blue-600 shadow-sm' : 'text-slate-400'}`}>{t('reports.activityWork')}</button>
                    <button type="button" onClick={() => { const intProj = projects.find(p => p.isInternal); setFormData({ ...formData, activityType: 'internal', projectId: intProj?.id || '', completedActivities: [], startTime: '', endTime: '', breakHours: 0, manualTotalHours: 0 }); }} className={`flex-1 px-4 py-1.5 text-[10px] font-black rounded-lg transition-all ${formData.activityType !== 'work' ? 'bg-white text-indigo-600 shadow-sm' : 'text-slate-400'}`}>{t('reports.activityInternal')} / {t('reports.activityAbsence')}</button>
                  </div>
                </FullWidthField>
                <FullWidthField label={t('reports.headerProject')}>
                  <select required value={formData.projectId} onChange={e => { const newProjectId = e.target.value; setFormData({ ...formData, projectId: newProjectId, completedActivities: newProjectId === formData.projectId ? formData.completedActivities : [], completedQuantity: undefined, additionalWorkers: formData.additionalWorkers.map(w => ({ ...w, completedQuantity: undefined })) }); }} className={inputClasses}>
                    <option value="">{t('common.select')}</option>
                    {projects.filter(p => { if (editingId && p.id === reports.find(r => r.id === editingId)?.projectId) return true; if (!editingId && p.status !== 'active') return false; if (formData.activityType !== 'work') return p.isInternal; if (p.isInternal) return false; if (authService.canAccessAdmin(user)) return true; return canUserAccessProject(p, user.id); }).map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                  </select>
                </FullWidthField>
                {formData.activityType === 'work' && selectedProject && (
                  <div className="md:col-span-2 rounded-xl border border-slate-200 bg-slate-50 p-3">
                    <p className="text-sm font-bold text-slate-700">{completedActivitiesLabel[lang] || completedActivitiesLabel.en}</p>
                    <div className="mt-2 space-y-2 text-sm text-slate-600">
                      {(selectedProject.checklist || []).map(item => <label key={item.id} className="flex items-start gap-2"><input type="checkbox" checked={formData.completedActivities.some(activity => activity.id === item.id)} onChange={() => setFormData(current => ({ ...current, completedActivities: toggleReportActivity(current.completedActivities, item) }))} /><span>{formData.completedActivities.find(activity => activity.id === item.id)?.text ?? item.text}</span></label>)}
                      {formData.completedActivities.filter(activity => !(selectedProject.checklist || []).some(item => item.id === activity.id)).map(activity => <label key={activity.id} className="flex items-start gap-2"><input type="checkbox" checked onChange={() => setFormData(current => ({ ...current, completedActivities: current.completedActivities.filter(item => item.id !== activity.id) }))} /><span>{activity.text}</span></label>)}
                    </div>
                    <div className="mt-3 flex gap-2"><input className={inputClasses} value={customActivity} maxLength={500} placeholder={(customActivityLabels[lang] || customActivityLabels.en).placeholder} onChange={event => setCustomActivity(event.target.value)} />
                      <button type="button" className="rounded-lg bg-white px-3 py-2 text-sm font-bold text-blue-700 disabled:opacity-50" disabled={!customActivity.trim()} onClick={() => {
                        const text = customActivity.trim();
                        if (!text) return;
                        setFormData(current => ({ ...current, completedActivities: [...current.completedActivities, { id: crypto.randomUUID(), text }] }));
                        setCustomActivity('');
                      }}>{(customActivityLabels[lang] || customActivityLabels.en).add}</button></div>
                  </div>
                )}
                {user.role === 'admin' && (
                  <FullWidthField label={t('reports.worker')}><select required value={formData.userId} onChange={e => setFormData({ ...formData, completedQuantity: undefined, userId: e.target.value })} className={inputClasses}><option value="">{t('common.select')}</option>{personnel.map(u => <option key={u.id} value={u.id}>{u.name}</option>)}</select></FullWidthField>
                )}
                {formData.activityType !== 'work' && (
                  <FullWidthField label={t('reports.activityType')}><select value={formData.activityType} onChange={e => { const newType = e.target.value as any; setFormData({ ...formData, activityType: newType, manualTotalHours: 0, startTime: '', endTime: '', breakHours: 0 }); }} className={inputClasses}><option value="internal">{t('reports.activityInternal')}</option><option value="sickness">{t('reports.activitySickness')}</option><option value="holiday">{t('reports.activityHoliday')}</option></select></FullWidthField>
                )}
                <CompletedQuantityField className="md:col-span-2" project={selectedProject} workerId={formData.userId} value={formData.completedQuantity} onChange={completedQuantity => setFormData(f => ({ ...f, completedQuantity }))} />
                <FullWidthField label={t('reports.headerDate')}><input type="date" required value={formData.date} onChange={e => setFormData({ ...formData, date: e.target.value })} className={inputClasses} /></FullWidthField>
                <div className="md:col-span-2"><FullWidthField label={t('reports.description')}><textarea required rows={2} value={formData.description} onChange={e => setFormData({ ...formData, description: e.target.value })} className={inputClasses} /></FullWidthField></div>
                <div className="md:col-span-2"><FullWidthField label={t('reports.headerExtraNotes')}><textarea rows={2} value={formData.notes} onChange={e => setFormData({ ...formData, notes: e.target.value })} className={inputClasses} /></FullWidthField></div>
                {(formData.activityType === 'work' || formData.extraWork.length > 0) && <div className="md:col-span-2"><ExtraWorkEditor value={formData.extraWork} onChange={extraWork => setFormData(current => ({ ...current, extraWork }))} lang={lang} canPrice={canManageExtraPrices} disabled={isSupervisor && !!editingId} workers={(canManageExtraPrices || isSupervisor) ? allPersonnel.filter(person => !selectedProject?.assignedWorkerIds?.length || selectedProject.assignedWorkerIds.includes(person.id) || formData.extraWork.some(extra => extra.workers.some(worker => worker.workerId === person.id))).map(person => ({ id: person.id, name: person.name })) : [{ id: user.id, name: user.name }]} /></div>}
                {user.role === 'admin' && (
                  <div className="hidden">
                  </div>
                )}
                <div className="md:col-span-2 space-y-3 bg-slate-50 p-4 rounded-2xl border border-slate-100">
                  {!authService.isOperator(user) && (
                    <div className="flex justify-between items-center border-b border-slate-200 pb-3 mb-4">
                      <h3 className="text-sm font-bold text-slate-800 uppercase flex items-center gap-2"><Users size={16} className="text-blue-500" /> {t('reports.teamLabel')}</h3>
                      <button type="button" onClick={addWorker} className="text-xs font-bold text-blue-600 bg-white border border-blue-200 shadow-sm px-3 py-1.5 rounded-lg hover:bg-blue-50 transition-colors flex items-center gap-1"><Plus size={14} /> {t('reports.addWorker')}</button>
                    </div>
                  )}
                  <div className="hidden sm:grid grid-cols-12 gap-2 px-2 mb-1 pr-10 sm:pr-0">
                    <div className="col-span-2"></div>
                    <div className="col-span-2 px-1 text-[10px] font-extrabold text-slate-400 uppercase text-center">{t('reports.headerStart')}</div>
                    <div className="col-span-2 px-1 text-[10px] font-extrabold text-slate-400 uppercase text-center">{t('reports.headerEnd')}</div>
                    <div className="col-span-1 px-1 text-[10px] font-extrabold text-slate-400 uppercase text-center">{t('reports.headerBreak')}</div>
                    <div className="col-span-1 px-1 text-[10px] font-extrabold text-amber-500 uppercase text-center sm:border-l sm:border-transparent sm:pl-1">{t('reports.headerExtra')}</div>
                    <div className="col-span-1 px-1 text-[10px] font-extrabold text-red-500 uppercase text-center sm:border-l sm:border-transparent sm:pl-1">{t('reports.headerFestive')}</div>
                    <div className="col-span-1 px-1 text-[10px] font-extrabold text-indigo-500 uppercase text-center sm:border-l sm:border-transparent sm:pl-1">{t('reports.headerNight')}</div>
                    <div className="col-span-2 px-1 text-[10px] font-extrabold text-slate-400 uppercase text-center sm:border-l sm:border-transparent sm:pl-1 pr-8">{t('reports.headerTotal')}</div>
                  </div>
                  {user.role !== 'operator' && formData.additionalWorkers.map((aw, idx) => (
                    <div key={idx} className="bg-white p-2 rounded-xl border border-slate-200 grid grid-cols-12 gap-2 items-center shadow-sm relative pr-10 sm:pr-0">
                      <CompletedQuantityField className="col-span-12" project={selectedProject} workerId={aw.userId} value={aw.completedQuantity} onChange={completedQuantity => updateWorker(idx, { completedQuantity })} />
                      <div className="col-span-12 sm:col-span-2"><select required value={aw.userId} onChange={e => updateWorker(idx, { userId: e.target.value, completedQuantity: undefined })} className={inputClasses + " w-full"}><option value="">{t('reports.worker')}...</option>{availablePersonnel.filter(u => u.id !== formData.userId).map(u => <option key={u.id} value={u.id}>{u.name}</option>)}</select></div>
                      <div className="col-span-6 sm:col-span-2 flex flex-col gap-0.5"><label className="text-[9px] font-extrabold text-slate-400 uppercase ml-1 tracking-tight sm:hidden">{t('reports.headerStart')}</label><input type="time" value={aw.startTime} onChange={e => updateWorker(idx, { startTime: e.target.value })} className={`${inputClasses} w-full text-center px-1 text-[11px] sm:text-sm`} /></div>
                      <div className="col-span-6 sm:col-span-2 flex flex-col gap-0.5"><label className="text-[9px] font-extrabold text-slate-400 uppercase ml-1 tracking-tight sm:hidden">{t('reports.headerEnd')}</label><input type="time" value={aw.endTime} onChange={e => updateWorker(idx, { endTime: e.target.value })} className={`${inputClasses} w-full text-center px-1 text-[11px] sm:text-sm`} /></div>
                      <div className="col-span-3 sm:col-span-1 flex flex-col gap-0.5"><label className="text-[9px] font-extrabold text-slate-400 uppercase ml-1 tracking-tight sm:hidden">{t('reports.headerBreak')}</label><AmountInput min="0" step="0.25" value={aw.breakHours ?? 0} onValueChange={v => updateWorker(idx, { breakHours: v ?? 0 })} className={`${inputClasses} w-full text-center px-0.5 text-[11px] sm:text-sm`} /></div>
                      <div className="col-span-3 sm:col-span-1 flex flex-col gap-0.5 sm:border-l sm:border-slate-200 sm:pl-1"><label className="text-[9px] font-extrabold text-amber-500 uppercase ml-1 tracking-tight sm:hidden">{t('reports.headerExtra')}</label><AmountInput min="0" step="0.25" value={aw.overtimeHours ?? 0} onValueChange={v => updateWorker(idx, { overtimeHours: v ?? 0 })} placeholder="0" className={`${inputClasses} w-full text-center text-amber-600 font-bold bg-amber-50 border-amber-200 px-0 text-[11px] sm:text-sm`} /></div>
                      <div className="col-span-3 sm:col-span-1 flex flex-col gap-0.5 sm:border-l sm:border-slate-200 sm:pl-1"><label className="text-[9px] font-extrabold text-red-500 uppercase ml-1 tracking-tight sm:hidden">{t('reports.headerFestive')}</label><AmountInput min="0" step="0.25" value={aw.festiveHours ?? 0} onValueChange={v => updateWorker(idx, { festiveHours: v ?? 0 })} placeholder="0" className={`${inputClasses} w-full text-center text-red-600 font-bold bg-red-50 border-red-200 px-0 text-[11px] sm:text-sm`} /></div>
                      <div className="col-span-3 sm:col-span-1 flex flex-col gap-0.5 sm:border-l sm:border-slate-200 sm:pl-1"><label className="text-[9px] font-extrabold text-indigo-500 uppercase ml-1 tracking-tight sm:hidden">{t('reports.headerNight')}</label><AmountInput min="0" step="0.25" value={aw.nightHours ?? 0} onValueChange={v => updateWorker(idx, { nightHours: v ?? 0 })} placeholder="0" className={`${inputClasses} w-full text-center text-indigo-600 font-bold bg-indigo-50 border-indigo-200 px-0 text-[11px] sm:text-sm`} /></div>
                      <div className="col-span-12 sm:col-span-2 flex flex-col gap-0.5 sm:border-l sm:border-slate-200 sm:pl-1"><label className="text-[9px] font-extrabold text-slate-400 uppercase ml-1 tracking-tight sm:hidden">{t('reports.headerTotal')}</label><TotalHoursInput calculatedHours={db.calculateTotalHours(aw.startTime, aw.endTime, aw.breakHours)} manualHours={aw.manualTotalHours} onManualChange={v => updateWorker(idx, { manualTotalHours: v })} label={t('reports.totalHoursLabel')} manualLabel={t('reports.manualHours')} resetLabel={t('reports.resetManualTotal')} resetText={t('reports.resetManualTotalShort')} /></div>
                      <button type="button" onClick={() => removeWorker(idx)} className="absolute right-2 top-2 sm:top-1/2 sm:-translate-y-1/2 p-2 text-red-500 hover:bg-red-50 rounded-lg transition-colors"><Trash2 size={16} /></button>
                    </div>
                  ))}
                  <div className="bg-white p-2 rounded-xl border border-blue-200 grid grid-cols-12 gap-2 items-center shadow-sm relative pr-10 sm:pr-0">
                    <div className="col-span-12 sm:col-span-2"><div className="px-2 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-sm font-semibold text-slate-700 truncate">{personnel.find(u => u.id === formData.userId)?.name || t('reports.mainWorker')}</div></div>
                    <div className="col-span-6 sm:col-span-2 flex flex-col gap-0.5"><label className="text-[9px] font-extrabold text-slate-400 uppercase ml-1 tracking-tight sm:hidden">{t('reports.headerStart')}</label><input type="time" value={formData.startTime} onChange={e => setFormData({ ...formData, startTime: e.target.value })} className={`${inputClasses} w-full text-center px-1 text-[11px] sm:text-sm`} /></div>
                    <div className="col-span-6 sm:col-span-2 flex flex-col gap-0.5"><label className="text-[9px] font-extrabold text-slate-400 uppercase ml-1 tracking-tight sm:hidden">{t('reports.headerEnd')}</label><input type="time" value={formData.endTime} onChange={e => setFormData({ ...formData, endTime: e.target.value })} className={`${inputClasses} w-full text-center px-1 text-[11px] sm:text-sm`} /></div>
                    <div className="col-span-3 sm:col-span-1 flex flex-col gap-0.5"><label className="text-[9px] font-extrabold text-slate-400 uppercase ml-1 tracking-tight sm:hidden">{t('reports.headerBreak')}</label><AmountInput min="0" step="0.25" value={formData.breakHours ?? 0} onValueChange={v => setFormData(prev => ({ ...prev, breakHours: v ?? 0 }))} className={`${inputClasses} w-full text-center px-0.5 text-[11px] sm:text-sm`} /></div>
                    <div className="col-span-3 sm:col-span-1 flex flex-col gap-0.5 sm:border-l sm:border-slate-200 sm:pl-1"><label className="text-[9px] font-extrabold text-amber-500 uppercase ml-1 tracking-tight sm:hidden">{t('reports.headerExtra')}</label><AmountInput min="0" step="0.25" value={formData.overtimeHours ?? 0} onValueChange={v => setFormData(prev => ({ ...prev, overtimeHours: v ?? 0 }))} placeholder="0" className={`${inputClasses} w-full text-center text-amber-600 font-bold bg-amber-50 border-amber-200 px-0 text-[11px] sm:text-sm`} /></div>
                    <div className="col-span-3 sm:col-span-1 flex flex-col gap-0.5 sm:border-l sm:border-slate-200 sm:pl-1"><label className="text-[9px] font-extrabold text-red-500 uppercase ml-1 tracking-tight sm:hidden">{t('reports.headerFestive')}</label><AmountInput min="0" step="0.25" value={formData.festiveHours ?? 0} onValueChange={v => setFormData(prev => ({ ...prev, festiveHours: v ?? 0 }))} placeholder="0" className={`${inputClasses} w-full text-center text-red-600 font-bold bg-red-50 border-red-200 px-0 text-[11px] sm:text-sm`} /></div>
                    <div className="col-span-3 sm:col-span-1 flex flex-col gap-0.5 sm:border-l sm:border-slate-200 sm:pl-1"><label className="text-[9px] font-extrabold text-indigo-500 uppercase ml-1 tracking-tight sm:hidden">{t('reports.headerNight')}</label><AmountInput min="0" step="0.25" value={formData.nightHours ?? 0} onValueChange={v => setFormData(prev => ({ ...prev, nightHours: v ?? 0 }))} placeholder="0" className={`${inputClasses} w-full text-center text-indigo-600 font-bold bg-indigo-50 border-indigo-200 px-0 text-[11px] sm:text-sm`} /></div>
                    <div className="col-span-12 sm:col-span-2 flex flex-col gap-0.5 sm:border-l sm:border-slate-200 sm:pl-1"><label className="text-[9px] font-extrabold text-slate-400 uppercase ml-1 tracking-tight sm:hidden">{t('reports.headerTotal')}</label><TotalHoursInput calculatedHours={db.calculateTotalHours(formData.startTime, formData.endTime, formData.breakHours)} manualHours={formData.manualTotalHours} onManualChange={v => setFormData(prev => ({ ...prev, manualTotalHours: v }))} label={t('reports.totalHoursLabel')} manualLabel={t('reports.manualHours')} resetLabel={t('reports.resetManualTotal')} resetText={t('reports.resetManualTotalShort')} /></div>
                  </div>
                </div>
                <div className="md:col-span-2 bg-slate-100 border border-slate-200 text-slate-700 p-4 rounded-2xl flex justify-between items-center shadow-sm">
                  <div className="flex items-center gap-3"><div className="bg-white p-2 rounded-xl shadow-sm"><Clock className="w-5 h-5 text-blue-600" /></div><div><p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">{t('reports.teamTotalLabel')}</p><p className="text-xs text-slate-500">{t('reports.teamTotalSubLabel')}</p></div></div>
                  <div className="text-right"><span className="text-3xl font-black text-slate-800">{globalTotalHours.toFixed(2)}</span><span className="text-lg font-bold text-slate-800 ml-1">h</span></div>
                </div>
                <fieldset disabled={isSupervisor && !!editingId} className="md:col-span-2 space-y-3 bg-amber-50 p-4 rounded-2xl border border-amber-100">
                  <div className="flex justify-between items-center border-b border-amber-200 pb-3 mb-4">
                    <h3 className="text-sm font-bold text-amber-800 uppercase flex items-center gap-2"><FileText size={16} className="text-amber-500" /> {t('reports.extraExpensesLabel')}</h3>
                    <div className="flex items-center gap-3">{formData.expenses.length > 0 && <span className="text-sm font-black text-amber-700">{t('common.totalShort')} {formData.expenses.reduce((sum, e) => sum + (Number(e.amount) || 0), 0).toLocaleString(localeMap[lang], { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>}<button type="button" onClick={() => setFormData({ ...formData, expenses: [...formData.expenses, { type: 'CANTIERE', amount: 0, description: '', notes: '', km: '' } as any] })} className="text-xs font-bold text-amber-700 bg-white border border-amber-200 shadow-sm px-3 py-1.5 rounded-lg hover:bg-amber-50 transition-colors flex items-center gap-1"><Plus size={14} /> {t('reports.addExpense')}</button></div>
                  </div>
                  {formData.expenses.length === 0 && <p className="text-xs text-amber-600 text-center py-2 opacity-60">{t('common.noData')}</p>}
                  {formData.expenses.map((exp: any, idx: number) => (
                    <div key={idx} className="bg-white p-3 rounded-xl border border-amber-200 flex flex-col gap-3 shadow-sm relative pr-10">
                      <div className="grid grid-cols-12 gap-2">
                        <div className="col-span-12 sm:col-span-3 flex flex-col gap-0.5"><label className="text-[9px] font-extrabold text-amber-500 uppercase ml-1 tracking-tight sm:hidden">{t('reports.placeholderExpenseType')}</label><select value={exp.type || 'CANTIERE'} onChange={e => { const updated = [...formData.expenses] as any[]; updated[idx] = { ...updated[idx], type: e.target.value }; setFormData({ ...formData, expenses: updated }); }} className={`${inputClasses} w-full`}><option value="CANTIERE">{t('reports.expenseCantiere')}</option><option value="RIMBORSO">{t('reports.expenseRimborso')}</option><option value="KM">{t('reports.expenseKm')}</option></select></div>
                        {exp.type === 'KM' && <div className="col-span-6 sm:col-span-2 flex flex-col gap-0.5"><label className="text-[9px] font-extrabold text-amber-500 uppercase ml-1 tracking-tight sm:hidden">{t('reports.kmDistance')}</label><input type="number" step="1" min="1" placeholder={t('reports.kmDistance')} value={exp.km || ''} onChange={e => { const updated = [...formData.expenses] as any[]; updated[idx] = { ...updated[idx], km: e.target.value }; setFormData({ ...formData, expenses: updated }); }} className={`${inputClasses} w-full text-right`} /></div>}
                        <div className={`col-span-6 ${exp.type === 'KM' ? 'sm:col-span-2' : 'sm:col-span-3'} flex flex-col gap-0.5`}><label className="text-[9px] font-extrabold text-amber-500 uppercase ml-1 tracking-tight sm:hidden">{t('reports.amount')}</label><AmountInput step="0.01" min="0" placeholder="0.00" value={exp.amount || undefined} onValueChange={v => { const updated = [...formData.expenses] as any[]; updated[idx] = { ...updated[idx], amount: v ?? 0 }; setFormData({ ...formData, expenses: updated }); }} className={`${inputClasses} w-full text-right`} /></div>
                        <div className={`col-span-12 ${exp.type === 'KM' ? 'sm:col-span-5' : 'sm:col-span-6'} flex flex-col gap-0.5`}><label className="text-[9px] font-extrabold text-amber-500 uppercase ml-1 tracking-tight sm:hidden">{t('reports.placeholderExpenseNotes')}</label><input type="text" placeholder={t('reports.placeholderExpenseNotes')} value={exp.description || exp.notes || ''} onChange={e => { const updated = [...formData.expenses] as any[]; updated[idx] = { ...updated[idx], description: e.target.value, notes: e.target.value }; setFormData({ ...formData, expenses: updated }); }} className={`${inputClasses} w-full`} /></div>
                      </div>

                      <button type="button" onClick={() => { const updated = [...formData.expenses]; updated.splice(idx, 1); setFormData({ ...formData, expenses: updated }); }} className="absolute right-2 top-2 p-2 text-red-500 hover:bg-red-50 rounded-lg transition-colors"><Trash2 size={16} /></button>
                    </div>
                  ))}
                </fieldset>
              </div>
              <div className="flex justify-between items-center pt-6 border-t mt-8">
                <div>{editingId && authService.can(user, 'delete', 'reports') && <button type="button" onClick={() => handleDelete(editingId)} className="px-6 py-2.5 font-bold text-red-500 hover:text-red-700 bg-red-50 hover:bg-red-100 rounded-xl transition-colors flex items-center gap-2"><Trash2 size={16} /> {t('common.delete')}</button>}</div>
                <div className="flex gap-3"><button type="button" onClick={() => setIsModalOpen(false)} className="px-6 py-2.5 font-bold text-slate-500 hover:text-slate-700 transition-colors">{t('common.cancel')}</button><button type="submit" className="px-10 py-2.5 bg-blue-600 text-white rounded-xl font-bold shadow-lg shadow-blue-200 hover:bg-blue-700 transition-all">{editingId ? t('common.update') : t('common.save')}</button></div>
              </div>
              </fieldset>
            </form>
          </div>
        </div>
      )}
      {isUpgradeModalOpen && <UpgradeModal feature={upgradeFeature} onClose={() => { setIsUpgradeModalOpen(false); setUpgradeFeature('generic'); }} />}
      {complianceReportToSign && <ComplianceReportModal report={complianceReportToSign} onClose={closeComplianceReport} onGenerate={handleGenerateCompliance} />}
      {isInterventionModalOpen && (
        <InterventionReportModal
          selectedReports={selectedReports}
          project={activeInterventionProject}
          client={activeInterventionClient}
          personnel={personnel}
          onClose={() => setIsInterventionModalOpen(false)}
          onGenerate={async (modalData) => {
            const companyDetails = await db.getCompanyDetails(user.companyId || '');
            await generateInterventionPDF(
              selectedReports,
              activeInterventionProject,
              activeInterventionClient,
              companyDetails,
              personnel,
              { ...modalData, technicianName: user.name },
              lang
            );
          }}
        />
      )}
      {isSamplesModalOpen && <React.Suspense fallback={null}><OutputSamplesModal isOpen={isSamplesModalOpen} onClose={() => setIsSamplesModalOpen(false)} /></React.Suspense>}
    </div>
  );
};

export default ReportsView;

