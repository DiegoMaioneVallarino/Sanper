export type PropertyKind = 'attribute' | 'variable' | 'resource';
export type Observation = { id: string; value: string | number | boolean; date: string; source: string; note: string };
export type EntityProperty = { id: string; name: string; component: string; kind: PropertyKind; valueType: 'text' | 'number' | 'boolean'; unit: string; observations: Observation[] };
export const currentObservation = (p: EntityProperty) => [...p.observations].sort((a,b)=>b.date.localeCompare(a.date))[0];
export const propertyKinds: Record<PropertyKind,string> = {attribute:'Característica',variable:'Variable',resource:'Recurso'};
export function parseValue(raw:string,type:EntityProperty['valueType']): Observation['value'] | undefined {
 if (!raw.trim()) return undefined;
 if(type==='number') {const n=Number(raw);return Number.isFinite(n)?n:undefined;}
 if(type==='boolean') return raw==='true'?true:raw==='false'?false:undefined;
 return raw.trim();
}
