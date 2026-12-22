import { 
  ReportDocument, 
  ReportBlockType, 
  TableBlock, 
  DashboardBlock, 
  ReportTableColumn,
  ReportSection
} from './types';
import { Language, resolveKey } from '../../i18n';
import { visitMethodLabel } from '../workerCompensation';
import { extraCostUndecidedLabel } from '../extraWork';

// Questi tipi simulano ciò che riceve dalla UI
export interface WorkSession {
  date: string | Date;
  projectId?: string;
  clientName: string;
  projectName: string;
  workerName: string;
  subcontractorName?: string;
  description: string;
  hours: number;
  isExtraWork?: boolean;
  extraWorkHours?: number;
  ordinaryHours?: number;
  extraHours?: number;
  nightHours?: number;
  holidayHours?: number;
  cost?: number;
  revenue?: number; // kept for backwards compatibility but we will compute teorico from projectsPricing
  expenses?: number;
  materialsCost?: number;
  subcontractorCost?: number;
  [key: string]: any;
}

export interface ReportProjectConfig {
  financialAgreement?: 'hourly' | 'fixed';
  sellingPrice?: number;
  isInternal?: boolean;
}

export interface ReportBuilderConfig {
  companyName: string;
  companyDetails?: { address?: string; city?: string; country?: string; phone?: string; email?: string; vatNumber?: string; logoData?: string };
  clientName?: string;
  projectName?: string;
  generatedBy: string;
  filtersApplied: Record<string, string>;
  includeEconomicData: boolean;
  groupBy?: 'none' | 'project' | 'worker'; // Supported aggregations
  projectsPricing?: Record<string, ReportProjectConfig>;
  lang?: Language;
}

export class WorkSummaryReportBuilder {
  constructor(
    private rawData: WorkSession[],
    private config: ReportBuilderConfig
  ) {}

  private t(key: string): string {
    return resolveKey(this.config.lang || 'it', key);
  }

  private extraWorkLabel(): string {
    const labels: Record<string, string> = { it: 'Lavori extra', en: 'Extra work', es: 'Trabajos adicionales', da: 'Ekstra arbejde', pl: 'Prace dodatkowe', tr: 'Ek işler' };
    return labels[this.config.lang || 'it'] || labels.en;
  }

  build(): ReportDocument {
    const document: ReportDocument = {
      metadata: {
        companyName: this.config.companyName,
        companyDetails: this.config.companyDetails,
        clientName: this.config.clientName,
        projectName: this.config.projectName,
        reportContext: this.t('reports.workSummary'),
        generatedBy: this.config.generatedBy,
        generatedAt: new Date(),
        filtersApplied: this.config.filtersApplied,
        language: this.config.lang || 'it'
      },
      sections: []
    };

    // 1. Riepilogo Testuale (SUMMARY)
    document.sections.push(this.buildSummarySection());

    if (this.config.includeEconomicData && this.rawData.some(row => row.extraCompensationUndecided)) {
      document.sections.push({ title: this.extraWorkLabel(), blocks: [{ type: ReportBlockType.TEXT, content: extraCostUndecidedLabel(this.config.lang) }] });
    }

    // 2. Sezione Dashboard (Totali)
    document.sections.push(this.buildDashboardSection());

    // 3. Sezione Dettaglio (o Aggregato)
    if (this.config.groupBy && this.config.groupBy !== 'none') {
      document.sections.push(this.buildAggregatedSection(this.config.groupBy));
    } else {
      document.sections.push(this.buildDetailsSection());
    }

    if (this.config.includeEconomicData && this.rawData.some(r => r.compensationMethod && r.compensationMethod !== 'HOURLY')) {
      document.sections.push({ title: this.t('reports.workerCompensation'), blocks: [{
        type: ReportBlockType.TABLE,
        columns: [
          { key: 'date', header: this.t('reports.headerDate'), type: 'date' },
          { key: 'projectName', header: this.t('common.projects'), type: 'text' },
          { key: 'workerName', header: this.t('common.personnel'), type: 'text' },
          { key: 'method', header: this.t('reports.compensationMethod'), type: 'text' },
          { key: 'quantity', header: this.t('reports.completedQuantity'), type: 'text' },
          { key: 'unitRate', header: this.t('reports.unitRate'), type: 'decimal' },
          { key: 'fixedAmount', header: this.t('reports.fixedAmount'), type: 'decimal' },
          { key: 'cost', header: this.t('reports.compensationCost'), type: 'decimal' }
        ],
        data: this.rawData.filter(r => !r.isExtraWork).map(r => ({ ...r,
          method: r.compensationMethod === 'PER_VISIT' ? visitMethodLabel(this.config.lang || 'it') : this.t(r.compensationMethod === 'PER_UNIT' ? 'reports.compensationPerUnit' : r.compensationMethod === 'FIXED_PROJECT' ? 'reports.compensationFixed' : 'reports.compensationHourly'),
          quantity: r.compensationMethod === 'PER_UNIT' ? `${r.completedQuantity || 0} ${r.unitName || ''}` : '—'
        }))
      }] });
    }
    return document;
  }

