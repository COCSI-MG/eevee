# Ambiente local e Docker

Para testar EEVEE, ESPEON, Ninetails e os exercícios externos juntos, use o [roteiro local coordenado](../scripts/development/README.md). Ele mantém APIs/frontends no host, armazenamento e Jobs no Minikube, e fornece uma origem única para os módulos. O roteiro abaixo cobre o núcleo EEVEE.

O ambiente completo combina três processos Node.js, PostgreSQL e Redis no Docker Compose e executores em um cluster Minikube. O Compose sozinho não executa toda a aplicação.

## Pré-requisitos

- Node.js 22 e npm para o EEVEE;
- Docker com Docker Compose;
- Minikube e `kubectl`;
- acesso local para construir imagens e criar Kubernetes Jobs.

## Instalação

Instale as dependências e compile o pacote compartilhado:

```bash
make setup
```

Os pacotes compartilhados usam dependências locais `file:../packages/...`.
Não é preciso publicá-los para desenvolver. Após mudar seu código, execute
`make build-packages` antes de iniciar os serviços. O build normal mantém
`dist` disponível para os serviços em execução; `npm run clean` fica reservado
à limpeza explícita ou à preparação da publicação.

Copie `platform-api/.env.example` para `platform-api/.env`. Para o Compose local, os valores principais são:

```dotenv
ENV=local
PORT=3010

PG_TYPE=postgres
PG_HOST=localhost
PG_PORT=5433
PG_USERNAME=eevee_user
PG_PASSWORD=eevee_password
PG_DATABASE=eevee_db

JWT_SECRET=gere-um-segredo-local
AUTH_SESSION_TTL_SECONDS=43200

REDIS_HOST=localhost
REDIS_PORT=6379
CORS_ALLOWED_ORIGINS=
GROQ_API_KEY=
```

Para gerar um segredo JWT:

```bash
cd platform-api
npm run script:generate-jwt-key
```

Crie `front/.env.local`:

```dotenv
NEXT_PUBLIC_API_URL=http://localhost:3010/v1
```

O Assignment Runner usa `REDIS_HOST` e `REDIS_PORT`, sem configuração, aplica os padrões locais. Variáveis `K8S_*` ajustam namespace, pull policy, pull secrets e node selector. As variáveis `WORKER_*` permitem substituir imagens específicas dos executores.

## Recuperação de senha e SMTP

Para enviar e-mails de recuperação, configure também na Platform API:

```dotenv
GMAIL_USER=conta@gmail.com
GMAIL_APP_PASSWORD=senha-de-app-do-google
FRONT_URL=http://localhost:3000
FRONT_ROUTE_RESET_PASSWORD=/reset-password
```

Use uma senha de app, não a senha normal da conta. Sem SMTP válido, login e administração continuam funcionando, mas o envio do link de recuperação falha.

## Preparar e iniciar

Inicie Minikube, PostgreSQL, Redis e a File Storage API:

```bash
make up
```

O comando também compila/prepara o armazenamento e mantém seu túnel em primeiro
plano na porta 3320. Deixe esse terminal aberto; use outros terminais para a
API, runner e frontend. Para iniciar somente Minikube/PostgreSQL/Redis, sem o
armazenamento ou túnel, use `make up-infra`.

Com o Minikube ativo, construa e carregue as imagens de execução:

```bash
make prepare-workers
```

O executor gRPC usa a mesma tag no Makefile e no Runner: `worker-node-grpcjs-img:latest`.

### Iniciar a File Storage API

`make up` já executa esta etapa. Para iniciar somente o armazenamento, com o
Minikube ativo e `platform-api/.env` criado, execute na raiz do projeto:

```bash
make up-file-storage-api
```

Use o mesmo comando no primeiro setup e nas próximas sessões. Ele prepara o
namespace `eevee-dev-storage`, cria o PVC e o Secret quando necessário e
preenche `EEVEE_STORAGE_URL` e `EEVEE_STORAGE_SIGNING_SECRET` se estiverem
ausentes em `platform-api/.env`. O PVC e o Secret existentes são reutilizados.
Se o código da File Storage API ou de seu pacote compartilhado mudou, o comando
atualiza o ConfigMap completo, incluindo `node_modules`, e reinicia o pod.
Assim que o pod estiver pronto, o túnel abre em
`http://127.0.0.1:3320`.

