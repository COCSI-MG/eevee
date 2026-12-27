# Java + JUnit worker

`java_default` compiles Java 21 workspaces and grades them with JUnit Jupiter
5.11.4. The image uses the official Maven/Temurin JDK 21 image and a pinned JUnit
Platform Console Launcher 1.11.4. Runtime image references follow the repository's
`:latest` convention.

## Create an activity

1. Configure the Platform API database and apply `npm run migration:run` in
   `platform-api`.
2. With Minikube running, build/load the worker and shared bootstrap:
   `make -C images rebuild-java-default rebuild-bootstrap`.
3. Choose **Java + JUnit** in the activity and template forms. The panel supplies
   `src/App.java` with `App.add(int, int)` and a matching Jupiter test.
4. Keep source and teacher tests in the same Java package, or import public
   student types using their package names. Java tests call `App.add(...)`;
   JavaScript-style `../src/App` imports do not apply.
5. Preview the template, then run or submit the activity. Ad-hoc execution uses
   `App` in the default package with `public static void main(String[] args)`.

Graded workspaces support multiple source files and packages. Teacher template
filenames are internal; the worker uses the JDK parser to retain actual public
type names before compilation. Different templates must define distinct types.
Nested, parameterized and dynamic Jupiter tests are supported. Only classes
declared in trusted templates are selected for grading; student test classes
are not independently selected.

Template resources are available relative to the working directory and on the
compiled classpath. For example, a template can call
`Files.readString(Path.of("data.txt"))`. Precompiled `.class` and `.jar` files
are not copied as resources. Control files and compiler output are kept outside
the resource working directory.

## Dependencies and execution

Enter Maven coordinates such as `org.apache.commons:commons-lang3:3.17.0`,
separated by commas. The worker resolves transitive JAR dependencies with a
generated POM and a fixed dependency plugin. Uploaded POMs and Gradle files are
resources, not build instructions. Downloading dependencies needs network access
and consumes the same deadline as compilation and tests.

The existing bootstrap writes source to `/app/src` and tests to `/app/test`.
The trigger and compiler helper live outside these shared mounts at `/opt/eevee`.
Compilation disables annotation processors and targets Java 21. A shared
120-second deadline bounds dependency resolution, compilation and execution;
timeout kills the active subprocess group.

The [JUnit Console Launcher](https://docs.junit.org/5.11.4/user-guide/#running-tests-console-launcher)
selects trusted classes explicitly and emits XML reports. The trigger reads
those reports and ends its logs with `Tests: X passed, Y total` and `Failed: Z`.
Each test invocation counts once, including parameterized and dynamic cases.
Skipped and aborted tests count as failures. Compilation failure, missing tests,
setup failure, JVM exit without reports and timeout cannot produce a successful
zero-test grade. Compiler diagnostics and test failures remain in the logs.

This initial worker provides Java syntax highlighting, without a Java language
server, browser Java runtime or generated Java template-parameter helpers. It
uses the existing Kubernetes/container isolation model. Full Maven/Gradle project
builds and arbitrary ad-hoc entry classes are outside this version.

## Validate and publish

From the repository root:

```sh
make -C images test-java-default
docker build -t eevee-worker-bootstrap:latest images/worker-bootstrap
python3 images/java-default/smoke.py

# Optional real runner/Job check in a disposable Minikube namespace.
npm --prefix assignment-runner run build
minikube -p minikube image load worker-java-default-img:latest eevee-worker-bootstrap:latest
(cd assignment-runner && node scripts/test-java-minikube.cjs)
```

CI repeats the Docker execution suite and bootstrap smoke before publication.
The runner deploy waits for the Java image and passes `workerImages.javaDefault`
as `WORKER_IMAGE_JAVA_DEFAULT`. Manual publication is also available through
`make build-worker-java-default push-worker-java-default` with registry access.
