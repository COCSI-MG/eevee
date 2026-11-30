GHCR_NAMESPACE ?= ghcr.io/cocsi-mg
TAG            ?= latest
# PRIVATE_KEY_PATH ?= ~/.ssh/id_personal
PRIVATE_KEY_PATH ?= secrets/id_iee_cluster

HELM_RELEASE ?= eevee
NAMESPACE    ?= eevee-cefetrj
CHART        ?= infrastructure/helm/eevee
VALUES       ?= infrastructure/helm/eevee/values.yaml

DOCS_IMAGE ?= eevee-docs:local
DOCS_PORT  ?= 8000

SOURCE_STORAGE_PORT ?= 3320
NODE ?= node

.DEFAULT_GOAL := help

.PHONY: test-invitations
test-invitations:
	cd platform-api && npm run test:invitations

.PHONY: seed-classroom seed-classroom-preview check-classroom-seed
.PHONY: configure-local
.PHONY: status-deploy
.PHONY: integrations sync-integrations

.PHONY: help setup up up-infra up-minikube up-docker up-platform-api up-assignment-runner up-front up-file-storage-api seed down prepare-workers migration-show migration-run deploy

help:
	@echo "EEVEE - comandos de desenvolvimento"
	@echo ""
	@echo "  make setup                 Instala dependencias e compila os contratos compartilhados"
	@echo "  make prepare-workers       Constroi e carrega todas as imagens de execucao no Minikube"
	@echo "  make up                    Inicia a infraestrutura, o armazenamento e seu tunel local"
	@echo "  make up-infra              Inicia somente Minikube, PostgreSQL e Redis"
	@echo "  make configure-local       Prepara a configuracao local das integracoes EEVEE"
	@echo "  make integrations          Lista manifests, IDs e os package.json de cada modulo"
	@echo "  make sync-integrations     Valida manifests e atualiza os valores locais de release"
	@echo "  make up-platform-api       Inicia a Platform API"
	@echo "  make up-assignment-runner  Inicia o Assignment Runner"
	@echo "  make up-front              Inicia o frontend"
	@echo "  make up-file-storage-api   Prepara o armazenamento no Minikube e abre o tunel local"
	@echo "  make seed                  Cria os usuarios locais de demonstracao"
	@echo "  make seed-classroom-preview Mostra as turmas e atividades a criar, sem gravar"
	@echo "  make seed-classroom         Cria turmas, laboratorios e questionarios em rascunho"
	@echo "  make test-invitations       Testa convites com rollback e e-mail simulado"
	@echo "  make check-classroom-seed   Valida os exercicios sem conectar ao banco"
	@echo "  make migration-show        Lista as migrations usando platform-api/.env"
	@echo "  make migration-run         Aplica as migrations pendentes usando platform-api/.env"
	@echo "  make down                  Encerra a infraestrutura local"
	@echo "  make up-docs               Serve a documentacao em http://localhost:$(DOCS_PORT)"
	@echo "  make check-docs            Valida a documentacao em modo estrito"
	@echo "  make deploy                Helm install/upgrade e depois reinicia os deployments (rollout)"

setup: build-packages
	cd file-storage-api && npm ci && npm run build
	cd platform-api && npm ci
	cd assignment-runner && npm ci
	cd front && npm ci

up: up-infra
	@echo ""
	@echo "Infraestrutura pronta. Este terminal mantem o tunel do armazenamento aberto."
	@echo "Em terminais separados: make up-platform-api, make up-assignment-runner e make up-front"
	@echo "Confira a disponibilidade em http://localhost:3000/modules"
	$(MAKE) up-file-storage-api

up-infra: up-minikube up-docker

up-minikube:
	@echo Starting minikube
	minikube start -p minikube

up-docker:
	@echo Starting all services with Docker
	cd infrastructure && docker compose up -d

up-platform-api:
	@echo Starting the Platform API
	cd platform-api && npm run start:dev

up-assignment-runner:
	@echo Starting the Assignment Runner
	cd assignment-runner && npm run start:dev

up-front:
	@echo Starting front-end service
	cd front && npm run dev

configure-local:
	"$(NODE)" scripts/development/configure.mjs

integrations:
	"$(NODE)" integrations/sync.mjs

sync-integrations:
	"$(NODE)" integrations/sync.mjs --write

up-file-storage-api:
	cd file-storage-api && npm run build
	"$(NODE)" infrastructure/file-storage/start-local.cjs "$(SOURCE_STORAGE_PORT)"

seed:
	cd platform-api && npm run seed

seed-classroom-preview:
	cd platform-api && npm run seed:classroom:preview

seed-classroom:
	cd platform-api && npm run seed:classroom

check-classroom-seed:
	cd platform-api && npm run seed:classroom:check

migration-show:
	cd platform-api && npm run migration:show

migration-run:
	cd platform-api && npm run migration:run

prepare-workers:
	$(MAKE) -C images rebuild-all
	minikube -p minikube image load postgres:16

down:
	@echo Stopping all services
	minikube stop -p minikube
	cd infrastructure && docker compose down

