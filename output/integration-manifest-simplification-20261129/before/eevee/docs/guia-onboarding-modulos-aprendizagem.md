# Guia de onboarding para módulos de aprendizagem EEVEE

**Público:** equipes responsáveis por módulos independentes de aprendizagem.

**Versão:** 1.0 - 12 de novembro de 2026

!!! note "Atualização de 29 de novembro de 2026"
    Para novos módulos, siga [IDs e onboarding da integração atual](integration-onboarding.md) e o [contrato compartilhado de atividades](shared-activity-catalog.md). Este guia preserva exemplos do adaptador anterior. A UI, os catálogos e o seeder de SQL/bases/unidades/questionários estão no projeto externo `learning-exercises`; os registros canônicos e as tentativas continuam no EEVEE. `sql-practice` e `architecture-forms` são nomes antigos reservados, não os IDs do projeto extraído. O registro atual usa configuração revisada, sem alterar uma enumeração fixa do SDK.

## Objetivo

Este guia mostra como integrar um módulo de aprendizagem ao EEVEE pela estratégia oficial de micro front-end por rotas. Ele é a referência para `sql-practice`, `architecture-forms` e módulos futuros com necessidades semelhantes.

O EEVEE fornece identidade, catálogo autorizado, regras de acesso, tentativas e contratos de plataforma. Sua equipe fornece a experiência de aprendizagem, o backend do módulo, seu chart de implantação, seus testes e sua observabilidade.

## Princípio de integração

O módulo é um serviço consumidor da plataforma. Ele nunca acessa banco de dados EEVEE, não recebe credenciais de Postgres e não depende de entidades, tabelas ou repositórios internos.

```text
Usuário -> Shell EEVEE -> /modules/<id>/ -> Frontend do módulo
                                              |
                                              v
                                      Backend do módulo
                                              |
                         credencial de serviço + asserção do usuário
                                              |
                                              v
                         Learning Module Integration API do EEVEE
                                              |
                                              v
                           regras, dados e serviços internos do EEVEE
```

O módulo vê somente referências opacas de atividades e dados filtrados para o usuário atual. O EEVEE pode alterar seu esquema interno sem alterar o contrato do módulo.

## O que o EEVEE entrega

Para cada módulo aprovado, a plataforma entrega:

1. Um ID de módulo, prefixo de rota, manifesto revisado e configuração de gateway.
2. Uma sessão curta e HttpOnly para o usuário, limitada ao prefixo do módulo.
3. Uma credencial de carga de trabalho exclusiva para o backend do módulo.
4. Atividades atribuídas por referências UUID opacas (`externalActivityId`).
5. O pacote `@cocsi-mg/eevee-learning-module-contracts`.
6. A Learning Module Integration API, que aplica autorização e regras de atividade antes de devolver dados ou registrar uma tentativa.

Credenciais chegam ao backend por workload identity ou por Secret referenciado no cluster. Elas nunca são inseridas em código, navegador, bundle, logs, `VITE_*` ou `NEXT_PUBLIC_*`.

## Responsabilidades

Sua equipe é responsável por:

- frontend, backend, imagem de contêiner, chart Helm, health checks e logs;
- validação da sessão do módulo antes de chamar serviços internos;
- uso do cliente oficial de integração no backend;
- proteção contra entrada inválida, timeout, abuso e vazamento de dados;
- testes unitários, testes de contrato e smoke test da rota pública;
- acompanhamento de versões de contrato e tratamento de erros de autorização.

O EEVEE permanece responsável por login, ciclo de vida de conta, turmas, matrículas, papéis, catálogo, publicação, datas, política de tentativas, persistência e proteção dos dados internos.

## Autenticação: duas credenciais, dois papéis

| Credencial | Onde fica | Uso |
| --- | --- | --- |
| `eevee_module_<id>` | navegador e backend do próprio módulo | representa o usuário durante a sessão curta do módulo |
| credencial de carga | somente backend do módulo | autentica o serviço perante a Integration API |

Fluxo:

1. O usuário entra pelo EEVEE.
2. O frontend solicita `GET /api/v1/platform/modules/<id>/session`.
3. O EEVEE grava o cookie `eevee_module_<id>` no prefixo do módulo.
4. O navegador chama a API do módulo e envia o cookie automaticamente.
5. O backend valida a sessão e chama a Integration API com sua credencial de carga e a asserção curta do usuário.
6. A Platform API autoriza módulo, usuário, turma, atividade e operação antes de responder.

