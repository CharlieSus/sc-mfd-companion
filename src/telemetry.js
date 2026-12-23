// Connects to the game's local telemetry service, streams frames, reconnects after failures.
const { EventEmitter } = require('events');
const { grpc, GameTelemetryService } = require('./proto');

class TelemetryClient extends EventEmitter {
  constructor() {
    super();
    this.status = 'offline'; // offline | no_passphrase | bad_passphrase | connected
    this.gen = 0;
  }

  /** (Re)starts the connection with these settings. */
  start(addr, passphrase) {
    this.stop();
    this.addr = addr;
    this.passphrase = passphrase;
    if (!passphrase) return this._setStatus('no_passphrase');
    this._connect(++this.gen, 1000);
  }

  stop() {
    this.gen++;
    clearTimeout(this.timer);
    if (this.call) this.call.cancel();
    if (this.client) this.client.close();
    this.call = this.client = null;
    this._setStatus('offline');
  }

  _setStatus(s) {
    if (s !== this.status) {
      this.status = s;
      this.emit('status', s);
    }
  }

  _connect(gen, backoff) {
    if (gen !== this.gen) return;
    const md = new grpc.Metadata();
    md.set('authorization', `Bearer ${this.passphrase}`);
    this.client = new GameTelemetryService(this.addr, grpc.credentials.createInsecure());
    const call = (this.call = this.client.TelemetryStream({}, md));
    let next = backoff;

    call.on('data', (frame) => {
      if (gen !== this.gen) return;
      next = 1000;
      this._setStatus('connected');
      this.emit('frame', frame);
    });
    call.on('error', (err) => {
      if (gen !== this.gen) return;
      // A rejected passphrase never recovers by retrying: wait for the player to enter a new one.
      if (err.code === grpc.status.UNAUTHENTICATED) {
        this.gen++;
        this._setStatus('bad_passphrase');
      }
    });
    call.on('end', () => retry());
    call.on('close', () => retry());

    let retried = false;
    const retry = () => {
      if (retried || gen !== this.gen) return;
      retried = true;
      this.client.close();
      this._setStatus('offline');
      this.timer = setTimeout(() => this._connect(gen, Math.min(next * 2, 10000)), next);
    };
  }
}

module.exports = { TelemetryClient };
