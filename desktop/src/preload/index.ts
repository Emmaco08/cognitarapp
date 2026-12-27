import { contextBridge, ipcRenderer } from "electron";

export interface CogniTaraDesktopBridge {
  getBootstrapState: () => Promise<any>;
  getTelemetry: () => Promise<any>;
  getLicenseStatus: () => Promise<any>;
  activateLicenseKey: (licenseKey: string) => Promise<any>;
  importLicenseFile: () => Promise<any>;
  startTrialLicense: (schoolName?: string) => Promise<any>;
  checkInLicense: () => Promise<any>;
  recheckLicense: () => Promise<any>;
  repairCorruptVault: () => Promise<any>;
  activateCloudLicense: (licenseKey?: string) => Promise<any>;
  startServer: () => Promise<any>;
  stopServer: () => Promise<any>;
  extendExam: (examId: number, examType: string, minutes: number) => Promise<any>;
  pauseAllExams: () => Promise<any>;
  resumeAttempt: (attemptId: number, examType: string) => Promise<any>;
  listBackups: () => Promise<any>;
  createHotBackup: (kind?: string) => Promise<any>;
  restoreBackup: (filename: string) => Promise<any>;
  deleteLocalBackup: (filename: string) => Promise<any>;
  chooseBackupDir: () => Promise<any>;
  // Cloud Exam Database Backups & Configurable Reminder
  listCloudBackups: () => Promise<any>;
  backupToCloudNow: (label?: string) => Promise<any>;
  restoreCloudBackup: (backupId: string) => Promise<any>;
  deleteCloudBackup: (backupId: string) => Promise<any>;
  // Online Exam Portal (portal.cognitara.net) Controls & Two-Way Sync
  getOnlinePortalStatus: () => Promise<any>;
  setOnlinePortalToggles: (patch: {
    online_portal_enabled?: boolean;
    online_teachers_enabled?: boolean;
    online_students_enabled?: boolean;
    online_portal_notice?: string;
  }) => Promise<any>;
  syncOnlinePortalNow: () => Promise<any>;
  pullOnlinePortalToDesktop: () => Promise<any>;
  // Legacy School Database (exam.db) Migration Import
  pickAndInspectLegacyDb: () => Promise<any>;
  importLegacyDb: (payload: { file_path: string; preserve_current_admin?: boolean; force?: boolean }) => Promise<any>;
  saveSchoolProfile: (payload: {
    school_name: string;
    school_motto: string;
    academic_session: string;
    current_term: string;
    logo_data_url?: string | null;
    remove_logo?: boolean;
  }) => Promise<any>;
  saveSuperAdmin: (payload: {
    full_name: string;
    username: string;
    password: string;
    recovery_codes: string[];
  }) => Promise<any>;
  completeOnboarding: (payload: { selectedLanIp?: string }) => Promise<any>;
  getSettings: () => Promise<any>;
  updateSettings: (partial: Record<string, unknown>) => Promise<any>;
  refreshNetwork: () => Promise<any>;
  selectLanIp: (ip: string) => Promise<any>;
  allowWindowsFirewall: () => Promise<any>;
  windowAction: (action: "minimize" | "maximize" | "close") => Promise<any>;
  setWindowMode: (mode: "boot" | "studio") => Promise<void>;
  openExternal: (url: string) => Promise<void>;
  openWindowsDateSettings: () => Promise<void>;
  exportDataBackup: () => Promise<any>;
  // Direct In-App Auto-Updates (Delta Patch + HQ Policy)
  getUpdateState: () => Promise<any>;
  getUpdatePolicy: () => Promise<any>;
  checkForUpdates: () => Promise<any>;
  downloadUpdate: () => Promise<any>;
  cancelUpdateDownload: () => Promise<any>;
  installUpdateNow: () => Promise<any>;
  installViaSetup: () => Promise<any>;
  // v2.9.0 Redeem Codes, Admin-Controlled Single-Use Trial & HQ Error Reports
  redeemLicenseCode: (payload: { code: string; school_name?: string; email?: string }) => Promise<any>;
  checkTrialEligibility: () => Promise<any>;
  claimHqTrial: (schoolName?: string) => Promise<any>;
  submitErrorReport: (payload: {
    category?: string;
    subject: string;
    description: string;
    include_diagnostics?: boolean;
  }) => Promise<any>;
  // CogniTara Cloud Auth (Neon + Vercel + Offline Cache)
  getCloudSession: () => Promise<any>;
  cloudSignUp: (payload: {
    full_name?: string;
    school_name: string;
    email: string;
    password: string;
    phone?: string;
  }) => Promise<any>;
  cloudRequestReset: (email: string) => Promise<{ok: boolean; message: string}>;
  cloudConfirmReset: (payload: {email: string; code: string; new_password: string}) => Promise<{ok: boolean; message: string}>;
  cloudSignIn: (payload: { email: string; password: string }) => Promise<any>;
  cloudSync: () => Promise<any>;
  cloudSignOut: () => Promise<any>;
  cloudVerifyOtp: (payload: { email: string; code: string; purpose?: string; challenge_token?: string }) => Promise<any>;
  cloudResendOtp: (payload: { email: string; purpose?: string; challenge_token?: string }) => Promise<any>;
  // In-App School Reviews & Post-Stop Improvement Feedback
  getMySchoolReview: () => Promise<any>;
  submitSchoolReview: (payload: {
    rating: number;
    headline?: string;
    body: string;
    author_name?: string;
    author_role?: string;
    city_state?: string;
  }) => Promise<any>;
  getFeedbackState: () => Promise<any>;
  updateFeedbackState: (patch: {
    hasRated?: boolean;
    lastPromptAt?: number;
    totalStops?: number;
    stopsSincePrompt?: number;
    lastImproveAt?: number;
  }) => Promise<any>;
  submitAppFeedback: (payload: {
    category?: string;
    message: string;
    school_name?: string;
    author_name?: string;
    author_email?: string;
  }) => Promise<any>;
  // Main-to-renderer push subscriptions
  onServerStateChanged: (cb: (state: string) => void) => () => void;
  onLicenseLockTriggered: (cb: (license: any) => void) => () => void;
  onUpdateStatusChanged: (cb: (status: any) => void) => () => void;
  onBackupStage: (cb: (stage:string) => void) => () => void;
  onCloudSessionChanged: (cb: (session: any) => void) => () => void;
  onWindowMaximizedChanged: (cb: (maximized: boolean) => void) => () => void;
}

