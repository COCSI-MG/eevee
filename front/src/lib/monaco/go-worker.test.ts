import { WorkerType } from "@/app/interface/platform-api/worker";
import { languageForPath } from "./language";
import {
  getWorkerLanguageConfig,
  findWorkerEditorConfig,
} from "./worker-editor-config";
import { createDefaultFileNode } from "@/app/assignment/worker-templates";
import {
  WorkerDefaultTemplateContentMap,
  WorkerExibitionMap,
} from "@/app/admin/assignments/constants";
import { runWorkspacePreflight } from "@/app/assignment/[id]/workspace/_utils/workspace-preflight.utils";
import { mergeDependenciesForWorker } from "../frontend-preview/dependencies";

describe("Go worker in the editor", () => {
  it("accepts Go module paths without changing npm validation", () => {
    expect(
      mergeDependenciesForWorker(WorkerType.GO_DEFAULT, [
        "example.com/pkg@v1.0.0",
      ]),
    ).toEqual(["example.com/pkg@v1.0.0"]);
    expect(() =>
      mergeDependenciesForWorker(WorkerType.NODE_DEFAULT, [
        "example.com/pkg@v1.0.0",
      ]),
    ).toThrow();
    expect(() =>
      mergeDependenciesForWorker(WorkerType.GO_DEFAULT, ["-C=/tmp"]),
    ).toThrow();
  });
  it("creates a runnable Go starter and teacher test with native Go highlighting", () => {
    expect(getWorkerLanguageConfig(WorkerType.GO_DEFAULT)).toMatchObject({
      editorLanguage: "go",
      fileExtension: ".go",
    });
    expect(languageForPath("src/helper.go")).toBe("go");
    expect(
      findWorkerEditorConfig(WorkerType.GO_DEFAULT)?.compilerPreset,
    ).toBeNull();
    const root = createDefaultFileNode(WorkerType.GO_DEFAULT);
    expect(root.children?.[0]).toMatchObject({
      path: "src/app.go",
      content: expect.stringContaining("func main()"),
    });
    expect(WorkerDefaultTemplateContentMap[WorkerType.GO_DEFAULT]).toContain(
      "func TestAdd(t *testing.T)",
    );
    expect(WorkerExibitionMap[WorkerType.GO_DEFAULT]).toContain("Go");
  });

  it("validates Go source without applying JavaScript export requirements", async () => {
    expect(
      await runWorkspacePreflight({
        workerType: WorkerType.GO_DEFAULT,
        files: { "src/main.go": "package main" },
      }),
    ).toMatchObject({ ok: true });
    expect(
      await runWorkspacePreflight({
        workerType: WorkerType.GO_DEFAULT,
        files: { "src/README.md": "empty" },
      }),
    ).toMatchObject({ ok: false });
  });
});
