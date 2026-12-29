import { Language } from '../i18n';
import { generateInterventionPDF, exportToPDF, exportToExcel } from './exportService';

// Synthetic, labeled photo fixture for demonstration only.
const SAMPLE_PHOTO_BASE64 = 'data:image/png;base64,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';

// Labeled synthetic signature fixture, not an actual signature.
const SAMPLE_SIGNATURE_BASE64 = 'data:image/png;base64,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';

export interface SampleDataPackage {
  project: {
    id: string;
    name: string;
    clientId: string;
    description: string;
  };
  client: {
    id: string;
    name: string;
    email: string;
    phone: string;
  };
  companyDetails: {
    name: string;
    address: string;
    taxId: string;
    phone: string;
    email: string;
    logoUrl: string;
    standardNotes: string;
  };
  personnel: Array<{
    id: string;
    name: string;
    role: string;
  }>;
  reports: Array<any>;
  modalData: {
    description: string;
    notes: string;
    isCompleted: boolean;
    satisfaction: 'yes' | 'no';
    photos: string[];
    signature: string;
  };
}

export const getSampleDataPackage = (): SampleDataPackage => {
  const project = {
    id: 'sample-proj-01',
    name: 'Cantiere Centro - Impianti Elettrici (ESEMPIO)',
    clientId: 'sample-client-01',
    description: 'Posa condutture, cablaggio quadri elettrici e collaudo finale di cantiere.'
  };

  const client = {
    id: 'sample-client-01',
    name: 'Azienda Cliente SpA (Esempio)',
    email: 'amministrazione@azienda-cliente-esempio.it',
    phone: '+39 02 1234567'
  };

  const companyDetails = {
    name: 'Impresa Esecutrice SRL (Esempio)',
    address: 'Via dell\'Industria 15, Milano (MI)',
    taxId: 'IT01234567890',
    phone: '+39 02 9876543',
    email: 'info@impresa-esecutrice-esempio.it',
    logoUrl: '',
    standardNotes: 'Lavori eseguiti a regola d\'arte secondo le normative di sicurezza vigenti.'
  };

  const personnel = [
    { id: 'sample-user-01', name: 'Marco Rossi', role: 'Capocantiere' },
    { id: 'sample-user-02', name: 'Luca Bianchi', role: 'Tecnico Specializzato' }
  ];

  const reports = [
    {
      id: 'sample-report-01',
      projectId: project.id,
      userId: personnel[0].id,
      date: '2026-08-05',
      startTime: '08:00',
      endTime: '17:00',
      breakHours: 1,
      totalHours: 8,
      overtimeHours: 2,
      festiveHours: 0,
      nightHours: 0,
      description: 'Posa condutture e installazione primi quadri di piano.',
      notes: 'Spesa per materiale minuto di montaggio',
      expenses: [{ id: 'exp-1', description: 'Minuterie elettriche di montaggio', amount: 0 }],
      additionalWorkers: [
        {
          userId: personnel[1].id,
          personName: personnel[1].name,
          personRole: personnel[1].role,
          startTime: '08:00',
          endTime: '17:00',
          breakHours: 1,
          totalHours: 8,
          overtimeHours: 1,
          festiveHours: 0,
          nightHours: 0
        }
      ]
    },
    {
      id: 'sample-report-02',
      projectId: project.id,
      userId: personnel[0].id,
      date: '2026-08-06',
      startTime: '08:00',
      endTime: '17:00',
      breakHours: 1,
      totalHours: 8,
      overtimeHours: 1,
      festiveHours: 0,
      nightHours: 0,
      description: 'Cablaggio finale, verifiche di isolamento e pulizia cantiere.',
      notes: 'Spesa carburante per furgone operativo',
      expenses: [{ id: 'exp-2', description: 'Carburante furgone operativo', amount: 0 }],
      additionalWorkers: [
        {
          userId: personnel[1].id,
          personName: personnel[1].name,
          personRole: personnel[1].role,
          startTime: '08:00',
          endTime: '16:00',
          breakHours: 1,
          totalHours: 7,
          overtimeHours: 0,
          festiveHours: 0,
          nightHours: 0
        }
      ]
    }
  ];

  const modalData = {
    description: 'Intervento di posa condutture, cablaggio quadri ed isolamento impianti. Verifica di conformità e consegna finale.',
    notes: 'Lavoro completato regolarmente nei tempi stabiliti. Esito collaudo positivo.',
    isCompleted: true,
    satisfaction: 'yes' as 'yes' | 'no',
    photos: [SAMPLE_PHOTO_BASE64],
    signature: SAMPLE_SIGNATURE_BASE64, customerRepresentative: "Sample client representative", signedAt: "2026-08-05"
  };

  return {
    project,
    client,
    companyDetails,
    personnel,
    reports,
    modalData
  };
};

