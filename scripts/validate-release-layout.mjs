import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Offline cross-chart validation with documentation-only inputs. This command
// never reads .env/kubeconfig/Secrets or runs kubectl, install, upgrade or push.
const repository=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const workspace=path.dirname(repository);
const output=path.join(workspace,'output/single-release-audit-20261119');
const yaml=createRequire(path.join(repository,'platform-api/package.json'))('js-yaml');
mkdirSync(output,{recursive:true});
const tag='single-release-audit-20261119';
const digest=`sha256:${'a'.repeat(64)}`;
const workerDigest=`sha256:${'b'.repeat(64)}`;
const peer={namespaceSelector:{matchLabels:{'kubernetes.io/metadata.name':'eevee'}},podSelector:{matchLabels:{app:'eevee-entrypoint-gateway'}}};
const eevee={config:{PLATFORM_MODULES_ENABLED:'espeon,ninetails'},
  platformApi:{image:{tag}},assignmentRunner:{image:{tag}},front:{image:{tag}},sourceStorage:{image:{tag}},
  platformModules:{espeon:{enabled:true},ninetails:{enabled:true,backendService:'ninetails-app.ninetails.svc',frontendService:'ninetails-app.ninetails.svc'}},
  workerImages:{nodeDefault:`registry.example.invalid/worker-node:${tag}`,pythonDefault:`registry.example.invalid/worker-python@${workerDigest}`}};
const espeon={frontend:{image:`registry.example.invalid/espeon-frontend:${tag}`},backend:{image:`registry.example.invalid/espeon-backend:${tag}`,database:{host:'synthetic-db',name:'synthetic',user:'synthetic'}}};
const ninetails={enabled:true,fullnameOverride:'ninetails',
  image:{repository:'registry.example.invalid/ninetails-app',digest},
  workspace:{image:`registry.example.invalid/ninetails-workspace@${workerDigest}`,imagePullSecrets:['synthetic-workspace-registry']},
  app:{publicUrl:'https://eevee.example.edu',eeveeApiUrl:'https://eevee.example.edu/api/v1',eeveeLoginUrl:'https://eevee.example.edu/login'},
  gateway:{baseUrl:'https://workspaces.example.net',existingSecret:'synthetic-gateway-key'},
  networkPolicy:{applicationPeers:[peer],kubernetesApiCidrs:['192.0.2.10/32'],httpsEgressCidrs:['198.51.100.10/32']},
  ingress:{gateway:{enabled:true,className:'nginx',tlsSecretName:'synthetic-wildcard-tls'}}};

