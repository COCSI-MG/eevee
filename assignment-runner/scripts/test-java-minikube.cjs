// Build the runner and load the Java/bootstrap images before running this script.
// Every cluster action targets Minikube and a fresh, disposable namespace.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const namespace = `eevee-java-check-${Date.now()}`;
const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'eevee-java-kube-'));
const kubectl = (...args) => execFileSync('kubectl', ['--context=minikube', '-n', namespace, ...args],
  { encoding: 'utf8', timeout: 30000 });
const config = path.join(temporary, 'config');
fs.writeFileSync(config, kubectl('config', 'view', '--minify', '--raw', '--flatten'), { mode: 0o600 });
process.env.KUBECONFIG = config;
process.env.K8S_NAMESPACE = namespace;
process.env.K8S_JOB_IMAGE_PULL_POLICY = 'Never';
process.env.WORKER_BOOTSTRAP_IMAGE = 'eevee-worker-bootstrap:latest';
process.env.WORKER_IMAGE_JAVA_DEFAULT = 'worker-java-default-img:latest';
delete process.env.KUBERNETES_SERVICE_HOST;
delete process.env.KUBERNETES_SERVICE_PORT;
require('tsconfig-paths').register({ baseUrl: path.resolve(__dirname, '../dist'), paths: { 'src/*': ['*'] } });
const { KubernetesService } = require('../dist/kubernetes/kubernetes.service');
const { WorkerService } = require('../dist/worker/worker.service');
const { WorkerType } = require('../dist/worker/enum/worker-type.enum');

async function main() {
  let created = false;
  try {
    kubectl('create', 'namespace', namespace);
    created = true;
    const service = new WorkerService(new KubernetesService());
    for (const [name, expression, expected] of [
      ['passing', 'a + b', [2, 0]], ['partial', '5', [1, 1]], ['compile-error', 'unknownIdentifier', [0, 1]],
    ]) {
      const result = await service.createWorkerWithInitContainer(`java-${name}`, WorkerType.JAVA_DEFAULT, {
        files: { 'src/App.java': `public class App {static int add(int a,int b){return ${expression};}}` },
        testFilesContent: [`import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.assertEquals;
public class AppTest {
    @Test void positive(){assertEquals(5, App.add(2,3));}
    @Test void zero(){assertEquals(0, App.add(0,0));}
}`],
      });
      assert.deepEqual([result.passes, result.failures], expected);
      process.stdout.write(JSON.stringify({ name, passes: result.passes, failures: result.failures }) + '\n');
    }
  } finally {
    try {
      if (created) kubectl('delete', 'namespace', namespace, '--wait=false');
    } finally {
      fs.rmSync(temporary, { recursive: true, force: true });
    }
  }
}
main().catch((error) => { process.stderr.write(String(error.message) + '\n'); process.exitCode = 1; });
