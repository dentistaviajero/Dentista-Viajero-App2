// Dentista Viajero Calendar integration. All routes except callback must be called AFTER session validation.
const j=(x,s=200)=>new Response(JSON.stringify(x),{status:s,headers:{'content-type':'application/json','cache-control':'no-store'}});
const bad=(msg,s=400)=>j({error:msg},s);
const base='https://www.googleapis.com/calendar/v3/calendars/primary/events';
const redirect='https://dentista-viajero-clinica.dentistaviajero.workers.dev/api/calendar/callback';
const encoder=new TextEncoder();
const cid=e=>e.GOOGLE_CLIENT_ID||e.ID_CLIENTE_GOOGLE;
const cs=e=>e.GOOGLE_CLIENT_SECRET||e.GOOGLE_SECRET_CLIENT;
const enc64=a=>btoa(String.fromCharCode(...new Uint8Array(a)));
const dec64=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
async function key(env){const h=await crypto.subtle.digest('SHA-256',encoder.encode(env.ADMIN_TOKEN));return crypto.subtle.importKey('raw',h,'AES-GCM',false,['encrypt','decrypt']);}
async function seal(env,s){const iv=crypto.getRandomValues(new Uint8Array(12));const x=await crypto.subtle.encrypt({name:'AES-GCM',iv},await key(env),encoder.encode(s));return enc64(iv)+'.'+enc64(x)}
async function unseal(env,s){const [iv,x]=s.split('.');return new TextDecoder().decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:dec64(iv)},await key(env),dec64(x)))}
async function token(env){const r=await env.DB.prepare('SELECT token_cipher FROM dv_calendar_auth WHERE id=1').first();if(!r)return null;const refresh=await unseal(env,r.token_cipher);const form=new URLSearchParams({client_id:cid(env),client_secret:cs(env),refresh_token:refresh,grant_type:'refresh_token'});const res=await fetch('https://oauth2.googleapis.com/token',{method:'POST',body:form});const d=await res.json();if(!res.ok)throw Error('Google OAuth: '+(d.error||res.status));return d.access_token}
async function google(env,url,method='GET',body){const t=await token(env);if(!t)throw Error('Conecta Google Calendar primero');const res=await fetch(url,{method,headers:{Authorization:'Bearer '+t,...(body?{'Content-Type':'application/json'}:{})},body:body?JSON.stringify(body):undefined});const data=await res.json().catch(()=>({}));if(!res.ok)throw Error('Google Calendar: '+(data.error?.message||res.status));return data}
// datetime-local carries no offset. The clinic uses UTC−06:00, as do its agenda day boundaries.
function appointmentStart(value){
 if(typeof value!=='string')return new Date(NaN);
 if(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{3})?)?(?:Z|[+-]\d{2}:\d{2})?$/.test(value))return new Date(NaN);
 const date=new Date(value.slice(0,10)+'T00:00:00Z');
 if(!Number.isFinite(+date)||date.toISOString().slice(0,10)!==value.slice(0,10)||Number(value.slice(11,13))>23)return new Date(NaN);
 return new Date(/(?:Z|[+-]\d{2}:\d{2})$/.test(value)?value:value+'-06:00');
}
const clinicTitle=/^Consulta Dentista Viajero\s*[·:–-]\s*/i;
export function isTeachingActivity(title){
 const normalized=String(title||'').normalize('NFD').replace(/\p{Diacritic}/gu,'').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
 return /(?:^| )foro nomada(?: |$)/.test(normalized);
}
function isClinicEvent(event){
 return !isTeachingActivity(event.summary)&&(clinicTitle.test(String(event.summary||''))||event.extendedProperties?.private?.dv_clinica==='1');
}
const iso=s=>new Date(s).toISOString();
const fields=r=>({id:r.id,google_event_id:r.google_event_id,nombre:r.nombre,edad:r.edad,gustos:r.gustos,telefono:r.telefono,motivo:r.motivo,inicio:r.inicio,fin:r.fin,estado:r.estado,permiso:!!r.permiso,patient_id:r.patient_id,source:r.source});
function localDay(date){const fmt=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Mexico_City',year:'numeric',month:'2-digit',day:'2-digit'});return fmt.format(date)}
async function sync(env){const today=localDay(new Date());const start=new Date(today+'T00:00:00-06:00');const finish=new Date(start.getTime()+14*86400000);const params=new URLSearchParams({timeMin:start.toISOString(),timeMax:finish.toISOString(),singleEvents:'true',maxResults:'250',orderBy:'startTime'});let page='',count=0;
 do{const data=await google(env,base+'?'+params.toString()+(page?'&pageToken='+encodeURIComponent(page):''));for(const e of data.items||[]){if(!e.start?.dateTime||!e.end?.dateTime)continue;if(!isClinicEvent(e))continue;const name=String(e.summary||'Cita sin nombre').replace(/^Consulta Dentista Viajero\s*[·:–-]\s*/i,'').slice(0,180);const status=e.status==='cancelled'?'cancelada':'pendiente';const found=await env.DB.prepare('SELECT id,estado,inicio FROM dv_appointments WHERE google_event_id=?').bind(e.id).first();if(found){await env.DB.prepare("UPDATE dv_appointments SET inicio=?,fin=?,estado=CASE WHEN inicio<>? AND estado='atendida' THEN 'pendiente' WHEN estado IN ('atendida','descartada') THEN estado ELSE ? END,updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(iso(e.start.dateTime),iso(e.end.dateTime),iso(e.start.dateTime),status,found.id).run()}else{await env.DB.prepare('INSERT INTO dv_appointments(id,google_event_id,nombre,inicio,fin,estado,source) VALUES(?,?,?,?,?,?,?)').bind(crypto.randomUUID(),e.id,name,iso(e.start.dateTime),iso(e.end.dateTime),status,'google').run()}count++}page=data.nextPageToken||''}while(page&&count<1000);return count}
export async function calendarCallback(req,env){const u=new URL(req.url);if(u.pathname!=='/api/calendar/callback')return null;const cookies=req.headers.get('cookie')||'';const stateCookie=cookies.split(';').map(x=>x.trim()).find(x=>x.startsWith('dv_oauth='))?.slice(9);const state=u.searchParams.get('state');if(!state||!stateCookie||state!==stateCookie)return bad('Estado OAuth inválido',403);if(!u.searchParams.get('code'))return bad('Google no autorizó la conexión');const f=new URLSearchParams({code:u.searchParams.get('code'),client_id:cid(env),client_secret:cs(env),redirect_uri:redirect,grant_type:'authorization_code'});const r=await fetch('https://oauth2.googleapis.com/token',{method:'POST',body:f});const d=await r.json();if(!r.ok||!d.refresh_token)return bad('No se recibió refresh token. Revoca el acceso y vuelve a conectar: '+(d.error||''),400);const cipher=await seal(env,d.refresh_token);await env.DB.prepare('INSERT INTO dv_calendar_auth(id,token_cipher) VALUES(1,?) ON CONFLICT(id) DO UPDATE SET token_cipher=excluded.token_cipher,updated_at=CURRENT_TIMESTAMP').bind(cipher).run();return new Response(null,{status:302,headers:{Location:'/?calendar=connected','Set-Cookie':'dv_oauth=; Path=/api/calendar; Max-Age=0; HttpOnly; Secure; SameSite=Lax'}})}
export async function calendarAPI(req,env){const u=new URL(req.url),p=u.pathname,m=req.method;if(!p.startsWith('/api/calendar/'))return null;
 try{
 if(p==='/api/calendar/status'&&m==='GET'){const row=await env.DB.prepare('SELECT id FROM dv_calendar_auth WHERE id=1').first();return j({connected:!!row,credentials:!!(cid(env)&&cs(env))})}
 if(p==='/api/calendar/connect'&&m==='GET'){if(!cid(env)||!cs(env))return bad('Faltan GOOGLE_CLIENT_ID y GOOGLE_CLIENT_SECRET en Cloudflare',503);const state=crypto.randomUUID();const params=new URLSearchParams({client_id:cid(env),redirect_uri:redirect,response_type:'code',scope:'https://www.googleapis.com/auth/calendar.events',access_type:'offline',prompt:'consent',state});return new Response(null,{status:302,headers:{Location:'https://accounts.google.com/o/oauth2/v2/auth?'+params,'Set-Cookie':`dv_oauth=${state}; HttpOnly; Secure; SameSite=Lax; Path=/api/calendar; Max-Age=600`}})}
 if(p==='/api/calendar/sync'&&m==='POST')return j({ok:true,imported:await sync(env)});
 if((p==='/api/calendar/today'||p==='/api/calendar/week')&&m==='GET'){
 const date=localDay(new Date()),start=iso(date+'T00:00:00-06:00'),end=iso(new Date(new Date(start).getTime()+(p.endsWith('/week')?7:1)*86400000));
 const rows=(await env.DB.prepare("SELECT * FROM dv_appointments WHERE inicio>=? AND inicio<? ORDER BY inicio").bind(start,end).all()).results;
 const local=rows.filter(a=>!isTeachingActivity(a.nombre)&&!['cancelada','descartada'].includes(a.estado)).map(fields);
 try{
 const params=new URLSearchParams({timeMin:start,timeMax:end,singleEvents:'true',orderBy:'startTime',maxResults:'250'});
 let page='',events=[];do{const d=await google(env,base+'?'+params+(page?'&pageToken='+encodeURIComponent(page):''));events.push(...(d.items||[]));page=d.nextPageToken||''}while(page);
 const appointments=events.filter(e=>isClinicEvent(e)&&e.status!=='cancelled'&&e.start?.dateTime&&iso(e.start.dateTime)>=start&&iso(e.start.dateTime)<end).map(e=>{const a=rows.find(x=>x.google_event_id===e.id);if(a&&(isTeachingActivity(a.nombre)||['cancelada','descartada'].includes(a.estado)))return null;return {nombre:a?.nombre||e.summary||'Cita sin nombre',edad:a?.edad||'',inicio:iso(e.start.dateTime),telefono:a?.telefono||'',permiso:!!a?.permiso,estado:a?.estado||'pendiente'}}).filter(Boolean);
 appointments.push(...local.filter(a=>!a.google_event_id));appointments.sort((a,b)=>a.inicio.localeCompare(b.inicio));return j({date,appointments,live:true});
 }catch(e){return j({date,appointments:local,live:false})}
 }
 if(p==='/api/calendar/appointments'&&m==='GET'){const rows=(await env.DB.prepare('SELECT * FROM dv_appointments ORDER BY inicio DESC LIMIT 200').all()).results;return j(rows.filter(a=>!isTeachingActivity(a.nombre)).map(fields))}
 if(p==='/api/calendar/appointments'&&m==='POST'){
  let d;try{d=await req.json()}catch{return bad('Solicitud inválida')}
  if(!d||typeof d!=='object')return bad('Solicitud inválida');
  const start=appointmentStart(d.inicio),end=new Date(start.getTime()+3600000);
  if(!Number.isFinite(+start))return bad('Revisa la fecha y la hora');
  let linked;
  if(Object.hasOwn(d,'patient_id')){
   if(typeof d.patient_id!=='string'||!/^[-a-f0-9]{36}$/i.test(d.patient_id))return bad('Expediente inválido');
   linked=await env.DB.prepare('SELECT p.id,p.nombre,p.telefono,f.clinical_permission FROM dv2_patients p LEFT JOIN dv2_followup f ON f.patient_id=p.id WHERE p.id=? AND p.archivado=0').bind(d.patient_id).first();
   if(!linked)return bad('Expediente no disponible',404);
   if(+start<=Date.now())return bad('Elige una fecha y hora futuras');
  }
  const nombre=String((linked?linked.nombre:d.nombre)||'').trim().slice(0,180);
  if(isTeachingActivity(nombre))return bad('Foro Nómada es una actividad docente y se gestiona en Google Calendar.');
  const rawPhone=String((linked?linked.telefono:d.telefono)||'').replace(/\D/g,'');
  const validPhone=rawPhone.length===10||rawPhone.length===12;
  if(!nombre||(!linked&&!validPhone))return bad('Revisa el nombre y el teléfono');
  const ev=await google(env,base,'POST',{summary:'Consulta Dentista Viajero · '+nombre,start:{dateTime:start.toISOString(),timeZone:'America/Mexico_City'},end:{dateTime:end.toISOString(),timeZone:'America/Mexico_City'},extendedProperties:{private:{dv_clinica:'1'}}});
  const id=crypto.randomUUID();
  const permiso=linked?validPhone&&linked.clinical_permission==='yes':Boolean(d.permiso);
  await env.DB.prepare('INSERT INTO dv_appointments(id,google_event_id,nombre,edad,gustos,telefono,motivo,inicio,fin,permiso,source,patient_id) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)').bind(id,ev.id,nombre,String(d.edad||'').slice(0,80),String(d.gustos||'').slice(0,250),validPhone?rawPhone:'',String(d.motivo||'').slice(0,500),start.toISOString(),end.toISOString(),permiso?1:0,'app',linked?.id??null).run();
  return j({ok:true,id,eventId:ev.id,inicio:start.toISOString()},201);
 }
 const match=p.match(/^\/api\/calendar\/appointments\/([a-f0-9-]+)$/);if(match&&m==='PATCH'){const d=await req.json();const row=await env.DB.prepare('SELECT * FROM dv_appointments WHERE id=?').bind(match[1]).first();if(!row||isTeachingActivity(row.nombre))return bad('Cita inexistente',404);if(d.action==='discard'){await env.DB.prepare("UPDATE dv_appointments SET estado='descartada' WHERE id=?").bind(row.id).run();return j({ok:true})}if(d.action==='reopen'){await env.DB.prepare("UPDATE dv_appointments SET estado='pendiente' WHERE id=? AND estado='atendida'").bind(row.id).run();return j({ok:true})}if(d.action==='complete'){if(!Number.isFinite(Date.parse(row.inicio))||Date.parse(row.inicio)>Date.now())return bad('La consulta todavía no comienza',409);await env.DB.prepare("UPDATE dv_appointments SET estado='atendida' WHERE id=?").bind(row.id).run();return j({ok:true})}if(d.action==='details'){await env.DB.prepare('UPDATE dv_appointments SET nombre=?,edad=?,gustos=?,telefono=?,permiso=? WHERE id=?').bind(String(d.nombre||row.nombre).slice(0,180),String(d.edad||row.edad).slice(0,80),String(d.gustos||row.gustos).slice(0,250),String(d.telefono||row.telefono).replace(/\D/g,'').slice(0,12),d.permiso?1:0,row.id).run();return j({ok:true})}return bad('Acción desconocida')}
 return bad('Ruta desconocida',404)
 }catch(e){console.error('calendar',e);return bad(String(e.message||e),503)}
}
