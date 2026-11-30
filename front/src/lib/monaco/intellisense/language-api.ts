type MonacoNamespace = typeof import("monaco-editor");
/** Monaco 0.57 moved language APIs; the loader may retain its prior runtime. */
export function typescriptApi(
  monaco: MonacoNamespace,
): MonacoNamespace["typescript"] {
  return (
    monaco.typescript ??
    (monaco.languages.typescript as unknown as MonacoNamespace["typescript"])
  );
}
