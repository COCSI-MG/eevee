/** Portable student-facing contracts. Integrity evidence belongs to the host. */
export type RuntimeTemplate = 'python' | 'node' | 'react';
export type WorkspaceState = 'starting' | 'running' | 'stopping' | 'stopped' | 'error';
export interface ProjectActivityDraft {
  id?: number; classId: number; title: string; description: string;
  runtime: RuntimeTemplate; files: Record<string,string>; grading: 'practice' | 'tests';
  testCode: string; dependencies: string; maxAttempts: number;
  startDate: string | null; dueDate: string | null;
}
export interface WorkspaceAssignment {
  id: number; classId: number; title: string; description: string;
  workerType: string; runtime: RuntimeTemplate | null; boilerplate?: string;
  dueDate?: string | null; maxAttempts: number;
}
export interface WorkspaceView {
  id: string; assignmentId: number; template: RuntimeTemplate; state: WorkspaceState;
  createdAt: number; updatedAt: number; checkpointAt: number | null;
  revision: number; pendingCheckpoint: boolean;
}
export interface SubmissionView { snapshotId: string; revision: number; kind: 'submission' | 'preview'; result: unknown; }
export const WORKSPACE_BASE_PATH = '/ninetails';
export function requirePositiveId(value: unknown): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 1) throw new TypeError('Invalid resource');
  return value;
}
export function workspaceScope(userId: number, assignmentId: number): string {
  return `eevee-u${requirePositiveId(userId)}-a${requirePositiveId(assignmentId)}`;
}
export function runtimeForWorker(workerType: string): RuntimeTemplate | null {
  switch (workerType) {
    case 'python_default': return 'python';
    case 'node_default': case 'javascript_default': return 'node';
    case 'node_reactjs_cypress': return 'react';
    default: return null;
  }
}
export function assertSourcePath(value: string): void {
  if (!value || value.length > 240 || /[\\\x00-\x1f:]/.test(value) || value.split('/').some(part => !part || part === '.' || part === '..')) throw new TypeError('Unsafe source path');
}
export function validateSourceFiles(value: unknown, limits = { maxFiles: 100, maxFileBytes: 1024 * 1024, maxProjectBytes: 5 * 1024 * 1024 }): Record<string, string> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new TypeError('Invalid source files');
  const result: Record<string, string> = Object.create(null);
  const entries = Object.entries(value);
  if (entries.length > limits.maxFiles) throw new TypeError('Too many files');
  let total = 0;
  for (const [name, content] of entries) {
    assertSourcePath(name);
    if (typeof content !== 'string') throw new TypeError('Invalid source content');
    const bytes = new TextEncoder().encode(content).length;
    total += bytes;
    if (bytes > limits.maxFileBytes || total > limits.maxProjectBytes) throw new TypeError('Source exceeds limits');
    const parts = name.split('/');
    if (parts.slice(0, -1).some((_, i) => Object.hasOwn(value, parts.slice(0, i + 1).join('/')))) throw new TypeError('Conflicting source paths');
    result[name] = content;
  }
  return result;
}
/** Read existing plain source or the file map used by project assignments. */
export function decodeStarterFiles(source: string, defaultPath: string): Record<string, string> {
  assertSourcePath(defaultPath);
  let parsed: unknown;
  try { parsed = JSON.parse(source); } catch { return { [defaultPath]: source }; }
  if (parsed && typeof parsed === 'object' && !Array.isArray(parsed) && Object.keys(parsed).length && Object.values(parsed).every(value => typeof value === 'string'))
    return validateSourceFiles(parsed);
  return { [defaultPath]: source };
}
/** Keep old single-file storage compatible; encode projects only at the boundary. */
export function encodeStarterFiles(input: Record<string, string>, defaultPath: string): string {
  const files = validateSourceFiles(input), names = Object.keys(files);
  if (!names.length) throw new TypeError('O projeto precisa de pelo menos um arquivo.');
  return names.length === 1 && names[0] === defaultPath ? files[defaultPath]! : JSON.stringify(files);
}
export function createWorkspaceClient(fetcher: typeof fetch = fetch) {
  async function request<T>(resource: string, method = 'GET', body?: unknown): Promise<T> {
    const response = await fetcher(`${WORKSPACE_BASE_PATH}/api/${resource}`, {
      method, credentials: 'same-origin', cache: 'no-store',
      headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    if (!response.ok) {
      const details = await response.json().catch(() => null) as {message?:unknown} | null;
      const conflict = typeof details?.message === 'string' && details.message.length <= 500 ? details.message : 'Há uma versão ou sessão em conflito. Seu trabalho foi preservado.';
      const error = new Error(response.status === 401 ? 'Entre novamente para continuar.' : response.status === 409 ? conflict : 'Não foi possível concluir esta operação.');
      Object.assign(error, { status: response.status }); throw error;
    }
    return await response.json() as T;
  }
  const route = (id: number, action: string) => `assignments/${requirePositiveId(id)}/${action}`;
  return {
    catalog: () => request<{ assignments: WorkspaceAssignment[]; user: { userId: number; role: string } }>('catalog'),
    context: (id: number) => request<{ assignment: WorkspaceAssignment; workspace: WorkspaceView | null }>(route(id, 'context')),
    start: (id: number) => request<WorkspaceView>(route(id, 'workspace'), 'POST', {}),
    status: (id: number) => request<WorkspaceView | null>(route(id, 'workspace')),
    stop: (id: number) => request<WorkspaceView>(route(id, 'workspace'), 'DELETE', {}),
    checkpoint: (id: number) => request<{ revision: number; checkpointAt: number }>(route(id, 'checkpoint'), 'POST', {}),
    submit: (id: number, kind: 'submission' | 'preview', operationId: string = crypto.randomUUID()) => request<SubmissionView>(route(id, 'submit'), 'POST', { kind, operationId }),
    launch: (id: number, view: 'ide' | 'preview' | 'refresh' = 'ide') => request<{ url: string }>(route(id, 'launch'), 'POST', { view }),
    telemetry: (id: number, body: unknown) => request<{ accepted: true }>(route(id, 'telemetry'), 'POST', body),
  };
}
