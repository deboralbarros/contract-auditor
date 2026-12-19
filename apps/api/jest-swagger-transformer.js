// ts-jest adapter for the @nestjs/swagger CLI plugin, so DTO schemas exist in the document built by tests
// (same options as nest-cli.json).
const plugin = require('@nestjs/swagger/plugin');
module.exports = {
  name: 'nestjs-swagger-transformer',
  version: 1,
  factory: (cs) => plugin.before({ introspectComments: true, classValidatorShim: true }, cs.program),
};
