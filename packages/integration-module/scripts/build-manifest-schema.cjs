const { writeFileSync } = require('node:fs');
const { join } = require('node:path');
const { MODULE_ICON_IDS } = require('../dist/integration-manifest');
const properties = {
  version: { const: 1, description: 'Integration protocol version. Use 1.' },
  id: {
    type: 'string',
    pattern: '^[a-z][a-z0-9-]{0,62}$',
    description: 'Stable module ID. Independent of npm package names.',
  },
  label: {
    type: 'string',
    minLength: 1,
    maxLength: 100,
    description: 'Module display name.',
  },
  description: {
    type: 'string',
    minLength: 1,
    maxLength: 1000,
    description: 'Short description on the module card.',
  },
  icon: {
    enum: [...MODULE_ICON_IDS],
    description: 'Icon from the shared approved set.',
  },
  taskType: {
    enum: ['project', 'sql', 'exercise'],
    description:
      'Task contract created by this module: project, SQL lab, or practice/quiz. Each task belongs only to this module.',
  },
  launch: {
    type: 'string',
    minLength: 1,
    maxLength: 1000,
    description:
      'Relative activity URL. Supports {activityId} and {classId}; the host adds the module base path.',
  },
  health: {
    type: 'string',
    minLength: 1,
    maxLength: 1000,
    pattern: '^api/[A-Za-z0-9_-]+(?:/[A-Za-z0-9_-]+)*/?$',
    default: 'api/healthz',
    description:
      'Optional read-only health path relative to the module mount. Defaults to api/healthz. The host applies its normal API prefix handling.',
  },
};
writeFileSync(
  join(__dirname, '../integration-manifest.schema.json'),
  JSON.stringify(
    {
      $schema: 'https://json-schema.org/draft/2020-12/schema',
      title: 'EEVEE integration module',
      description:
        'Seven required module fields and an optional health path. Addresses, secrets, enablement and Node versions stay outside the manifest.',
      type: 'object',
      additionalProperties: false,
      properties,
      required: Object.keys(properties).filter((key) => key !== 'health'),
    },
    null,
    2,
  ) + '\n',
);
