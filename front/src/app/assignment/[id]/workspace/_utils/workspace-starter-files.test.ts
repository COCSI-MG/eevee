import { createDefaultFileNode } from "@/app/assignment/worker-templates";
import type { Assignment } from "@/app/interface/platform-api/assignment";
import { WorkerType } from "@/app/interface/platform-api/worker";
import { flattenFileTreeToSchedulingFiles } from "./workspace-scheduling.utils";
import {
  createInitialWorkspaceTree,
  getAssignmentFileContent,
  repairWorkspaceStarterFiles,
  repairWorkspaceStarterTree,
  ensureAssignmentReadme,
} from "./workspace.utils";
import { treeFromStorageFiles } from "./workspace-tree.utils";
import { TextEncoder } from "node:util";
Object.assign(globalThis, { TextEncoder });

const files = {
  "app.py": "def somar(a, b):\n    return a - b\n",
  "main.py": "from app import somar\nprint(somar(2,3))\n",
};
const source = JSON.stringify(files);
const assignment = {
  id: 97,
  title: "Soma",
  description: "Corrija a soma",
  workerType: WorkerType.PYTHON_DEFAULT,
  boilerplateContent: source,
} as Assignment;

it('does not duplicate a README nested in a restored project tree', () => {
  const tree = treeFromStorageFiles({...files,'src/README.md':'Saved instructions'});
  expect(ensureAssignmentReadme(tree,assignment)).toBe(tree);
});

it("initializes and resets a multi-file assignment as separate code files", () => {
  const actual = flattenFileTreeToSchedulingFiles(
    createInitialWorkspaceTree(assignment),
  );
  expect(actual).toEqual({
    ...files,
    "src/README.md": expect.stringContaining("Corrija a soma"),
  });
  expect(actual["src/app.py"]).toBeUndefined();
});
it("retains legacy plain source paths", () => {
  expect(
    flattenFileTreeToSchedulingFiles(
      createDefaultFileNode(WorkerType.PYTHON_DEFAULT, files["app.py"]),
    ),
  ).toEqual({ "src/app.py": files["app.py"] });
});
it("restores missing legacy file content by path without placing the map inside a source file", () => {
  expect(getAssignmentFileContent(assignment, "src/app.py")).toBe(
    files["app.py"],
  );
  expect(getAssignmentFileContent(assignment, "main.py")).toBe(
    files["main.py"],
  );
  expect(getAssignmentFileContent(assignment, "notes.txt")).toBe("");
});
it("builds nested React project files while retaining default runtime scaffolding", () => {
  const actual = flattenFileTreeToSchedulingFiles(
    createDefaultFileNode(
      WorkerType.NODE_REACTJS_CYPRESS,
      JSON.stringify({
        "src/App.tsx": "export default function App() { return null; }",
        "src/utils/math.ts": "export const add = (a:number,b:number) => a+b;",
      }),
    ),
  );
  expect(actual["src/App.tsx"]).toBe(
    "export default function App() { return null; }",
  );
  expect(actual["src/utils/math.ts"]).toContain("a+b");
  expect(Object.keys(actual).length).toBeGreaterThan(2);
});
it("repairs old serialized starter drafts without resetting edited files or notes", () => {
  const old = {
    "src/app.py": source,
    "app.py": "def somar(a,b): return a+b",
    "notes.txt": "my notes",
    "src/README.md": "existing description",
  };
  const expected = {
    "app.py": old["app.py"],
    "main.py": files["main.py"],
    "notes.txt": "my notes",
    "src/README.md": "existing description",
  };
  expect(repairWorkspaceStarterFiles(old, assignment)).toEqual(expected);
  expect(
    flattenFileTreeToSchedulingFiles(
      repairWorkspaceStarterTree(treeFromStorageFiles(old), assignment),
    ),
  ).toEqual(expected);
  expect(old["src/app.py"]).toBe(source);
  expect(repairWorkspaceStarterFiles(expected, assignment)).toBe(expected);
});
it("leaves edited source, unrelated JSON and unsafe path collisions untouched", () => {
  const drafts: Record<string, string>[] = [
    { "src/app.py": "def somar(a,b): return a+b" },
    {
      "src/app.py": JSON.stringify({
        ...files,
        "app.py": "edited inside the wrapper",
      }),
    },
    { "src/app.py": '{"settings":"student JSON"}' },
    { "src/app.py": source, "app.py/helpers.py": "a conflicting student path" },
  ];
  for (const old of drafts)
    expect(repairWorkspaceStarterFiles(old, assignment)).toBe(old);
});
