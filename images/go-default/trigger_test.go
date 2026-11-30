package main

import (
	"bytes"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func writeFixture(t *testing.T, root, name, content string) {
	t.Helper()
	path := filepath.Join(root, name)
	if err := os.MkdirAll(filepath.Dir(path), 0755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(path, []byte(content), 0644); err != nil {
		t.Fatal(err)
	}
}

func TestExecution(t *testing.T) {
	scenarios := []struct {
		name, source, tests, mode, output string
		passed, failed                    int
		wantError                         bool
	}{
		{"passing", "package main\nfunc Add(a,b int) int {return a+b}", "package main\nimport \"testing\"\nfunc TestAdd(t *testing.T){if Add(2,3)!=5 {t.Fatal(\"wrong answer\")}}", "test", "PASS", 1, 0, false},
		{"partial", "package main\nfunc Add(a,b int) int {return a+b}", "package main\nimport \"testing\"\nfunc TestPass(t *testing.T){}\nfunc TestFail(t *testing.T){t.Fatal(\"wrong answer\")}", "test", "wrong answer", 1, 1, true},
		{"compile error", "package main\nthis is invalid", "package main\nimport \"testing\"\nfunc TestExample(t *testing.T){}", "test", "syntax error", 0, 1, true},
		{"panic", "package main", "package main\nimport \"testing\"\nfunc TestPanic(t *testing.T){panic(\"boom\")}", "test", "boom", 0, 1, true},
		{"skipped", "package main", "package main\nimport \"testing\"\nfunc TestSkip(t *testing.T){t.Skip(\"skipped\")}", "test", "SKIP", 0, 1, false},
		{"no tests", "package main", "package main", "test", "no Go tests", 0, 1, true},
		{"adhoc", "package main\nimport \"fmt\"\nfunc main(){fmt.Println(\"hello Go\")}", "", "run", "hello Go", 0, 0, false},
		{"adhoc error", "package main\nfunc main(){panic(\"boom\")}", "", "run", "boom", 0, 1, true},
	}
	for _, scenario := range scenarios {
		t.Run(scenario.name, func(t *testing.T) {
			source, tests := t.TempDir(), t.TempDir()
			writeFixture(t, source, "app.go", scenario.source)
			if scenario.tests != "" {
				writeFixture(t, tests, "validation_test.go", scenario.tests)
			}
			var out bytes.Buffer
			result, err := execute(source, tests, scenario.mode, nil, 90*time.Second, &out)
			if result.passed != scenario.passed || result.failed != scenario.failed || (err != nil) != scenario.wantError {
				t.Fatalf("got %+v, err=%v; output=%s", result, err, &out)
			}
			trace := out.String()
			if err != nil {
				trace += err.Error()
			}
			if !strings.Contains(trace, scenario.output) {
				t.Fatalf("missing %q in %s", scenario.output, trace)
			}
		})
	}
}

func TestWorkspaceAndTrustedTests(t *testing.T) {
	source, tests := t.TempDir(), t.TempDir()
	writeFixture(t, source, "go.mod", "module example.com/exercise\n\ngo 1.27\n")
	writeFixture(t, source, "app.go", "package main\nimport \"example.com/exercise/helper\"\nfunc Add(a,b int)int{return helper.Add(a,b)}")
	writeFixture(t, source, "helper/add.go", "package helper\nfunc Add(a,b int)int{return a+b}")
	writeFixture(t, source, "student_test.go", "invalid student test must not be collected")
	writeFixture(t, source, "validation_test.go", "invalid collision must be replaced by trusted tests")
	writeFixture(t, tests, "validation_test.go", "package main\nimport (\"testing\";\"os\")\nfunc TestResource(t *testing.T){b,e:=os.ReadFile(\"fixture.txt\");if e!=nil || string(b)!=\"5\" || Add(2,3)!=5{t.Fatal(\"bad fixture\")}}")
	writeFixture(t, tests, "fixture.txt", "5")
	var out bytes.Buffer
	result, err := execute(source, tests, "test", nil, 90*time.Second, &out)
	if err != nil || result.passed != 1 || result.failed != 0 {
		t.Fatalf("%+v %v %s", result, err, &out)
	}
}

func TestTimeout(t *testing.T) {
	source, tests := t.TempDir(), t.TempDir()
	writeFixture(t, source, "app.go", "package main\nfunc main(){for{}}")
	var out bytes.Buffer
	start := time.Now()
	result, err := execute(source, tests, "run", nil, 2*time.Second, &out)
	if err == nil || result.failed != 1 || time.Since(start) > 6*time.Second {
		t.Fatalf("%+v %v", result, err)
	}
}

func TestModuleDependency(t *testing.T) {
	source, tests := t.TempDir(), t.TempDir()
	writeFixture(t, source, "go.mod", "module eevee.local/submission\n\ngo 1.27\n\nreplace example.com/helper => ./helper\n")
	writeFixture(t, source, "app.go", "package main\nimport \"example.com/helper\"\nfunc Answer()int{return helper.Answer()}")
	writeFixture(t, source, "helper/go.mod", "module example.com/helper\n\ngo 1.27\n")
	writeFixture(t, source, "helper/helper.go", "package helper\nfunc Answer()int{return 42}")
	writeFixture(t, tests, "validation_test.go", "package main\nimport \"testing\"\nfunc TestAnswer(t *testing.T){if Answer()!=42{t.Fatal(\"wrong answer\")}}")
	var out bytes.Buffer
	result, err := execute(source, tests, "test", []string{"example.com/helper@v0.0.0"}, 90*time.Second, &out)
	if err != nil || result.passed != 1 || result.failed != 0 {
		t.Fatalf("%+v %v %s", result, err, &out)
	}
}

func TestTopLevelScoring(t *testing.T) {
	input := `{"Action":"pass","Package":"p","Test":"TestParent/child"}
{"Action":"pass","Package":"p","Test":"TestParent"}
{"Action":"fail","Package":"broken"}
{"Action":"skip","Package":"p","Test":"TestSkipped"}`
	result, err := collect(strings.NewReader(input), &bytes.Buffer{})
	if err != nil || result.passed != 1 || result.failed != 2 {
		t.Fatalf("%+v %v", result, err)
	}
}
