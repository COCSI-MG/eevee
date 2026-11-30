package main

import (
	"bufio"
	"context"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"io"
	"io/fs"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"sync"
	"syscall"
	"time"
)

type dependencies []string

func (d *dependencies) String() string         { return strings.Join(*d, ",") }
func (d *dependencies) Set(value string) error { *d = append(*d, value); return nil }

// Teacher tests are staged beside the source so they can use the same Go
// package. Student *_test.go files do not participate in assignment grading.
func copyTree(source, dest string, skipTests bool) error {
	return filepath.WalkDir(source, func(path string, entry fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		rel, err := filepath.Rel(source, path)
		if err != nil {
			return err
		}
		if entry.Type()&os.ModeSymlink != 0 {
			return fmt.Errorf("symlinks are not supported: %s", rel)
		}
		if entry.IsDir() {
			return os.MkdirAll(filepath.Join(dest, rel), 0755)
		}
		if !entry.Type().IsRegular() {
			return fmt.Errorf("unsupported file: %s", rel)
		}
		if skipTests && strings.HasSuffix(rel, "_test.go") {
			return nil
		}
		content, err := os.ReadFile(path)
		if err != nil {
			return err
		}
		return os.WriteFile(filepath.Join(dest, rel), content, 0644)
	})
}

// Cancel the complete process group, including a hanging compiled program.
func command(ctx context.Context, dir string, args ...string) *exec.Cmd {
	cmd := exec.CommandContext(ctx, "go", args...)
	cmd.Dir = dir
	cmd.Env = append(os.Environ(), "GOTOOLCHAIN=local", "GOWORK=off")
	cmd.SysProcAttr = &syscall.SysProcAttr{Setpgid: true}
	cmd.Cancel = func() error { return syscall.Kill(-cmd.Process.Pid, syscall.SIGKILL) }
	cmd.WaitDelay = time.Second
	return cmd
}

type testEvent struct {
	Action  string
	Package string
	Test    string
	Output  string
}

type counts struct{ passed, failed int }

type lockedWriter struct {
	mu  sync.Mutex
	out io.Writer
}

func (w *lockedWriter) Write(p []byte) (int, error) {
	w.mu.Lock()
	defer w.mu.Unlock()
	return w.out.Write(p)
}

// Grade top-level tests once; subtests contribute through their parent. Package
// failures without a failed test (build errors, panic, TestMain) still fail.
func collect(reader io.Reader, out io.Writer) (counts, error) {
	decoder := json.NewDecoder(bufio.NewReader(reader))
	results := map[string]string{}
	failedPackages := map[string]bool{}
	packagesWithFailedTests := map[string]bool{}
	for {
		var event testEvent
		if err := decoder.Decode(&event); err != nil {
			if errors.Is(err, io.EOF) {
				break
			}
			return counts{}, err
		}
		if event.Output != "" {
			fmt.Fprint(out, event.Output)
		}
		if event.Action == "fail" && event.Test == "" {
			failedPackages[event.Package] = true
		}
		if event.Test == "" || strings.Contains(event.Test, "/") {
			continue
		}
		if event.Action == "pass" || event.Action == "fail" || event.Action == "skip" {
			results[event.Package+"\x00"+event.Test] = event.Action
			if event.Action == "fail" {
				packagesWithFailedTests[event.Package] = true
			}
		}
	}
	var result counts
	for _, action := range results {
		if action == "pass" {
			result.passed++
		}
		if action == "fail" || action == "skip" {
			result.failed++
		}
	}
	for pkg := range failedPackages {
		if !packagesWithFailedTests[pkg] {
			result.failed++
		}
	}
	return result, nil
}

func execute(source, tests, mode string, deps []string, timeout time.Duration, out io.Writer) (result counts, runErr error) {
	out = &lockedWriter{out: out}
	work, err := os.MkdirTemp("", "eevee-go-")
	if err != nil {
		return counts{failed: 1}, err
	}
	defer os.RemoveAll(work)
	if err := copyTree(source, work, mode == "test"); err != nil {
		return counts{failed: 1}, err
	}
	if mode == "test" {
		if err := copyTree(tests, work, false); err != nil {
			return counts{failed: 1}, err
		}
	}
	if _, err := os.Stat(filepath.Join(work, "go.mod")); errors.Is(err, os.ErrNotExist) {
		if err := os.WriteFile(filepath.Join(work, "go.mod"), []byte("module eevee.local/submission\n\ngo 1.27\n"), 0644); err != nil {
			return counts{failed: 1}, err
		}
	}
	ctx, cancel := context.WithTimeout(context.Background(), timeout)
	defer cancel()
	if len(deps) > 0 {
		cmd := command(ctx, work, append([]string{"get"}, deps...)...)
		cmd.Stdout, cmd.Stderr = out, out
		if err := cmd.Run(); err != nil {
			return counts{failed: 1}, fmt.Errorf("install Go modules: %w", err)
		}
	}
	if mode == "run" {
		cmd := command(ctx, work, "run", ".")
		cmd.Stdout, cmd.Stderr = out, out
		if err := cmd.Run(); err != nil {
			return counts{failed: 1}, err
		}
		return counts{}, nil
	}
	cmd := command(ctx, work, "test", "-json", "-count=1", "-timeout=60s", "./...")
	stdout, err := cmd.StdoutPipe()
	if err != nil {
		return counts{failed: 1}, err
	}
	cmd.Stderr = out
	if err := cmd.Start(); err != nil {
		return counts{failed: 1}, err
	}
	result, parseErr := collect(stdout, out)
	runErr = cmd.Wait()
	if ctx.Err() != nil {
		runErr = fmt.Errorf("Go execution timed out after %s", timeout)
	}
	if parseErr != nil {
		runErr = fmt.Errorf("invalid go test output: %w", parseErr)
	}
	if result.passed+result.failed == 0 {
		result.failed = 1
		if runErr == nil {
			runErr = errors.New("no Go tests were executed")
		}
	}
	if runErr != nil && result.failed == 0 {
		result.failed = 1
	}
	return result, runErr
}

func main() {
	mode := flag.String("mode", "test", "test or run")
	source := flag.String("source", "/app/src", "source directory")
	tests := flag.String("tests", "/app/test", "teacher test directory")
	timeout := flag.Duration("timeout", 120*time.Second, "total execution deadline")
	var deps dependencies
	flag.Var(&deps, "dependency", "Go module@version (repeatable)")
	flag.Parse()
	if *mode != "test" && *mode != "run" {
		fmt.Fprintln(os.Stderr, "invalid mode")
		os.Exit(1)
	}
	result, err := execute(*source, *tests, *mode, deps, *timeout, os.Stdout)
	if err != nil {
		fmt.Fprintln(os.Stdout, err)
	}
	fmt.Printf("Tests: %d passed, %d total\nFailed: %d\n", result.passed, result.passed+result.failed, result.failed)
	if err != nil || result.failed > 0 {
		os.Exit(1)
	}
}
