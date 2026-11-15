// Example adapter, not an API exported by the Rust/WASM package.
export class SnippetPlayer {
  constructor({ wasm, SuperSonic, AudioContext = globalThis.AudioContext,
    host = globalThis, schedule = (fn) => requestAnimationFrame(fn), cancel = (id) => cancelAnimationFrame(id),
    report = () => {}, onError = console.error, baseURL = new URL('./assets/', import.meta.url) }) {
    Object.assign(this, { wasm, SuperSonic, AudioContext, host, schedule, cancel, report, onError, baseURL });
    this.generation = 0;
    this.disposed = false;
    this.session = null;
    this.operation = null;
    this.stopping = null;
  }

  run(source) {
    if (this.disposed) return Promise.reject(new Error('Player is disposed; create a new player.'));
    if (this.operation || this.stopping) return Promise.reject(new Error('Player is busy.'));
    if (this.host.vibelangBridge && this.host.vibelangBridge !== this.session?.bridge) {
      return Promise.reject(new Error('Another player owns window.vibelangBridge. Use a separate iframe.'));
    }
    const generation = ++this.generation;
    if (this.session) this.session.output.gain.value = 0;
    // These calls run synchronously in the Run click, before any network await.
    const context = new this.AudioContext({ latencyHint: 'interactive', sampleRate: 48000 });
    const output = context.createGain();
    output.gain.value = 0;
    output.connect(context.destination);
    let resumeError;
    const resumed = context.resume().catch((error) => { resumeError = error; });
    const next = { context, output, runtime: null, audio: null, playing: false, frame: null, tick: null,
      gateReleases: new Set() };
    const check = () => {
      if (generation !== this.generation) throw new DOMException('Playback cancelled', 'AbortError');
      if (next.fault) throw next.fault;
    };
    const run = async () => {
      try {
        await this.release(this.session);
        await resumed;
        if (resumeError) throw resumeError;
        check();
        this.session = next;
        this.report('Starting Supersonic audio worklet…');
        const url = (path) => new URL(path, this.baseURL).href;
        const audio = next.audio = new this.SuperSonic({
          audioContext: context, autoConnect: false, mode: 'postMessage',
          wasmBaseURL: url('supersonic-scsynth-core/wasm/'),
          workerBaseURL: url('supersonic-scsynth-core/workers/'),
          scsynthOptions: { numBuffers: 4096, numAudioBusChannels: 256,
            realTimeMemorySize: 16384, numWireBufs: 128 }
        });
        const fail = (error) => {
          if (next.closing) return;
          next.fault = error instanceof Error ? error : new Error(String(error));
          output.gain.value = 0;
          this.onError(next.fault);
          void this.stop().catch(this.onError);
        };
        audio.on('error', fail);
        audio.on('message', (message) => {
          if (message.address !== '/fail') return;
          // The pinned runtime can release a gate after its envelope has
          // already freed the node. That note is silent; other failures matter.
          const missingNode = /^Node (\d+) not found$/.exec(message.args?.[1]);
          if (message.args?.[0] === '/n_set' && missingNode &&
            next.gateReleases.delete(Number(missingNode[1]))) return;
          fail(new Error(`scsynth /fail: ${JSON.stringify(message.args)}`));
        });
        await audio.init();
        check();
        audio.node.connect(output);
        const send = async (address, args) => {
          if (address === '/s_new') next.gateReleases.delete(Number(args[1]));
          if (address === '/n_set' && args.length === 3 && args[1] === 'gate' && args[2] === 0) {
            next.gateReleases.add(Number(args[0]));
            if (next.gateReleases.size > 256) next.gateReleases.delete(next.gateReleases.values().next().value);
          }
          try { await audio.send(address, ...args); }
          catch (error) { next.fault = error; throw error; }
        };
        const unsupported = async () => {
          const error = new Error('This minimal adapter supports inline synthdefs, not sample/buffer APIs.');
          next.fault = error;
          throw error;
        };
        next.bridge = {
          sendOsc: send,
          loadSynthdef: (_name, bytes) => send('/d_recv', [new Uint8Array(bytes)]),
          isReady: () => audio.initialized,
          getSampleRate: () => context.sampleRate,
          getCurrentTime: () => context.currentTime,
          loadBuffer: unsupported, allocBuffer: unsupported, freeBuffer: unsupported
        };
        this.host.vibelangBridge = next.bridge;
        this.report('Loading system synthdefs and initializing VibelangRuntime…');
        for (const def of this.wasm.VibelangRuntime.getSystemSynthdefs()) {
          await next.bridge.loadSynthdef(def.name, def.data);
        }
        await audio.sync();
        check();
        next.runtime = new this.wasm.VibelangRuntime();
        await next.runtime.init();
        check();
        this.report('Evaluating snippet…');
        const result = await next.runtime.execute(source);
        if (!result?.success) throw new Error(result?.error || 'Snippet execution failed');
        await next.runtime.tick();
        await audio.sync();
        check();
        await next.runtime.start();
        await next.runtime.tick();
        check();
        if (context.state !== 'running') throw new Error('Audio is suspended; press Run again to unlock audio.');
        next.playing = true;
        output.gain.value = 1;
        this.scheduleTick(next);
        this.report(`Playing · ${this.wasm.version()} · ${result.tempo} BPM`);
        return result;
      } catch (error) {
        try { await this.release(next); }
        catch (cleanup) { throw new AggregateError([error, cleanup], 'Playback and cleanup failed'); }
        throw error;
      }
    };
    this.operation = run().finally(() => { this.operation = null; });
    return this.operation;
  }