  private buildSummarySection(): ReportSection {
    let totalOrd = 0, totalExt = 0, totalNight = 0, totalHol = 0, totalHours = 0, totalExtraWork = 0;
    let totalCost = 0, totalMat = 0, totalSub = 0, totalExp = 0;
    const workers = new Set<string>();
    
    // Per il valore teorico
    let theoreticalValue = 0;
    const processedFixedProjects = new Set<string>();
    let hasPricedProjects = false;

    this.rawData.forEach(r => {
      totalOrd += r.ordinaryHours || 0;
      totalExt += r.extraHours || 0;
      totalNight += r.nightHours || 0;
      totalHol += r.holidayHours || 0;
      totalHours += r.hours || 0;
      totalExtraWork += r.extraWorkHours || 0;
      
      totalCost += r.cost || 0;
      totalMat += r.materialsCost || 0;
      totalSub += r.subcontractorCost || 0;
      totalExp += r.expenses || 0;
      if (r.workerName) workers.add(r.workerName);

      if (r.isExtraWork) {
        theoreticalValue += r.revenue || 0;
        if (r.revenue && r.revenue > 0) hasPricedProjects = true;
      } else if (this.config.projectsPricing && r.projectId) {
        const pConfig = this.config.projectsPricing[r.projectId];
        if (pConfig && !pConfig.isInternal && pConfig.sellingPrice != null && pConfig.sellingPrice > 0) {
          hasPricedProjects = true;
          if (pConfig.financialAgreement === 'fixed') {
            if (!processedFixedProjects.has(r.projectId)) {
              theoreticalValue += pConfig.sellingPrice;
              processedFixedProjects.add(r.projectId);
            }
          } else {
             // hourly
             theoreticalValue += (r.hours || 0) * pConfig.sellingPrice;
          }
        }
      } else if (!this.config.projectsPricing) {
        // Fallback al revenue se projectsPricing non è fornito
        theoreticalValue += r.revenue || 0;
        if (r.revenue && r.revenue > 0) hasPricedProjects = true;
      }
    });

    const groups: any[] = [];
    
    // Gruppo generale
    groups.push({
      items: [
        { label: this.t('common.personnel'), value: workers.size, type: 'number' },
        { label: this.t('common.reports'), value: new Set(this.rawData.map((r, i) => r.reportId || `row-${i}`)).size, type: 'number' }
      ]
    });

    // Gruppo Ore
    groups.push({
      title: this.t('common.hours'),
      items: [
        { label: this.t('reports.ordinaryHours'), value: totalOrd, type: 'hours' },
        { label: this.t('reports.extraHours'), value: totalExt, type: 'hours' },
        { label: this.extraWorkLabel(), value: totalExtraWork, type: 'hours' },
        { label: this.t('reports.nightHours'), value: totalNight, type: 'hours' },
        { label: this.t('reports.holidayHours'), value: totalHol, type: 'hours' },
        { label: this.t('reports.totalHours'), value: totalHours, type: 'hours' }
      ]
    });

    // Gruppo Costi
    if (this.config.includeEconomicData) {
      const totalOperativeCosts = totalCost + totalMat + totalSub + totalExp;
      groups.push({
        title: this.t('reports.operativeCosts'),
        items: [
          { label: this.t('reports.personnel'), value: totalCost, type: 'decimal' },
          { label: this.t('reports.materials'), value: totalMat, type: 'decimal' },
          { label: this.t('reports.subcontracting'), value: totalSub, type: 'decimal' },
          { label: this.t('reports.otherExpenses'), value: totalExp, type: 'decimal' },
          { label: this.t('reports.totalExpenses').toUpperCase(), value: totalOperativeCosts, type: 'decimal' }
        ]
      });

      if (hasPricedProjects || theoreticalValue > 0) {
        groups.push({
          title: 'Analisi Finanziaria',
          items: [
            { label: this.t('reports.workValue'), value: theoreticalValue, type: 'decimal' },
            { label: this.t('reports.valueCostDiff'), value: theoreticalValue - totalOperativeCosts, type: 'decimal' }
          ]
        });
      }
    }

    return {
      title: 'Riepilogo Documento',
      blocks: [
        {
          type: ReportBlockType.SUMMARY,
          groups
        }
      ]
    };
  }