.PHONY: images build-images push-images build-workers push-workers rollout-restart rollout-restart-all
images: build-images push-images

.PHONY: build-packages build-execution-contracts
build-packages: build-execution-contracts
	cd packages/file-storage && npm ci && npm run build
	cd packages/learning-module-contracts && npm ci && npm run build
	cd packages/platform-auth && npm ci && npm run build
	cd packages/platform-runtime && npm ci && npm run build
	cd packages/platform-extensions && npm ci && npm run build
	cd packages/design-tokens && npm ci && npm run build
	cd packages/platform-ui && npm ci && npm run build
	cd packages/learning-workspace && npm ci && npm run build

build-execution-contracts:
	cd packages/execution-contracts && npm ci && npm run build

build-images: \
	build-platform-api \
	build-assignment-runner \
	build-file-storage-api \
	build-front \
	build-workers

push-images: \
	push-platform-api \
	push-assignment-runner \
	push-file-storage-api \
	push-front \
	push-workers

build-workers: \
	build-eevee-worker-bootstrap \
	build-worker-node-default \
	build-worker-node-default-postgresql \
	build-worker-nestjs-postgresql \
	build-worker-node-javascript-default \
	build-worker-node-teraorm \
	build-worker-nestjs-default \
	build-worker-node-grpcjs \
	build-worker-node-nextjs-cypress \
	build-worker-react-cypress \
	build-worker-python-default

push-workers: \
	push-eevee-worker-bootstrap \
	push-worker-node-default \
	push-worker-node-default-postgresql \
	push-worker-nestjs-postgresql \
	push-worker-node-javascript-default \
	push-worker-node-teraorm \
	push-worker-nestjs-default \
	push-worker-node-grpcjs \
	push-worker-node-nextjs-cypress \
	push-worker-react-cypress \
	push-worker-python-default

rollout-restart:
	@test -n "$(DEPLOYMENT)" || { echo "Usage: make rollout-restart DEPLOYMENT=<deployment-name>"; exit 1; }
	kubectl -n $(NAMESPACE) rollout restart deployment/$(DEPLOYMENT)
	kubectl -n $(NAMESPACE) rollout status deployment/$(DEPLOYMENT) --timeout=5m

rollout:
	@set -e; \
	for deployment in source-storage platform-api-deployment assignment-runner-deployment eevee-front-deployment eevee-entrypoint-gateway; do \
		echo "Restarting $$deployment"; \
		kubectl -n $(NAMESPACE) rollout restart deployment/$$deployment; \
		kubectl -n $(NAMESPACE) rollout status deployment/$$deployment --timeout=5m; \
	done

# Per-image targets ----------------------------------------------------------
# Each app/worker has a `build-*` and `push-*` target so a single image can be
# rebuilt without re-running the whole pipeline.
.PHONY: build-platform-api push-platform-api
build-platform-api:
	docker build -t $(GHCR_NAMESPACE)/eevee-platform-api:$(TAG) -f platform-api/Dockerfile .
push-platform-api:
	docker push $(GHCR_NAMESPACE)/eevee-platform-api:$(TAG)

.PHONY: build-assignment-runner push-assignment-runner
build-assignment-runner:
	docker build -t $(GHCR_NAMESPACE)/eevee-assignment-runner:$(TAG) -f assignment-runner/Dockerfile .
push-assignment-runner:
	docker push $(GHCR_NAMESPACE)/eevee-assignment-runner:$(TAG)

.PHONY: build-file-storage-api push-file-storage-api
build-file-storage-api:
	docker build -t $(GHCR_NAMESPACE)/eevee-file-storage-api:$(TAG) -f file-storage-api/Dockerfile .
push-file-storage-api:
	docker push $(GHCR_NAMESPACE)/eevee-file-storage-api:$(TAG)

.PHONY: build-front push-front
build-front:
	docker build -t $(GHCR_NAMESPACE)/eevee-front:$(TAG) -f front/Dockerfile .
push-front:
	docker push $(GHCR_NAMESPACE)/eevee-front:$(TAG)

.PHONY: build-eevee-worker-bootstrap push-eevee-worker-bootstrap
build-eevee-worker-bootstrap:
	docker build -t $(GHCR_NAMESPACE)/eevee-worker-bootstrap:$(TAG) images/worker-bootstrap
push-eevee-worker-bootstrap:
	docker push $(GHCR_NAMESPACE)/eevee-worker-bootstrap:$(TAG)

.PHONY: build-worker-node-default push-worker-node-default
build-worker-node-default:
	docker build -t $(GHCR_NAMESPACE)/worker-node-default-img:$(TAG) images/node/node-default
push-worker-node-default:
	docker push $(GHCR_NAMESPACE)/worker-node-default-img:$(TAG)

.PHONY: build-worker-node-javascript-default push-worker-node-javascript-default
build-worker-node-javascript-default:
	docker build -t $(GHCR_NAMESPACE)/worker-node-javascript-default-img:$(TAG) images/javascript-default
push-worker-node-javascript-default:
	docker push $(GHCR_NAMESPACE)/worker-node-javascript-default-img:$(TAG)