  scheduleTick(session) {
    session.frame = this.schedule(() => {
      session.frame = null;
      if (!session.playing) return;
      session.tick = (async () => {
        if (session.fault) throw session.fault;
        await session.runtime.tick();
      })();
      void session.tick.then(() => {
        if (session.playing) this.scheduleTick(session);
      }).catch((error) => {
        this.onError(error);
        void this.stop().catch(this.onError);
      });
    });
  }

  async release(session) {
    if (!session) return;
    if (session.releasing) return session.releasing;
    session.closing = true;
    session.playing = false;
    session.output.gain.value = 0;
    if (session.frame !== null) this.cancel(session.frame);
    session.releasing = (async () => {
      const errors = [];
      const attempt = async (action) => { try { await action(); } catch (error) { errors.push(error); } };
      // Never free a wasm-bindgen object while an async tick still borrows it.
      if (session.tick) await session.tick.catch(() => {});
      if (session.runtime) {
        await attempt(() => session.runtime.stopAll());
        await attempt(() => session.runtime.tick()); // drain the queued transport stop
        await attempt(() => session.runtime.free());
      }
      // stopAll() alone only queues Stop in this pinned runtime. Destroying the
      // worklet/context also removes sustaining synths, workers and queued audio.
      // Supersonic 0.25.5 can dispatch queued debug messages after destroy()
      // clears its transport. Close the public node's port before destruction.
      session.audio?.node?.input?.port.close();
      if (session.audio) await attempt(() => session.audio.destroy());
      session.output.disconnect();
      if (session.context.state !== 'closed') await attempt(() => session.context.close());
      if (this.host.vibelangBridge === session.bridge) delete this.host.vibelangBridge;
      if (this.session === session) this.session = null;
      if (errors.length) throw new AggregateError(errors, 'Player cleanup failed');
    })();
    return session.releasing;
  }

  stop() {
    ++this.generation;
    if (this.session) {
      this.session.output.gain.value = 0;
      this.session.playing = false;
    }
    if (this.stopping) return this.stopping;
    this.stopping = (async () => {
      if (this.operation) await this.operation.catch(() => {});
      await this.release(this.session);
    })().finally(() => { this.stopping = null; });
    return this.stopping;
  }

  dispose() {
    this.disposed = true;
    return this.stop();
  }
}