  private buildDashboardSection(): ReportSection {
    let totalHours = 0;
    let totalCost = 0;
    let totalExp = 0;
    let theoreticalValue = 0;
    const workers = new Set<string>();
    const processedFixedProjects = new Set<string>();
    let hasPricedProjects = false;

    this.rawData.forEach(r => {
      totalHours += r.hours || 0;
      totalCost += r.cost || 0;
      totalExp += r.expenses || 0;
      
      if (r.workerName) workers.add(r.workerName);

      if (r.isExtraWork) {
        theoreticalValue += r.revenue || 0;
        if (r.revenue && r.revenue > 0) hasPricedProjects = true;
      } else if (this.config.projectsPricing && r.projectId) {
        const pConfig = this.config.projectsPricing[r.projectId];
        if (pConfig && !pConfig.isInternal && pConfig.sellingPrice != null && pConfig.sellingPrice > 0) {
          hasPricedProjects = true;
          if (pConfig.financialAgreement === 'fixed') {
            if (!processedFixedProjects.has(r.projectId)) {
              theoreticalValue += pConfig.sellingPrice;
              processedFixedProjects.add(r.projectId);
            }
          } else {
             theoreticalValue += (r.hours || 0) * pConfig.sellingPrice;
          }
        }
      } else if (!this.config.projectsPricing) {
        theoreticalValue += r.revenue || 0;
        if (r.revenue && r.revenue > 0) hasPricedProjects = true;
      }
    });

    const kpis: DashboardBlock['kpis'] = [
      { label: this.t('common.personnel'), value: workers.size, type: 'number' },
      { label: this.t('reports.summaryHoursWorked'), value: totalHours, type: 'hours' }
    ];

    if (this.config.includeEconomicData) {
      const totalOperativeCosts = totalCost + totalExp; // simplified for dashboard
      
      if (hasPricedProjects || theoreticalValue > 0) {
         kpis.push({ label: this.t('reports.workValue'), value: theoreticalValue, type: 'decimal' });
         kpis.push({ label: this.t('reports.operativeCosts'), value: totalOperativeCosts, type: 'decimal' });
         kpis.push({ label: this.t('reports.valueCostDiff'), value: theoreticalValue - totalOperativeCosts, type: 'decimal' });
      } else {
         kpis.push({ label: this.t('reports.operativeCosts'), value: totalOperativeCosts, type: 'decimal' });
      }
    }

    const dashboardBlock: DashboardBlock = {
      type: ReportBlockType.DASHBOARD,
      kpis
    };

    return {
      title: this.t('common.dashboard'),
      blocks: [dashboardBlock]
    };
  }

