export type Role = 'admin' | 'operator' | 'supervisor' | 'superadmin';
export type UserStatus = 'active' | 'inactive';

export interface Subscription {
  planCode: string;
  status: string;
  currentPeriodEnd?: string;
}

export interface Company {
  id: string;
  name: string;
  status: 'active' | 'inactive';
  vatNumber?: string;
  email?: string;
  phone?: string;
  address?: string;
  city?: string;
  country?: string;
  subscription?: Subscription;
  billingNumberPattern?: string;
  createdAt: number;
}

export interface Subcontractor {
  id: string;
  name: string;
  vatNumber: string;
  contactPerson: string;
  phone: string;
  email: string;
  address?: string;
  billingType?: 'hourly' | 'fixed';
  amount?: number;
  status?: 'active' | 'inactive';
  notes?: string;
  createdAt: number;
}

export interface User {
  accessDeleted?: boolean;
  id: string;
  authId?: string;
  name: string;
  username: string;
  password: string;
  email?: string;
  role: Role | 'superadmin';
  status: UserStatus;
  companyId?: string | null;
  companyName?: string;
  availableCompanies?: { id: string; name: string; role: Role }[];
  hourlyRate?: number;
  extraCost?: number;
  overtimeHourlyRate?: number;
  phone?: string;
  address?: string;
  notes?: string;
  subcontractorId?: string;
  createdAt: number;
}

export interface Client {
  id: string;
  name: string;
  vatNumber: string;
  billingAddress: string;
  mainContactName: string;
  mainContactPhone: string;
  email: string;
  status: 'active' | 'inactive';
  notes?: string;
  createdAt: number;
}

export type CompensationMethod = 'HOURLY' | 'PER_UNIT' | 'PER_VISIT' | 'FIXED_PROJECT';
export interface WorkerCompensation {
  method: CompensationMethod;
  hourlyRate?: number;
  unitRate?: number;
  unitName?: string;
  fixedAmount?: number;
}

export interface ProjectChecklistItem {
  id: string;
  text: string;
  done: boolean;
}

export interface ProjectContact {
  id: string;
  name: string;
  phone: string;
  email: string;
}

export interface Project {
  id: string;
  clientId: string;
  name: string;
  description: string;
  checklist?: ProjectChecklistItem[];
  additionalContacts?: ProjectContact[];
  address?: string;
  notes?: string;
  status: 'active' | 'closed';
  siteContactName?: string;
  siteContactPhone?: string;
  siteContactEmail?: string;
  siteContactRole?: string;
  financialAgreement?: 'hourly' | 'fixed';
  sellingPrice?: number;
  isInternal?: boolean;
  assignedWorkerIds?: string[];
  workerCompensations?: Record<string, WorkerCompensation>;
  createdAt: number;
}

export interface Expense {
  id: string;
  type: 'CANTIERE' | 'RIMBORSO' | 'KM' | string; // Lascio 'string' finché la UI non è strict
  amount: number;
  description: string;
  notes?: string; // Manteniamo provvisoriamente per retrocompatibilità UI
  km?: number | null;
  workerId?: string | null;
  createdBy?: string;
}

export interface AdditionalWorker {
  userId: string;
  startTime: string;
  endTime: string;
  breakHours: number;
  completedQuantity?: number;
  manualTotalHours?: number;
  totalHours: number;
  ordinaryHours?: number;
  // NUOVI CAMPI PER GESTIONE ECONOMICA
  hourlyRate?: number;
  totalCost?: number;
  personName?: string;
  personRole?: string;
  membershipType?: string;
  subcontractorId?: string;
  isManualOverride?: boolean;
  overtimeHours?: number;
  festiveHours?: number;
  nightHours?: number;
}

export interface WorkReport {
  id: string;
  operationalCanEdit?: boolean;
  userId: string;
  projectId: string;
  date: string;
  startTime: string;
  endTime: string;
  breakHours: number;
  completedQuantity?: number;
  manualTotalHours?: number;
  totalHours: number;
  ordinaryHours?: number;
  teamTotalHours?: number;
  description: string;
  notes: string;
  completedActivities?: { id: string; text: string }[];
  extraWork?: import('./services/extraWork').ExtraWork[];
  expenses: Expense[];
  additionalWorkers: AdditionalWorker[];
  activityType?: 'work' | 'sickness' | 'holiday' | 'internal';
  invoiceStatus?: string;
  exportStatus?: 'new' | 'exported';
  overtimeHours?: number;
  festiveHours?: number;
  nightHours?: number;
  createdAt: number;
}

export interface ReportSummary {
  isExtraWork?: boolean;
  extraWorkStatus?: 'PENDING' | 'APPROVED';
  extraCompensationUndecided?: boolean;
  compensationMethod?: CompensationMethod;
  completedQuantity?: number;
  unitRate?: number;
  unitName?: string;
  fixedAmount?: number;
  fixedCostRecognized?: boolean;
  id: string;
  reportId?: string;
  date: string;
  projectName: string;
  clientName: string;
  clientId: string;
  userName: string;
  userId: string;
  startTime?: string;
  endTime?: string;
  breakHours?: number;
  totalHours: number;
  totalExpenses: number;
  expenses?: Expense[];
  description: string;
  revenue: number;
  cost: number;
  overtimeHours: number;
  overtimeCost: number;
  hourlyCost?: number;
  projectId: string;
  activityType?: string;
  isInternal?: boolean;
  financialAgreement?: string;
  invoiceStatus?: string;
  subcontractorCost?: number;
  subcontractorId?: string | null;
  personnelCost?: number;
  festiveHours?: number;
  nightHours?: number;
  exportStatus?: string;
  notes?: string;
  createdAt: number;
  margin?: number;
}

export type CommStatus =
  'open' | 'acknowledged' | 'in_progress' |
  'closed' | 'archived' | 'deleted';

export type CommType = 'note' | 'issue' | 'confirmation';
export type MessageType = CommType;
export type CommTargetType = 'all' | 'user' | 'project';

export interface InternalCommunication {
  id: string;
  companyId: string;
  senderId: string;
  senderName: string;
  targetType: CommTargetType;
  targetId?: string;
  targetName?: string;
  projectId?: string;
  parentId?: string;
  parentForwardId?: string;
  metadata?: any;
  content: string;
  type: CommType;
  status: CommStatus;
  isAcknowledged: boolean;
  acknowledgedAt?: string;
  assignedTo?: string;
  assignedToName?: string;
  closedAt?: string;
  lastActivityAt: string;
  updatedAt: string;
  createdAt: number;
  isRead: boolean;
  needsAction?: boolean;
  readReceipts?: { userName: string; readAt: string }[];
  replies?: InternalCommunication[];
}