.PHONY: build-worker-node-teraorm push-worker-node-teraorm
build-worker-node-teraorm:
	docker build -t $(GHCR_NAMESPACE)/worker-node-teraorm-img:$(TAG) images/node/node-teraorm
push-worker-node-teraorm:
	docker push $(GHCR_NAMESPACE)/worker-node-teraorm-img:$(TAG)

.PHONY: build-worker-nestjs-default push-worker-nestjs-default
build-worker-nestjs-default:
	docker build -t $(GHCR_NAMESPACE)/worker-nestjs-default-img:$(TAG) images/node/nest.js
push-worker-nestjs-default:
	docker push $(GHCR_NAMESPACE)/worker-nestjs-default-img:$(TAG)

.PHONY: build-worker-node-grpcjs push-worker-node-grpcjs
build-worker-node-grpcjs:
	docker build -t $(GHCR_NAMESPACE)/worker-node-grpcjs-img:$(TAG) -f images/node/grpc/Dockerfile images
push-worker-node-grpcjs:
	docker push $(GHCR_NAMESPACE)/worker-node-grpcjs-img:$(TAG)

.PHONY: build-worker-node-nextjs-cypress push-worker-node-nextjs-cypress
build-worker-node-nextjs-cypress:
	docker build -t $(GHCR_NAMESPACE)/worker-node-nextjs-cypress-img:$(TAG) images/node/next.js-cypress
push-worker-node-nextjs-cypress:
	docker push $(GHCR_NAMESPACE)/worker-node-nextjs-cypress-img:$(TAG)

.PHONY: build-worker-react-cypress push-worker-react-cypress
build-worker-react-cypress:
	docker build -t $(GHCR_NAMESPACE)/worker-react-cypress-img:$(TAG) images/node/reactjs-cypress
push-worker-react-cypress:
	docker push $(GHCR_NAMESPACE)/worker-react-cypress-img:$(TAG)

.PHONY: build-worker-python-default push-worker-python-default
build-worker-python-default:
	docker build -t $(GHCR_NAMESPACE)/worker-python-default-img:$(TAG) images/python-default
push-worker-python-default:
	docker push $(GHCR_NAMESPACE)/worker-python-default-img:$(TAG)

proxy:
	@echo Starting backup VM reverse-proxy tunnel to single entrypoint NodePort
	ssh -i "$(PRIVATE_KEY_PATH)" -N -R 127.0.0.1:43080:127.0.0.1:30001 ubuntu@136.248.94.172

proxy-db:
	@echo "Starting backup VM reverse tunnel for PostgreSQL (5432)"
	ssh -i "$(PRIVATE_KEY_PATH)" -N -R 127.0.0.1:45432:127.0.0.1:5432 ubuntu@136.248.94.172

lint:
	helm lint $(CHART)

template:
	helm template $(HELM_RELEASE) $(CHART) -n $(NAMESPACE) \
		$(if $(wildcard $(VALUES)),-f $(VALUES))

install:
	helm upgrade --install $(HELM_RELEASE) $(CHART) -n $(NAMESPACE) \
		--set front.image.pullPolicy=Always \
		--set platformApi.image.pullPolicy=Always \
		--set assignmentRunner.image.pullPolicy=Always \
		$(if $(wildcard $(VALUES)),-f $(VALUES))

deploy: install rollout

uninstall:
	helm uninstall $(HELM_RELEASE) -n $(NAMESPACE)

status-deploy:
	helm status $(HELM_RELEASE) -n $(NAMESPACE)

.PHONY: build-docs up-docs check-docs
build-docs:
	docker build -f Dockerfile.docs -t $(DOCS_IMAGE) .

up-docs: build-docs
	docker run --rm --init \
		--publish $(DOCS_PORT):8000 \
		--volume "$(CURDIR)/mkdocs.yml:/workspace/mkdocs.yml:ro" \
		--volume "$(CURDIR)/docs:/workspace/docs:ro" \
		$(DOCS_IMAGE)

check-docs: build-docs
	docker run --rm $(DOCS_IMAGE) \
		mkdocs build --strict --site-dir /tmp/site
.PHONY: build-worker-node-default-postgresql push-worker-node-default-postgresql
build-worker-node-default-postgresql:
	docker build --build-arg WORKER=node-default -f images/node/postgresql/Dockerfile -t $(GHCR_NAMESPACE)/worker-node-default-postgresql-img:$(TAG) .
push-worker-node-default-postgresql:
	docker push $(GHCR_NAMESPACE)/worker-node-default-postgresql-img:$(TAG)

.PHONY: build-worker-nestjs-postgresql push-worker-nestjs-postgresql
build-worker-nestjs-postgresql:
	docker build --build-arg WORKER=nest.js -f images/node/postgresql/Dockerfile -t $(GHCR_NAMESPACE)/worker-nestjs-postgresql-img:$(TAG) .
push-worker-nestjs-postgresql:
	docker push $(GHCR_NAMESPACE)/worker-nestjs-postgresql-img:$(TAG)