function render(name,chart,namespace,values){
  const file=path.join(output,`${name}-synthetic-values.json`);
  writeFileSync(file,JSON.stringify(values,null,2)+'\n');
  for(const args of [['lint',chart,'--strict','-f',file],['template',name,chart,'--namespace',namespace,'-f',file]]){
    const result=spawnSync('helm',args,{cwd:repository,encoding:'utf8',windowsHide:true,timeout:30000,maxBuffer:4*1024*1024});
    if(result.status!==0)throw new Error(`${name}: ${args[0]} failed: ${result.stderr||result.stdout||result.error?.message}`);
    writeFileSync(path.join(output,`${name}-${args[0]}.log`),result.stdout+result.stderr);
    if(args[0]==='template')return yaml.loadAll(result.stdout).filter(Boolean).map(object=>({...object,metadata:{...object.metadata,namespace:object.metadata.namespace??namespace}}));
  }
}
const e=render('eevee','infrastructure/helm/eevee','eevee',eevee);
const s=render('espeon','../ESPEON/infrastructure/helm/espeon','eevee',espeon);
const n=render('ninetails','../ninetails/deploy/helm/ninetails','ninetails',ninetails);
const objects=[...e,...s,...n];
const named=(group,kind,name)=>{const object=group.find(x=>x.kind===kind&&x.metadata.name===name);assert.ok(object,`${kind}/${name} missing`);return object;};
const conf=named(e,'ConfigMap','eevee-entrypoint-nginx').data['default.conf'];
writeFileSync(path.join(output,'eevee-gateway-nginx.conf'),conf.replaceAll('${NGINX_LOCAL_RESOLVERS}','127.0.0.11').replaceAll('${NGINX_STORAGE_HOST}','source-storage'));
const appService=named(n,'Service','ninetails-app');
assert.equal(appService.metadata.namespace,'ninetails');
assert.ok(conf.includes('proxy_pass http://ninetails-app.ninetails.svc:3100;'));
assert.ok(conf.includes('location ^~ /ninetails/'));
assert.ok(conf.includes('proxy_pass http://espeon-frontend-service:80/;'));
assert.ok(conf.includes('proxy_pass http://espeon-backend-service:3000/;'));
assert.ok(conf.includes('proxy_pass http://espeon-backend-service:3001/;'));
named(s,'Service','espeon-frontend-service');named(s,'Service','espeon-backend-service');
const runner=named(e,'Deployment','assignment-runner-deployment').spec.template.spec.containers[0];
const env=Object.fromEntries(runner.env.map(x=>[x.name,x.value]));
assert.equal(env.WORKER_IMAGE_NODE_DEFAULT,eevee.workerImages.nodeDefault,'Helm replaced a pinned worker tag');
assert.equal(env.WORKER_IMAGE_PYTHON_DEFAULT,eevee.workerImages.pythonDefault,'Helm replaced a worker digest');
const policy=named(n,'NetworkPolicy','ninetails-control-plane');
const routePeer=policy.spec.ingress.find(rule=>rule.from?.some(x=>JSON.stringify(x)===JSON.stringify(peer)));
assert.ok(routePeer,'EEVEE gateway cannot reach Ninetails across namespaces');
assert.deepEqual(routePeer.ports,[{protocol:'TCP',port:3100}],'EEVEE application proxy must not gain workload-gateway access');
const ingress=named(n,'Ingress','ninetails-gateway');
assert.equal(ingress.spec.rules[0].host,'*.workspaces.example.net');
assert.equal(n.some(x=>x.kind==='Ingress'&&x.metadata.name==='ninetails-app'),false,'EEVEE owns the app path in this fixture');
assert.ok(named(s,'Job','espeon-platform-identity-1').metadata.annotations['helm.sh/hook'].includes('pre-upgrade'));
const make=readFileSync(path.join(repository,'Makefile'),'utf8');
assert.match(make,/build-images:[\s\S]*?build-file-storage-api/);
assert.match(make,/push-images:[\s\S]*?push-file-storage-api/);
assert.equal(/(?:worker-[^\s]+|eevee-worker-bootstrap):latest/.test(make),false,'Worker build targets ignored TAG');
const imageInventory=[];const requiredSecrets=[];
for(const object of objects){
  for(const tls of object.spec?.tls??[])if(tls.secretName)requiredSecrets.push({namespace:object.metadata.namespace,workload:object.metadata.name,name:tls.secretName,usage:'ingress-tls'});
  const pod=object.kind==='Deployment'||object.kind==='Job'?object.spec.template.spec:null;
  if(!pod)continue;
  for(const secret of pod.imagePullSecrets??[])requiredSecrets.push({namespace:object.metadata.namespace,workload:object.metadata.name,name:secret.name,usage:'image-pull'});
  for(const container of [...pod.initContainers??[],...pod.containers??[]]){
    imageInventory.push({namespace:object.metadata.namespace,kind:object.kind,name:object.metadata.name,container:container.name,image:container.image});
    for(const entry of container.env??[])if(entry.valueFrom?.secretKeyRef)requiredSecrets.push({namespace:object.metadata.namespace,workload:object.metadata.name,...entry.valueFrom.secretKeyRef});
  }
}
const workerImageInventory=Object.entries(env).filter(([name,value])=>name.startsWith('WORKER_')&&typeof value==='string').map(([name,image])=>({name,image}));
const report={status:'passed',scope:'offline synthetic layout only; no deployment or live readiness established',checkedAt:new Date().toISOString(),checks:['three charts lint and render','EEVEE-to-ESPEON HTTP/WS services','cross-namespace Ninetails application service','application-only ingress permission','separate wildcard workspace ingress','exact worker tag and digest preservation','storage build/push inclusion','ESPEON identity migration hook'],imageInventory,workerImageInventory,requiredSecrets};
writeFileSync(path.join(output,'release-layout.json'),JSON.stringify(report,null,2)+'\n');
console.log(`PASS: ${report.checks.length} offline release-layout checks; ${objects.length} synthetic Kubernetes objects.`);
