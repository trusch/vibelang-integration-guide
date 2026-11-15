import { SnippetPlayer } from './player.mjs';

const source = document.querySelector('#source');
const run = document.querySelector('#run');
const stop = document.querySelector('#stop');
const dispose = document.querySelector('#dispose');
const status = document.querySelector('#status');
let player;
let failed = false;
const report = (message) => { status.textContent = message; };
const onError = (error) => {
  failed = true;
  console.error(error);
  report(`Error: ${error.message}\nCheck Network/Console, asset versions, secure context and hosting headers.`);
};

try {
  if (!isSecureContext || !globalThis.AudioContext || !globalThis.AudioWorklet || !globalThis.Worker) {
    throw new Error('Use HTTPS or localhost in a browser with Web Audio, AudioWorklet, Workers and WASM.');
  }
  const [wasm, { SuperSonic }, snippet] = await Promise.all([
    import('./assets/vibelang/vibelang_wasm.js'),
    import('./assets/supersonic-scsynth/dist/supersonic.js'),
    fetch('./snippet.vibe').then((response) => {
      if (!response.ok) throw new Error(`snippet.vibe: HTTP ${response.status}`);
      return response.text();
    })
  ]);
  // Loading WASM is silent. AudioContext is created only inside player.run().
  await wasm.default();
  player = new SnippetPlayer({ wasm, SuperSonic, report, onError });
  source.value = snippet;
  source.disabled = run.disabled = stop.disabled = dispose.disabled = false;
  report(`Ready · VibeLang ${wasm.version()} · press Run to start audio.`);
} catch (error) {
  onError(error);
}

run.addEventListener('click', async () => {
  run.disabled = true;
  failed = false;
  try { await player.run(source.value); }
  catch (error) { if (error.name !== 'AbortError') onError(error); }
  finally { run.disabled = player.disposed; }
});
stop.addEventListener('click', async () => {
  run.disabled = true;
  try { await player.stop(); if (!failed) report('Stopped. Press Run to replay the current snippet.'); }
  catch (error) { onError(error); }
  finally { run.disabled = player.disposed; }
});
dispose.addEventListener('click', async () => {
  run.disabled = stop.disabled = dispose.disabled = true;
  try { await player.dispose(); if (!failed) report('Disposed. Reload to create a new player.'); }
  catch (error) { onError(error); }
});
// Explicitly await dispose() when unmounting in a host app. Browsers do not wait
// for promises during unload; pagehide also mutes synchronously inside stop().
addEventListener('pagehide', () => { if (player) void player.dispose().catch(onError); });
document.addEventListener('visibilitychange', () => {
  if (document.hidden && player) void player.stop().then(() => {
    if (!failed && !player.disposed) report('Stopped while hidden. Press Run to replay.');
  }).catch(onError);
});
