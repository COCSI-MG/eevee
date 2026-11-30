# Go worker

`go_default` executes Go assignments using the standard `testing` package.
The image uses the official `golang:1.27-bookworm` toolchain; runtime jobs keep
the existing `:latest` image convention. No additional Go packages are required
for the starter exercise.

## Create an activity

1. Apply the Platform API migrations (`npm run migration:run` in
   `platform-api`, with that checkout's `.env` pointing at the intended database).
2. Build and load the image locally:
   `make -C images rebuild-go-default`. The shared bootstrap image must also be
   available (`make -C images rebuild-bootstrap` when it needs rebuilding).
3. Select **Go + go test** when creating an activity and **Go** when creating its
   test template. The editor supplies a runnable `src/app.go` with `Add(a, b int)`
   and a matching `TestAdd` using `testing.T`.
4. Keep the source and template in the same Go package. Call `Add` directly in
   the template; do not import `../src/app`. Submit the workspace to grade it.
   Ad-hoc preview executes `go run .`, requiring `package main` and `func main()`.

Multi-file workspaces and existing `go.mod` / `go.sum` are preserved. Without
`go.mod`, the trigger creates module `eevee.local/submission` with Go 1.27.
For local imports, use that module path or declare your own module. Template
resources are copied alongside the tests. Module dependencies can be supplied
as `module/path@version` entries; the trigger runs `go get` with individual
arguments before executing. Downloading external modules requires network
access and consumes the same execution deadline.

## Execution and scoring

The shared bootstrap materializes source in `/app/src` and trusted templates in
`/app/test`. The trigger lives outside those mounts at `/usr/local/bin/eevee-go`.
It copies both inputs into a temporary module, then runs
`go test -json -count=1 -timeout=60s ./...`, using the standard
[Go JSON test event format](https://pkg.go.dev/cmd/test2json). Trusted test filenames end in
`_test.go`. Student-provided `_test.go` files are excluded from graded runs so
they cannot add passing tests to the grade; ad-hoc execution retains the source.

Each top-level test counts once. Subtests contribute through their parent;
skipped top-level tests count as failures. A build failure, panic, missing tests,
or interrupted execution cannot produce a successful zero-test grade. A
120-second overall deadline also bounds compilation and dependency downloads;
cancellation kills the Go command's process group. Logs retain compiler and test
diagnostics and end with `Tests: X passed, Y total` and `Failed: Z`.

The editor provides Go syntax highlighting and file defaults. A Go language
server, browser execution, cgo, and generated Go template-parameter helpers are
outside this initial worker. Tests can read explicitly uploaded template
resources using Go's standard library. This is the existing container isolation
model; it does not introduce a separate sandbox for arbitrary Go code.

## Validate

```sh
# Native execution regression suite (requires Go 1.27 on Linux).
make -C images test-go-default

# Test the actual container and bootstrap-to-summary contract.
docker build -t worker-go-default-img:latest images/go-default
docker build -t eevee-worker-bootstrap:latest images/worker-bootstrap
docker run --rm -v "$PWD/images/go-default:/tests:ro" -w /tests \
  --entrypoint go worker-go-default-img:latest test -v trigger.go trigger_test.go
python3 images/go-default/smoke.py
```

CI repeats these container checks before publishing the image. The Assignment
Runner deployment waits for that publication and passes
`workerImages.goDefault` to `WORKER_IMAGE_GO_DEFAULT`. To publish manually, use
`make build-worker-go-default push-worker-go-default` with registry access.
