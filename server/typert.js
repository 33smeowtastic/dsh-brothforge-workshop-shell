import {z} from 'zod';
import {createTypertRemoteInfo} from '@deepseek-ai/dsh-typert-protocol/remote-info';
import {MODULE_IDS} from '../src/catalog.js';

const name = '@brothforge/workshop-shell';
const service = 'brothforgeShell';
const id = z.enum(MODULE_IDS);
const requests = {
  suiteStatus: null,
  setModuleEnabled: z.strictObject({id,enabled:z.boolean()}),
  removeModule: z.strictObject({id}),
  upgradeModule: z.strictObject({id,archivePath:z.string().optional(),targetVersion:z.string().optional()}),
  setAppearance: z.record(z.string(),z.json()),
  artworkStatus: z.strictObject({revision:z.string().max(40).nullable()}),
  saveArtwork: z.strictObject({id:z.enum(['intro','dial']),image:z.string().max(16_777_280).nullable().optional(),
    separateCore:z.boolean().optional(),migrate:z.boolean().optional()}),
};
const codec = (schema,type) => ({mode:'strict',typeSymbol:name+'#'+type,create:()=>schema});
const result = codec(z.json(),'JsonResult');
const methods = Object.fromEntries(Object.entries(requests).map(([method,schema])=>{
  const request = schema&&codec(schema,method+'Request');
  return [service+'/'+method,{service,invocation:{kind:'direct'},
    parameters:request?[{name:'request',source:'json',codec:request,strictCodec:request}]:[],result}];
}));
const remote = createTypertRemoteInfo({package:name,methods},z);

export const TYPERT = {
  package:name,face:'host',schemas:[],invocations:remote.descriptors,
  model:{services:[],events:[],objects:[]},
};
