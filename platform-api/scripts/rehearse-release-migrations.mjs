import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { createHash, randomBytes } from 'node:crypto';
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const api = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const repository = path.dirname(api);
const output = path.resolve(
  repository,
  '../output/single-release-implementation-20261119',
);
mkdirSync(output, { recursive: true });
const require = createRequire(path.join(api, 'package.json'));
const ts = require('typescript');
const { DataSource } = require('typeorm');
const migrationDirectory = path.join(api, 'src/migrations');
const migrationFiles = readdirSync(migrationDirectory)
  .filter((name) => /^\d+-.+\.ts$/.test(name))
  .sort();
const migrationClasses = migrationFiles.map((name) => {
  const filename = path.join(migrationDirectory, name);
  const result = ts.transpileModule(readFileSync(filename, 'utf8'), {
    fileName: filename,
    reportDiagnostics: true,
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2021,
      esModuleInterop: true,
    },
  });
  const errors =
    result.diagnostics?.filter(
      (d) => d.category === ts.DiagnosticCategory.Error,
    ) ?? [];
  assert.equal(errors.length, 0, `Migration syntax errors in ${name}`);
  const module = { exports: {} };
  new Function(
    'require',
    'module',
    'exports',
    '__filename',
    '__dirname',
    result.outputText,
  )(require, module, module.exports, filename, migrationDirectory);
  const klass = Object.values(module.exports).find(
    (value) => typeof value === 'function',
  );
  assert.ok(klass, `No migration class in ${name}`);
  return klass;
});
const report = {
  scope:
    'fresh and synthetic legacy PostgreSQL16 only; no .env, existing DB, source synchronization, account or cluster access',
  startedAt: new Date().toISOString(),
  migrations: migrationFiles,
  sourceHashes: migrationFiles.map((name) => ({
    name,
    sha256: createHash('sha256')
      .update(readFileSync(path.join(migrationDirectory, name)))
      .digest('hex'),
  })),
  cases: [],
};
let container, admin;
const name = `eevee-migration-synthetic-${randomBytes(6).toString('hex')}`;
const password = randomBytes(24).toString('hex');
function docker(args) {
  const result = spawnSync('docker', args, {
    encoding: 'utf8',
    windowsHide: true,
    timeout: 30000,
  });
  if (result.status !== 0)
    throw new Error(
      `Disposable PostgreSQL command failed: ${result.stderr?.slice(-1200) || result.error?.message}`,
    );
  return result.stdout.trim();
}
let port;
function source(database, migrations = migrationClasses) {
  return new DataSource({
    type: 'postgres',
    host: '127.0.0.1',
    port,
    username: 'harness',
    password,
    database,
    migrations,
    synchronize: false,
    dropSchema: false,
    migrationsRun: false,
    migrationsTransactionMode: 'all',
    connectTimeoutMS: 10000,
    logging: false,
  });
}
async function fresh() {
  const db = source('eevee_harness');
  await db.initialize();
  try {
    const applied = await db.runMigrations({ transaction: 'all' });
    assert.equal(await db.showMigrations(), false);
    const tables = await db.query(
      "SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY tablename",
    );
    report.cases.push({
      name: 'fresh full history',
      status: 'passed',
      applied: applied.map((item) => item.name),
      tables: tables.map((t) => t.tablename),
    });
    return db;
  } catch (error) {
    await db.destroy();
    throw error;
  }
}
async function preservation() {
  await admin.query('CREATE DATABASE eevee_legacy_harness');
  const before = migrationClasses.filter(
    (klass) => Number(klass.name.match(/\d+$/)?.[0]) < 1788317999999,
  );
  const db = source('eevee_legacy_harness', before);
  await db.initialize();
  try {
    await db.runMigrations({ transaction: 'all' });
    await db.query(
      `INSERT INTO "user" (id,email,name,"isAdmin","passwordHash") VALUES (101,'migration-student@example.invalid','Synthetic Student',false,'synthetic-not-a-password-hash')`,
    );
    await db.query(
      `INSERT INTO class (id,name) VALUES (101,'Synthetic legacy class')`,
    );
    await db.query(
      `INSERT INTO class (id,name) VALUES (102,'Synthetic second legacy class')`,
    );
    await db.query(
      `INSERT INTO assignment (id,"classId",title,description,"maxAttempts","workerType") VALUES (101,101,'Synthetic task','Do not use in production',3,'node_default')`,
    );
    await db.query(
      `INSERT INTO assignment (id,"classId",title,description,"maxAttempts","workerType") VALUES (102,102,'Synthetic second task','Do not use in production',3,'node_default')`,
    );
    await db.query(
      `INSERT INTO template (id,title,"filePath",content,"workerType") VALUES (301,'Legacy React alias','synthetic-unused-path.txt','legacy template content sentinel','node_react')`,
    );
    await db.query(
      `INSERT INTO template_param (name,"templateId") VALUES ('legacy_parameter',301)`,
    );
    await db.query(
      `INSERT INTO assignment_template ("assignmentId","templateId") VALUES (101,301),(102,301)`,
    );
    await db.query(
      `INSERT INTO attempt (id,attempt,"userId","assignmentId","isAcceptable",score,passes,fails,report) VALUES (101,1,101,101,true,0.75,3,1,'Synthetic completed report')`,
    );
    await db.query(
      `INSERT INTO user_class ("userId","classId") VALUES (101,101)`,
    );
    const [original] = await db.query('SELECT * FROM attempt WHERE id=101');
    const bridgeClass = migrationClasses.find(
      (klass) => klass.name === 'ReconcileLegacyFoundation1788317999999',
    );
    assert.ok(bridgeClass);
    const query = db.createQueryRunner();
    let establishedAttempt;
    try {
      await query.startTransaction();
      await new bridgeClass().up(query);
      await query.commitTransaction();
      const [first] = await db.query('SELECT * FROM attempt WHERE id=101');
      for (const [key, value] of Object.entries(original))
        assert.deepEqual(
          first[key],
          value,
          `Legacy attempt field changed: ${key}`,
        );
      assert.equal(
        first.status,
        'completed',
        'Completed legacy grade/report must not become a pending job',
      );
      await db.query(
        `UPDATE attempt SET status='running',"createdAt"='2020-01-02T03:04:05Z',"receivedWork"='{"src/index.ts":"legacy source sentinel"}'::jsonb WHERE id=101`,
      );
      await db.query(`UPDATE assignment SET "createdById"=101 WHERE id=101`);
      await db.query(
        `UPDATE class SET description='legacy class description sentinel' WHERE id=101`,
      );
      await db.query(
        `UPDATE user_class SET id=9001 WHERE "userId"=101 AND "classId"=101`,
      );
      await db.query(
        `UPDATE assignment SET "initSqlScript"='SELECT 42;',"boilerplateFilePath"='legacy/source.txt' WHERE id=101`,
      );
      const [established] = await db.query(
        'SELECT * FROM attempt WHERE id=101',
      );
      establishedAttempt = established;
      const sequencesBefore = await db.query(
        "SELECT sequencename FROM pg_sequences WHERE schemaname='public' ORDER BY sequencename",
      );
      await query.startTransaction();
      await new bridgeClass().up(query);
      await new bridgeClass().down(query);
      await query.commitTransaction();
      const [retained] = await db.query('SELECT * FROM attempt WHERE id=101');
      assert.deepEqual(
        retained,
        established,
        'Bridge changed existing attempt content/status/time',
      );
      const [assignment] = await db.query(
        'SELECT "createdById" FROM assignment WHERE id=101',
      );
      assert.equal(assignment.createdById, 101);
      const [cls] = await db.query(
        'SELECT description FROM class WHERE id=101',
      );
      assert.equal(cls.description, 'legacy class description sentinel');
      const [enrollment] = await db.query(
        'SELECT id FROM user_class WHERE "userId"=101 AND "classId"=101',
      );
      assert.equal(enrollment.id, 9001);
      const [source] = await db.query(
        'SELECT "initSqlScript","boilerplateFilePath" FROM assignment WHERE id=101',
      );
      assert.deepEqual(source, {
        initSqlScript: 'SELECT 42;',
        boilerplateFilePath: 'legacy/source.txt',
      });
      const sequencesAfter = await db.query(
        "SELECT sequencename FROM pg_sequences WHERE schemaname='public' ORDER BY sequencename",
      );
      assert.deepEqual(
        sequencesAfter,
        sequencesBefore,
        'Repeated bridge created redundant sequences',
      );
      report.cases.push({
        name: 'additive bridge and repeated up/down preserve established attempt/source/actor data',
        status: 'passed',
        legacyFieldsPreserved: Object.keys(original),
        retainedStatus: retained.status,
      });
    } finally {
      if (query.isTransactionActive) await query.rollbackTransaction();
      await query.release();
    }
    const upgrade = source('eevee_legacy_harness');
    await upgrade.initialize();
    try {
      const applied = await upgrade.runMigrations({ transaction: 'all' });
      assert.equal(await upgrade.showMigrations(), false);
      const [attempt] = await upgrade.query(
        'SELECT * FROM attempt WHERE id=101',
      );
      for (const [key, value] of Object.entries(original))
        assert.deepEqual(
          attempt[key],
          value,
          `Pending upgrade changed legacy attempt field: ${key}`,
        );
      assert.equal(attempt.status, 'running');
      assert.equal(
        attempt.createdAt.getTime(),
        establishedAttempt.createdAt.getTime(),
      );
      assert.deepEqual(attempt.receivedWork, {
        'src/index.ts': 'legacy source sentinel',
      });
      const [enrollment] = await upgrade.query(
        'SELECT id FROM user_class WHERE "userId"=101 AND "classId"=101',
      );
      assert.equal(enrollment.id, 9001);
      const templates = await upgrade.query(
        `SELECT t.content,t."workerType",t."classId",p.type FROM template t JOIN template_param p ON p."templateId"=t.id WHERE t.title='Legacy React alias' ORDER BY t."classId"`,
      );
      assert.equal(templates.length, 2);
      for (const template of templates) {
        assert.equal(template.content, 'legacy template content sentinel');
        assert.equal(template.workerType, 'node_react');
        assert.equal(template.type, 'STRING');
      }
      const users = await upgrade.query(
        'SELECT id,email,role FROM "user" WHERE id=101',
      );
      assert.deepEqual(users, [
        { id: 101, email: 'migration-student@example.invalid', role: 'aluno' },
      ]);
      report.cases.push({
        name: 'populated legacy pending migration upgrade',
        status: 'passed',
        applied: applied.map((item) => item.name),
        checks: [
          'legacy attempt grading/source/status/time preserved',
          'existing enrollment surrogate ID preserved',
          'shared legacy template cloned per class with source/parameters/alias retained',
          'existing user identity retained with reviewed historical role mapping',
        ],
      });
    } finally {
      await upgrade.destroy();
    }
  } finally {
    await db.destroy();
  }
}
async function capabilities(db) {
  await db.query(
    `INSERT INTO "user" (id,email,name,"passwordHash",role) VALUES (201,'capability@example.invalid','Synthetic Capability','synthetic-not-a-password-hash','admin')`,
  );
  await db.query(
    `INSERT INTO class (id,name,description,"teacherId") VALUES (201,'Synthetic schema capability','Disposable only',201)`,
  );
  const workers = [
    'node_default',
    'javascript_default',
    'node_nestjs',
    'node_reactjs_cypress',
    'node_grpcjs',
    'node_nextjs_cypress',
    'node_default_postgresql',
    'node_nestjs_postgresql',
    'node_teraorm',
    'python_default',
  ];
  for (const worker of workers) {
    const [assignment] = await db.query(
      `INSERT INTO assignment ("classId",title,description,"maxAttempts","workerType","initSqlScript","boilerplateFilePath") VALUES (201,$1,'Synthetic capability only',2,$2,'SELECT 42;',NULL) RETURNING id`,
      [worker, worker],
    );
    const [template] = await db.query(
      `INSERT INTO template (title,"filePath",content,"workerType","classId") VALUES ($1,NULL,'inline synthetic template',$2,201) RETURNING id`,
      [worker, worker],
    );
    await db.query(
      `INSERT INTO template_param (name,type,"templateId") VALUES ('flag','BOOLEAN',$1)`,
      [template.id],
    );
    const [preview] = await db.query(
      `INSERT INTO scheduling_preview_runs ("userId","assignmentId") VALUES (201,$1) RETURNING id,status`,
      [assignment.id],
    );
    assert.equal(preview.status, 'pending');
    await db.query(
      `UPDATE scheduling_preview_runs SET status='completed',score=1,"completedAt"=now() WHERE id=$1`,
      [preview.id],
    );
  }
  const [enrollment] = await db.query(
    `INSERT INTO user_class ("userId","classId") VALUES (201,201) RETURNING id`,
  );
  assert.ok(enrollment.id > 0);
  await assert.rejects(
    db.query(`INSERT INTO user_class ("userId","classId") VALUES (201,201)`),
    { code: '23505' },
  );
  const [primary] = await db.query(
    `SELECT array_agg(a.attname::text ORDER BY u.ordinality) AS columns FROM pg_constraint c CROSS JOIN LATERAL unnest(c.conkey) WITH ORDINALITY AS u(attnum,ordinality) JOIN pg_attribute a ON a.attrelid=c.conrelid AND a.attnum=u.attnum WHERE c.conrelid='user_class'::regclass AND c.contype='p'`,
  );
  assert.deepEqual(primary.columns, ['userId', 'classId']);
  const workerEnums = await db.query(
    `SELECT t.typname AS type,e.enumlabel AS label FROM pg_enum e JOIN pg_type t ON t.oid=e.enumtypid WHERE t.typname IN ('assignment_workertype_enum','template_workertype_enum') ORDER BY t.typname,e.enumsortorder`,
  );
  report.workerEnumCompatibility = {
    requiredLabels: workers,
    legacyLabels: workerEnums.filter((row) => !workers.includes(row.label)),
    note: 'Legacy labels are retained, never coerced or removed. The application must normalize legacy aliases explicitly.',
  };
  report.cases.push({
    name: 'current schema capabilities after committed full migration',
    status: 'passed',
    workerLabelsInserted: workers,
    checks: [
      'inline templates with null filePath',
      'typed template parameters',
      'SQL/boilerplate columns',
      'preview lifecycle table',
      'surrogate enrollment IDs',
      'original enrollment uniqueness/PK retained',
    ],
  });
}
async function entityComparison(db) {
  require('ts-node').register({
    transpileOnly: true,
    skipProject: true,
    compilerOptions: {
      module: 'CommonJS',
      target: 'ES2021',
      experimentalDecorators: true,
      emitDecoratorMetadata: true,
      esModuleInterop: true,
      skipLibCheck: true,
    },
  });
  require('tsconfig-paths').register({
    baseUrl: api,
    paths: { 'src/*': ['src/*'] },
  });
  const entities = [];
  function visit(directory) {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      const filename = path.join(directory, entry.name);
      if (entry.isDirectory()) visit(filename);
      else if (entry.name.endsWith('.entity.ts')) {
        const exports = require(filename);
        entities.push(
          ...Object.values(exports).filter(
            (value) => typeof value === 'function',
          ),
        );
      }
    }
  }
  visit(path.join(api, 'src'));
  const schema = source('eevee_harness', []);
  schema.options.entities = entities;
  await schema.initialize();
  try {
    const diff = await schema.driver.createSchemaBuilder().log();
    const upQueries = diff.upQueries.map((q) => q.query);
    const missingRuntimeShape = upQueries.filter((query) =>
      /^CREATE TABLE|^ALTER TABLE .* ADD "/.test(query),
    );
    assert.deepEqual(
      missingRuntimeShape,
      [],
      'Migrated schema is still missing entity runtime tables/columns',
    );
    report.entityComparison = {
      entityCount: schema.entityMetadatas.length,
      missingRuntimeShape,
      upQueries,
      note: 'Inspection only. Remaining naming/PK-policy/enum-alias differences were not synchronized or applied.',
    };
  } finally {
    await schema.destroy();
  }
}
try {
  container = docker([
    'run',
    '--detach',
    '--rm',
    '--pull=never',
    '--name',
    name,
    '--label',
    'eevee.synthetic=migration-20261119',
    '--tmpfs',
    '/var/lib/postgresql/data',
    '-p',
    '127.0.0.1::5432',
    '-e',
    'POSTGRES_DB=eevee_harness',
    '-e',
    'POSTGRES_USER=harness',
    '-e',
    `POSTGRES_PASSWORD=${password}`,
    'postgres:16-alpine',
  ]);
  assert.match(container, /^[a-f0-9]{64}$/);
  let ready = false;
  for (let attempt = 0; attempt < 30; attempt++) {
    const check = spawnSync(
      'docker',
      [
        'exec',
        container,
        'pg_isready',
        '-h',
        '127.0.0.1',
        '-U',
        'harness',
        '-d',
        'eevee_harness',
      ],
      { encoding: 'utf8', windowsHide: true, timeout: 3000 },
    );
    if (check.status === 0) {
      ready = true;
      break;
    }
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  assert.ok(ready, 'Disposable PostgreSQL final TCP listener was not ready');
  const match = /^127\.0\.0\.1:(\d+)$/.exec(
    docker(['port', container, '5432/tcp']),
  );
  assert.ok(match);
  port = Number(match[1]);
  admin = source('postgres', []);
  await admin.initialize();
  const db = await fresh();
  try {
    await entityComparison(db);
    await capabilities(db);
  } finally {
    await db.destroy();
  }
  await preservation();
  report.status = 'passed';
} catch (error) {
  report.status = 'failed';
  report.error = { name: error.name, message: error.message, code: error.code };
  console.error(JSON.stringify(report.error));
  process.exitCode = 1;
} finally {
  if (admin?.isInitialized) await admin.destroy();
  if (container && /^[a-f0-9]{64}$/.test(container)) {
    docker(['rm', '--force', container]);
    report.disposableContainerRemoved = true;
  }
  report.completedAt = new Date().toISOString();
  writeFileSync(
    path.join(output, 'migration-rehearsal.json'),
    JSON.stringify(report, null, 2) + '\n',
  );
  console.log(
    JSON.stringify({
      status: report.status,
      cases: report.cases.map((c) => ({ name: c.name, status: c.status })),
      entityDiffQueries: report.entityComparison?.upQueries.length,
      disposableContainerRemoved: report.disposableContainerRemoved,
    }),
  );
}
