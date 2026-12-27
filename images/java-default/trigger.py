"""Compile Java workspaces and translate JUnit results to EEVEE's contract."""
import argparse
import os
from pathlib import Path
import re
import shutil
import signal
import subprocess
import tempfile
import time
import xml.etree.ElementTree as ET

RUNTIME = Path("/opt/eevee")
JUNIT = RUNTIME / "lib/junit-platform-console-standalone-1.11.4.jar"
COORDINATE = re.compile(r"[A-Za-z0-9_][A-Za-z0-9_.-]*:[A-Za-z0-9_][A-Za-z0-9_.-]*:[A-Za-z0-9_][A-Za-z0-9_.+-]*")


def run(command, work, deadline):
    remaining = deadline - time.monotonic()
    if remaining <= 0:
        raise TimeoutError("Java execution deadline exceeded")
    process = subprocess.Popen(command, cwd=work, start_new_session=True)
    try:
        return process.wait(timeout=remaining)
    except subprocess.TimeoutExpired:
        os.killpg(process.pid, signal.SIGKILL)
        process.wait()
        raise TimeoutError("Java execution deadline exceeded") from None


def copy_files(source, destination):
    for path in source.rglob("*"):
        if path.is_symlink():
            raise ValueError("Workspace symlinks are not supported")
        if path.is_file():
            target = destination / path.relative_to(source)
            target.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(path, target)


def install_dependencies(dependencies, work, deadline):
    if not dependencies:
        return []
    project = ET.Element("project", xmlns="http://maven.apache.org/POM/4.0.0")
    for key, value in [("modelVersion", "4.0.0"), ("groupId", "org.eevee"),
                       ("artifactId", "submission"), ("version", "1.0.0")]:
        ET.SubElement(project, key).text = value
    entries = ET.SubElement(project, "dependencies")
    for coordinate in dependencies:
        if not COORDINATE.fullmatch(coordinate):
            raise ValueError("Invalid Maven coordinate: " + coordinate)
        dependency = ET.SubElement(entries, "dependency")
        for key, value in zip(["groupId", "artifactId", "version"], coordinate.split(":")):
            ET.SubElement(dependency, key).text = value
    pom = work / "worker-dependencies.xml"
    ET.ElementTree(project).write(pom, encoding="utf-8", xml_declaration=True)
    libraries = work / "libraries"
    code = run(["mvn", "-B", "-ntp", "-f", str(pom),
                "org.apache.maven.plugins:maven-dependency-plugin:3.8.1:copy-dependencies",
                "-DoutputDirectory=" + str(libraries)], work, deadline)
    if code:
        raise ValueError("Unable to install Java dependencies")
    return [str(path) for path in sorted(libraries.glob("*.jar"))]


def read_summary(reports):
    passed = failed = 0
    for report in reports.glob("TEST-*.xml"):
        root = ET.parse(report).getroot()
        for test in root.iter("testcase"):
            if any(test.find(tag) is not None for tag in ["failure", "error", "skipped"]):
                failed += 1
            else:
                passed += 1
    return passed, failed


def execute(source, tests, mode, dependencies, timeout):
    deadline = time.monotonic() + timeout
    with tempfile.TemporaryDirectory(prefix="eevee-java-") as temporary:
        work = Path(temporary)
        student, teacher, classes, reports, project = [work / name for name in ["src", "test", "classes", "reports", "project"]]
        for path in [student, teacher, classes, reports, project]:
            path.mkdir()
        copy_files(source, student)
        if mode == "test":
            copy_files(tests, teacher)
        libraries = install_dependencies(dependencies, work, deadline)
        classpath = os.pathsep.join([str(JUNIT), *libraries])
        selectors = work / "test-classes.txt"
        code = run(["java", "-cp", str(RUNTIME), "EeveeCompile", str(student), mode,
                    str(teacher), str(classes), classpath, str(selectors)], work, deadline)
        if code:
            return 0, 1
        # Make template and student resources available both as files and via the classpath.
        for base in [student, teacher]:
            for path in base.rglob("*"):
                if path.is_file() and path.suffix not in [".java", ".class", ".jar"]:
                    relative = path.relative_to(base)
                    for destination in [project, classes]:
                        target = destination / relative
                        target.parent.mkdir(parents=True, exist_ok=True)
                        shutil.copyfile(path, target)
        classpath = os.pathsep.join([str(classes), classpath])
        if mode == "run":
            code = run(["java", "-cp", classpath, "App"], project, deadline)
            return 0, int(code != 0)
        test_classes = selectors.read_text().splitlines()
        if not test_classes:
            print("No trusted Java test classes were supplied", flush=True)
            return 0, 1
        command = ["java", "-cp", classpath, "org.junit.platform.console.ConsoleLauncher",
                   "execute", "--disable-ansi-colors", "--disable-banner", "--fail-if-no-tests",
                   "--include-engine", "junit-jupiter",
                   "--config", "junit.jupiter.extensions.autodetection.enabled=false",
                   "--reports-dir=" + str(reports)]
        for name in test_classes:
            command.extend(["--select-class", name])
        code = run(command, project, deadline)
        passed, failed = read_summary(reports)
        if not passed + failed or (code != 0 and not failed):
            failed += 1
        return passed, failed


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--mode", choices=["test", "run"], default="test")
    parser.add_argument("--source", type=Path, default=Path("/app/src"))
    parser.add_argument("--tests", type=Path, default=Path("/app/test"))
    parser.add_argument("--dependency", action="append", default=[])
    parser.add_argument("--timeout", type=float, default=120)
    args = parser.parse_args()
    try:
        passed, failed = execute(args.source, args.tests, args.mode, args.dependency, args.timeout)
    except (OSError, ValueError, TimeoutError, ET.ParseError) as error:
        print(error, flush=True)
        passed, failed = 0, 1
    print(f"Tests: {passed} passed, {passed + failed} total\nFailed: {failed}", flush=True)
    return int(failed > 0)


if __name__ == "__main__":
    raise SystemExit(main())
