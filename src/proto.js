// Loads RSI's telemetry schema (proto/ is an unmodified copy from the Star Citizen SDK).
const path = require('path');
const grpc = require('@grpc/grpc-js');
const protoLoader = require('@grpc/proto-loader');

const root = path.join(__dirname, '..', 'proto');
const def = protoLoader.loadSync('sc/game/telemetry/v1/api.proto', {
  includeDirs: [root],
  keepCase: true,
  longs: Number,
  enums: String,
  defaults: true,
  oneofs: true, // proto3 `optional` scalars show up as `_name: 'name'` when present
});
const pkg = grpc.loadPackageDefinition(def).sc.game.telemetry.v1;

module.exports = { grpc, GameTelemetryService: pkg.GameTelemetryService };
