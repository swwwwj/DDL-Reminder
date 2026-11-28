import { z } from 'zod';

export const taskInputSchema = z.object({
  title: z.string().trim().min(1, '请填写任务名称').max(200),
  course: z.string().trim().max(100),
  dueAt: z.string().datetime({ offset: true }).nullable(),
  importance: z.enum(['normal', 'high', 'critical']),
  estimatedHours: z.number().min(0).max(1000),
  notes: z.string().max(5000),
});
export const taskSchema = taskInputSchema.extend({
  id: z.string().uuid(),
  completed: z.boolean(),
  source: z.enum(['manual', 'web']),
  sourceId: z.string().uuid().nullable(),
  sourceKey: z.string().max(4096).nullable(),
  sourceUrl: z.string().max(2048).nullable(),
  evidence: z.string().max(4000),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
  archived: z.boolean().default(false),
  submissionStatus: z.enum(['unknown', 'not-submitted', 'partial', 'submitted']).default('unknown'),
  submissionCheckedAt: z.string().datetime().nullable().default(null),
  completedAt: z.string().datetime().nullable().default(null),
});
export const httpsUrlSchema = z
  .string()
  .max(2048)
  .url()
  .refine((value) => {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password;
  }, '请使用不含账号密码的 HTTPS 地址');
export const sourceInputSchema = z.object({
  name: z.string().trim().min(1).max(100),
  url: httpsUrlSchema,
  course: z.string().trim().max(100),
  enabled: z.boolean(),
});
export const sourceSchema = sourceInputSchema.extend({
  id: z.string().uuid(),
  lastSyncedAt: z.string().datetime().nullable(),
  lastError: z.string().max(1000).nullable(),
  lastCount: z.number().int().min(0),
  courseCount: z.number().int().min(0).optional(),
  expiredCount: z.number().int().min(0).optional(),
  unknownCount: z.number().int().min(0).optional(),
  submittedCount: z.number().int().min(0).optional(),
  sessionStatus: z.enum(['unknown', 'active', 'expired', 'offline']).default('unknown'),
  sessionCheckedAt: z.string().datetime().nullable().default(null),
});
export const preferencesSchema = z.object({
  opacity: z.number().min(0.65).max(1),
  alwaysOnTop: z.boolean(),
  launchAtLogin: z.boolean(),
  notifications: z.boolean(),
  syncMinutes: z.number().int().min(5).max(120),
  mode: z.enum(['app', 'desktop']).default('app'),
});
export const stateSchema = z.object({
  version: z.literal(1),
  tasks: z.array(taskSchema).max(10000),
  sources: z.array(sourceSchema).max(50),
  preferences: preferencesSchema,
  notificationLedger: z.record(z.string(), z.string()).default({}),
  bounds: z
    .object({ x: z.number(), y: z.number(), width: z.number(), height: z.number() })
    .optional(),
  desktopDisplayId: z.number().optional(),
});
export type TaskInput = z.infer<typeof taskInputSchema>;
export type Task = z.infer<typeof taskSchema>;
export type SubmissionStatus = Task['submissionStatus'];
export type SourceInput = z.infer<typeof sourceInputSchema>;
export type Source = z.infer<typeof sourceSchema>;
export type Preferences = z.infer<typeof preferencesSchema>;
export type AppState = z.infer<typeof stateSchema>;
export type ViewState = Omit<AppState, 'notificationLedger' | 'bounds'> & { testMode: boolean };
export interface Candidate {
  key: string;
  title: string;
  course: string;
  dueAt: string | null;
  evidence: string;
  url: string;
  submissionStatus?: SubmissionStatus;
}
export interface PortalCourse {
  id: string;
  name: string;
}
export interface SyncProgress {
  completed: number;
  total: number;
  course: string;
}
export interface PageSnapshot {
  title: string;
  url: string;
  loginRequired: boolean;
  rows: { text: string; title: string; url: string; submissionStatus?: SubmissionStatus }[];
}
export interface DesktopApi {
  getState(): Promise<ViewState>;
  saveTask(input: TaskInput, id?: string): Promise<ViewState>;
  completeTask(id: string, completed: boolean): Promise<ViewState>;
  deleteTask(id: string): Promise<ViewState>;
  openSource(id?: string): Promise<void>;
  sync(): Promise<ViewState>;
  setPreferences(input: Preferences): Promise<ViewState>;
  setMode(mode: Preferences['mode']): Promise<ViewState>;
  setDialogOpen(open: boolean): Promise<void>;
  exportData(): Promise<boolean>;
  importData(): Promise<ViewState | null>;
  openTaskSource(id: string): Promise<void>;
  windowAction(action: 'hide' | 'minimize' | 'maximize'): Promise<void>;
  onState(listener: (state: ViewState) => void): () => void;
  onSync(listener: (syncing: boolean) => void): () => void;
  onProgress(listener: (progress: SyncProgress) => void): () => void;
}
export function initialState(): AppState {
  return {
    version: 1,
    tasks: [],
    sources: [],
    preferences: {
      opacity: 1,
      alwaysOnTop: false,
      launchAtLogin: false,
      notifications: true,
      syncMinutes: 15,
      mode: 'app',
    },
    notificationLedger: {},
  };
}
