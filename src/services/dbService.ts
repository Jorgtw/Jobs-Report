import { calculateReportHours } from '../utils/reportHours';
import { getWorkerCompensation, fixedCostEntries, visitCostEntries, compensationSummary } from './workerCompensation';
import { allocateExtraWork, type ExtraWork } from './extraWork';
import { ReportSummary, WorkReport, User, Client, InternalCommunication, CommTargetType, CommType, CommStatus } from '../types';
import { supabase } from './supabase';
import { canPerformAction, CompanyAction } from '../utils/companyStatePolicy';
import { calculateFinancials } from './billingEngine';
import { getPlanConfig } from '../utils/pricingConfig';
import { pricingPolicy } from '../utils/pricingPolicy';

const getApiUrl = (url: string) => {
  if (typeof window !== 'undefined' && (window as any).Capacitor?.isNative) {
    return 'https://jobs-report.vercel.app' + url;
  }
  return url;
};

class DBService {
  private currentCompanyId: string | null = null;
  private currentUserId: string | null = null;
  private isSuperAdminRole: boolean = false;
  private setupLocks: Set<string> = new Set();

  constructor() { }

  private async getAuthToken(): Promise<string> {
    const { data: { session } } = await supabase.auth.getSession();
    return session?.access_token ?? '';
  }

  public setCompanyId(id: string | null) {
    this.currentCompanyId = id;
  }

  public setUserId(id: string | null) {
    this.currentUserId = id;
  }

  public getCompanyIdSafe(): string | null {
    return this.currentCompanyId;
  }

  public getUserIdSafe(): string | null {
    return this.currentUserId;
  }

  public setIsSuperAdmin(isSA: boolean) {
    this.isSuperAdminRole = isSA;
  }

  private async companyRole(): Promise<string> {
    if (this.isSuperAdminRole) return 'superadmin';
    const companyId = this.requireCompanyId();
    const { data: { session }, error: sessionError } = await supabase.auth.getSession();
    if (sessionError || !session) throw new Error('Authentication required');
    const { data, error } = await supabase.from('user_companies').select('role')
      .eq('company_id', companyId).eq('auth_id', session.user.id).maybeSingle();
    if (error) throw error;
    if (!data?.role) throw new Error('Company membership unavailable');
    return String(data.role).toLowerCase();
  }

  private async canReadFinance(): Promise<boolean> {
    return ['admin','superadmin'].includes(await this.companyRole());
  }

  private async readOperational(section:string, dateFrom?:string, dateTo?:string):Promise<any[]> {
    const {data,error}=await supabase.rpc('jr2_ops_read',{p_company_id:this.requireCompanyId(),p_section:section,p_date_from:dateFrom||null,p_date_to:dateTo||null});
    if(error) throw error;
    return Array.isArray(data)?data:[];
  }

  public requireCompanyId(): string {
    if (!this.currentCompanyId && !this.isSuperAdminRole) {
      const msg = "DBService: company_id requested but not set. Action blocked to prevent inconsistent empty states.";
      console.error(msg);
      throw new Error(msg);
    }
    return this.currentCompanyId || '';
  }

  private async checkAuthSession() {
    const { data: { session }, error: authError } = await supabase.auth.getSession();
    if (authError || !session) {
      console.warn('DBService: No active session found in client.');
      return;
    }

    try {
      // Light verification to ensure session is usable
      await supabase.rpc('verify_auth_context');
    } catch (err) {
      console.error('DBService: Auth context verification failed', err);
    }
  }

  private requireUserId(): string {
    if (!this.currentUserId) {
      throw new Error("user_id is required but not set in DBService.");
    }
    return this.currentUserId;
  }

  async uploadFile(bucket: string, path: string, file: Blob | File) {
    const { data, error } = await supabase.storage.from(bucket).upload(path, file, {
      cacheControl: '3600',
      upsert: true
    });
    if (error) throw error;
    return data;
  }

  async getSignedUrl(bucket: string, path: string, expiresInSeconds: number = 604800) {
    const { data, error } = await supabase.storage.from(bucket).createSignedUrl(path, expiresInSeconds);
    if (error) throw error;
    return data.signedUrl;
  }




  private formatForTimestamp(date: string, time: string | null | undefined): string | null {
    if (!time) return null;
    if (time.includes('T')) return time;
    const cleanTime = time.trim().substring(0, 5);
    return `${date}T${cleanTime}:00`;
  }

  private formatForTime(time: string | null | undefined): string | null {
    if (!time) return null;
    if (time.includes('T')) return time.split('T')[1].substring(0, 8);
    const cleanTime = time.trim();
    if (cleanTime.length === 5) return `${cleanTime}:00`;
    return cleanTime.substring(0, 8);
  }

  private extractTimeOnly(time: string | null | undefined): string {
    if (!time) return '';
    const t = time.trim();
    if (t.includes('T')) return t.split('T')[1].substring(0, 5);
    return t.substring(0, 5);
  }


  public calculateTotalHours(startTime: string, endTime: string, breakHours: number, manualTotal?: number): number {
    return calculateReportHours(startTime, endTime, breakHours, manualTotal);
  }

  private mapSupabaseSubcontractor(s: any): any {
    return {
      id: s.id,
      name: s.company_name,
      vatNumber: s.vatNumber || '',
      contactPerson: s.contact_person || '',
      phone: s.phone || '',
      email: s.email || '',
      billingType: s.economic_type || 'hourly',
      amount: Number(s.economic_type === 'fixed' ? s.total_amount : s.hourly_salary) || 0,
      notes: s.internal_note || '',
      status: s.status,
      address: s.address || '',
      createdAt: new Date(s.created_at).getTime()
    };
  }

  private mapAppSubcontractorToSupabase(s: any): any {
    return {
      company_name: s.name,
      vatNumber: s.vatNumber,
      contact_person: s.contactPerson,
      phone: s.phone,
      email: s.email,
      economic_type: s.billingType,
      hourly_salary: s.billingType === 'hourly' ? s.amount : 0,
      total_amount: s.billingType === 'fixed' ? s.amount : 0,
      internal_note: s.notes,
      status: s.status,
      address: s.address
    };
  }

  async getSubcontractors() {
    const isSA = this.isSuperAdminRole;
    const compId = this.currentCompanyId;

    if (compId && !(await this.canReadFinance())) return (await this.readOperational('subcontractors')).map(x=>this.mapSupabaseSubcontractor(x));
    let query = supabase.from('subcontractors').select('*');

    // SSOT: If a company is selected, filter by it.
    // If no company is selected and user is SuperAdmin, show all.
    if (compId) {
      query = query.eq('company_id', compId);
    } else if (!isSA) {
      console.warn('DBService: getSubcontractors called without companyId and user is not SuperAdmin');
      return [];
    }

    const { data, error } = await query;

    if (error) {
      console.error('Error fetching subcontractors:', error);
      throw error;
    }
    return data.map(s => this.mapSupabaseSubcontractor(s));
  }

  // getWorkerById removed - use getUserById instead

  async addUser(worker: any) {
    await this.enforceActionPolicy('write_domain_data');
    const compId = this.requireCompanyId();
    if(worker.subcontractorId && !['operator','worker'].includes(String(worker.role||'operator').toLowerCase())) throw new Error('ACCESS_EXTERNAL_ROLE_NOT_ALLOWED');

    // Offline personnel has no username. Never reuse an existing worker/account on a new save.
    const username=typeof worker.username==='string'?worker.username.trim().toLowerCase():'';
    if (username) {
      const {data:existingWorker,error:existingError}=await supabase.from('workers').select('id').eq('username',username).eq('company_id',compId).maybeSingle();
      if(existingError) throw existingError;
      if(existingWorker) throw new Error('ACCESS_USERNAME_EXISTS');
    }
    let workerId:string|undefined;
    let authId:string|undefined;

    {
      // 1b. Check user limit for this company
      const { data: viewData } = await supabase
        .from('vw_access_control')
        .select('plan_code')
        .eq('company_id', compId)
        .maybeSingle();

      const planCode = viewData?.plan_code || 'free';
      const planConfig = getPlanConfig(planCode);

      const { count, error: countErr } = await supabase
        .from('workers')
        .select('*', { count: 'exact', head: true })
        .eq('company_id', compId)
        .eq('status', 'active');

      if (!countErr && count !== null && count >= planConfig.maxUsers) {
        const check = pricingPolicy.checkUserLimit(planCode, count);
        throw new Error(check.message || `Limite massimo di ${planConfig.maxUsers} utenti raggiunto per il piano ${planConfig.name}.`);
      }

      // 2. Create new global profile if not exists
      const sbWorker = {
        ...this.mapAppWorkerToSupabase({...worker,username:username||null}),
        created_at: new Date().toISOString()
      };
      const { data, error: insErr } = await supabase.from('workers').insert([sbWorker]).select();
      if (insErr) throw insErr;
      workerId = data[0].id;
      authId = data[0].auth_id;
    }

    // 3. Create the association in user_companies (SSOT)
    // If the user already has an auth_id, we link them immediately.
    // If not (new user or legacy), the association will be completed during their first login/repair.
    if (authId) {
       const { error: assocErr } = await supabase.from('user_companies').upsert({
         auth_id: authId,
         company_id: compId,
         role: worker.role || 'operator'
       }, { onConflict: 'auth_id, company_id' });

       if (assocErr) throw assocErr;
    } else {
       // Legacy/Pending: We might need a way to link by email if auth_id is missing,
       // but for now the repair_user_companies RPC handles this on first login.
       console.log('Worker found/created but no auth_id yet. Association will trigger on first login.');
    }

    if (typeof worker.password === 'string' && worker.password.trim()) {
      await this.updateUser(workerId!, { password: worker.password });
    }
    return this.getUserById(workerId!);
  }

