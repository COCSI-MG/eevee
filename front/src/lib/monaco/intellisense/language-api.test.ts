import { typescriptApi } from "./language-api";
test("uses the current Monaco TypeScript namespace", () => {
  const current = { typescriptDefaults: {} };
  expect(
    typescriptApi({
      typescript: current,
      languages: { typescript: { deprecated: true } },
    } as never),
  ).toBe(current);
});
test("supports the prior loader runtime while typings use the current namespace", () => {
  const prior = { typescriptDefaults: {} };
  expect(typescriptApi({ languages: { typescript: prior } } as never)).toBe(
    prior,
  );
});
