"use client";
import {
  decodeStarterFiles,
  encodeStarterFiles,
} from "@cocsi-mg/eevee-learning-workspace";
import { ProjectFilesEditor } from "@cocsi-mg/eevee-platform-ui";
import { getWorkerLanguageConfig } from "@/lib/monaco/worker-editor-config";
import { MonacoCodeEditor } from "@/components/editor/monaco-code-editor";
import type { WorkerType } from "@/app/interface/platform-api/worker";

export function AssignmentStarterFiles({
  value,
  workerType,
  onChange,
}: {
  value: string;
  workerType?: string;
  onChange?(value: string): void;
}) {
  const language = getWorkerLanguageConfig(workerType);
  const defaultPath = language.defaultFileName + language.fileExtension;
  const files = decodeStarterFiles(value, defaultPath);
  return (
    <ProjectFilesEditor
      files={files}
      readOnly={!onChange}
      onChange={(next) => onChange?.(encodeStarterFiles(next, defaultPath))}
      renderEditor={({ path, value, onChange: update }) => (
        <MonacoCodeEditor
          preset="form-field"
          path={"starter/" + path}
          workerType={workerType as WorkerType | undefined}
          value={value}
          onChange={update}
          readOnly={!onChange}
          height={360}
        />
      )}
    />
  );
}
