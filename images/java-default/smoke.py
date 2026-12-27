"""Exercise the real bootstrap -> Java image -> grading summary contract."""
import base64
import json
import re
import subprocess
import sys
import uuid

image = sys.argv[1] if len(sys.argv) > 1 else "worker-java-default-img:latest"
bootstrap = sys.argv[2] if len(sys.argv) > 2 else "eevee-worker-bootstrap:latest"


def docker(*args, **kwargs):
    return subprocess.run(["docker", *args], text=True, capture_output=True,
                          timeout=180, **kwargs)


for name, expression, expected in [
    ("passing", "a + b", (2, 2, 0)),
    ("partial", "5", (1, 2, 1)),
    ("compile-error", "unknownIdentifier", (0, 1, 1)),
]:
    volume = "eevee-java-smoke-" + uuid.uuid4().hex
    docker("volume", "create", volume, check=True)
    mount = ["--mount", f"type=volume,src={volume},dst=/app"]
    try:
        definition = {
            "srcPath": "/app/src", "testPath": "/app/test", "dependencies": [],
            "files": {"src/App.java": "public class App { static int add(int a,int b){return " + expression + ";} }"},
            "testFiles": {"0-template.java": '''import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.assertEquals;
public class AppTest {
    @Test void positive() { assertEquals(5, App.add(2, 3)); }
    @Test void zero() { assertEquals(0, App.add(0, 0)); }
}
'''},
        }
        encoded = base64.b64encode(json.dumps(definition).encode()).decode()
        setup = docker("run", "--rm", *mount, "-e", "WORKER_DEFINITION_B64=" + encoded, bootstrap)
        assert setup.returncode == 0, setup.stdout + setup.stderr
        run = docker("run", "--rm", *mount, image)
        trace = run.stdout + run.stderr
        # The trigger writes its summary last on stdout, including build errors.
        summary = re.search(r"Tests: (\d+) passed, (\d+) total\nFailed: (\d+)\s*$", run.stdout)
        assert summary, trace
        actual = tuple(map(int, summary.groups()))
        assert actual == expected, (name, actual, trace)
        assert run.returncode == (0 if expected[2] == 0 else 1), trace
        print(f"{name}: {actual[0]} passed / {actual[1]} total, {actual[2]} failed")
    finally:
        docker("volume", "rm", volume, check=True)
