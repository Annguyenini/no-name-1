import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const ts = require('typescript');
const source = await readFile(new URL('../../src/map/location-state.ts', import.meta.url), 'utf8');
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext } }).outputText;
const { permissionPhase, validPosition } = await import('data:text/javascript;base64,' + Buffer.from(compiled).toString('base64'));

test('Location permission never unlocks map before a location fix', () => {
  assert.equal(permissionPhase({ granted: true, canAskAgain: true, status: 'granted' }), 'locating');
  assert.equal(permissionPhase({ granted: false, canAskAgain: true, status: 'undetermined' }), 'prompt');
  assert.equal(permissionPhase({ granted: false, canAskAgain: true, status: 'denied' }), 'denied');
  assert.equal(permissionPhase({ granted: false, canAskAgain: false, status: 'denied' }), 'blocked');
});
test('Location coordinates reject invalid fixes but accept zero and approximate fixes', () => {
  assert(validPosition({ latitude: 0, longitude: 0, accuracy: 5000 }));
  assert(validPosition({ latitude: -90, longitude: 180, accuracy: null }));
  for (const latitude of [NaN, Infinity, 91, -91]) assert(!validPosition({ latitude, longitude: 0, accuracy: 1 }));
  assert(!validPosition({ latitude: 0, longitude: 181, accuracy: 1 }));
});
test('Native configuration requests no background, motion or foreground-service capability', async () => {
  const config = JSON.parse(await readFile(new URL('../../app.json', import.meta.url), 'utf8'));
  const location = config.expo.plugins.find(p => Array.isArray(p) && p[0] === 'expo-location')[1];
  for (const key of ['isIosBackgroundLocationEnabled', 'isAndroidBackgroundLocationEnabled', 'isAndroidForegroundServiceEnabled', 'isAndroidMotionActivityEnabled', 'motionUsagePermission', 'locationAlwaysPermission', 'locationAlwaysAndWhenInUsePermission', 'locationFullAccuracyPermission']) assert.equal(location[key], false, key);
  assert(config.expo.android.blockedPermissions.includes('android.permission.CAMERA'));
  assert(config.expo.android.blockedPermissions.includes('android.permission.RECORD_AUDIO'));
});

async function locationHarness(platform = 'android') {
  const context = { platform, states: [], refs: [], cursor: 0, effects: [], permission: { granted: false, canAskAgain: true, status: 'undetermined' }, requested: 0, watches: 0, removed: 0, services: true };
  const id = crypto.randomUUID();
  globalThis.__location_tests ??= new Map(); globalThis.__location_tests.set(id, context);
  const url = text => 'data:text/javascript;base64,' + Buffer.from(text).toString('base64');
  const prefix = `const c=globalThis.__location_tests.get('${id}');`;
  const modules = {
    react: url(prefix + `export function useState(initial){const i=c.cursor++;if(!(i in c.states))c.states[i]=initial;return[c.states[i],v=>{c.states[i]=typeof v==='function'?v(c.states[i]):v;}];}export function useRef(initial){const i=c.cursor++;return c.refs[i]??=( {current:initial} );}export function useEffect(f){c.effects.push(f);}export function useCallback(f){return f;}`),
    'react-native': url(prefix + `export const Platform={OS:c.platform};export const AppState={addEventListener:(name,f)=>{c.lifecycle=f;return{remove(){}};}};`),
    'expo-location': url(prefix + `export const Accuracy={Balanced:3,High:4};export async function getForegroundPermissionsAsync(){return c.permission;}export async function requestForegroundPermissionsAsync(){c.requested++;return c.permission;}export async function hasServicesEnabledAsync(){return c.services;}export async function watchPositionAsync(options,f,error){c.watches++;c.options=options;c.fix=f;c.error=error;return{remove(){c.removed++;}};}`),
    './location-state': url(compiled),
  };
  let code = ts.transpileModule(await readFile(new URL('../../src/map/useForegroundLocation.ts', import.meta.url), 'utf8'), { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
  code = code.replace(/from ['"]([^'"]+)['"]/g, (_, name) => `from '${modules[name]}'`);
  const { useForegroundLocation } = await import(url(code));
  function render() { context.cursor = 0; context.effects = []; return useForegroundLocation(); }
  render(); const cleanup = context.effects[0]();
  return { context, render, dispose() { cleanup(); globalThis.__location_tests.delete(id); } };
}
const flush = async () => { for (let i = 0; i < 6; i++) await new Promise(resolve => setImmediate(resolve)); };
test('Denied startup does not prompt or start a GPS subscription', async () => {
  const h = await locationHarness();
  try { await flush(); assert.equal(h.render().phase, 'prompt'); assert.equal(h.context.requested, 0); assert.equal(h.context.watches, 0); }
  finally { h.dispose(); }
});
test('Foreground GPS stops in background and ignores a late callback', async () => {
  const h = await locationHarness();
  try {
    await flush(); h.context.permission = { granted: true, canAskAgain: true, status: 'granted' };
    h.render().retry(); await flush(); assert.equal(h.render().phase, 'locating');
    h.context.fix({ coords: { latitude: 10, longitude: 20, accuracy: 500 } });
    assert.equal(h.render().phase, 'ready');
    h.context.lifecycle('background'); assert.equal(h.context.removed, 1);
    h.context.fix({ coords: { latitude: 11, longitude: 21, accuracy: 1 } });
    assert.equal(h.render().position, null);
    h.context.permission = { granted: false, canAskAgain: false, status: 'denied' };
    h.context.lifecycle('active'); await flush(); assert.equal(h.render().phase, 'blocked'); assert.equal(h.context.watches, 1);
  } finally { h.dispose(); }
});
test('Disabled services never start a GPS subscription', async () => {
  const h = await locationHarness();
  try { await flush(); h.context.permission = { granted: true, canAskAgain: true, status: 'granted' }; h.context.services = false; h.render().retry(); await flush(); assert.equal(h.render().phase, 'services-off'); assert.equal(h.context.watches, 0); }
  finally { h.dispose(); }
});

for (const [platform, expected_accuracy] of [['android', 4], ['ios', 3]]) {
  test(`${platform} foreground location uses the appropriate provider priority`, async () => {
    const h = await locationHarness(platform);
    try {
      await flush();
      h.context.permission = { granted: true, canAskAgain: true, status: 'granted' };
      h.render().retry(); await flush();
      assert.equal(h.context.options.accuracy, expected_accuracy);
      assert.equal(h.context.options.distanceInterval, 10);
      assert.equal(h.context.options.timeInterval, 3000);
      h.context.fix({ coords: { latitude: 37.421998, longitude: -122.084, accuracy: 5 } });
      assert.equal(h.render().phase, 'ready');
      assert.equal(h.render().position.latitude, 37.421998);
    } finally { h.dispose(); }
  });
}