const api: CogniTaraDesktopBridge = {
  getBootstrapState: () => ipcRenderer.invoke("studio:bootstrap"),
  getTelemetry: () => ipcRenderer.invoke("studio:telemetry"),
  getLicenseStatus: () => ipcRenderer.invoke("license:status"),
  activateLicenseKey: (licenseKey) => ipcRenderer.invoke("license:activateKey", licenseKey),
  importLicenseFile: () => ipcRenderer.invoke("license:importFile"),
  startTrialLicense: (schoolName) => ipcRenderer.invoke("license:startTrial", schoolName),
  checkInLicense: () => ipcRenderer.invoke("license:checkIn"),
  recheckLicense: () => ipcRenderer.invoke("license:recheck"),
  repairCorruptVault: () => ipcRenderer.invoke("license:repairVault"),
  activateCloudLicense: (licenseKey) => ipcRenderer.invoke("cloud:activateLicense", licenseKey),
  startServer: () => ipcRenderer.invoke("server:start"),
  stopServer: () => ipcRenderer.invoke("server:stop"),
  extendExam: (examId, examType, minutes) =>
    ipcRenderer.invoke("live:extend", { exam_id: examId, exam_type: examType, minutes }),
  pauseAllExams: () => ipcRenderer.invoke("live:pauseAll"),
  resumeAttempt: (attemptId, examType) =>
    ipcRenderer.invoke("live:resume", { attempt_id: attemptId, exam_type: examType }),
  listBackups: () => ipcRenderer.invoke("backups:list"),
  createHotBackup: (kind = "manual") => ipcRenderer.invoke("backups:create", kind),
  restoreBackup: (filename) => ipcRenderer.invoke("backups:restore", filename),
  deleteLocalBackup: (filename) => ipcRenderer.invoke("backups:delete", filename),
  chooseBackupDir: () => ipcRenderer.invoke("backups:chooseDir"),
  listCloudBackups: () => ipcRenderer.invoke("cloudBackups:list"),
  backupToCloudNow: (label) => ipcRenderer.invoke("cloudBackups:uploadNow", label),
  restoreCloudBackup: (backupId) => ipcRenderer.invoke("cloudBackups:restore", backupId),
  deleteCloudBackup: (backupId) => ipcRenderer.invoke("cloudBackups:delete", backupId),
  getOnlinePortalStatus: () => ipcRenderer.invoke("portal:getStatus"),
  setOnlinePortalToggles: (patch) => ipcRenderer.invoke("portal:setToggles", patch),
  syncOnlinePortalNow: () => ipcRenderer.invoke("portal:syncNow"),
  pullOnlinePortalToDesktop: () => ipcRenderer.invoke("portal:pullOnlineToDesktop"),
  pickAndInspectLegacyDb: () => ipcRenderer.invoke("legacyDb:pickAndInspect"),
  importLegacyDb: (payload) => ipcRenderer.invoke("legacyDb:import", payload),
  saveSchoolProfile: (payload) => ipcRenderer.invoke("setup:school", payload),
  saveSuperAdmin: (payload) => ipcRenderer.invoke("setup:superadmin", payload),
  completeOnboarding: (payload) => ipcRenderer.invoke("setup:complete", payload),
  getSettings: () => ipcRenderer.invoke("settings:get"),
  updateSettings: (partial) => ipcRenderer.invoke("settings:update", partial),
  refreshNetwork: () => ipcRenderer.invoke("network:refresh"),
  selectLanIp: (ip) => ipcRenderer.invoke("network:selectIp", ip),
  allowWindowsFirewall: () => ipcRenderer.invoke("network:allowFirewall"),
  windowAction: (action) => ipcRenderer.invoke("window:action", action),
  setWindowMode: (mode) => ipcRenderer.invoke("window:setMode", mode),
  openExternal: (url) => ipcRenderer.invoke("shell:openExternal", url),
  openWindowsDateSettings: () => ipcRenderer.invoke("shell:dateSettings"),
  exportDataBackup: () => ipcRenderer.invoke("backups:exportAndOpen"),
  getUpdateState: () => ipcRenderer.invoke("updater:getState"),
  getUpdatePolicy: () => ipcRenderer.invoke("updater:getPolicy"),
  checkForUpdates: () => ipcRenderer.invoke("updater:check"),
  downloadUpdate: () => ipcRenderer.invoke("updater:download"),
  cancelUpdateDownload: () => ipcRenderer.invoke("updater:cancel"),
  installUpdateNow: () => ipcRenderer.invoke("updater:install"),
  installViaSetup: () => ipcRenderer.invoke("updater:installViaSetup"),
  redeemLicenseCode: (payload) => ipcRenderer.invoke("cloud:redeemCode", payload),
  checkTrialEligibility: () => ipcRenderer.invoke("cloud:checkTrial"),
  claimHqTrial: (schoolName) => ipcRenderer.invoke("cloud:claimTrial", schoolName),
  submitErrorReport: (payload) => ipcRenderer.invoke("support:reportError", payload),
  getCloudSession: () => ipcRenderer.invoke("cloud:getSession"),
  cloudSignUp: (payload) => ipcRenderer.invoke("cloud:signUp", payload),
  cloudRequestReset: (email) => ipcRenderer.invoke("cloud:requestReset", email),
  cloudConfirmReset: (payload) => ipcRenderer.invoke("cloud:confirmReset", payload),
  cloudSignIn: (payload) => ipcRenderer.invoke("cloud:signIn", payload),
  cloudVerifyOtp: (payload) => ipcRenderer.invoke("cloud:verifyOtp", payload),
  cloudResendOtp: (payload) => ipcRenderer.invoke("cloud:resendOtp", payload),
  cloudSync: () => ipcRenderer.invoke("cloud:sync"),
  cloudSignOut: () => ipcRenderer.invoke("cloud:signOut"),
  getMySchoolReview: () => ipcRenderer.invoke("reviews:mine"),
  submitSchoolReview: (payload) => ipcRenderer.invoke("reviews:submit", payload),
  getFeedbackState: () => ipcRenderer.invoke("feedback:getState"),
  updateFeedbackState: (patch) => ipcRenderer.invoke("feedback:updateState", patch),
  submitAppFeedback: (payload) => ipcRenderer.invoke("feedback:submit", payload),
  onServerStateChanged: (cb) => {
    const listener = (_evt: Electron.IpcRendererEvent, state: string) => cb(state);
    ipcRenderer.on("server:stateChanged", listener);
    return () => ipcRenderer.removeListener("server:stateChanged", listener);
  },
  onLicenseLockTriggered: (cb) => {
    const listener = (_evt: Electron.IpcRendererEvent, lic: any) => cb(lic);
    ipcRenderer.on("license:locked", listener);
    return () => ipcRenderer.removeListener("license:locked", listener);
  },
  onUpdateStatusChanged: (cb) => {
    const listener = (_evt: Electron.IpcRendererEvent, status: any) => cb(status);
    ipcRenderer.on("updater:statusChanged", listener);
    return () => ipcRenderer.removeListener("updater:statusChanged", listener);
  },
  onBackupStage: (cb) => {
    const listener = (_evt: Electron.IpcRendererEvent, stage:string) => cb(stage);
    ipcRenderer.on("cloudBackups:stage",listener);
    return () => ipcRenderer.removeListener("cloudBackups:stage",listener);
  },
  onCloudSessionChanged: (cb) => {
    const listener = (_evt: Electron.IpcRendererEvent, session: any) => cb(session);
    ipcRenderer.on("cloud:sessionChanged", listener);
    return () => ipcRenderer.removeListener("cloud:sessionChanged", listener);
  },
  onWindowMaximizedChanged: (cb) => {
    const listener = (_evt: Electron.IpcRendererEvent, maximized: boolean) => cb(Boolean(maximized));
    ipcRenderer.on("window:maximizedChanged", listener);
    return () => ipcRenderer.removeListener("window:maximizedChanged", listener);
  },
};

contextBridge.exposeInMainWorld("cognitaraDesktop", api);
