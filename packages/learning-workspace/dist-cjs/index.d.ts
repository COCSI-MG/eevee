/** Portable student-facing contracts. Integrity evidence belongs to the host. */
export type RuntimeTemplate = 'python' | 'node' | 'react';
export type WorkspaceState = 'starting' | 'running' | 'stopping' | 'stopped' | 'error';
export interface ProjectActivityDraft {
    id?: number;
    classId: number;
    title: string;
    description: string;
    runtime: RuntimeTemplate;
    files: Record<string, string>;
    grading: 'practice' | 'tests';
    testCode: string;
    dependencies: string;
    maxAttempts: number;
    startDate: string | null;
    dueDate: string | null;
}
export interface WorkspaceAssignment {
    id: number;
    classId: number;
    title: string;
    description: string;
    workerType: string;
    runtime: RuntimeTemplate | null;
    boilerplate?: string;
    dueDate?: string | null;
    maxAttempts: number;
}
export interface WorkspaceView {
    id: string;
    assignmentId: number;
    template: RuntimeTemplate;
    state: WorkspaceState;
    createdAt: number;
    updatedAt: number;
    checkpointAt: number | null;
    revision: number;
    pendingCheckpoint: boolean;
}
export interface SubmissionView {
    snapshotId: string;
    revision: number;
    kind: 'submission' | 'preview';
    result: unknown;
}
export declare const WORKSPACE_BASE_PATH = "/ninetails";
export declare function requirePositiveId(value: unknown): number;
export declare function workspaceScope(userId: number, assignmentId: number): string;
export declare function runtimeForWorker(workerType: string): RuntimeTemplate | null;
export declare function assertSourcePath(value: string): void;
export declare function validateSourceFiles(value: unknown, limits?: {
    maxFiles: number;
    maxFileBytes: number;
    maxProjectBytes: number;
}): Record<string, string>;
/** Read existing plain source or the file map used by project assignments. */
export declare function decodeStarterFiles(source: string, defaultPath: string): Record<string, string>;
/** Keep old single-file storage compatible; encode projects only at the boundary. */
export declare function encodeStarterFiles(input: Record<string, string>, defaultPath: string): string;
export declare function createWorkspaceClient(fetcher?: typeof fetch): {
    catalog: () => Promise<{
        assignments: WorkspaceAssignment[];
        user: {
            userId: number;
            role: string;
        };
    }>;
    context: (id: number) => Promise<{
        assignment: WorkspaceAssignment;
        workspace: WorkspaceView | null;
    }>;
    start: (id: number) => Promise<WorkspaceView>;
    status: (id: number) => Promise<WorkspaceView | null>;
    stop: (id: number) => Promise<WorkspaceView>;
    checkpoint: (id: number) => Promise<{
        revision: number;
        checkpointAt: number;
    }>;
    submit: (id: number, kind: "submission" | "preview", operationId?: string) => Promise<SubmissionView>;
    launch: (id: number, view?: "ide" | "preview" | "refresh") => Promise<{
        url: string;
    }>;
    telemetry: (id: number, body: unknown) => Promise<{
        accepted: true;
    }>;
};
//# sourceMappingURL=index.d.ts.map