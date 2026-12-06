import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
const require=createRequire(new URL('../../package.json',import.meta.url));const ts=require('typescript');let sequence=0;
globalThis.__trip_media_tests??=new Map();
async function harness(){
 const id=String(sequence++);const state={files:new Map([['file:///original.png','ORIGINAL']]),space:20*1024*1024,copy_fail:false,camera_calls:0,library_calls:0,permission_requests:0,permission:{granted:true,canAskAgain:true},canceled:false};globalThis.__trip_media_tests.set(id,state);
 const data=text=>'data:text/javascript;base64,'+Buffer.from(text).toString('base64');const prefix=`const s=globalThis.__trip_media_tests.get(${JSON.stringify(id)});`;
 const filesystem=data(prefix+`
 export const Paths={document:'file:///docs',get availableDiskSpace(){return s.space;}};
 export class Directory{constructor(...parts){this.uri=parts.map(p=>p.uri??p).join('/');}create(){}}
 export class File{constructor(...parts){this.uri=parts.map(p=>p.uri??p).join('/');}get exists(){return s.files.has(this.uri);}get size(){return s.files.get(this.uri)?.length??0;}delete(){s.files.delete(this.uri);}async copy(target){s.files.set(target.uri,'JPEG');if(s.copy_fail)throw Error('ENOSPC');}}
 `);
 const picker=data(prefix+`export async function getCameraPermissionsAsync(){return s.permission;}export async function requestCameraPermissionsAsync(){s.permission_requests++;return s.permission;}export async function launchCameraAsync(){s.camera_calls++;return {canceled:s.canceled,assets:s.canceled?null:[{uri:'file:///original.png'}]};}export async function launchImageLibraryAsync(){s.library_calls++;return {canceled:s.canceled,assets:s.canceled?null:[{uri:'file:///original.png'}]};}`);
 const manipulator=data(prefix+`export const SaveFormat={JPEG:'jpeg'};export const ImageManipulator={manipulate:()=>({renderAsync:async()=>({saveAsync:async()=>{s.files.set('file:///converted.jpg','JPEG');return {uri:'file:///converted.jpg'};}})})};`);
 const crypto=data(`export function randomUUID(){return 'abcdef12-1234-4321-1234-abcdef123456';}`);
 let source=ts.transpileModule(await readFile(new URL('../../src/local/media.ts',import.meta.url),'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText;
 for(const[from,to]of Object.entries({'expo-file-system':filesystem,'expo-image-picker':picker,'expo-image-manipulator':manipulator,'expo-crypto':crypto}))source=source.replaceAll(`'${from}'`,JSON.stringify(to));
 return {state,media:await import(data(source+`\n//${id}`))};
}
test('MEDIA-01 library and camera use separate OS entry points',async()=>{const {state,media}=await harness();await media.chooseTripPhoto('library');assert.equal(state.library_calls,1);assert.equal(state.camera_calls,0);assert.equal(state.permission_requests,0);await media.chooseTripPhoto('camera');assert.equal(state.camera_calls,1);});
test('MEDIA-02 permanent camera denial provides Settings and never opens camera',async()=>{const {state,media}=await harness();state.permission={granted:false,canAskAgain:false};await assert.rejects(media.chooseTripPhoto('camera'),error=>error instanceof media.PhotoPermissionError&&error.can_open_settings);assert.equal(state.camera_calls,0);assert.equal(state.permission_requests,0);});
test('MEDIA-03 cancel leaves original photo untouched and creates no media',async()=>{const {state,media}=await harness();state.canceled=true;assert.equal(await media.chooseTripPhoto('library'),null);assert.equal(state.files.size,1);assert.equal(state.files.get('file:///original.png'),'ORIGINAL');});
test('MEDIA-04 full device rejects save before creating a file',async()=>{const {state,media}=await harness();state.space=0;await assert.rejects(media.persistTripPhoto('account-a','file:///original.png'),media.StorageFullError);assert.equal(state.files.size,1);});
test('MEDIA-05 disk fills during copy: partial and converted files are removed, original stays',async()=>{const {state,media}=await harness();state.copy_fail=true;await assert.rejects(media.persistTripPhoto('account-a','file:///original.png'),/ENOSPC/);assert.deepEqual([...state.files.keys()],['file:///original.png']);});
test('MEDIA-06 saved JPEG lives in account-private documents, conversion is cleaned',async()=>{const {state,media}=await harness();const result=await media.persistTripPhoto('backend|alice','file:///original.png');assert.match(result.uri,/docs\/trip-media\/backend%7Calice\//);assert.equal(state.files.get(result.uri),'JPEG');assert(!state.files.has('file:///converted.jpg'));assert.equal(state.files.get('file:///original.png'),'ORIGINAL');});
test('MEDIA-07 abandoned uncommitted copy is removed without touching original',async()=>{const {state,media}=await harness();const result=await media.persistTripPhoto('account-a','file:///original.png');media.discardUncommittedPhoto('account-a',result.file_name);assert(!state.files.has(result.uri));assert.equal(state.files.get('file:///original.png'),'ORIGINAL');});
test('MEDIA-08 storage errors map to explicit nothing-saved message',async()=>{const {media}=await harness();assert.match(media.saveErrorMessage(Error('SQLITE_FULL')),/Nothing saved/);assert.match(media.saveErrorMessage(Error('ENOSPC')),/Nothing saved/);assert.throws(()=>media.mediaUri('account-a','../secret.jpg'));});
