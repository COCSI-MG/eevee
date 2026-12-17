const { writeFileSync } = require('node:fs');
const { join } = require('node:path');
const { MODULE_ICON_IDS } = require('../dist/integration-manifest');
const id = { type: 'string', pattern: '^[a-z][a-z0-9-]{0,62}$' };
const text = (maxLength) => ({ type: 'string', minLength: 1, maxLength });
const port = { type: 'integer', minimum: 1, maximum: 65535 };
const list = { type: 'array', minItems: 1, maxItems: 16, items: text(128) };
const credentialEnv = { type: 'string', pattern: '^[A-Z][A-Z0-9_]{0,100}$' };
const object = (properties, required = Object.keys(properties)) => ({
  type: 'object',
  additionalProperties: false,
  properties,
  required,
});
const presentation = {
  id,
  label: text(100),
  routePrefix: text(200),
  routeTemplate: text(1000),
};
const schema = {
  $schema: 'https://json-schema.org/draft/2020-12/schema',
  title: 'EEVEE integration manifest v1',
  description:
    'Reviewed module identity, presentation, package.json pointers, routing and activity contract. Credentials belong in server environment/Secrets.',
  ...object(
    {
      $schema: { type: 'string' },
      schemaVersion: { const: 1 },
      contract: object({
        package: { const: '@cocsi-mg/eevee-learning-module-contracts' },
        version: { const: '0.2.0' },
        activityApiVersion: { const: 1 },
      }),
      packageDefinitions: {
        type: 'object',
        minProperties: 1,
        maxProperties: 8,
        propertyNames: id,
        description:
          'Paths to actual npm package.json files, relative to this manifest. These are not module IDs.',
        additionalProperties: {
          type: 'string',
          maxLength: 200,
          pattern: '^(?:\\.\\./)?(?:[a-zA-Z0-9_-]+/)*package\\.json$',
        },
      },
      moduleDefinition: object({
        id,
        label: text(100),
        description: text(1000),
        icon: { enum: [...MODULE_ICON_IDS] },
        route: {
          type: 'string',
          pattern: '^/(?:ninetails|modules/[a-z][a-z0-9-]{0,62})/$',
        },
        healthPath: {
          type: 'string',
          pattern: '^/(?:ninetails|modules/[a-z][a-z0-9-]{0,62})/api/healthz$',
        },
        status: { const: 'active' },
        allowedRoles: {
          type: 'array',
          minItems: 1,
          maxItems: 3,
          uniqueItems: true,
          items: { enum: ['admin', 'professor', 'aluno'] },
        },
      }),
      routing: object(
        {
          frontendPort: port,
          backendPort: port,
          websocketPort: port,
          preservePrefix: { type: 'boolean' },
        },
        ['frontendPort', 'backendPort', 'preservePrefix'],
      ),
      provider: object(
        {
          id,
          credentialEnv,
          schema: {
            type: 'string',
            pattern: '^[a-z][a-z0-9.-]*/v[1-9][0-9]*$',
          },
          publicContentSchema: {
            type: 'object',
            description:
              'Reviewed public content allowlist, required by the host for a new content schema.',
          },
          experience: object({ ...presentation, capabilities: list }),
        },
        ['id', 'credentialEnv', 'schema', 'experience'],
      ),
      experience: object(
        {
          ...presentation,
          moduleId: id,
          credentialEnv,
          providerIds: list,
          authoringProviderIds: list,
          defaultForProviders: list,
          allowClosedView: { type: 'boolean' },
          capabilitiesAny: {
            type: 'array',
            minItems: 1,
            maxItems: 16,
            items: list,
          },
        },
        [
          'id',
          'moduleId',
          'label',
          'credentialEnv',
          'providerIds',
          'routePrefix',
          'routeTemplate',
          'capabilitiesAny',
        ],
      ),
    },
    [
      'schemaVersion',
      'contract',
      'packageDefinitions',
      'moduleDefinition',
      'routing',
    ],
  ),
  not: { required: ['provider', 'experience'] },
};
writeFileSync(
  join(__dirname, '../integration-manifest.schema.json'),
  JSON.stringify(schema, null, 2) + '\n',
);