  async updateUser(id: string, updates: any) {
    await this.enforceActionPolicy('write_domain_data');
    if (!(await this.canReadFinance())) {
      if (Object.keys(updates).some(k=>!['name','email','phone','address'].includes(k))) throw new Error('Profile access denied');
      const {error}=await supabase.rpc('jr2_ops_update_self',{p_worker_id:id,p_name:updates.name||'',p_email:updates.email||'',p_phone:updates.phone||'',p_address:updates.address||''});
      if(error) throw error;
      return;
    }
    const mappedUpdates = this.mapAppWorkerToSupabase(updates);
    const worker = await this.getUserById(id);
    const effectiveSubcontractor=updates.subcontractorId!==undefined?updates.subcontractorId:worker?.subcontractorId;
    if(effectiveSubcontractor && !['operator','worker'].includes(String(updates.role||worker?.role||'operator').toLowerCase())) throw new Error('ACCESS_EXTERNAL_ROLE_NOT_ALLOWED');

    // Sync with Supabase Auth via Admin API for sensitive fields
    const hasPassword = typeof updates.password === 'string' && updates.password.trim() !== '';
    const hasEmail = typeof updates.email === 'string' && updates.email.trim() !== '';
    const isSensitiveUpdate = hasPassword || (!!updates.username && updates.username !== worker?.username);

    if (isSensitiveUpdate) {
      const token = await this.getAuthToken();
      const response = await fetch(getApiUrl('/api/admin-auth-update'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
           targetUserId: id,
           updates: {
             ...mappedUpdates,
             password: hasPassword ? updates.password : undefined,
             email: hasEmail ? updates.email : undefined
           }
        })
      });
      if (!response.ok) {
        let errorMessage = 'Failed to update user via admin API';
        try {
          const contentType = response.headers.get('content-type');
          if (contentType && contentType.includes('application/json')) {
            const data = await response.json();
            errorMessage = data.error || errorMessage;
          } else {
            const text = await response.text();
            console.error('API Error (Non-JSON):', text);
          }
        } catch (e) {
          console.error('Error parsing API error response:', e);
        }
        throw new Error(errorMessage);
      }
      return;
    }

    const { error } = await supabase.from('workers').update(mappedUpdates).eq('id', id);
    if (error) throw error;
    if (updates.role && worker?.authId) {
      const { error: membershipError } = await supabase.from('user_companies')
        .update({ role: updates.role }).eq('auth_id', worker.authId).eq('company_id', this.requireCompanyId());
      if (membershipError) throw membershipError;
    }
  }

  async addSubcontractor(sub: any) {
    await this.enforceActionPolicy('write_domain_data');
    const sbObj = {
      ...this.mapAppSubcontractorToSupabase(sub),
      company_id: this.requireCompanyId(),
      created_at: new Date().toISOString()
    };
    const { data, error } = await supabase.from('subcontractors').insert([sbObj]).select();
    if (error) throw error;
    return this.mapSupabaseSubcontractor(data[0]);
  }

  async updateSubcontractor(id: string, updates: any) {
    await this.enforceActionPolicy('write_domain_data');
    const compId = this.requireCompanyId();
    const sbObj = this.mapAppSubcontractorToSupabase(updates);
    const { error } = await supabase.from('subcontractors')
      .update(sbObj)
      .eq('id', id)
      .eq('company_id', compId);
    if (error) throw error;
  }

  async deleteSubcontractor(id: string) {
    await this.enforceActionPolicy('write_domain_data');
    const compId = this.requireCompanyId();
    await supabase.from('workers').update({ subcontractor_id: null }).eq('subcontractor_id', id).eq('company_id', compId);
    const { error } = await supabase.from('subcontractors').delete().eq('id', id).eq('company_id', compId);
    if (error) throw error;
  }

  async getUsers(): Promise<User[]> {
    const isSA = this.isSuperAdminRole;
    const compId = this.currentCompanyId;

    // Opzione A (Siloed): La tabella `workers` è la fonte di verità operativa.
    // Ogni record appartiene a una sola azienda via `company_id`.
    if (compId) {
      if (!(await this.canReadFinance())) return (await this.readOperational('directory')).map(worker=>this.mapSupabaseWorker(worker));
      const { data, error } = await supabase
        .from('workers')
        .select('*')
        .eq('company_id', compId);

      if (error) throw error;
      return data.map(w => this.mapSupabaseWorker(w));
    } else if (isSA) {
      // Global View for SuperAdmin: fetch all workers
      const { data, error } = await supabase.from('workers').select('*');
      if (error) throw error;
      return data.map(w => this.mapSupabaseWorker(w));
    } else {
      console.warn('DBService: getUsers called without companyId and user is not SuperAdmin');
      return [];
    }
  }

  async getUserById(id: string) {
    const { data, error } = await supabase.from('workers').select('*').eq('id', id).single();
    if (data) return this.mapSupabaseWorker(data);
    const own=await supabase.rpc('jr2_ops_self_profiles');
    const profile=Array.isArray(own.data)?own.data.find((x:any)=>x.id===id):null;
    if (error && error.code !== 'PGRST116') console.error('Error fetching user:', error);
    return profile?this.mapSupabaseWorker(profile):null;
  }

  async getUserByAuthId(authId: string) {
    // In Option A, we fetch the worker record that matches BOTH auth_id and the active company.
    // However, during initial login, we might not know the company yet, so we get the first one
    // and then resolve the context.
    const { data, error } = await supabase.rpc('jr2_ops_self_profiles');

    if (error) {
      console.error('Error fetching user by auth_id:', error);
      return null;
    }
    if (!data || data.length === 0) return null;

    // Default to the first profile found if we don't have a company context yet
    const initialWorker = data[0];

    // SSOT Context & Repair logic for hydration
    let { data: contexts, error: ctxErr } = await supabase.rpc('get_user_session_context', { target_auth_id: authId });

    // Fallback if parameter mismatch or first call failed
    if (ctxErr || !contexts || contexts.length === 0) {
      console.warn("[DBService] Primary context fetch failed/empty, trying fallback without parameters...", ctxErr);
      const fallback = await supabase.rpc('get_user_session_context');
      contexts = fallback.data;
    }

    if (!contexts || contexts.length === 0) {
      console.warn("[DBService] Context empty after fallback, attempting repair...");
      await supabase.rpc('repair_user_companies');
      const retry = await supabase.rpc('get_user_session_context');
      contexts = retry.data;
    }

    const availableCompanies = contexts?.map((c: any) => ({
      id: c.cid,
      name: c.cname,
      role: c.urole,
      planCode: c.plan_code,
      subscriptionStatus: c.subscription_status
    })) || [];

    // Sync main role and premium status with session context (SSOT)
    const saContext = availableCompanies.find((c: any) => c.role === 'superadmin');

    // Set active company and sync context role if not already superadmin
    const activeCompId = (availableCompanies.length > 0 ? availableCompanies[0].id : null) || initialWorker.company_id;

    // Now resolve the specific worker profile for this company (if multiple exist)
    const activeWorkerData = data.find((w: {company_id: string}) => w.company_id === activeCompId) || initialWorker;
    const user = this.mapSupabaseWorker(activeWorkerData);
    user.availableCompanies = availableCompanies;

    if (saContext) {
      user.role = 'superadmin';
    }

    if (activeCompId) {
      this.setCompanyId(activeCompId);
      user.companyId = activeCompId;

      const compContext = availableCompanies.find((c: any) => c.id === activeCompId);
      if (compContext && !saContext) {
        user.role = compContext.role;
        user.companyName = compContext.name;
      }

      // Pre-fetch detailed subscription status if possible
      try {
        const subStatus = await this.getSubscriptionStatus(activeCompId);
        if (subStatus) {
           user.subscription = {
             planCode: subStatus.plan_code,
             status: subStatus.status,
             currentPeriodEnd: subStatus.current_period_end
           };
        }
      } catch (e) {
        console.error('Error fetching initial subscription status:', e);
      }
    }

    return user;
  }

  async selfRegister(data: any) {
    const response = await fetch(getApiUrl('/api/self-register'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
    const apiData = await response.json();
    if (!response.ok) throw new Error(apiData.error || 'Errore durante la registrazione automatica');
    return apiData;
  }

  async registerCompany(data: {
    companyName: string;
    adminName: string;
    username: string;
    password?: string;
    email?: string;
    phone?: string;
    address?: string;
    city?: string;
    country?: string;
    vatNumber?: string;
    sendEmail?: boolean;
  }) {
    const {
      companyName,
      adminName,
      username,
      password,
      email,
      phone,
      address,
      city,
      country,
      vatNumber,
      sendEmail = true
    } = data;

    // STEP 0 - PRECHECK (SEC-1 FIX: Use separate .eq() calls to prevent SQL injection)
    const { data: existingByName, error: compCheckErr } = await supabase
      .from('companies')
      .select('id')
      .eq('name', companyName)
      .maybeSingle();

    if (compCheckErr) throw compCheckErr;

    let existingByVat = null;
    if (vatNumber) {
      const { data: vatCheck } = await supabase
        .from('companies')
        .select('id')
        .eq('vat_number', vatNumber)
        .maybeSingle();
      existingByVat = vatCheck;
    }

    if (existingByName || existingByVat) {
      throw new Error(`Esiste già un'azienda con questo nome o Partita IVA.`);
    }

    const { data: existingUser, error: checkErr } = await supabase
      .from('workers')
      .select('id')
      .eq('username', username)
      .maybeSingle();

    if (checkErr) throw checkErr;
    if (existingUser) {
      throw new Error(`L'username '${username}' è già in uso. Scegline un altro.`);
    }

    // STEP 1 - CREATE COMPANY (PENDING)
    const { data: companyData, error: companyError } = await supabase
      .from('companies')
      .insert([{
        name: companyName,
        status: 'pending',
        email: email || null,
        phone: phone || null,
        address: address || null,
        city: city || null,
        country: country || null,
        vat_number: vatNumber || null
      }])
      .select();

    if (companyError) {
      if (companyError.code === '23505') {
        const errMsg = companyError.message || '';
        if (errMsg.includes('vat_number') || errMsg.includes('companies_vat_number_key')) {
          throw new Error('La Partita IVA risulta già registrata.');
        }
      }
      throw companyError;
    }
    const newCompanyId = companyData[0].id;

    try {
      // STAB-6 FIX: Removed no-op update({}) call

      // STEP 2 - AUTH + WORKER (IDEMPOTENTE)
      const token = await this.getAuthToken();
      const response = await fetch(getApiUrl('/api/admin-auth-update'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
           action: 'create_idempotent',
           updates: {
             name: adminName,
             username: username,
             password: password,
             email: email || `${username.toLowerCase()}@jobsreport.it`,
             phone: phone || null,
             role: 'admin',
             status: 'active',
             companyId: newCompanyId
           }
        })
      });

      const apiData = await response.json();
      if (!response.ok) throw new Error(apiData.error || 'Failed to create admin via API');
      const userData = apiData.data;

      // STAB-6 FIX: Removed no-op update({}) call

      // STEP 3 - DEFAULT DATA (CLIENT + PROJECT)
      const internalClientName = `${companyName} - Uso Interno`;
      const { data: clientData, error: clientError } = await supabase
        .from('clients')
        .upsert([{
          company_id: newCompanyId,
          name: internalClientName,
          status: 'active',
          created_at: new Date().toISOString()
        }], { onConflict: 'company_id, name' })
        .select();

      if (clientError) throw clientError;

      if (clientData && clientData.length > 0) {
        const internalClientId = clientData[0].id;
        const { error: projError } = await supabase
          .from('projects')
          .upsert([{
            company_id: newCompanyId,
            client_id: internalClientId,
            title: 'Rapportino interno',
            status: 'active',
            economic_type: 'hourly',
            hourly_sale_price: 0,
            is_internal: true,
            created_at: new Date().toISOString()
          }], { onConflict: 'company_id, title' });

        if (projError) throw projError;
      }

      // STAB-6 FIX: Removed no-op update({}) call

      // STEP 4 - FINALIZE (ACTIVE)
      await supabase.from('companies').update({
        status: 'active'
      }).eq('id', newCompanyId);

      // Send Welcome Email (Idempotency handled by last_invitation_sent_at)
      if (sendEmail && email) {
         try {
           await this.sendAccessInstructions(userData.id);
         } catch (emailErr) {
           console.error('DBService: Failed to send professional welcome email:', emailErr);
         }
      }

      return this.mapSupabaseWorker(userData);

    } catch (err: any) {
      // MVP Phase 1 Rollback
      try {
        if (newCompanyId) {
          await supabase.from('projects').delete().eq('company_id', newCompanyId);
          await supabase.from('clients').delete().eq('company_id', newCompanyId);
          await supabase.from('workers').delete().eq('company_id', newCompanyId);
          await supabase.from('companies').delete().eq('id', newCompanyId);
        }
      } catch (rollbackErr: any) {
        console.error(`CRITICAL: Rollback failed for Company ${newCompanyId} during registerCompany cleanup. Original Error: ${err.message}. Rollback Error:`, rollbackErr);
      }

      if (err?.message?.includes('23505') || err?.message?.includes('Username')) {
        throw new Error('Questo username è già in uso.');
      }
      throw err;
    } finally {
      if (newCompanyId) {
        this.setupLocks.delete(newCompanyId);
      }
    }
  }

  async resumeCompanySetup(companyId: string, data: {
    companyName: string;
    adminName: string;
    username: string;
    password?: string;
    email?: string;
    phone?: string;
    sendEmail?: boolean;
  }) {
    const { companyName, adminName, username, password, email, phone, sendEmail = true } = data;
    let compCheckData: any = null;

    if (this.setupLocks.has(companyId)) {
      throw new Error('Operazione di setup già in corso per questa azienda. Attendi il completamento.');
    }
    this.setupLocks.add(companyId);

    try {

    // Single reconciliation rule: prevent retry if DB truth is already active
    const { data: compCheck } = await supabase.from('companies').select('status').eq('id', companyId).single();

    const { count: workerCount } = await supabase
      .from('workers')
      .select('*', { count: 'exact', head: true })
      .eq('company_id', companyId)
      .eq('role', 'admin');

    const needsRepair = compCheck?.status === 'active' && workerCount === 0;

    compCheckData = {
      ...compCheck,
      computed: { needsRepair }
    };

    if (!canPerformAction(compCheckData, 'retry_setup')) {
       throw new Error('Impossibile eseguire il retry: la ditta non è in uno stato idoneo o è già ACTIVE nel sistema.');
    }


      // We assume step 1 (Company creation) is done since we have the ID.
      // STEP 2 - AUTH + WORKER (IDEMPOTENTE)
      const token = await this.getAuthToken();
      const response = await fetch(getApiUrl('/api/admin-auth-update'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
           action: 'create_idempotent',
           updates: {
             name: adminName,
             username: username,
             password: password,
             email: email || `${username.toLowerCase()}@jobsreport.it`,
             phone: phone || null,
             role: 'admin',
             status: 'active',
             companyId: companyId
           }
        })
      });

      const apiData = await response.json();
      if (!response.ok) throw new Error(apiData.error || 'Failed to create admin via API');
      const userData = apiData.data;

      await supabase.from('companies').update({}).eq('id', companyId);

      // STEP 3 - DEFAULT DATA (CLIENT + PROJECT)
      const internalClientName = `${companyName} - Uso Interno`;
      const { data: clientData, error: clientError } = await supabase
        .from('clients')
        .upsert([{
          company_id: companyId,
          name: internalClientName,
          status: 'active',
          created_at: new Date().toISOString()
        }], { onConflict: 'company_id, name' })
        .select();

      if (clientError) throw clientError;

      if (clientData && clientData.length > 0) {
        const internalClientId = clientData[0].id;
        const { error: projError } = await supabase
          .from('projects')
          .upsert([{
            company_id: companyId,
            client_id: internalClientId,
            title: 'Rapportino interno',
            status: 'active',
            economic_type: 'hourly',
            hourly_sale_price: 0,
            is_internal: true,
            created_at: new Date().toISOString()
          }], { onConflict: 'company_id, title' });

        if (projError) throw projError;
      }

      await supabase.from('companies').update({}).eq('id', companyId);

      // STEP 4 - FINALIZE (ACTIVE)
      await supabase.from('companies').update({
        status: 'active'
      }).eq('id', companyId);

      if (sendEmail && email) {
         try {
           await this.sendAccessInstructions(userData.id);
         } catch (emailErr) {
           console.error('DBService: Failed to send professional welcome email:', emailErr);
         }
      }

    } catch (err: any) {
      let prevErrorText = compCheckData?.setup_error || '';
      const retryBlocks = prevErrorText.split('--- Retry at');
      if (retryBlocks.length > 4) {
        prevErrorText = retryBlocks[0] + '--- [Truncated older retries] ---\n\n--- Retry at' + retryBlocks.slice(-3).join('--- Retry at');
      }


      /* setup_error update skipped */
      throw err;
    } finally {
      this.setupLocks.delete(companyId);
    }
  }

  // --- Company Management Methods (SuperAdmin Only) ---
  private mapSupabaseCompany(c: any): any {
    const comp: any = {
      id: c.id,
      name: c.name,
      status: c.status || 'active',
      address: c.address || '',
      phone: c.phone || '',
      email: c.email || '',
      vatNumber: c.vat_number || '',
      logoData: c.logo_url || '',
      city: c.city || '',
      country: c.country || '',
      createdAt: new Date(c.created_at).getTime(),
      setupStep: c.setup_step || 0,
      setupError: c.setup_error || null,
      setupFailedAt: c.setup_failed_at || null
    };

    comp.subscription = { planCode: 'free', status: 'free', manualOverride: false };

    return comp;
  }

  async canUseFeature(feature: string): Promise<boolean> {
    const compId = this.currentCompanyId;
    if (!compId) return false;
    if (this.isSuperAdminRole) return true;

    const { data, error } = await supabase.rpc('can_use_feature', {
        p_company_id: compId,
        p_feature: feature
    });

    if (error) {
        console.error('Error checking feature access:', error);
        return false;
    }
    return !!data;
  }

  async getSubscriptionStatus(companyId?: string): Promise<any> {
    const cid = companyId || this.currentCompanyId;
    if (!cid) return null;

    // V2: Read from the access control view
    const { data: viewData, error: viewError } = await supabase
      .from('vw_access_control')
      .select('*')
      .eq('company_id', cid)
      .maybeSingle();

    if (viewError) {
      console.error('Error fetching subscription status:', viewError);
      throw viewError;
    }
    if (!viewData) return null;

    // Map to the format expected by the rest of the codebase
    return {
      plan_code: viewData.plan_code,
      status: viewData.billing_status,
      current_period_end: viewData.current_period_end,
      reports_count: viewData.current_usage,
      reports_limit: viewData.reports_limit,
    };
  }

  async getCompanyDetails(companyId: string): Promise<any> {
    const { data, error } = await supabase
      .from('companies')
      .select('*, company_operational_state(*)')
      .eq('id', companyId)
      .maybeSingle();
    if (error) {
       console.error('db.getCompanyDetails error:', error);
       return null;
    }
    if (!data) return null;
    const comp = this.mapSupabaseCompany(data);

    // Single Source of Truth for frontend details
    const { data: access } = await supabase.from('vw_access_control').select('*').eq('company_id', companyId).maybeSingle();
    const opsRaw = data.company_operational_state;
    const opState = Array.isArray(opsRaw) ? opsRaw[0] : opsRaw;

    comp.subscription = {
       planCode: access?.plan_code || 'free',
       status: access?.billing_status || 'free',
       currentPeriodEnd: access?.current_period_end,
       operationalMode: opState?.mode || 'normal',
       operationalJustification: opState?.justification || ''
    };

    // Preserve the actual stored status for the company profile, including null.
    return { ...comp, rawStatus: data.status };
  }

  async getCompanyAdminEmails(companyId: string): Promise<string[]> {
    const { data, error } = await supabase
      .from('workers')
      .select('email')
      .eq('company_id', companyId)
      .eq('role', 'admin')
      .eq('status', 'active');
    if (error || !data) return [];
    return data.map((w: any) => w.email).filter(Boolean);
  }

  async updateCompanyLogo(companyId: string, logoData: string) {
    const { error } = await supabase.rpc('update_company_logo_v1', { p_company_id: companyId, p_logo_data: logoData });
    if (error) throw error;
  }

  async updateCompanyDetails(id: string, details: { name?: string; address?: string; phone?: string; email?: string; vatNumber?: string; city?: string; country?: string }) {
    if (details.vatNumber !== undefined) {
      const { error } = await supabase.rpc('complete_company_profile_v1', {
        p_company_id: id, p_name: details.name ?? null, p_email: details.email ?? null,
        p_phone: details.phone ?? null, p_address: details.address ?? null,
        p_city: details.city ?? null, p_country: details.country ?? null,
        p_vat_number: details.vatNumber,
      });
      if (error) throw error;
      return;
    }
    // Primary hardened path: Call secure RPC function with strict field whitelist
    const { error: rpcError } = await supabase.rpc('update_company_details_v1', {
      p_company_id: id,
      p_name: details.name !== undefined ? details.name : null,
      p_email: details.email !== undefined ? details.email : null,
      p_phone: details.phone !== undefined ? details.phone : null,
      p_address: details.address !== undefined ? details.address : null,
      p_city: details.city !== undefined ? details.city : null,
      p_country: details.country !== undefined ? details.country : null,
    });

    if (!rpcError) return;

    // Fallback for SuperAdmin if RPC migration is pending
    if (this.isSuperAdminRole) {
      const payload: any = {};
      if (details.name !== undefined) payload.name = details.name.trim();
      if (details.address !== undefined) payload.address = details.address.trim();
      if (details.phone !== undefined) payload.phone = details.phone.trim();
      if (details.email !== undefined) payload.email = details.email.trim();
      if (details.city !== undefined) payload.city = details.city.trim();
      if (details.country !== undefined) payload.country = details.country.trim();

      const { error: fallbackError } = await supabase.from('companies').update(payload).eq('id', id);
      if (fallbackError) throw fallbackError;
    } else {
      throw rpcError;
    }
  }

  async getAllCompanies() {
    const { data: companies, error } = await supabase
      .from('companies')
      .select('*, company_operational_state(*)')
      .order('name');
    if (error) {
      console.error('Error fetching companies:', error);
      return [];
    }

    // SSOT: Fetch unified entitlements from access control
    const { data: accessControls } = await supabase.from('vw_access_control').select('*');

    // Fetch admin memberships from the bridge table
    const { data: memberships } = await supabase
      .from('user_companies')
      .select('company_id, auth_id')
      .eq('role', 'admin');

    const adminAuthIds = memberships?.map(m => m.auth_id) || [];
    const { data: workers } = adminAuthIds.length > 0
      ? await supabase.from('workers').select('id, name, username, auth_id').in('auth_id', adminAuthIds)
      : { data: [] };

    return companies.map(c => {
      const comp = this.mapSupabaseCompany(c);

      const access = accessControls?.find(a => a.company_id === c.id);
      const opsRaw = c.company_operational_state;
      const opState = Array.isArray(opsRaw) ? opsRaw[0] : opsRaw;

      comp.subscription = {
         planCode: access?.plan_code || 'free',
         status: access?.billing_status || 'free',
         currentPeriodEnd: access?.current_period_end,
         operationalMode: opState?.mode || 'normal',
         operationalJustification: opState?.justification || ''
      };
      const membership = memberships?.find(m => m.company_id === c.id);
      if (membership) {
        const admin = workers?.find(w => w.auth_id === membership.auth_id);
        if (admin) {
          comp.adminId = admin.id;
          comp.adminName = admin.name;
          comp.username = admin.username;
          comp.password = '';
        }
      }

      // Computed health check: active but missing worker
      let computedStatus = comp.status;
      let needsRepair = false;
      let computedError = comp.setupError;

      if (comp.status === 'active' && !comp.adminId) {
        needsRepair = true;
        computedStatus = 'repair_pending';
        computedError = 'Worker Admin mancante o incompleto (Repair Mode)';
      }

      return {
        ...comp,
        computed: {
          status: computedStatus,
          needsRepair,
          error: computedError
        }
      };
    });
  }


  async updateCompany(id: string, updates: any) {
    const { error } = await supabase.from('companies').update(updates).eq('id', id);
    if (error) throw error;
  }

  async updateCompanyPlan(_companyId: string, _planCode: string) {
    // Legacy function, billing plans are now handled by Stripe ONLY.
    // If you need commercial overrides, use a Stripe 100% discount coupon.
    console.warn("Manual plan upgrades are disabled in Formal Verification Schema.");
  }

  async setOperationalMode(companyId: string, mode: string, justification: string) {
    const { error } = await supabase
      .from('company_operational_state')
      .upsert({
        company_id: companyId,
        mode: mode,
        justification: justification,
        updated_at: new Date().toISOString()
      });

    if (error) throw error;
  }

  async setCommercialOverride(companyId: string, planCode: string, reason: string) {
    const { error } = await supabase
      .from('company_commercial_overrides')
      .upsert({
        company_id: companyId,
        plan_code: planCode,
        reason: reason,
        updated_at: new Date().toISOString()
      });

    if (error) throw error;
  }

  async removeCommercialOverride(companyId: string) {
    const { error } = await supabase
      .from('company_commercial_overrides')
      .delete()
      .eq('company_id', companyId);

    if (error) throw error;
  }

  async resetCompanyPlanToStripe(companyId: string) {
    // Reset Operational mode back to normal
    const { error } = await supabase
      .from('company_operational_state')
      .update({
        mode: 'normal',
        justification: 'Reset to normal operations',
        updated_at: new Date().toISOString()
      })
      .eq('company_id', companyId);

    if (error) throw error;
  }

  async updateCompanyAndAdmin(companyId: string, companyName: string, adminId?: string, adminName?: string, username?: string, password?: string, sendEmail?: boolean, email?: string) {
    if (username && adminId) {
      const { data: existingUser, error: checkErr } = await supabase
        .from('workers')
        .select('id')
        .eq('username', username)
        .neq('id', adminId)
        .maybeSingle();

      if (checkErr) throw checkErr;
      if (existingUser) throw new Error(`L'username '${username}' è già in uso.`);
    }

    const { error: cError } = await supabase.from('companies').update({ name: companyName }).eq('id', companyId);
    if (cError) throw cError;

    if (adminId) {
      const userUpdates: any = {};
      if (adminName) userUpdates.name = adminName;
      if (username) userUpdates.username = username;
      if (password) userUpdates.password = password;
      if (email) userUpdates.email = email;

      if (Object.keys(userUpdates).length > 0) {
        const token = await this.getAuthToken();
        const response = await fetch(getApiUrl('/api/admin-auth-update'), {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${token}`
          },
          body: JSON.stringify({
             action: 'update',
             targetUserId: adminId,
             updates: userUpdates
          })
        });

        if (!response.ok) {
          const apiData = await response.json();
          throw new Error(apiData.error || 'Failed to update admin via API');
        }

        // 3. Send professional email if requested
        if (sendEmail && email) {
          try {
            await this.sendAccessInstructions(adminId);
          } catch (emailErr) {
            console.error('Failed to send professional email during update:', emailErr);
          }
        }
      }
    }
  }

  async toggleCompanyStatus(id: string, currentStatus: string) {
    const newStatus = currentStatus === 'active' ? 'inactive' : 'active';
    const { error } = await supabase.from('companies').update({ status: newStatus }).eq('id', id);
    if (error) throw error;
    return newStatus;
  }

  async deleteCompany(id: string) {
    await this.deleteAccountResource({ companyId: id });
  }

  private async deleteAccountResource(body: { companyId?: string; workerId?: string }) {
    const token = await this.getAuthToken();
    const response = await fetch(getApiUrl('/api/delete-account'), {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify(body)
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || 'Deletion failed');
  }

  async recoverAccount(username: string) {
    const response = await fetch(getApiUrl('/api/recover-account'), {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username })
    });
    if (!response.ok) throw new Error('RECOVERY_UNAVAILABLE');
  }



  // --- Utility Methods ---
  async getGlobalWeeklyStats() {
    const sevenDaysAgo = new Date();
    sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);
    const isoDate = sevenDaysAgo.toISOString();

    const [newCompanies, activeCompanies, totalReports, newPremiums] = await Promise.all([
      // 1. New Companies
      supabase.from('companies').select('id', { count: 'exact', head: true }).gt('created_at', isoDate),
      // 2. Active Companies (had at least one report in last 7 days)
      supabase.from('reports').select('company_id', { count: 'exact', head: false }).gt('created_at', isoDate),
      // 3. Total Reports
      supabase.from('reports').select('id', { count: 'exact', head: true }).gt('created_at', isoDate),
      // 4. New Premium Upgrades
      supabase.from('companies').select('id', { count: 'exact', head: true }).gt('premium_since', isoDate)
    ]);

    // Unique active company count
    const uniqueActiveCompanies = activeCompanies.data ? new Set(activeCompanies.data.map(r => r.company_id)).size : 0;

    return {
      newCompanies: newCompanies.count || 0,
      activeCompanies: uniqueActiveCompanies,
      totalReports: totalReports.count || 0,
      newPremiums: newPremiums.count || 0
    };
  }

  async getGlobalWeeklyActiveCompaniesList() {
    const sevenDaysAgo = new Date();
    sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);
    const isoDate = sevenDaysAgo.toISOString();

    // Get reports and their related company names
    const { data: reports, error } = await supabase
      .from('reports')
      .select('company_id, companies(name)')
      .gt('created_at', isoDate);

    if (error) return [];

    const statsMap: Record<string, { name: string, count: number }> = {};
    reports.forEach((r: any) => {
      const cid = r.company_id;
      const name = r.companies?.name || 'Unknown';
      if (!statsMap[cid]) {
        statsMap[cid] = { name, count: 0 };
      }
      statsMap[cid].count++;
    });

    return Object.values(statsMap).sort((a, b) => b.count - a.count).slice(0, 5);
  }
  // ----------------------------------------------------

  async loginUser(username: string, password?: string) {
    if (!password) return null;
    const cleanUsername = username.trim();

    // Resolve the exact account, including legacy email-shaped usernames.
    const { data: userEmail, error: lookupError } = await supabase.rpc('get_email_by_username', { p_username: cleanUsername });
    if (lookupError) throw new Error('Access lookup unavailable');
    if (!userEmail) return null;

    // 2. Fai il login con Supabase Auth usando l'email ottenuta
    const res = await supabase.auth.signInWithPassword({
      email: userEmail,
      password: password
    });


    const { data: authData, error: authError } = res;

    if (authError || !authData.user) {
      console.error('Errore credenziali Supabase Auth:', authError);
      return null;
    }

    // 3. ROBUST FETCH: Implementiamo un retry pattern come suggerito per gestire timing issues
    let workerData = null;
    let workerErr = null;

    for (let i = 0; i < 3; i++) {
      const res = await supabase.rpc('jr2_ops_self_profiles');
      const own = Array.isArray(res.data) ? res.data.find((x:any)=>x.auth_id===authData.user!.id) : null;
      if (own) {
        workerData = own;
        console.log("[DBService] Worker profile found at attempt", i+1);
        break;
      }

      workerErr = res.error;
      console.warn(`[DBService] Worker fetch attempt ${i+1} failed:`, res.error);
      // Aspetta 150ms prima del prossimo tentativo
      await new Promise(resolve => setTimeout(resolve, 150));
    }

    if (!workerData) {
      console.error('Record worker non trovato dopo i tentativi di login:', workerErr);
      return null;
    }

    console.log("[DBService] Login successfully completed for:", workerData.name);

    // NEW: SSOT Company Context & Repair logic
    let { data: contexts, error: rpcError } = await supabase.rpc('get_user_session_context');

    if (rpcError) console.error("RPC Context Error:", rpcError);

    if (!contexts || contexts.length === 0) {
      await supabase.rpc('repair_user_companies');
      const retry = await supabase.rpc('get_user_session_context');
      contexts = retry.data;
    }

    const availableCompanies = contexts?.map((c: any) => ({
      id: c.cid,
      name: c.cname,
      role: c.urole
    })) || [];

    if (availableCompanies.length > 0) {
      this.setCompanyId(availableCompanies[0].id);

      const userContext = contexts?.find((c: any) => c.cid === availableCompanies[0].id) || {};

      const user = this.mapSupabaseWorker(workerData, userContext.cname);
      user.availableCompanies = availableCompanies;

      // Check if truly superadmin via user_roles for extra safety
      const isSA = await this.checkIsSuperAdmin(user.id);
      this.setIsSuperAdmin(isSA);
      if (isSA) user.role = 'superadmin';

      return user;
    }

    const user = this.mapSupabaseWorker(workerData);
    user.availableCompanies = availableCompanies;
    return user;
  }

  async sendAccessInstructions(id: string, password?: string): Promise<void> {
    const token = await this.getAuthToken();
    const response = await fetch(getApiUrl('/api/admin-auth-update'), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`
      },
      body: JSON.stringify({
         action: password === undefined ? 'generate-recovery-link' : 'send-access',
         targetUserId: id,
         password
      })
    });

    let data: any;
    const contentType = response.headers.get('content-type');
    if (contentType?.includes('application/json')) {
      data = await response.json();
    } else {
      const text = await response.text();
      console.error('Non-JSON response from admin API:', text);
      throw new Error(`Server error (${response.status}): unexpected response format.`);
    }

    if (!response.ok) throw new Error(data?.error || 'Failed to send access instructions');
  }

  async deleteUser(id: string) {
    await this.enforceActionPolicy('write_domain_data');
    await this.deleteAccountResource({ workerId: id });
  }

  private mapSupabaseWorker(w: any, companyName?: string): any {
    return {
      id: w.id,
      name: w.name,
      email: w.email || '',
      phone: w.phone || '',
      role: w.role,
      status: w.status,
      username: w.username || '',
      companyId: this.currentCompanyId || w.company_id || null,
      authId: w.auth_id || null,
      accessDeleted: !!w.access_deleted_at,
      subcontractorId: w.subcontractor_id || null,
      hourlyRate: Number(w.hourly_rate) || 0,
      overtimeHourlyRate: Number(w.overtime_hourly_rate) || 0,
      extraCost: Number(w.extra_cost) || 0,
      isInternal: true,
      companyName: companyName || '',
      address: w.address || w.billing_address || w.billingAddress || w.home_address || '',
      notes: w.internal_note || w.Notes || w.notes || '',
      createdAt: new Date(w.created_at).getTime()
    };
  }

  private mapAppWorkerToSupabase(w: any): any {
    const obj: any = {
      name: w.name,
      email: w.email,
      phone: w.phone,
      role: w.role,
      status: w.status,
      username: typeof w.username === 'string' ? w.username.trim().toLowerCase() : w.username,
      // SSOT per Offline Workers: Senza auth_id, user_companies non può mapparli.
      // company_id in workers è l'unico legame rimasto per il personale non registrato.
      company_id: w.companyId || this.currentCompanyId,
      subcontractor_id: w.subcontractorId,
      hourly_rate: w.hourlyRate,
      overtime_hourly_rate: w.overtimeHourlyRate,
      extra_cost: w.extraCost,
      address: w.address,
      internal_note: w.notes
    };
    // password and password_hash fields are strictly ignored to prevent plain text storage
    return obj;
  }

  async checkIsSuperAdmin(userId: string): Promise<boolean> {
    const { data, error } = await supabase
      .from('user_roles')
      .select('role')
      .eq('user_id', userId)
      .maybeSingle();

    if (error || !data) return false;
    return data.role === 'superadmin';
  }

  private mapSupabaseClient(c: any): Client {
    return {
      id: c.id,
      name: c.name,
      vatNumber: c.vat_number || '',
      billingAddress: c.billingAddress || '',
      mainContactName: c.contact_person || '',
      mainContactPhone: c.phone || '',
      email: c.email || '',
      notes: c.internal_note || '',
      status: c.status,
      createdAt: new Date(c.created_at).getTime()
    };
  }

  private mapAppClientToSupabase(client: any): any {
    return {
      name: client.name,
      vat_number: client.vatNumber,
      billingAddress: client.billingAddress,
      contact_person: client.mainContactName,
      phone: client.mainContactPhone,
      email: client.email,
      internal_note: client.notes,
      status: client.status
    };
  }



  private async enforceActionPolicy(action: CompanyAction) {
    this.requireCompanyId();
    if (this.isSuperAdminRole && !this.currentCompanyId) return; // SuperAdmins managing global stuff

    const { data: comp, error } = await supabase.from('companies').select('status').eq('id', this.currentCompanyId).single();
    if (error) {
      console.error('Error fetching company status in enforceActionPolicy:', error);
      throw new Error(`Azione non consentita: impossibile verificare lo stato dell'azienda.`);
    }
    if (!canPerformAction(comp, action)) {
       throw new Error(`Azione non consentita: l'azienda non è in uno stato idoneo per l'operazione (${action}).`);
    }
  }

  async getClients(): Promise<Client[]> {
    await this.checkAuthSession();
    const compId = this.requireCompanyId();

    if (!compId && !this.isSuperAdminRole) {
      console.warn('DBService: getClients called without companyId');
      return [];
    }

    if (!(await this.canReadFinance())) return (await this.readOperational('clients')).map(c=>this.mapSupabaseClient(c));
    const { data, error } = await supabase
      .from('clients')
      .select('*')
      .eq('company_id', compId);
    if (error) throw error;
    return data.map(c => this.mapSupabaseClient(c));
  }

  async addClient(client: any) {
    await this.enforceActionPolicy('write_domain_data');
    const sbClient = {
      ...this.mapAppClientToSupabase(client),
      company_id: this.requireCompanyId(),
      created_at: new Date().toISOString()
    };
    const { data, error } = await supabase.from('clients').insert([sbClient]).select();
    if (error) throw error;
    return this.mapSupabaseClient(data[0]);
  }

  async updateClient(id: string, updates: any) {
    await this.enforceActionPolicy('write_domain_data');
    const compId = this.requireCompanyId();
    const sbClient = this.mapAppClientToSupabase(updates);
    const { error } = await supabase.from('clients')
      .update(sbClient)
      .eq('id', id)
      .eq('company_id', compId);
    if (error) throw error;
  }

  async deleteClient(id: string) {
    await this.enforceActionPolicy('write_domain_data');
    const compId = this.requireCompanyId();
    const { error } = await supabase.from('clients').delete().eq('id', id).eq('company_id', compId);
    if (error) throw error;
  }



  async getInternalClient() {
    const compId = this.requireCompanyId();
    const { data, error } = await supabase
      .from('clients')
      .select('*')
      .eq('company_id', compId)
      .or(`name.ilike.%Interno%,name.ilike.%Internal%`)
      .limit(1)
      .maybeSingle();

    if (error) {
      console.error('Error fetching internal client:', error);
      return null;
    }
    return data ? this.mapSupabaseClient(data) : null;
  }

  private mapSupabaseProject(p: any): any {
    return {
      id: p.id,
      clientId: p.client_id,
      companyId: p.company_id || null,
      name: p.title,
      description: p.description || '',
      checklist: Array.isArray(p.checklist) ? p.checklist : [],
      additionalContacts: Array.isArray(p.additional_contacts) ? p.additional_contacts : [],
      address: p.site_address || '',
      siteContactName: p.contact_person || '',
      siteContactPhone: p.phone || '',
      status: p.status,
      financialAgreement: p.economic_type || 'hourly',
      sellingPrice: Number(p.hourly_sale_price) || Number(p.total_amount) || 0,
      isInternal: p.is_internal || false,
      notes: p.internal_note || '',
      assignedWorkerIds: p.assigned_worker_ids || [],
      workerCompensations: Object.fromEntries((p.worker_compensations || []).map((c: any) => [c.worker_id, {
        method: c.method, hourlyRate: c.hourly_rate == null ? undefined : Number(c.hourly_rate), unitRate: c.unit_rate == null ? undefined : Number(c.unit_rate),
        unitName: c.unit_name || undefined, fixedAmount: c.fixed_amount == null ? undefined : Number(c.fixed_amount)
      }])),
      createdAt: new Date(p.created_at).getTime()
    };
  }

  private mapAppProjectToSupabase(p: any): any {
    return {
      client_id: p.clientId,
      title: p.name,
      description: p.description,
      checklist: p.checklist || [],
      additional_contacts: p.additionalContacts || [],
      site_address: p.address,
      contact_person: p.siteContactName,
      phone: p.siteContactPhone,
      internal_note: p.notes,
      status: p.status,
      economic_type: p.financialAgreement,
      hourly_sale_price: p.financialAgreement === 'hourly' ? p.sellingPrice : null,
      total_amount: p.financialAgreement === 'fixed' ? p.sellingPrice : null,
      is_internal: p.isInternal || false,
      assigned_worker_ids: p.assignedWorkerIds || []
    };
  }

  async getProjects(): Promise<any[]> {
    await this.checkAuthSession();
    const compId = this.requireCompanyId();

    if (!(await this.canReadFinance())) return (await this.readOperational('projects')).map(p=>this.mapSupabaseProject(p));
    const { data, error } = await supabase
      .from('projects')
      .select('*, worker_compensations:project_worker_compensations(*)')
      .eq('company_id', compId);

    if (error) throw error;

    return data.map(p => this.mapSupabaseProject(p));
  }

  async addProject(project: any) {
    await this.enforceActionPolicy('write_domain_data');
    const compId = this.requireCompanyId();

    // Handle internal project client resolution if not already set correctly
    if (project.isInternal && (!project.clientId || project.clientId === 'internal')) {
      let internalClient = await this.getInternalClient();
      if (!internalClient) {
        // Create a default internal client if none exists
        internalClient = await this.addClient({
          name: 'Interno / Magazzino',
          vatNumber: '',
          billingAddress: '',
          mainContactName: '',
          mainContactPhone: '',
          email: '',
          status: 'active',
          notes: 'Cliente creato automaticamente per progetti interni.'
        });
      }
      project.clientId = internalClient.id;
    }

    const sbObj = {
      ...this.mapAppProjectToSupabase(project),
      company_id: compId,
      created_at: new Date().toISOString()
    };
    const { data, error } = await supabase.rpc('save_project_with_compensations', {
      p_project_id: null, p_project: sbObj, p_terms: project.workerCompensations ?? null
    });
    if (error) throw error;
    return this.mapSupabaseProject(data);
  }

  async updateProject(id: string, updates: any) {
    await this.enforceActionPolicy('write_domain_data');
    const compId = this.requireCompanyId();
    const sbObj = this.mapAppProjectToSupabase(updates);
    const { error } = await supabase.rpc('save_project_with_compensations', {
      p_project_id: id, p_project: { ...sbObj, company_id: compId }, p_terms: updates.workerCompensations ?? null
    });
    if (error) throw error;
  }

  async deleteProject(id: string) {
    await this.enforceActionPolicy('write_domain_data');
    const compId = this.requireCompanyId();
    const { error } = await supabase.from('projects').delete().eq('id', id).eq('company_id', compId);
    if (error) throw error;
  }

  // --- Sezione Comunicazioni Interne (Workflow v3) ---

  private mapSupabaseComm(c: any, userId: string): InternalCommunication {
    return {
      id: c.id,
      companyId: c.company_id,
      senderId: c.sender_id,
      senderName: c.sender_name_snap || c.sender?.name || 'Utente',
      content: c.content,
      type: c.type as CommType,
      targetType: c.target_type as CommTargetType,
      targetId: c.target_id,
      targetName: c.target_name_snap,
      projectId: c.project_id,
      parentId: c.parent_id,
      parentForwardId: c.parent_forward_id,
      metadata: c.metadata,
      status: c.status as CommStatus,
      isAcknowledged: c.is_acknowledged || false,
      acknowledgedAt: c.acknowledged_at,
      assignedTo: c.assigned_to,
      assignedToName: c.assigned_worker?.name,
      closedAt: c.closed_at,
      lastActivityAt: c.last_activity_at,
      updatedAt: c.updated_at,
      createdAt: new Date(c.created_at).getTime(),
      isRead: c.receipts?.some((r: any) => r.user_id === userId) || false,
      replies: []
    };
  }

  private async getRootId(id: string): Promise<string> {
    const compId = this.requireCompanyId();
    const { data } = await supabase.from('internal_communications').select('id, parent_id').eq('id', id).eq('company_id', compId).single();
    return data?.parent_id || id;
  }

  async getCommunications(filters: {
    type?: 'inbox' | 'working' | 'completed';
    projectId?: string;
  } = {}): Promise<InternalCommunication[]> {
    const compId = this.requireCompanyId();
    const userId = this.requireUserId();

    // V2: Use RPC for server-side filtering
    const { data, error } = await supabase.rpc('get_filtered_communications', {
      p_user_id: userId,
      p_company_id: compId,
      p_section: filters.type || 'inbox'
    });

    if (error) {
      console.error('Error fetching communications via RPC:', error);
      throw error;
    }

    // Get read receipts for these communications
    const commIds = (data || []).map((c: any) => c.id);
    const { data: receipts } = await supabase
      .from('communication_read_receipts')
      .select('communication_id')
      .eq('user_id', userId)
      .in('communication_id', commIds);

    const readIds = new Set(receipts?.map(r => r.communication_id) || []);

    const mapped = (data || []).map((c: any) => {
      const isRead = readIds.has(c.id);
      const needsAction = (c.status === 'open' || c.status === 'acknowledged') &&
                          (c.target_type === 'all' || c.target_id === userId || !isRead);

      return {
        ...this.mapSupabaseComm(c, userId),
        isRead,
        needsAction
      };
    });

    return mapped;
  }

  async getInbox(): Promise<InternalCommunication[]> {
    const compId = this.requireCompanyId();
    const userId = this.requireUserId();

    const { data, error } = await supabase
      .from('internal_communications')
      .select(`
        *,
        sender:workers!sender_id(name),
        assigned_worker:workers!assigned_to(name)
      `)
      .eq('company_id', compId)
      .or(`target_id.eq.${userId},target_type.eq.all`)
      .neq('sender_id', userId)
      .not('status', 'in', '("archived","deleted")')
      .is('parent_id', null)
      .order('created_at', { ascending: false });

    if (error) throw error;

    // Get read receipts
    const commIds = (data || []).map((c: any) => c.id);
    const { data: receipts } = await supabase
      .from('communication_read_receipts')
      .select('communication_id')
      .eq('user_id', userId)
      .in('communication_id', commIds);

    const readIds = new Set(receipts?.map(r => r.communication_id) || []);

    return (data || []).map(c => ({
      ...this.mapSupabaseComm(c, userId),
      isRead: readIds.has(c.id)
    }));
  }

  async getOutbox(): Promise<InternalCommunication[]> {
    const compId = this.requireCompanyId();
    const userId = this.requireUserId();

    const { data, error } = await supabase
      .from('internal_communications')
      .select(`
        *,
        sender:workers!sender_id(name),
        assigned_worker:workers!assigned_to(name)
      `)
      .eq('company_id', compId)
      .eq('sender_id', userId)
      .not('status', 'in', '("archived","deleted")')
      .is('parent_id', null)
      .order('created_at', { ascending: false });

    if (error) throw error;

    return (data || []).map(c => this.mapSupabaseComm(c, userId));
  }

  async markThreadAsRead(rootId: string) {
    const userId = this.requireUserId();
    const compId = this.requireCompanyId();

    const { data: messages } = await supabase
      .from('internal_communications')
      .select('id, target_id, target_type')
      .eq('company_id', compId)
      .or(`id.eq.${rootId},parent_id.eq.${rootId}`);

    if (!messages) return;

    const unreadInThread = messages.filter(m =>
      (m.target_id === userId || m.target_type === 'all')
    );

    if (unreadInThread.length > 0) {
      const { data: existing } = await supabase
        .from('communication_read_receipts')
        .select('communication_id')
        .eq('user_id', userId)
        .in('communication_id', unreadInThread.map(m => m.id));

      const existingIds = new Set(existing?.map(e => e.communication_id) || []);
      const toMark = unreadInThread.filter(m => !existingIds.has(m.id));

      if (toMark.length > 0) {
        await supabase
          .from('communication_read_receipts')
          .upsert(toMark.map(m => ({ communication_id: m.id, user_id: userId })), { onConflict: 'communication_id, user_id' });
      }
    }
  }

  async getThread(rootId: string): Promise<InternalCommunication[]> {
    const userId = this.requireUserId();
    const compId = this.requireCompanyId();
    const { data, error } = await supabase
      .from('internal_communications')
      .select(`
        *,
        sender:workers!sender_id(name),
        assigned_worker:workers!assigned_to(name)
      `)
      .eq('company_id', compId)
      .or(`id.eq.${rootId},parent_id.eq.${rootId}`)
      .order('created_at', { ascending: true });

    if (error) {
      console.error('Error fetching thread:', error);
      return [];
    }

    const messages = data || [];
    // Fetch read receipts for my messages in this thread
    const mySentMessageIds = messages.filter(m => m.sender_id === userId).map(m => m.id);
    let receiptsMap: Record<string, { userName: string; readAt: string }[]> = {};

    if (mySentMessageIds.length > 0) {
      const { data: receiptsData } = await supabase
        .from('communication_read_receipts')
        .select(`
          communication_id,
          read_at,
          worker:workers!user_id(name)
        `)
        .in('communication_id', mySentMessageIds);

      if (receiptsData) {
        receiptsData.forEach((r: any) => {
          if (!receiptsMap[r.communication_id]) {
            receiptsMap[r.communication_id] = [];
          }
          receiptsMap[r.communication_id].push({
            userName: r.worker?.name || 'Utente',
            readAt: r.read_at
          });
        });
      }
    }

    return messages.map(c => {
      const mapped = this.mapSupabaseComm(c, userId);
      if (c.sender_id === userId) {
        mapped.readReceipts = receiptsMap[c.id] || [];
      }
      return mapped;
    });
  }

  async sendCommunication(data: {
    content: string;
    type?: CommType;
    targetType: CommTargetType;
    targetIds?: string[];
    targetId?: string;
    projectId?: string;
    parentId?: string;
    parentForwardId?: string;
    metadata?: any;
  }) {
    const content = data.content?.trim();
    if (!content) throw new Error('Il messaggio non può essere vuoto.');

    const compId = this.requireCompanyId();
    const userId = this.requireUserId();

    // PERF-2 FIX: Fetch only the workers we actually need, not the entire table
    const idsToFetch = new Set<string>([userId]);
    if (data.targetId) idsToFetch.add(data.targetId);
    if (data.targetIds) data.targetIds.forEach(id => idsToFetch.add(id));

    const allWorkers = (await this.getUsers()).filter(w=>idsToFetch.has(w.id));
    const sender = allWorkers.find((w: any) => w.id === userId);
    const senderName = sender?.name || 'Utente';

    if (data.parentId) {
      const payload = {
        company_id: compId,
        sender_id: userId,
        sender_name_snap: senderName,
        content: content,
        type: data.type || 'note',
        target_type: data.targetType,
        target_id: data.targetId,
        project_id: data.projectId,
        parent_id: data.parentId,
        status: 'open',
        metadata: data.metadata || {}
      };
      const { data: inserted, error } = await supabase.from('internal_communications').insert([payload]).select('id');
      if (error) throw error;

      await supabase
        .from('internal_communications')
        .update({ last_activity_at: new Date().toISOString() })
        .eq('id', data.parentId);
      return (inserted || []).map((row: { id: string }) => row.id);
    }

    let payloads = [];
    if (data.targetType === 'user' && data.targetIds && data.targetIds.length > 0) {
      payloads = data.targetIds.map(tid => {
        const target = allWorkers.find((w: any) => w.id === tid);
        return {
          company_id: compId,
          sender_id: userId,
          sender_name_snap: senderName,
          target_name_snap: target?.name,
          content: content,
          type: data.type || 'note',
          target_type: 'user',
          target_id: tid,
          project_id: data.projectId || null,
          parent_forward_id: data.parentForwardId || null,
          status: 'open',
          metadata: data.metadata || {}
        };
      });
    } else {
      let targetName = null;
      if (data.targetType === 'user' && data.targetId) {
        targetName = allWorkers.find((w: any) => w.id === data.targetId)?.name;
      }

      payloads = [{
        company_id: compId,
        sender_id: userId,
        sender_name_snap: senderName,
        target_name_snap: targetName,
        content: content,
        type: data.type || 'note',
        target_type: data.targetType,
        target_id: data.targetId || null,
        project_id: data.projectId || null,
        parent_forward_id: data.parentForwardId || null,
        status: 'open',
        metadata: data.metadata || {}
      }];
    }

    const { data: inserted, error } = await supabase.from('internal_communications').insert(payloads).select('id');
    if (error) throw error;
    return (inserted || []).map((row: { id: string }) => row.id);
  }

  async acknowledgeComm(id: string) {
    const rootId = await this.getRootId(id);
    const { error } = await supabase
      .from('internal_communications')
      .update({
        status: 'acknowledged',
        is_acknowledged: true,
        acknowledged_at: new Date().toISOString()
      })
      .eq('id', rootId);
    if (error) throw error;
  }

  async takeInCharge(id: string) {
    const userId = this.requireUserId();
    const rootId = await this.getRootId(id);
    const { error } = await supabase
      .from('internal_communications')
      .update({
        status: 'in_progress',
        assigned_to: userId
      })
      .eq('id', rootId);
    if (error) throw error;
  }

  async closeComm(id: string, userId: string) {
    const rootId = await this.getRootId(id);

    // Security check: only the sender can close the communication
    const { data: root } = await supabase
      .from('internal_communications')
      .select('sender_id')
      .eq('id', rootId)
      .single();

    if (root?.sender_id !== userId) {
      throw new Error("Only the original sender can close this communication.");
    }

    const { error } = await supabase
      .from('internal_communications')
      .update({
        status: 'closed',
        closed_at: new Date().toISOString()
      })
      .eq('id', rootId);
    if (error) throw error;
  }

  async archiveComm(id: string) {
    const compId = this.requireCompanyId();
    const { error } = await supabase
      .from('internal_communications')
      .update({ status: 'archived' })
      .eq('id', id)
      .eq('company_id', compId);
    if (error) throw error;
  }

  async deleteComm(id: string) {
    const compId = this.requireCompanyId();
    // Mark both the root and its children as deleted
    const { error } = await supabase
      .from('internal_communications')
      .update({ status: 'deleted' })
      .or(`id.eq.${id},parent_id.eq.${id}`)
      .eq('company_id', compId);
    if (error) throw error;
  }

  async markAsRead(communicationId: string) {
    const userId = this.requireUserId();
    const compId = this.requireCompanyId();
    const { error } = await supabase
      .from('communication_read_receipts')
      .upsert({
        communication_id: communicationId,
        user_id: userId,
        company_id: compId
      });
    if (error) throw error;
  }

  async getUnreadCount(): Promise<number> {
    const userId = this.requireUserId();
    const compId = this.requireCompanyId();

    const { count, error } = await supabase
      .from('internal_communications')
      .select('id', { count: 'exact', head: true })
      .eq('company_id', compId)
      .is('parent_id', null)
      .in('status', ['open', 'acknowledged'])
      .or(`target_type.eq.all,target_id.eq.${userId}`);

    // STAB-2 FIX: Standard error handling instead of IIFE throw
    if (error) throw error;
    return count || 0;
  }


  private mapSupabaseReport(r: any): any {
    const expensesList = Array.isArray(r.expenses)
      ? r.expenses.map((e: any) => ({
          id: e.id,
          type: e.type || '',
          amount: Number(e.amount) || 0,
          description: e.description || '',
          notes: e.description || '', // per retrocompatibilità UI finché non l'aggiorniamo
          km: e.km !== null ? Number(e.km) : undefined,
          workerId: e.worker_id,
          createdBy: e.created_by,
          category: e.category || 'internal',
          isBillable: e.is_billable || false,
          billableAmount: e.billable_amount != null ? Number(e.billable_amount) : undefined
        }))
      : [];

    // Calcolo robusto delle ore totali basato sulle 4 categorie del modello V3 flat-rate
    const exHours = Number(r.overtime_hours) || 0;
    const fHours = Number(r.festive_hours) || 0;
    const nHours = Number(r.night_hours) || 0;

    // total_hours è la source of truth dal DB (inserito manualmente o calcolato)
    const computedTotal = Number(r.total_hours) || 0;

    // Le ordinarie sono sempre ricavate per sottrazione per garantire la congruenza matematica
    const computedOrdinary = Math.max(0, computedTotal - exHours - fHours - nHours);

    return {
      id: r.id,
      operationalCanEdit: r.operational_can_edit === undefined ? undefined : !!r.operational_can_edit,
      projectId: r.project_id,
      userId: r.created_by,
      date: r.date,
      startTime: this.extractTimeOnly(r.start_time),
      endTime: this.extractTimeOnly(r.end_time),
      breakHours: Number(r.break_hours) || 0,
      totalHours: computedTotal,
      ordinaryHours: computedOrdinary,
      overtimeHours: exHours,
      festiveHours: fHours,
      nightHours: nHours,
      completedQuantity: r.completed_quantity == null ? undefined : Number(r.completed_quantity),
      manualTotalHours: r.manual_total_hours != null ? Number(r.manual_total_hours) : undefined,
      description: r.description || '',
      completedActivities: Array.isArray(r.completed_activities) ? r.completed_activities.filter((item: any) => item && typeof item.id === 'string' && typeof item.text === 'string') : [],
      extraWork: Array.isArray(r.extraWork) ? r.extraWork.map((x: any) => {
        const finance = Array.isArray(x.financials) ? x.financials[0] : x.financials;
        return {
          id: x.id, description: x.description, pricing: x.pricing, status: x.status,
          fixedPrice: finance?.fixed_price == null ? undefined : Number(finance.fixed_price),
          hourlyPrice: finance?.hourly_price == null ? undefined : Number(finance.hourly_price),
          workers: (x.workers || []).map((w: any) => {
            const pay = Array.isArray(w.pay) ? w.pay[0] : w.pay;
            return { workerId: w.worker_id, hours: Number(w.hours), compensation: pay?.amount == null ? undefined : Number(pay.amount) };
          })
        };
      }) : undefined,
      notes: r.Notes || r.travel_notes || '',
      travelNotes: r.travel_notes || '',
      expenses: expensesList,
      additionalWorkers: (r.additionalWorkers || []).map((aw: any) => {
        const awExHours = Number(aw.overtime_hours) || 0;
        const awFHours = Number(aw.festive_hours) || 0;
        const awNHours = Number(aw.night_hours) || 0;

        // aw.hours è la source of truth dal DB per le ore totali del worker
        const awTotal = Number(aw.hours) || 0;

        const awOrdinary = Math.max(0, awTotal - awExHours - awFHours - awNHours);

        return {
          userId: aw.worker_id,
          startTime: aw.startTime ? (aw.startTime.includes('T') ? aw.startTime.split('T')[1].substring(0, 5) : aw.startTime) : '',
          endTime: aw.endTime ? (aw.endTime.includes('T') ? aw.endTime.split('T')[1].substring(0, 5) : aw.endTime) : '',
          breakHours: Number(aw.breakHours),
          totalHours: awTotal,
          ordinaryHours: awOrdinary,
          overtimeHours: awExHours,
          festiveHours: awFHours,
          nightHours: awNHours,
          completedQuantity: aw.completed_quantity == null ? undefined : Number(aw.completed_quantity),
          manualTotalHours: aw.manual_total_hours != null ? Number(aw.manual_total_hours) : undefined,
          hourlyRate: 0,
          totalCost: 0,
          personName: aw.person_name || '',
          personRole: aw.person_role || '',
          membershipType: aw.membership_type || 'Interno',
          subcontractorId: aw.subcontractor_id,
          isManualOverride: aw.is_manual_override || false
        };
      }),
      invoiceStatus: r.invoice_status || 'Pending',
      exportStatus: r.export_status || 'new',
      activityType: r.activity_type || 'work',
      createdAt: new Date(r.created_at).getTime(),
    };
  }
  async getReports(dateFrom?: string, dateTo?: string): Promise<WorkReport[]> {
    await this.checkAuthSession();
    const compId = this.requireCompanyId();

    if (!(await this.canReadFinance())) return (await this.readOperational('reports',dateFrom,dateTo)).map(r=>this.mapSupabaseReport(r));
    let query = supabase
      .from('reports')
      .select(`*, additionalWorkers:rapportini_workers(*), expenses:rapportini_expenses(*), extraWork:jr2_report_extras(*, workers:jr2_report_extra_workers(*, pay:jr2_report_extra_worker_pay(*)), financials:jr2_report_extra_financials(*))`)
      .eq('company_id', compId);

    if (dateFrom) query = query.gte('date', dateFrom);
    if (dateTo) query = query.lte('date', dateTo);

    const reports: any[] = [];
    const pageSize = 500;
    for (let offset = 0; ; offset += pageSize) {
      const { data, error } = await query.order('id').range(offset, offset + pageSize - 1);
      if (error) throw error;
      reports.push(...(data || []));
      if (!data || data.length < pageSize) break;
    }
    return reports.map(r => this.mapSupabaseReport(r));
  }

  private async saveReportAtomic(id: string | null, report: any) {
    await this.enforceActionPolicy('write_domain_data');
    const { additionalWorkers, expenses, extraWork, ...reportData } = report;
    const totalHours = this.calculateTotalHours(reportData.startTime, reportData.endTime, reportData.breakHours, reportData.manualTotalHours);

    // Mappatura robusta per le 4 categorie orarie del modello V3 flat-rate
    const oHours = reportData.ordinaryHours !== undefined
      ? Number(reportData.ordinaryHours)
      : Math.max(0, totalHours - (reportData.overtimeHours || 0) - (reportData.festiveHours || 0) - (reportData.nightHours || 0));

    const newReport: any = {
      project_id: reportData.projectId,
      created_by: reportData.userId,
      date: reportData.date,
      start_time: this.formatForTime(reportData.startTime),
      end_time: this.formatForTime(reportData.endTime),
      break_hours: reportData.breakHours,
      total_hours: totalHours,
      completed_quantity: reportData.completedQuantity ?? null,
      manual_total_hours: reportData.manualTotalHours !== undefined ? reportData.manualTotalHours : null,
      description: reportData.description,
      ...(reportData.completedActivities !== undefined ? { completed_activities: reportData.completedActivities } : {}),
      "Notes": reportData.notes,
      travel_notes: reportData.travelNotes || reportData.notes || null,
      activity_type: reportData.activityType || 'work',
      ordinary_hours: oHours,
      overtime_hours: reportData.overtimeHours || 0,
      festive_hours: reportData.festiveHours || 0,
      night_hours: reportData.nightHours || 0,
      invoice_status: reportData.invoiceStatus || 'Pending',
      company_id: this.requireCompanyId(),
      created_at: new Date().toISOString()
    };

    if (id) {
      delete newReport.created_at;
      if (reportData.invoiceStatus === undefined) delete newReport.invoice_status;
    }
    const createdReportId = id;
    let expensesToSave: any[] | null = expenses === undefined && id ? null : [];
    let workersToSave: any[] | null = additionalWorkers === undefined && id ? null : [];

    // Salva le spese
    if (expenses && expenses.length > 0) {
      const expensesToAdd = expenses.map((e: any) => ({
        company_id: this.requireCompanyId(),
        rapportino_id: createdReportId,
        worker_id: e.type === 'CANTIERE' ? null : (e.workerId || reportData.userId),
        created_by: reportData.userId, // Audit tracciabilità
        type: e.type && ['CANTIERE', 'RIMBORSO', 'KM'].includes(e.type.toUpperCase()) ? e.type.toUpperCase() : 'CANTIERE',
        description: e.description || e.notes || '',
        amount: Number(e.amount) || 0,
        km: (e.type?.toUpperCase() === 'KM' && e.km && Number(e.km) > 0) ? Number(e.km) : null,
        category: e.category || 'other',
        vat_rate: e.vatRate != null ? Number(e.vatRate) : 0,
        is_billable: e.isBillable || false,
        billable_amount: e.billableAmount != null ? Number(e.billableAmount) : null
      }));
      expensesToSave = expensesToAdd;
    }

    if (additionalWorkers && additionalWorkers.length > 0) {
      const workersToAdd = additionalWorkers.map((aw: any) => {
        const hours = this.calculateTotalHours(aw.startTime, aw.endTime, aw.breakHours, aw.manualTotalHours);
        const awOHours = aw.ordinaryHours !== undefined
          ? Number(aw.ordinaryHours)
          : Math.max(0, hours - (aw.overtimeHours || 0) - (aw.festiveHours || 0) - (aw.nightHours || 0));

        return {
          rapportino_id: createdReportId,
          worker_id: aw.userId,
          startTime: this.formatForTimestamp(reportData.date, aw.startTime),
          endTime: this.formatForTimestamp(reportData.date, aw.endTime),
          breakHours: aw.breakHours,
          hours: hours,
          completed_quantity: aw.completedQuantity ?? null,
          manual_total_hours: aw.manualTotalHours !== undefined ? aw.manualTotalHours : null,
          ordinary_hours: awOHours,
          overtime_hours: aw.overtimeHours || 0,
          festive_hours: aw.festiveHours || 0,
          night_hours: aw.nightHours || 0,
          hourly_rate: 0,
          total_cost: 0,
          person_name: aw.personName || '',
          person_role: aw.personRole || '',
          membership_type: aw.membershipType || 'Interno',
          subcontractor_id: aw.subcontractorId || null,
          is_manual_override: aw.manualTotalHours !== undefined && aw.manualTotalHours !== null
        };
      });
      workersToSave = workersToAdd;
    }

    const args = { p_report_id: id, p_company_id: this.requireCompanyId(), p_report: newReport,
      p_expenses: expensesToSave, p_workers: workersToSave };
    const role = await this.companyRole();
    const worker = ['operator','worker'].includes(role);
    if (worker && id) throw new Error('Workers cannot edit submitted reports');
    const { data, error } = worker
      ? await supabase.rpc('jr2_worker_save_report', { p_company_id: args.p_company_id, p_report: newReport, p_expenses: expensesToSave || [], p_extras: extraWork || [] })
      : role==='supervisor' ? await supabase.rpc('jr2_supervisor_save_report',{...args,p_extras:extraWork??null})
      : extraWork === undefined
        ? await supabase.rpc('save_report_atomic', args)
        : await supabase.rpc('jr2_save_report_with_extras', { ...args, p_extras: extraWork });
    // Do not fall back to separate writes: that would reintroduce partial saves.
    if (error) throw error;
    if (!data?.id) throw new Error('Report save returned no report');
    return this.mapSupabaseReport(data);
  }

  async addReport(report: any) {
    return this.saveReportAtomic(null, report);
  }

  async deleteReports(ids: string[]) {
    if (!ids || ids.length === 0) return;
    const compId = this.requireCompanyId();

    // First verify all IDs belong to this company
    const { data: validReports } = await supabase
      .from('reports')
      .select('id')
      .in('id', ids)
      .eq('company_id', compId);

    const validIds = validReports?.map(r => r.id) || [];
    if (validIds.length === 0) return;
    if (validIds.length !== ids.length) {
      throw new Error('Some reports do not belong to this company');
    }

    // 1. First delete from rapportini_workers (using rapportino_id)
    const { error: workersError } = await supabase
      .from('rapportini_workers')
      .delete()
      .in('rapportino_id', validIds);

    if (workersError) {
      console.error('Error deleting report workers:', workersError);
      throw workersError;
    }

    // 2. Then delete from reports
    const { error: reportsError } = await supabase
      .from('reports')
      .delete()
      .in('id', validIds)
      .eq('company_id', compId);

    if (reportsError) {
      console.error('Error deleting reports:', reportsError);
      throw reportsError;
    }
  }

  async updateReport(id: string, updates: any) {
    return this.saveReportAtomic(id, updates);
  }

  async bulkUpdateInvoiceStatus(reportIds: string[], newStatus: string) {
    if (!reportIds || reportIds.length === 0) return;
    const compId = this.requireCompanyId();
    const { error } = await supabase.from('reports')
      .update({ invoice_status: newStatus })
      .in('id', reportIds)
      .eq('company_id', compId);
    if (error) throw error;
  }

  async deleteReport(id: string) {
    await this.enforceActionPolicy('write_domain_data');
    const compId = this.requireCompanyId();
    // 1. Delete associated workers first to avoid foreign key constraints
    // We check company_id on reports to ensure it belongs to the tenant
    const { data: report } = await supabase.from('reports').select('id').eq('id', id).eq('company_id', compId).single();
    if (!report) throw new Error("Report not found or access denied");

    await supabase.from('rapportini_workers').delete().eq('rapportino_id', id);

    // 2. Delete the main report
    const { error } = await supabase.from('reports').delete().eq('id', id).eq('company_id', compId);
    if (error) throw error;
  }

  async getProjectBillingSummary(
    startDate?: string,
    endDate?: string,
    clientId?: string,
    projectId?: string
  ): Promise<any[]> {
    await this.checkAuthSession();
    const compId = this.requireCompanyId();

    const sDate = startDate || '1970-01-01';
    const eDate = endDate || '2099-12-31';

    const { data, error } = await supabase.rpc('get_project_billing_summary', {
      p_company_id: compId,
      p_start_date: sDate,
      p_end_date: eDate,
      p_client_id: clientId || null,
      p_project_id: projectId || null
    });

    if (error) {
      console.error('Error in get_project_billing_summary RPC:', error);
      throw error;
    }

    return (data || []).map((row: any) => ({
      projectId: row.project_id,
      projectTitle: row.project_title,
      hourlyRate: Number(row.hourly_rate) || 0,
      totalOrdinaryHours: Number(row.total_ordinary_hours) || 0,
      totalOvertimeHours: Number(row.total_overtime_hours) || 0,
      totalFestiveHours: Number(row.total_festive_hours) || 0,
      totalNightHours: Number(row.total_night_hours) || 0,
      totalHours: Number(row.total_hours) || 0,
      totalBilledAmount: Number(row.total_billed_amount) || 0
    }));
  }

  async getProjectBillingTotals(
    startDate?: string,
    endDate?: string,
    clientId?: string,
    projectId?: string
  ): Promise<any> {
    await this.checkAuthSession();
    const compId = this.requireCompanyId();

    const sDate = startDate || '1970-01-01';
    const eDate = endDate || '2099-12-31';

    const { data, error } = await supabase.rpc('get_project_billing_totals', {
      p_company_id: compId,
      p_start_date: sDate,
      p_end_date: eDate,
      p_client_id: clientId || null,
      p_project_id: projectId || null
    });

    if (error) {
      console.error('Error in get_project_billing_totals RPC:', error);
      throw error;
    }

    const row = (data && data[0]) || {};
    return {
      totalOrdinaryHours: Number(row.total_ordinary_hours) || 0,
      totalOvertimeHours: Number(row.total_overtime_hours) || 0,
      totalFestiveHours: Number(row.total_festive_hours) || 0,
      totalNightHours: Number(row.total_night_hours) || 0,
      totalHours: Number(row.total_hours) || 0,
      totalBilledAmount: Number(row.total_billed_amount) || 0
    };
  }

    async getSummary(dateFrom?: string, dateTo?: string, sources?: { reports: any[]; projects: any[]; clients: any[]; workers: any[] }): Promise<ReportSummary[]> {
      await this.checkAuthSession();
      const workerRole = !(await this.canReadFinance());

      const [reports, projects, clients, workers] = sources ? [sources.reports, sources.projects, sources.clients, sources.workers] : await Promise.all([
        this.getReports(),
        this.getProjects(),
        this.getClients(),
        this.getUsers()
      ]);

      const projectMap = new Map<string, any>(projects.map((p: any) => [p.id, p]));
      const clientMap = new Map<string, any>(clients.map((c: any) => [c.id, c]));
      const workerMap = new Map<string, any>(workers.map((w: any) => [w.id, w]));

      const fixedEntries = fixedCostEntries(reports);
      const visitEntries = visitCostEntries(reports);
      return reports.filter((r: any) => (!dateFrom || r.date >= dateFrom) && (!dateTo || r.date <= dateTo)).flatMap((r: any) => {
        const project = projectMap.get(r.projectId);
        const client = clientMap.get(project?.clientId);
        const sellingPrice = Number(project?.sellingPrice) || Number(project?.hourlyRate) || 0;

        const summaries = [];

        const user = workerMap.get(r.userId);
        const reportOvertimeHours = r.overtimeHours || 0;
        const isReportInternal = r.activityType !== 'work' || project?.isInternal;

        const reportExpenses = Array.isArray(r.expenses)
          ? r.expenses.reduce((sum: number, e: any) => sum + (Number(e.amount) || 0), 0)
          : 0;

        // Billing Engine: delega tutto il calcolo al guardrail finanziario
        const terms = getWorkerCompensation(project, r.userId);
        const recognizeFixedCost = fixedEntries.has(r.id + '_main');
        const recognizeVisitCost = visitEntries.has(r.id + '_main');
        const financials = calculateFinancials({
          compensation: terms,
          completedQuantity: r.completedQuantity,
          recognizeFixedCost,
          recognizeVisitCost,
          totalHours: r.totalHours || 0,
          overtimeHours: reportOvertimeHours,
          totalExpenses: reportExpenses,
          isInternal: isReportInternal,
          sellingPrice: Number(project?.sellingPrice) || Number(project?.hourlyRate) || 0,
          hourlyCost: terms.hourlyRate ?? (Number(user?.hourlyRate) || 0),
          overtimeCost: Number(user?.overtimeHourlyRate) || 0,
          extraCost: Number(user?.extraCost) || 0,
          isSubcontractor: !!user?.subcontractorId
        });

        summaries.push({
          id: r.id + '_main',
          ...compensationSummary(terms, r.completedQuantity, terms.method === 'PER_VISIT' ? recognizeVisitCost : recognizeFixedCost),
          reportId: r.id,
          date: r.date,
          projectName: project?.name || 'Sconosciuto',
          projectId: project?.id,
          projectStatus: project?.status || 'Attivo',
          financialAgreement: project?.financialAgreement,
          clientName: client?.name || 'Sconosciuto',
          clientId: project?.clientId,
          userName: user?.name || 'Sconosciuto',
          userId: r.userId,
          startTime: r.startTime,
          endTime: r.endTime,
          breakHours: r.breakHours,
          subcontractorId: user?.subcontractorId || null,
          totalHours: r.totalHours,
          overtimeHours: reportOvertimeHours,
          festiveHours: r.festiveHours || 0,
          nightHours: r.nightHours || 0,
          totalExpenses: reportExpenses,
          expenses: r.expenses || [],
          invoiceStatus: r.invoiceStatus,
          exportStatus: r.exportStatus || 'new',
          notes: r.notes || '',
          description: r.description,
          revenue: financials.revenue,
          hourlyRevenue: isReportInternal ? 0 : sellingPrice,
          cost: financials.cost,
          overtimeCost: Number(user?.overtimeHourlyRate) || 0,
          hourlyCost: terms.hourlyRate ?? (Number(user?.hourlyRate) || 0),
          personnelCost: financials.personnelCost,
          subcontractorCost: financials.subcontractorCost,
          activityType: r.activityType || 'work',
          isInternal: project?.isInternal || false,
          margin: financials.margin,
          createdAt: r.createdAt
        });

        const additionalWorkers = r.additionalWorkers || [];
        additionalWorkers.forEach((aw: any, idx: number) => {
          const awUser = workerMap.get(aw.userId);
          const awOvertimeHours = aw.overtimeHours || 0;

          // Revenue calculations are handled inside awFinancials
          // Billing Engine per gli AW
          const awTerms = getWorkerCompensation(project, aw.userId);
          const awRecognized = fixedEntries.has(r.id + '_aw_' + idx);
          const awVisitRecognized = visitEntries.has(r.id + '_aw_' + idx);
          const awFinancials = calculateFinancials({
            compensation: awTerms,
            completedQuantity: aw.completedQuantity,
            recognizeFixedCost: awRecognized,
            recognizeVisitCost: awVisitRecognized,
            totalHours: aw.totalHours || 0,
            overtimeHours: awOvertimeHours,
            totalExpenses: 0,
            isInternal: isReportInternal,
            sellingPrice: sellingPrice,
            hourlyCost: awTerms.hourlyRate ?? (Number(awUser?.hourlyRate) || 0),
            overtimeCost: Number(awUser?.overtimeHourlyRate) || 0,
            extraCost: Number(awUser?.extraCost) || 0,
            isSubcontractor: !!awUser?.subcontractorId
          });

          summaries.push({
            id: r.id + '_aw_' + idx,
            ...compensationSummary(awTerms, aw.completedQuantity, awTerms.method === 'PER_VISIT' ? awVisitRecognized : awRecognized),
            reportId: r.id,
            date: r.date,
            projectName: project?.name || 'Sconosciuto',
            projectId: project?.id,
            projectStatus: project?.status || 'Attivo',
            financialAgreement: project?.financialAgreement,
            clientName: client?.name || 'Sconosciuto',
            clientId: project?.clientId,
            userName: awUser?.name || aw.personName || 'Sconosciuto',
            userId: aw.userId,
            startTime: aw.startTime,
            endTime: aw.endTime,
            breakHours: aw.breakHours,
            subcontractorId: awUser?.subcontractorId || null,
            totalHours: aw.totalHours,
            overtimeHours: awOvertimeHours,
            festiveHours: aw.festiveHours || 0,
            nightHours: aw.nightHours || 0,
            totalExpenses: 0,
            expenses: [],
            invoiceStatus: r.invoiceStatus,
            exportStatus: r.exportStatus || 'new',
            notes: r.notes || '',
            description: aw.description || r.description,
            revenue: awFinancials.revenue,
            hourlyRevenue: isReportInternal ? 0 : sellingPrice,
            cost: awFinancials.cost,
            overtimeCost: Number(awUser?.overtimeHourlyRate) || 0,
            hourlyCost: awTerms.hourlyRate ?? (Number(awUser?.hourlyRate) || 0),
            personnelCost: awFinancials.personnelCost,
            subcontractorCost: awFinancials.subcontractorCost,
            activityType: r.activityType || 'work',
            isInternal: project?.isInternal || false,
            margin: awFinancials.margin,
            createdAt: r.createdAt
          });
        });

        // Extra hours are separate rows: they add to worked hours without being
        // billed again at the project's ordinary hourly rate.
        (r.extraWork || []).forEach((extra: ExtraWork) => {
          allocateExtraWork(workerRole ? { ...extra, status: 'PENDING' } : extra, r.userId).forEach((allocation, index) => {
            const worker = workerMap.get(allocation.workerId);
            const subcontracted = !!worker?.subcontractorId;
            const cost = allocation.compensation ?? 0;
            const revenue = isReportInternal ? 0 : allocation.revenue;
            summaries.push({
              id: `${r.id}_extra_${extra.id}_${index}`, reportId: r.id,
              isExtraWork: true, extraWorkStatus: extra.status,
              extraCompensationUndecided: extra.workers.length > 0 && allocation.compensation == null,
              date: r.date, projectId: r.projectId, projectName: project?.name || 'Sconosciuto',
              clientId: project?.clientId, clientName: client?.name || 'Sconosciuto',
              userId: allocation.workerId, userName: worker?.name || 'Sconosciuto',
              subcontractorId: worker?.subcontractorId || null,
              description: extra.description, notes: '', totalHours: allocation.hours,
              overtimeHours: 0, festiveHours: 0, nightHours: 0, totalExpenses: 0,
              expenses: [], revenue, cost, personnelCost: subcontracted ? 0 : cost,
              subcontractorCost: subcontracted ? cost : 0, overtimeCost: 0,
              margin: revenue - cost, activityType: r.activityType || 'work',
              isInternal: !!project?.isInternal, financialAgreement: project?.financialAgreement,
              invoiceStatus: r.invoiceStatus, exportStatus: r.exportStatus || 'new', createdAt: r.createdAt
            });
          });
        });

        return summaries;
      }).sort((a: any, b: any) => new Date(b.date).getTime() - new Date(a.date).getTime());
    }

      // METODI EXPORT TRACKING

      async markReportsAsExported(reportIds: string[]) {
        if (!reportIds || reportIds.length === 0) return;
        await this.checkAuthSession();
        const compId = this.requireCompanyId();

        const { error } = await supabase
          .from('reports')
          .update({ export_status: 'exported' })
          .in('id', reportIds)
          .eq('company_id', compId);

        if (error) throw error;
      }

      async toggleReportExportStatus(reportId: string, status: 'new' | 'exported') {
        await this.checkAuthSession();
        const compId = this.requireCompanyId();

        const { error } = await supabase
          .from('reports')
          .update({ export_status: status })
          .eq('id', reportId)
          .eq('company_id', compId);

        if (error) throw error;
      }

}

export const db = new DBService();

