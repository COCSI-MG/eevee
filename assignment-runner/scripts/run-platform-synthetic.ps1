$ErrorActionPreference = 'Stop'
$repo = (Resolve-Path (Join-Path $PSScriptRoot '../..')).Path
$name = 'eevee-platform-synthetic-' + [guid]::NewGuid().ToString('N').Substring(0,12)
$created = $false
try {
  docker run --detach --pull=never --name $name --network none --read-only --tmpfs /data redis:7.2-bookworm redis-server --port 16379 --save '' --appendonly no
  if ($LASTEXITCODE -ne 0) { throw 'Synthetic Redis start failed' }
  $created = $true
  docker run --rm --pull=never --network "container:$name" --read-only --tmpfs /tmp --cap-drop ALL --security-opt no-new-privileges --mount "type=bind,source=$repo,target=/repo,readonly" --workdir /repo/assignment-runner --entrypoint /usr/bin/env node:24-alpine -i PATH=/usr/local/bin:/usr/bin:/bin EEVEE_PLATFORM_SYNTHETIC_TEST=true node node_modules/jest/bin/jest.js --runInBand --cacheDirectory /tmp/jest-cache --config /repo/scripts/jest-platform-synthetic.cjs --runTestsByPath src/platform/platform-shared-queue.spec.ts
  if ($LASTEXITCODE -ne 0) { throw 'Synthetic shared queue test failed' }
} finally {
  if ($created) { docker rm --force $name | Out-Null }
}