O navegador nunca autoriza uma operação enviando `userId`, `classId`, papel ou nota. Esses valores são decididos pelo EEVEE no servidor.

## Usar o cliente de integração

Instale a versão liberada no **backend** do módulo:

```ts
import {
  createLearningModuleClient,
} from '@cocsi-mg/eevee-learning-module-contracts';

const client = createLearningModuleClient({
  endpoint: process.env.EEVEE_LEARNING_INTEGRATION_URL!,
  moduleId: 'sql-practice',
  credential: process.env.EEVEE_MODULE_SERVICE_CREDENTIAL!,
});

const activities = await client.listCatalog(userAssertion);
const context = await client.getContext(
  activities[0].externalActivityId,
  userAssertion,
);
```

Para endpoint público, use HTTPS. Para tráfego interno em uma rede de serviço aprovada, o cliente aceita URL `.svc` por HTTP somente com `allowInsecureHttpForCluster: true`.

## API de integração v1

URL base: `/api/v1/module-integration/v1`.

| Operação | Método e rota | Resultado |
| --- | --- | --- |
| Catálogo | `GET /catalog` | atividades atribuídas e visíveis ao usuário |
| Contexto | `GET /activities/{externalActivityId}/context` | conteúdo, janela de acesso e política filtrados |
| Tentativa | `POST /activities/{externalActivityId}/attempts` | envio de questionário protegido por prazo, limite e idempotência |

O cliente envia estes cabeçalhos, sempre pelo backend:

```text
X-EEVEE-Module-Credential: credencial do backend
X-EEVEE-Module-Assertion: asserção curta do usuário
X-EEVEE-Learning-Module: id do módulo
Idempotency-Key: obrigatório em mutações
```

Cada entrada de catálogo tem um `externalActivityId` UUID, `revision`, status, tipo, título e data efetiva. Guarde a revisão apenas como cache local e atualize a representação quando ela mudar. O envio de tentativa exige uma `Idempotency-Key` de 16 a 128 caracteres seguros; reutilize a mesma chave apenas ao repetir a mesma solicitação após incerteza de rede.

## Regras de segurança e dados

- Não leia, grave ou sincronize bancos EEVEE.
- Não exponha credencial de carga, asserção de usuário ou cookie em JavaScript.
- Não inclua segredo em imagem, Helm values versionado, erro ou telemetria.
- Trate `externalActivityId` como referência opaca; não derive IDs internos.
- Trate 401, 403 e 404 como decisão de acesso, sem tentar contornar com dados enviados pelo navegador.
- Respeite os campos filtrados da API. Gabarito e nota podem permanecer indisponíveis até a liberação pedagógica.
- Use timeout e repetição somente para operações idempotentes.

## Orientação por tipo de módulo

### SQL Practice

Consuma práticas SQL pelo contexto autorizado e mantenha o laboratório no domínio do módulo. O banco de prática pode ser efêmero no navegador. Não abra conexão com Postgres EEVEE. Para execução remota isolada, use `@cocsi-mg/eevee-platform-runtime` e o perfil de execução aprovado.

### Arquitetura e Formulários

Consuma somente atividades que aparecem no catálogo. Para questionários, apresente o contexto filtrado e envie respostas pela API. O frontend não calcula ou mantém gabarito.

## Checklist de entrega

- [ ] ID, rota, manifesto e responsabilidades revisados com o EEVEE.
- [ ] Credenciais ficam somente no backend e fora de logs, bundles e repositórios.
- [ ] Catálogo vazio, atividade inacessível e credencial inválida foram testados.
- [ ] Usuário fora da turma não acessa atividade conhecida por URL.
- [ ] Gabarito e nota não aparecem antes da liberação.
- [ ] Envio de questionário é idempotente.
- [ ] Health check, logs estruturados, timeout e limites estão configurados.
- [ ] Build, testes de contrato e smoke test da rota pública passaram.
- [ ] Rollback remove rota e atribuição sem apagar dados internos do EEVEE.

## Bibliotecas complementares

| Necessidade | Contrato |
| --- | --- |
| Contexto de aprendizagem | `@cocsi-mg/eevee-learning-module-contracts` |
| Principal e política | `@cocsi-mg/eevee-platform-auth` |
| Arquivos e snapshots | `@cocsi-mg/eevee-file-storage` |
| Execução isolada | `@cocsi-mg/eevee-platform-runtime` |
| Capacidades revisadas | `@cocsi-mg/eevee-platform-extensions` |

Para dúvidas de onboarding, use os contratos, ambientes e canais fornecidos pela plataforma - nunca mecanismos de acesso interno.
