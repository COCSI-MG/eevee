"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.WORKSPACE_BASE_PATH = void 0;
exports.requirePositiveId = requirePositiveId;
exports.workspaceScope = workspaceScope;
exports.runtimeForWorker = runtimeForWorker;
exports.assertSourcePath = assertSourcePath;
exports.validateSourceFiles = validateSourceFiles;
exports.decodeStarterFiles = decodeStarterFiles;
exports.encodeStarterFiles = encodeStarterFiles;
exports.createWorkspaceClient = createWorkspaceClient;
exports.WORKSPACE_BASE_PATH = '/ninetails';
function requirePositiveId(value) {
    if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 1)
        throw new TypeError('Invalid resource');
    return value;
}
function workspaceScope(userId, assignmentId) {
    return `eevee-u${requirePositiveId(userId)}-a${requirePositiveId(assignmentId)}`;
}
function runtimeForWorker(workerType) {
    switch (workerType) {
        case 'python_default': return 'python';
        case 'node_default':
        case 'javascript_default': return 'node';
        case 'node_reactjs_cypress': return 'react';
        default: return null;
    }
}
function assertSourcePath(value) {
    if (!value || value.length > 240 || /[\\\x00-\x1f:]/.test(value) || value.split('/').some(part => !part || part === '.' || part === '..'))
        throw new TypeError('Unsafe source path');
}
function validateSourceFiles(value, limits = { maxFiles: 100, maxFileBytes: 1024 * 1024, maxProjectBytes: 5 * 1024 * 1024 }) {
    if (!value || typeof value !== 'object' || Array.isArray(value))
        throw new TypeError('Invalid source files');
    const result = Object.create(null);
    const entries = Object.entries(value);
    if (entries.length > limits.maxFiles)
        throw new TypeError('Too many files');
    let total = 0;
    for (const [name, content] of entries) {
        assertSourcePath(name);
        if (typeof content !== 'string')
            throw new TypeError('Invalid source content');
        const bytes = new TextEncoder().encode(content).length;
        total += bytes;
        if (bytes > limits.maxFileBytes || total > limits.maxProjectBytes)
            throw new TypeError('Source exceeds limits');
        const parts = name.split('/');
        if (parts.slice(0, -1).some((_, i) => Object.hasOwn(value, parts.slice(0, i + 1).join('/'))))
            throw new TypeError('Conflicting source paths');
        result[name] = content;
    }
    return result;
}
/** Read existing plain source or the file map used by project assignments. */
function decodeStarterFiles(source, defaultPath) {
    assertSourcePath(defaultPath);
    let parsed;
    try {
        parsed = JSON.parse(source);
    }
    catch {
        return { [defaultPath]: source };
    }
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed) && Object.keys(parsed).length && Object.values(parsed).every(value => typeof value === 'string'))
        return validateSourceFiles(parsed);
    return { [defaultPath]: source };
}
/** Keep old single-file storage compatible; encode projects only at the boundary. */
function encodeStarterFiles(input, defaultPath) {
    const files = validateSourceFiles(input), names = Object.keys(files);
    if (!names.length)
        throw new TypeError('O projeto precisa de pelo menos um arquivo.');
    return names.length === 1 && names[0] === defaultPath ? files[defaultPath] : JSON.stringify(files);
}
function createWorkspaceClient(fetcher = fetch) {
    async function request(resource, method = 'GET', body) {
        const response = await fetcher(`${exports.WORKSPACE_BASE_PATH}/api/${resource}`, {
            method, credentials: 'same-origin', cache: 'no-store',
            headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
            ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        });
        if (!response.ok) {
            const details = await response.json().catch(() => null);
            const conflict = typeof details?.message === 'string' && details.message.length <= 500 ? details.message : 'Há uma versão ou sessão em conflito. Seu trabalho foi preservado.';
            const error = new Error(response.status === 401 ? 'Entre novamente para continuar.' : response.status === 409 ? conflict : 'Não foi possível concluir esta operação.');
            Object.assign(error, { status: response.status });
            throw error;
        }
        return await response.json();
    }
    const route = (id, action) => `assignments/${requirePositiveId(id)}/${action}`;
    return {
        catalog: () => request('catalog'),
        context: (id) => request(route(id, 'context')),
        start: (id) => request(route(id, 'workspace'), 'POST', {}),
        status: (id) => request(route(id, 'workspace')),
        stop: (id) => request(route(id, 'workspace'), 'DELETE', {}),
        checkpoint: (id) => request(route(id, 'checkpoint'), 'POST', {}),
        submit: (id, kind, operationId = crypto.randomUUID()) => request(route(id, 'submit'), 'POST', { kind, operationId }),
        launch: (id, view = 'ide') => request(route(id, 'launch'), 'POST', { view }),
        telemetry: (id, body) => request(route(id, 'telemetry'), 'POST', body),
    };
}
//# sourceMappingURL=index.js.map