  private buildDetailsSection(): ReportSection {
    const columns: ReportTableColumn[] = [
      { key: 'date', header: this.t('reports.date'), type: 'date' },
      { key: 'clientName', header: this.t('common.clients'), type: 'text' },
      { key: 'projectName', header: this.t('common.projects'), type: 'text' },
      { key: 'workerName', header: this.t('common.personnel'), type: 'text' },
      { key: 'description', header: this.t('reports.description'), type: 'text' },
      { key: 'ordinaryHours', header: this.t('reports.ordinaryHours'), type: 'hours' },
      { key: 'extraHours', header: this.t('reports.extraHours'), type: 'hours' },
      { key: 'extraWorkHours', header: this.extraWorkLabel(), type: 'hours' },
      { key: 'nightHours', header: this.t('reports.nightHours'), type: 'hours' },
      { key: 'holidayHours', header: this.t('reports.holidayHours'), type: 'hours' },
      { key: 'hours', header: this.t('reports.totalHoursLabel'), type: 'hours' }
    ];

    if (this.config.includeEconomicData) {
      columns.push({ key: 'expenses', header: this.t('reports.totalExpenses'), type: 'decimal' });
      columns.push({ key: 'cost', header: this.t('reports.operativeCosts'), type: 'decimal' });
      columns.push({ key: 'revenue', header: this.t('reports.workValue'), type: 'decimal' });
    }

    let totalHours = 0, totalOrd = 0, totalExt = 0, totalNight = 0, totalHol = 0, totalExtraWork = 0;
    let totalCost = 0;
    let totalRevenue = 0;
    let totalExpenses = 0;

    const data = this.rawData.map(r => {
      totalHours += r.hours || 0;
      totalOrd += r.ordinaryHours || 0;
      totalExt += r.extraHours || 0;
      totalExtraWork += r.extraWorkHours || 0;
      totalNight += r.nightHours || 0;
      totalHol += r.holidayHours || 0;
      totalCost += r.cost || 0;
      totalRevenue += r.revenue || 0;
      totalExpenses += r.expenses || 0;

      // Parsing data se arriva come stringa
      let parsedDate = r.date;
      if (typeof parsedDate === 'string') {
        const parts = parsedDate.split(/[-/]/);
        if (parts.length === 3) {
           if (parts[0].length === 4) {
             parsedDate = new Date(Number(parts[0]), Number(parts[1])-1, Number(parts[2]));
           } else {
             parsedDate = new Date(Number(parts[2]), Number(parts[1])-1, Number(parts[0]));
           }
        } else {
           parsedDate = new Date(parsedDate);
        }
      }

      const row: Record<string, any> = {
        date: parsedDate,
        clientName: r.clientName,
        projectName: r.projectName,
        workerName: r.workerName,
        description: r.description,
        ordinaryHours: r.ordinaryHours || 0,
        extraHours: r.extraHours || 0,
        extraWorkHours: r.extraWorkHours || 0,
        nightHours: r.nightHours || 0,
        holidayHours: r.holidayHours || 0,
        hours: r.hours
      };

      if (this.config.includeEconomicData) {
        row.expenses = r.expenses || 0;
        row.cost = r.cost || 0;
        
        let valLavoro = 0;
        if (r.isExtraWork) {
          valLavoro = r.revenue || 0;
        } else if (this.config.projectsPricing && r.projectId) {
          const pConfig = this.config.projectsPricing[r.projectId];
          if (pConfig && !pConfig.isInternal && pConfig.sellingPrice != null) {
            // Se a corpo, in tabella dettaglio stampiamo 0 per evitare duplicazioni o se si vuole stampare lo mostriamo solo nei totali. 
            // Mostriamo solo per ore
            if (pConfig.financialAgreement === 'hourly') {
              valLavoro = (r.hours || 0) * pConfig.sellingPrice;
            } else if (pConfig.financialAgreement === 'fixed') {
              // Nel dettaglio intervento di un progetto a corpo, il valore del singolo intervento non si quantifica (o è ND).
              // Lo lascio 0 e il totale verrà gestito dal summary.
              valLavoro = 0; 
            }
          }
        } else {
           valLavoro = r.revenue || 0;
        }
        row.revenue = valLavoro;
      }

      return row;
    });

    const totals: Record<string, number> = {
      ordinaryHours: totalOrd,
      extraHours: totalExt,
      extraWorkHours: totalExtraWork,
      nightHours: totalNight,
      holidayHours: totalHol,
      hours: totalHours
    };

    if (this.config.includeEconomicData) {
      totals.expenses = totalExpenses;
      totals.cost = totalCost;
      totals.revenue = totalRevenue;
    }

    const tableBlock: TableBlock = {
      type: ReportBlockType.TABLE,
      columns,
      data,
      totals
    };

    return {
      title: 'Dettaglio Interventi',
      blocks: [tableBlock]
    };
  }

