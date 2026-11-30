import { createPrincipal } from '@cocsi-mg/eevee-platform-auth';
import { projectActivitySummary, type ActivityContextV1 } from '@cocsi-mg/eevee-learning-module-contracts';
import { runtimeForWorker, requirePositiveId, workspaceScope, type WorkspaceAssignment } from '@cocsi-mg/eevee-learning-workspace';
import { boundedJson, trustedEndpoint } from './network.ts';
import { deny, type Actor, type Auth, type Context, type Host, type StorageGrant } from './types.ts';
export class EeveeHost implements Host {
  base: string; fetcher: typeof fetch; storageUrl?: string; localAllowed: boolean;
  constructor(options: { apiUrl: string; storageUrl?: string; localAllowed?: boolean; fetcher?: typeof fetch }) {
    this.base = trustedEndpoint(options.apiUrl, options.localAllowed).toString().replace(/\/$/, '');
    this.fetcher = options.fetcher ?? fetch; this.storageUrl = options.storageUrl;
    this.localAllowed = !!options.localAllowed;
    if (this.storageUrl) trustedEndpoint(this.storageUrl, options.localAllowed);
  }
  private async request<T>(auth: Auth, resource: string, method = 'GET', body?: unknown): Promise<T> {
    if (!auth || /[\r\n;]/.test(auth)) deny(401);
    const response = await this.fetcher(`${this.base}/${resource}`, {
      method, headers: { Cookie: `eevee_auth=${auth}`, 'Content-Type': 'application/json' },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(15000),
    });
    if (!response.ok) deny([400,401,403,404,409,422,423,429].includes(response.status) ? response.status : 502);
    return boundedJson<T>(response);
  }
  async authenticate(auth: Auth): Promise<Actor> {
    const value = await this.request<{ userId: number; role: Actor['role'] }>(auth, 'auth/me');
    requirePositiveId(value.userId);
    if (!['aluno', 'professor', 'admin'].includes(value.role)) deny(401);
    createPrincipal({ application: 'eevee', realm: 'eevee-platform' }, { subject: value.userId, roles: [value.role] });
    return { application: 'eevee', realm: 'eevee-platform', userId: value.userId, role: value.role };
  }
  async catalog(auth: Auth) {
    const user = await this.authenticate(auth);
    const values = await this.request<unknown[]>(auth, 'platform/activities/catalog?experience=ninetails');
    if (!Array.isArray(values)) deny(502);
    const assignments = values.map(value => {
      const activity=projectActivitySummary(value);
      if(activity.reference.providerId!=='assignments'||!activity.permittedExperiences.includes('ninetails'))deny(502);
      const workerType=(activity.capabilities.find(c=>c.startsWith('worker.'))??'').slice(7,-3).replaceAll('-','_');
      return {id:requirePositiveId(Number(activity.reference.activityId)),classId:requirePositiveId(Number(activity.classId)),title:activity.title,description:activity.description,workerType,runtime:runtimeForWorker(workerType),maxAttempts:activity.assessment.maxAttempts,dueDate:activity.availability.dueAt} satisfies WorkspaceAssignment;
    });
    return { user: { userId: user.userId, role: user.role }, assignments };
  }
  async context(auth: Auth, assignmentId: number, manage = false): Promise<Context> {
    const actor=await this.authenticate(auth);
    const context = await this.request<ActivityContextV1>(auth, `platform/activities/assignments/${requirePositiveId(assignmentId)}/context?experience=ninetails${manage ? '&manage=true' : ''}`);
    const activity=projectActivitySummary(context.activity),data=context.content?.data;
    if(activity.reference.providerId!=='assignments'||activity.reference.activityId!==String(assignmentId)||!activity.permittedExperiences.includes('ninetails')||context.content.schema!=='programming.source/v1'||!data||data.id!==assignmentId||Number(activity.classId)!==data.classId)deny(502);
    if(manage&&actor.role==='aluno')deny(404);
    const workerType=String(data.workerType??'');
    return {actor,assignment:{id:assignmentId,classId:requirePositiveId(Number(data.classId)),title:activity.title,description:activity.description,workerType,runtime:runtimeForWorker(workerType),maxAttempts:activity.assessment.maxAttempts,boilerplate:typeof data.boilerplate==='string'?data.boilerplate:'',dueDate:activity.availability.dueAt}};
  }
  async grant(auth: Auth, assignmentId: number): Promise<StorageGrant> {
    const actor = await this.authenticate(auth);
    const grant = await this.request<StorageGrant>(auth, `assignment-storage/${requirePositiveId(assignmentId)}/workspace/grant`);
    if (grant.scope !== workspaceScope(actor.userId, assignmentId) || typeof grant.token !== 'string') deny(502);
    if (this.storageUrl) grant.url = this.storageUrl;
    else grant.url = trustedEndpoint(new URL(grant.url, this.base).toString(), this.localAllowed).toString().replace(/\/$/, '');
    return grant;
  }
  schedule(auth: Auth, id: number, snapshotId: string, kind: 'submission' | 'preview') {
    if (!/^[a-f0-9]{64}$/.test(snapshotId)) deny(400);
    return this.request(auth, kind === 'submission' ? 'scheduling/await' : 'scheduling/preview', 'POST', { assignmentId: requirePositiveId(id), sourceSnapshotId: snapshotId, ...(kind === 'preview' ? { requireFreshPreview: true } : {}) });
  }
  async attempts(auth: Auth, id: number) { return this.request(auth, `platform/activities/assignments/${requirePositiveId(id)}/attempts?experience=ninetails`); }
  async result(auth: Auth, id: number, resultId: number, kind: 'submission' | 'preview') {
    await this.context(auth, id);
    if (kind !== 'preview') return this.attempts(auth, id);
    const result = await this.request<Record<string,unknown>>(auth, `scheduling/preview/${requirePositiveId(resultId)}`);
    if (result.assignmentId !== id) deny();
    return result;
  }
}
