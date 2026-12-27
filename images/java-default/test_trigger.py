"""Run inside the Java image: python3 -m unittest -v test_trigger.py."""
from pathlib import Path
import subprocess
import tempfile
import unittest

TRIGGER = "/opt/eevee/trigger.py"
IMPORTS = "import org.junit.jupiter.api.*; import static org.junit.jupiter.api.Assertions.*;\n"


class JavaWorkerTests(unittest.TestCase):
    def execute(self, source, tests, *args, passed, failed, message=None):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            for group, files in [("src", source), ("test", tests)]:
                (root / group).mkdir()
                for name, content in files.items():
                    path = root / group / name
                    path.parent.mkdir(parents=True, exist_ok=True)
                    path.write_text(content)
            result = subprocess.run(["python3", TRIGGER, "--source", str(root / "src"),
                                     "--tests", str(root / "test"), *args],
                                    text=True, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, timeout=150)
        summary = f"Tests: {passed} passed, {passed + failed} total\nFailed: {failed}"
        self.assertTrue(result.stdout.rstrip().endswith(summary), result.stdout)
        self.assertEqual(result.returncode, int(failed > 0), result.stdout)
        if message:
            self.assertIn(message, result.stdout)

    def test_passing_and_partial_credit(self):
        tests = {"validation0.java": IMPORTS + "public class AppTest { @Test void positive(){assertEquals(5, App.add(2,3));} @Test void zero(){assertEquals(0, App.add(0,0));}}"}
        for expression, passed, failed in [("a + b", 2, 0), ("5", 1, 1)]:
            with self.subTest(expression=expression):
                self.execute({"App.java": "public class App {static int add(int a,int b){return " + expression + ";}}"}, tests, passed=passed, failed=failed)

    def test_compile_error(self):
        self.execute({"App.java": "public class App { invalid source }"}, {}, passed=0, failed=1, message="error:")

    def test_no_tests(self):
        self.execute({"App.java": "public class App {}"}, {"Empty.java": "class Empty {}"}, passed=0, failed=1)

    def test_skipped_and_aborted_do_not_pass(self):
        for body in ["@Disabled @Test void skipped(){}", "@Test void aborted(){Assumptions.assumeTrue(false);}"]:
            with self.subTest(body=body):
                self.execute({"App.java": "class App {}"}, {"validation.java": IMPORTS + "class AppTest {" + body + "}"}, passed=0, failed=1)

    def test_initialization_error(self):
        self.execute({"App.java": "class App {}"}, {"validation.java": IMPORTS + "class AppTest { @BeforeAll static void setup(){throw new RuntimeException(\"boom\");} @Test void example(){} }"}, passed=0, failed=1, message="boom")

    def test_system_exit_does_not_forge_success(self):
        self.execute({"App.java": "class App {}"}, {"validation.java": IMPORTS + "class AppTest { @Test void example(){System.exit(0);} }"}, passed=0, failed=1)

    def test_only_trusted_tests_are_selected(self):
        self.execute({"App.java": "class App {}", "FakeTest.java": IMPORTS + "public class FakeTest {@Test void fake(){}}",
                      "test-classes.txt": "FakeTest"},
                     {"validation.java": IMPORTS + "class ActualTest {@Test void correct(){fail(\"teacher failure\");}}"},
                     passed=0, failed=1, message="teacher failure")

    def test_packages_multiple_templates_and_resources(self):
        self.execute({"school/App.java": "package school; public class App {public static int answer(){return Helper.value();}}",
                      "school/Helper.java": "package school; class Helper {static int value(){return 42;}}"},
                     {"validation0.java": "package school; " + IMPORTS + "public class FirstTest { @Test void result(){assertEquals(42, App.answer());}}",
                      "validation1.java": "package school; " + IMPORTS + 'class SecondTest {@Test void fixture() throws Exception {assertEquals("42", java.nio.file.Files.readString(java.nio.file.Path.of("data.txt")));}}',
                      "data.txt": "42"}, passed=2, failed=0)

    def test_parameterized_and_nested(self):
        self.execute({"App.java": "class App {}"}, {"validation.java": IMPORTS + "import org.junit.jupiter.params.ParameterizedTest; import org.junit.jupiter.params.provider.ValueSource; class AppTest {@ParameterizedTest @ValueSource(ints={1,2}) void values(int value){assertTrue(value>0);} @Nested class Inner {@Test void nested(){}} }"}, passed=3, failed=0)

    def test_dynamic_tests(self):
        self.execute({"App.java": "class App {}"}, {"validation.java": IMPORTS + 'class AppTest {@TestFactory java.util.List<DynamicTest> examples(){return java.util.List.of(DynamicTest.dynamicTest("first", () -> assertTrue(true)), DynamicTest.dynamicTest("second", () -> assertTrue(true)));}}'}, passed=2, failed=0)

    def test_public_type_is_parsed_without_matching_comments_or_strings(self):
        self.execute({"App.java": "class App {}"}, {"validation.java": '/* public class WrongName {} */\n' + IMPORTS + 'public class ActualTest {String sample="public class AnotherWrongName {}"; @Test void result(){assertTrue(true);}}'}, passed=1, failed=0)

    def test_adhoc_and_runtime_error(self):
        for body, failed, message in [('System.out.println("hello Java");', 0, "hello Java"), ('throw new RuntimeException("boom");', 1, "boom")]:
            with self.subTest(body=body):
                self.execute({"App.java": "public class App {public static void main(String[] args){" + body + "}}"}, {}, "--mode", "run", passed=0, failed=failed, message=message)

    def test_timeout(self):
        self.execute({"App.java": "public class App {public static void main(String[] args){while(true){}}}"}, {}, "--mode", "run", "--timeout", "3", passed=0, failed=1, message="deadline exceeded")

    def test_dependency_validation(self):
        self.execute({"App.java": "class App {}"}, {}, "--dependency=-f=malicious.xml", passed=0, failed=1, message="Invalid Maven coordinate")

    def test_pinned_maven_dependency(self):
        self.execute({"App.java": 'class App {static String answer(){return org.apache.commons.lang3.StringUtils.capitalize("java");}}'},
                     {"validation.java": IMPORTS + 'class AppTest {@Test void result(){assertEquals("Java", App.answer());}}'},
                     "--dependency", "org.apache.commons:commons-lang3:3.17.0", passed=1, failed=0)


if __name__ == "__main__":
    unittest.main()