// Generate Sample Intervention PDF using real export engine
export const generateSampleInterventionPDF = async (lang: Language = 'it') => {
  const data = getSampleDataPackage();
  await generateInterventionPDF(
    data.reports,
    data.project,
    data.client,
    data.companyDetails,
    data.personnel,
    data.modalData,
    lang
  );
};

// Generate Sample Operational PDF Report using real export engine (zero costs/revenues)
export const generateSamplePDFReport = async (lang: Language = 'it') => {
  const data = getSampleDataPackage();
  const exportRows = [
    {
      date: '05/08/2026',
      clientName: data.client.name,
      projectName: data.project.name,
      workerName: 'Marco Rossi',
      description: 'Posa condutture e installazione quadri elettrici.',
      hours: 8,
      hourlyCost: 0, cost: 0, expenses: 0, hourlyRevenue: 0, revenue: 0, paid: 'Firmato'
    },
    {
      date: '05/08/2026',
      clientName: data.client.name,
      projectName: data.project.name,
      workerName: 'Luca Bianchi',
      description: 'Assistenza cablaggio e verifiche condutture.',
      hours: 8,
      hourlyCost: 0, cost: 0, expenses: 0, hourlyRevenue: 0, revenue: 0, paid: 'Firmato'
    },
    {
      date: '06/08/2026',
      clientName: data.client.name,
      projectName: data.project.name,
      workerName: 'Marco Rossi',
      description: 'Cablaggio finale e collaudo impianti.',
      hours: 8,
      hourlyCost: 0, cost: 0, expenses: 0, hourlyRevenue: 0, revenue: 0, paid: 'Firmato'
    }
  ];

  await exportToPDF(exportRows, lang, 'Dimostrativo Esempio', { hours: 24, cost: 0, revenue: 0, expenses: 0 });
};

// Generate Sample Operational Excel Report using real export engine (zero costs/revenues)
export const generateSampleExcelReport = async (lang: Language = 'it') => {
  const data = getSampleDataPackage();
  const exportRows = [
    {
      date: '05/08/2026',
      clientName: data.client.name,
      projectName: data.project.name,
      workerName: 'Marco Rossi',
      subcontractorName: 'Interno',
      description: 'Posa condutture e installazione quadri elettrici.',
      hours: 8,
      hourlyCost: 0, cost: 0, expenses: 0, hourlyRevenue: 0, revenue: 0, paid: 'Firmato'
    },
    {
      date: '05/08/2026',
      clientName: data.client.name,
      projectName: data.project.name,
      workerName: 'Luca Bianchi',
      subcontractorName: 'Interno',
      description: 'Assistenza cablaggio e verifiche condutture.',
      hours: 8,
      hourlyCost: 0, cost: 0, expenses: 0, hourlyRevenue: 0, revenue: 0, paid: 'Firmato'
    },
    {
      date: '06/08/2026',
      clientName: data.client.name,
      projectName: data.project.name,
      workerName: 'Marco Rossi',
      subcontractorName: 'Interno',
      description: 'Cablaggio finale e collaudo impianti.',
      hours: 8,
      hourlyCost: 0, cost: 0, expenses: 0, hourlyRevenue: 0, revenue: 0, paid: 'Firmato'
    }
  ];

  await exportToExcel(exportRows, lang);
};
