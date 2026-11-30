import {
  ActivityContextV1,
  ActivityContentProjector,
  activityIdentifier,
  projectActivityContext,
  activityReference,
} from './activity';
export function createIntegrationModuleClient(options: {
  endpoint: string;
  moduleId: string;
  credential: string;
  contentProjectors: ReadonlyMap<string, ActivityContentProjector>;
  allowLocalHttp?: boolean;
  fetch?: typeof fetch;
}) {
  const endpoint = new URL(options.endpoint);
  activityIdentifier(options.moduleId);
  if (
    endpoint.username ||
    endpoint.password ||
    endpoint.search ||
    endpoint.hash ||
    !(
      endpoint.protocol === 'https:' ||
      (endpoint.protocol === 'http:' &&
        (/\.svc(?:\.cluster\.local)?$/.test(endpoint.hostname) ||
          (options.allowLocalHttp === true &&
            ['127.0.0.1', 'localhost'].includes(endpoint.hostname))))
    )
  )
    throw new TypeError('Invalid activity host endpoint');
  if (
    typeof options.credential !== 'string' ||
    options.credential.length < 32 ||
    /[\r\n]/.test(options.credential)
  )
    throw new TypeError('Invalid activity credential');
  async function request(
    path: string,
    body: unknown,
    assertion: string,
  ): Promise<any> {
    if (!assertion || /[\r\n]/.test(assertion))
      throw new TypeError('Missing activity assertion');
    const response = await (options.fetch ?? fetch)(
      `${endpoint.toString().replace(/\/$/, '')}/${path}`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Cache-Control': 'no-store',
          'X-EEVEE-Integration-Module': options.moduleId,
          'X-EEVEE-Module-Credential': options.credential,
          'X-EEVEE-Module-Assertion': assertion,
        },
        body: JSON.stringify(body),
        redirect: 'error',
        signal: AbortSignal.timeout(10000),
      },
    );
    if (!response.ok)
      throw Object.assign(new Error('Activity access unavailable'), {
        status: [400, 401, 403, 404, 409, 422, 429].includes(response.status)
          ? response.status
          : 503,
      });
    const reader = response.body?.getReader();
    if (!reader) throw new TypeError('Missing activity response');
    const chunks: Uint8Array[] = [];
    let size = 0;
    for (;;) {
      const part = await reader.read();
      if (part.done) break;
      if ((size += part.value.length) > 1024 * 1024) {
        await reader.cancel();
        throw new TypeError('Activity response too large');
      }
      chunks.push(part.value);
    }
    const data = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) {
      data.set(chunk, offset);
      offset += chunk.length;
    }
    return JSON.parse(new TextDecoder().decode(data));
  }
  return {
    /** Module-owned authoring; the host checks discipline ownership and module selection. */
    authoring: <T = unknown>(
      operation: 'classes' | 'check-class' | 'binding-context' | 'binding-save',
      value: Record<string, unknown>,
      assertion: string,
    ): Promise<T> => {
      if (
        !['classes', 'check-class', 'binding-context', 'binding-save'].includes(
          operation,
        )
      )
        throw new TypeError('Invalid authoring operation');
      return request(`authoring/${operation}`, value, assertion);
    },
    /** Server-only assessment/authoring port; the host rechecks live authority. */
    learning: async <T = unknown>(
      operation:
        | 'classes'
        | 'class-create'
        | 'authoring-context'
        | 'authoring-save'
        | 'seed'
        | 'attempts'
        | 'history',
      value: Record<string, unknown>,
      assertion: string,
    ): Promise<T> => {
      if (
        ![
          'classes',
          'class-create',
          'authoring-context',
          'authoring-save',
          'seed',
          'attempts',
          'history',
        ].includes(operation)
      )
        throw new TypeError('Invalid assessment operation');
      return request(operation, value, assertion);
    },
    principal: async (
      assertion: string,
    ): Promise<{
      userId: number;
      email: string;
      role: 'aluno' | 'professor' | 'admin';
    }> => {
      const value = await request('principal', {}, assertion);
      if (
        !Number.isSafeInteger(value.userId) ||
        value.userId < 1 ||
        typeof value.email !== 'string' ||
        value.email.length > 320 ||
        !['aluno', 'professor', 'admin'].includes(value.role)
      )
        throw new TypeError('Invalid activity principal');
      return { userId: value.userId, email: value.email, role: value.role };
    },
    context: async (
      reference: {
        providerId: string;
        activityId: string;
        classId: string;
        manage?: boolean;
      },
      assertion: string,
    ): Promise<ActivityContextV1> => {
      const ref = activityReference(reference);
      if (
        typeof reference.classId !== 'string' ||
        !reference.classId ||
        reference.classId.length > 128
      )
        throw new TypeError('Invalid activity class');
      const context = projectActivityContext(
        await request('context', reference, assertion),
        options.contentProjectors,
      );
      if (
        context.activity.reference.providerId !== ref.providerId ||
        context.activity.reference.activityId !== ref.activityId ||
        context.activity.classId !== reference.classId
      )
        throw new TypeError('Activity response scope mismatch');
      return context;
    },
    progress: async (
      value: {
        reference: { providerId: string; activityId: string };
        classId: string;
        operationId: string;
        state: 'in-progress' | 'submitted' | 'completed' | 'failed';
      },
      assertion: string,
    ): Promise<{ accepted: true }> => {
      const response = await request('progress', value, assertion);
      if (response.accepted !== true)
        throw new TypeError('Invalid progress acknowledgement');
      return { accepted: true };
    },
  };
}