Deixe esse terminal aberto durante o desenvolvimento. Ctrl+C fecha o túnel.
Para usar outra porta, passe `SOURCE_STORAGE_PORT=<porta>` ao `make` e ajuste
`EEVEE_STORAGE_URL` caso já esteja definida. Ajuste também
`EEVEE_STORAGE_PUBLIC_URL` se ela apontar para a porta anterior.
O serviço permite `http://localhost:3000` e `http://127.0.0.1:3000` por padrão.
Para outra origem, defina `STORAGE_ALLOWED_ORIGINS` no Deployment e configure a
origem da API conforme necessário. No editor, **Salvo no servidor** confirma que
o código chegou ao volume.

### Executar avaliações por referência

Execute `make migration-run` com a configuração do banco local atualizada.

`make prepare-workers` carrega as imagens no Minikube, incluindo o bootstrap.
Copie `assignment-runner/.env.example` para `assignment-runner/.env` e
preencha `EEVEE_STORAGE_SIGNING_SECRET` com o valor
de `platform-api/.env`. Os pods acessam a File Storage API pelo endereço
`EEVEE_WORKER_STORAGE_URL`, enquanto a Platform API local usa a porta 3320 do
túnel.

Confira se o contexto ativo é o Minikube com `kubectl config current-context`.
Reinicie o runner após alterar o `.env` ou atualizar o contexto.

Para habilitar as integrações revisadas no ambiente local, execute
`make configure-local` uma vez e reinicie a API/frontend após alterações no
catálogo. A configuração fica em `platform-api/.env.integrations`; executar
migrations não habilita nem inicia módulos externos.

Com Node 22 selecionado, inicie os três processos em terminais separados.
Os comandos abaixo executam diretamente `npm run start:dev` ou `npm run dev`.
O frontend permanece em `http://localhost:3000`, com rewrites normais do Next
para as rotas dos módulos; não existe um gateway local separado.

Abra `/modules` para acompanhar disponibilidade. A própria Platform API verifica
os serviços em `GET /v1/platform/modules/status`, com autenticação. Não há
supervisor, verificação de portas na inicialização ou gerenciador de processos.
O status Helm usa `make status-deploy`.

Os módulos de marketplace são opcionais e vêm desabilitados no catálogo.
O EEVEE inicia com todos os módulos externos parados. Para habilitar um módulo,
altere apenas sua entrada em `integrations/catalog.json`, execute
`make configure-local` e reinicie a API/frontend. O `.env` principal tem
prioridade sobre os valores gerados. As verificações de saúde consultam
diretamente os backends registrados a partir do manifesto de cada módulo;
o caminho e a porta geram o alvo automaticamente, sem um mapa de saúde separado;
falhas são mostradas como indisponibilidade, sem passar pelo proxy do frontend.

Cada aplicação mantém sua própria versão de Node e suas dependências.
Ninetails usa Node 24 em seu próprio processo/repositório; isso não altera o
Node 22 usado pelo EEVEE. A comunicação ocorre pelas APIs HTTP e pelo contrato
compartilhado, cujos pacotes usados pelo host são compatíveis com Node 22.
O Runner fixa o cliente HTTP Undici 7.30.2 para manter a compatibilidade com
Node 22.12 ao carregar o cliente Kubernetes.

=== "Platform API"

    ```bash
    make up-platform-api
    ```

=== "Assignment Runner"

    ```bash
    make up-assignment-runner
    ```

=== "Frontend"

    ```bash
    make up-front
    ```

Para criar usuários e dados de demonstração:

```bash
make seed
```

Para encerrar Minikube e o Compose:

```bash
make down
```

## Documentação local

```bash
make up-docs
make check-docs
```

O primeiro comando serve o site em `http://localhost:8000`, o segundo executa o build estrito do MkDocs.
