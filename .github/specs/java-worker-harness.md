# Java worker — Issue #264

## Scope and acceptance criteria

Add `java_default` to the existing worker extension contract. Teachers can choose
Java, edit JUnit Jupiter templates, preview their tests and grade student Java
workspaces. Students receive an `App.java` starter and Java syntax highlighting;
ad-hoc runs execute its `public static void main(String[] args)`.

- Use JDK 21 with JUnit Jupiter 5.11.4, through the standard shared bootstrap.
- Compile multiple Java source files and packages. Parse teacher declarations
  with the JDK compiler API so public test classes retain their actual names.
- Select only trusted template classes for grading. Support ordinary, nested,
  parameterized and dynamic Jupiter tests and template resources.
- Emit the runner's existing passes/failures summary. Compilation errors,
  skipped/aborted tests, empty suites, initialization errors, JVM exit and
  timeout must not become a successful zero-test grade.
- Accept Maven `groupId:artifactId:version` dependencies throughout the activity
  form, API normalization, scheduling and execution. Keep npm validation for
  existing worker types. Use a fixed generated dependency POM; uploaded build
  files are resources rather than execution instructions.
- Bound compilation, dependency resolution and test execution by a shared
  120-second deadline; terminate subprocess groups on timeout.
- Add an enum migration, image configuration, build/load targets and CI smoke
  tests. Publish the tested image before runner deployment.

The implementation stays on `codex/264-java-worker`, based on `develop`; the
unmerged Go PR is a reference rather than a dependency. Existing migration-review
changes in the original checkout are outside this worktree.

## Implementation slices

1. Prove Java compilation and grading in Docker, including failure paths.
2. Wire the worker registry, source/test paths, editor and database enum.
3. Integrate Maven dependency handling through creation and scheduling.
4. Validate bootstrap-to-runtime execution, regressions, builds and Helm; record
   measured evidence and limits before preparing the PR.

## Verification commands

From the repository root:

```sh
docker build -t worker-java-default-img:latest images/java-default
docker run --rm -v "$PWD/images/java-default:/tests:ro" -w /tests \
  --entrypoint python3 worker-java-default-img:latest -m unittest -v test_trigger.py
# Bootstrap smoke command added with the integration slice.
npm --prefix file-storage-api run build
npm --prefix assignment-runner test -- --runInBand
npm --prefix platform-api test -- --runInBand
npm --prefix front test -- --runInBand
npm --prefix assignment-runner run build
npm --prefix platform-api run build
npm --prefix front run build
helm lint infrastructure/helm/eevee
bash scripts/test-deploy-release.sh
```

Follow `.github/copilot-instructions.md` and
`.github/skills/worker-execution-strategies/SKILL.md`; retain the existing NestJS
strategy pattern and colocated Jest specs. No general orchestration refactor,
Java language server, browser Java runtime, Maven/Gradle project execution or
production deployment is included. New behavior must have execution evidence;
cluster results are recorded separately from Docker and mocked dispatch.

## Evidence and remaining work

Runtime slice: 13 container test methods exercised compilation, evaluation,
resources, packages, dependency resolution and failure paths. The argument
validation fixture was corrected and its focused rerun passed. Application
integration remains in progress; no cluster or production claims yet.
