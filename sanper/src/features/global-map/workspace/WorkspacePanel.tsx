import {useState} from 'react';
import {kinds, validSource} from './model';
import type {Kind, Marker, Point, Connection} from './model';
export function MarkerEditor({point,onSave,onCancel}:{point:Point;onSave:(m:Marker)=>void;onCancel:()=>void}) {
 const [name,setName]=useState(''), [kind,setKind]=useState<Kind>('Empresa'), [source,setSource]=useState('');
 return <form className="workspace-editor" onSubmit={e=>{e.preventDefault();if(name.trim()&&validSource(source))onSave({...point,id:crypto.randomUUID(),name:name.trim(),kind,source:source.trim()});}}>
 <strong>Registrar entidad local</strong><small>{point.countryCode ?? 'Zona marítima'} · {point.latitude.toFixed(2)}, {point.longitude.toFixed(2)}</small>
 <label>Nombre<input required value={name} onChange={e=>setName(e.target.value)}/></label>
 <label>Tipo<select value={kind} onChange={e=>setKind(e.target.value as Kind)}>{kinds.map(k=><option key={k}>{k}</option>)}</select></label>
 <label>Fuente<input required type="url" value={source} onChange={e=>setSource(e.target.value)} placeholder="https://..."/></label>
 <button disabled={!name.trim()||!validSource(source)}>Guardar propuesta</button><button type="button" onClick={onCancel}>Cancelar</button></form>;
}
export function ConnectionEditor({from,to,onSave,onCancel}:{from:Marker;to:Marker;onSave:(c:Connection)=>void;onCancel:()=>void}) {
 const [label,setLabel]=useState('Suministra a'),[source,setSource]=useState('');
 return <form className="workspace-editor" onSubmit={e=>{e.preventDefault();if(validSource(source))onSave({id:crypto.randomUUID(),from:from.id,to:to.id,label,source:source.trim()});}}><strong>{from.name} → {to.name}</strong><label>Relación<select value={label} onChange={e=>setLabel(e.target.value)}>{['Suministra a','Depende de','Controla','Coopera con','Compite con','Financia a'].map(k=><option key={k}>{k}</option>)}</select></label><label>Fuente<input required type="url" value={source} onChange={e=>setSource(e.target.value)}/></label><button disabled={!validSource(source)}>Guardar conexión</button><button type="button" onClick={onCancel}>Cancelar</button></form>;
}