  private buildAggregatedSection(groupBy: 'project' | 'worker'): ReportSection {
    const columns: ReportTableColumn[] = [
      { key: 'groupName', header: groupBy === 'project' ? this.t('common.projects') : this.t('common.personnel'), type: 'text' },
      { key: 'ordinaryHours', header: this.t('reports.ordinaryHours'), type: 'hours' },
      { key: 'extraHours', header: this.t('reports.extraHours'), type: 'hours' },
      { key: 'extraWorkHours', header: this.extraWorkLabel(), type: 'hours' },
      { key: 'hours', header: this.t('reports.totalHoursLabel'), type: 'hours' }
    ];

    if (this.config.includeEconomicData) {
      columns.push({ key: 'cost', header: this.t('reports.operativeCosts'), type: 'decimal' });
      columns.push({ key: 'revenue', header: this.t('reports.workValue'), type: 'decimal' });
    }

    const grouped = new Map<string, any>();
    let totalOrd = 0, totalExt = 0, totalExtraWork = 0, totalHours = 0, totalCost = 0, totalRevenue = 0;

    this.rawData.forEach(r => {
      const key = groupBy === 'project' ? (r.projectName || 'N/A') : (r.workerName || 'N/A');
      if (!grouped.has(key)) {
        grouped.set(key, {
          groupName: key,
          ordinaryHours: 0,
          extraHours: 0,
          extraWorkHours: 0,
          hours: 0,
          cost: 0,
          revenue: 0
        });
      }
      const group = grouped.get(key);
      group.ordinaryHours += r.ordinaryHours || 0;
      group.extraHours += r.extraHours || 0;
      group.extraWorkHours += r.extraWorkHours || 0;
      group.hours += r.hours || 0;
      group.cost += r.cost || 0;
      group.revenue += r.revenue || 0;

      totalOrd += r.ordinaryHours || 0;
      totalExt += r.extraHours || 0;
      totalExtraWork += r.extraWorkHours || 0;
      totalHours += r.hours || 0;
      totalCost += r.cost || 0;
      totalRevenue += r.revenue || 0;
    });

    const totals: Record<string, number> = {
      ordinaryHours: totalOrd,
      extraHours: totalExt,
      extraWorkHours: totalExtraWork,
      hours: totalHours
    };

    if (this.config.includeEconomicData) {
      totals.cost = totalCost;
      totals.revenue = totalRevenue;
    }

    const tableBlock: TableBlock = {
      type: ReportBlockType.TABLE,
      columns,
      data: Array.from(grouped.values()).sort((a, b) => a.groupName.localeCompare(b.groupName)),
      totals
    };

    return {
      title: `${this.t('reports.workSummary')} (${groupBy === 'project' ? this.t('common.projects') : this.t('common.personnel')})`,
      blocks: [tableBlock]
    };
  }
}

