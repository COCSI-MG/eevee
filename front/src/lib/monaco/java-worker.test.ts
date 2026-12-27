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

describe("Java in the workspace editor", () => {
  it("creates App.java and matching Jupiter tests with native Java highlighting", () => {
    expect(getWorkerLanguageConfig(WorkerType.JAVA_DEFAULT)).toMatchObject({
      editorLanguage: "java",
      fileExtension: ".java",
      defaultFileName: "App",
    });
    expect(languageForPath("src/school/Helper.java")).toBe("java");
    expect(
      findWorkerEditorConfig(WorkerType.JAVA_DEFAULT)?.compilerPreset,
    ).toBeNull();
    expect(
      createDefaultFileNode(WorkerType.JAVA_DEFAULT).children?.[0],
    ).toMatchObject({
      path: "src/App.java",
      content: expect.stringContaining("public class App"),
    });
    expect(WorkerDefaultTemplateContentMap[WorkerType.JAVA_DEFAULT]).toContain(
      "org.junit.jupiter.api.Test",
    );
    expect(WorkerExibitionMap[WorkerType.JAVA_DEFAULT]).toBe("Java + JUnit");
  });

  it("accepts Maven coordinates while retaining npm validation", () => {
    expect(
      mergeDependenciesForWorker(WorkerType.JAVA_DEFAULT, [
        "org.example:lib:1.0",
      ]),
    ).toEqual(["org.example:lib:1.0"]);
    expect(() =>
      mergeDependenciesForWorker(WorkerType.JAVA_DEFAULT, ["-f=other.xml"]),
    ).toThrow();
    expect(() =>
      mergeDependenciesForWorker(WorkerType.NODE_DEFAULT, [
        "org.example:lib:1.0",
      ]),
    ).toThrow();
  });

  it("validates Java files without requiring JavaScript exports", async () => {
    expect(
      await runWorkspacePreflight({
        workerType: WorkerType.JAVA_DEFAULT,
        files: { "src/App.java": "class App {}" },
      }),
    ).toMatchObject({ ok: true });
    expect(
      await runWorkspacePreflight({
        workerType: WorkerType.JAVA_DEFAULT,
        files: { "src/README.md": "empty" },
      }),
    ).toMatchObject({ ok: false });
  });
});
