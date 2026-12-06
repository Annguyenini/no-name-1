import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
const require = createRequire(new URL('../../package.json', import.meta.url));
const ts = require('typescript');
const source_url = new URL('../../src/profile/profile-cache.ts', import.meta.url);
let sequence = 0;
const sample = { id: 'user-a', username: 'jamie01', display_name: 'Jamie', status: 'active', avatar_properties: null };
async function harness(shared) {
  const key = `cache-${sequence++}`;
  const state = shared ?? { files: new Map(), directories: new Set(), fail_download: false, download_gate: null, download_calls: [] };
  globalThis[key] = state;
  const url = text => 'data:text/javascript;base64,' + Buffer.from(text).toString('base64');
  const filesystem = url(`const s=globalThis[${JSON.stringify(key)}];
    function path(parts){return parts.map(p=>typeof p==='string'?p:p.uri).join('/');}
    export const Paths={document:'file:///documents'};
    export class Directory{
      constructor(...parts){this.uri=path(parts);}get exists(){return s.directories.has(this.uri);}
      create(){s.directories.add(this.uri);}delete(){s.directories.delete(this.uri);for(const key of s.files.keys())if(key.startsWith(this.uri+'/'))s.files.delete(key);}
    }
    export class File{
      constructor(...parts){this.uri=path(parts);}get exists(){return s.files.has(this.uri);}get size(){return s.files.get(this.uri)?.length??0;}
      textSync(){if(!this.exists)throw Error('missing');return s.files.get(this.uri);}
      writeSync(value){s.files.set(this.uri,value);}moveSync(target){s.files.set(target.uri,this.textSync());this.delete();this.uri=target.uri;}
      delete(){s.files.delete(this.uri);}async copy(target){s.files.set(target.uri,this.textSync());}
      static async downloadFileAsync(url,target){s.download_calls.push(url);if(s.download_gate)await s.download_gate;if(s.fail_download){s.files.set(target.uri,'partial');throw Error('offline');}s.files.set(target.uri,'JPEG_BYTES');return target;}
    }
  `);
  const users = url(`export function parseProfile(value){if(!value||typeof value.id!=='string'||typeof value.username!=='string'||typeof value.display_name!=='string'||typeof value.status!=='string'||!('avatar_properties'in value))throw Error('invalid');return value;}`);
  const config = url(`export const backend_url='https://backend.example/';`);
  const text = ts.transpileModule(await readFile(source_url, 'utf8'), { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText
    .replaceAll("'expo-file-system'", JSON.stringify(filesystem)).replaceAll("'@/backend/api/users'", JSON.stringify(users)).replaceAll("'@/backend/config'", JSON.stringify(config));
  return { state, cache: await import(url(text + `\n//${key}`)) };
}
test('CACHE-01 survives module restart; separates users and stores no credentials', async () => {
  const h = await harness(); h.cache.saveProfileCache(sample);
  const reopened = await harness(h.state);
  assert.equal(reopened.cache.readProfileCache('user-a').profile.display_name, 'Jamie');
  assert.equal(reopened.cache.readProfileCache('user-b'), null);
  assert(![...h.state.files.values()].join('').includes('access_token'));
});
test('CACHE-02 downloads actual avatar and preserves it when display name changes', async () => {
  const {cache,state} = await harness(); cache.saveProfileCache(sample);
  const uri = await cache.saveAvatarCache(sample.id, 'https://s3.example/signed');
  assert.equal(state.files.get(uri), 'JPEG_BYTES');
  cache.saveProfileCache({...sample,display_name:'Updated'});
  assert.equal(cache.avatarCacheUri(sample.id,cache.readProfileCache(sample.id).avatar_file),uri);
  assert.equal(cache.readProfileCache(sample.id).profile.display_name,'Updated');
});
test('CACHE-03 failed download keeps last avatar and removes partial file', async () => {
  const {cache,state} = await harness();cache.saveProfileCache(sample);
  const old_uri=await cache.saveAvatarCache(sample.id,'https://s3.example/old');state.fail_download=true;
  await assert.rejects(cache.saveAvatarCache(sample.id,'https://s3.example/new'));
  assert.equal(cache.avatarCacheUri(sample.id,cache.readProfileCache(sample.id).avatar_file),old_uri);
  assert.equal([...state.files.keys()].filter(p=>p.endsWith('.jpg')).length,1);
});
test('CACHE-04 logout during download cannot recreate profile or avatar', async () => {
  const {cache,state}=await harness();cache.saveProfileCache(sample);
  let release;state.download_gate=new Promise(resolve=>{release=resolve;});
  const pending=cache.saveAvatarCache(sample.id,'https://s3.example/new');
  cache.clearProfileCache(sample.id);release();assert.equal(await pending,null);
  assert.equal(cache.readProfileCache(sample.id),null);assert.equal(state.files.size,0);
});
test('CACHE-05 newer profile edits survive a pending avatar download', async () => {
  const {cache,state}=await harness();cache.saveProfileCache(sample);
  let release;state.download_gate=new Promise(resolve=>{release=resolve;});
  const pending=cache.saveAvatarCache(sample.id,'https://s3.example/new');
  cache.saveProfileCache({...sample,display_name:'New name'});release();await pending;
  assert.equal(cache.readProfileCache(sample.id).profile.display_name,'New name');
});
test('CACHE-06 corrupt JSON and mismatched identity are ignored', async () => {
  const {cache,state}=await harness();cache.saveProfileCache(sample);
  const key=[...state.files.keys()][0];state.files.set(key,'broken');assert.equal(cache.readProfileCache(sample.id),null);
  cache.saveProfileCache(sample);const record=JSON.parse(state.files.get(key));record.profile.id='user-b';state.files.set(key,JSON.stringify(record));assert.equal(cache.readProfileCache(sample.id),null);
  assert.throws(()=>cache.saveProfileCache({...sample,id:'../escape'}));
});
test('CACHE-07 missing image falls back without losing profile', async () => {
  const {cache,state}=await harness();cache.saveProfileCache(sample);const uri=await cache.saveAvatarCache(sample.id,'https://s3.example/image');state.files.delete(uri);
  assert.equal(cache.avatarCacheUri(sample.id,cache.readProfileCache(sample.id).avatar_file),null);assert.equal(cache.readProfileCache(sample.id).profile.username,'jamie01');
});
test('CACHE-08 confirmed local photo is copied; stale download cannot replace it', async () => {
  const {cache,state}=await harness();cache.saveProfileCache(sample);
  state.files.set('file:///selected.jpg','SELECTED_JPEG');let current=true;let release;state.download_gate=new Promise(resolve=>{release=resolve;});
  const pending=cache.saveAvatarCache(sample.id,'https://s3.example/stale',()=>current);
  current=false;const local=await cache.saveAvatarCache(sample.id,'file:///selected.jpg');release();assert.equal(await pending,null);
  assert.equal(state.files.get(local),'SELECTED_JPEG');assert.equal(cache.avatarCacheUri(sample.id,cache.readProfileCache(sample.id).avatar_file),local);
});
