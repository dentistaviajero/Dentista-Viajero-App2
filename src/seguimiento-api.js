import {isTeachingActivity} from './calendar-api.js';
/* API de seguimiento: importar tras autenticar la sesión en index.js. */
const J=(v,s=200)=>new Response(JSON.stringify(v),{status:s,headers:{'content-type':'application/json; charset=utf-8','cache-control':'no-store'}});
const E=(v,s=400)=>J({error:v},s);
const keys=['preventive_date','next_date','treatment_review_date','appointment_date','appointment_time','birthday_coupon'];
const promoKinds=['cumple','annie_joven','generaciones'];
const clinicDay=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Mexico_City',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const dailyLimit=30;
// Both tables store UTC timestamps. The clinic day runs from 06:00 UTC to 06:00 UTC.
function dailyWindow(){
 const start=clinicDay()+'T06:00:00Z';
 return [start,new Date(Date.parse(start)+86400000).toISOString()];
}
const dailySentSQL=`(SELECT COUNT(*) FROM dv2_followup_events WHERE status='enviado' AND julianday(updated_at)>=julianday(?1) AND julianday(updated_at)<julianday(?2))
 +(SELECT COUNT(*) FROM dv2_annie_sent WHERE julianday(sent_at)>=julianday(?1) AND julianday(sent_at)<julianday(?2))`;
async function dailySent(db,window=dailyWindow()){
 return (await db.prepare('SELECT '+dailySentSQL+' AS total').bind(...window).first()).total;
}
const limitMessage='Ya registraste 30 envíos hoy. Los recordatorios pendientes estarán disponibles mañana.';
async function ensureAnnieLog(db){
 await db.prepare('CREATE TABLE IF NOT EXISTS dv2_annie_sent (phone TEXT PRIMARY KEY, sent_at TEXT DEFAULT CURRENT_TIMESTAMP)').run();
}
function annieDue(sentAt,today){
 if(!sentAt)return true;
 const sent=new Date(String(sentAt).replace(' ','T')+'Z');
 if(!Number.isFinite(+sent))return false;
 const sentDay=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Mexico_City',year:'numeric',month:'2-digit',day:'2-digit'}).format(sent);
 const [year,month,date]=sentDay.split('-').map(Number);
 const due=new Date(Date.UTC(year,month-1+6,1));
 const end=new Date(Date.UTC(due.getUTCFullYear(),due.getUTCMonth()+1,0)).getUTCDate();
 due.setUTCDate(Math.min(date,end));
 return due.toISOString().slice(0,10)<=today;
}
const statuses=['yes','pending','no'];
const date=s=>s===''||(/^\d{4}-\d{2}-\d{2}$/.test(s)&&!isNaN(Date.parse(s+'T12:00:00')));
const time=s=>s===''||/^([01]\d|2[0-3]):[0-5]\d$/.test(s);
export async function seguimientoAPI(req,env){
 const u=new URL(req.url),p=u.pathname,m=req.method;if(!p.startsWith('/api/seguimiento'))return null;const db=env.DB;
 if(p==='/api/seguimiento/annie'&&m==='POST'){
 let d;try{d=await req.json()}catch{return E('JSON inválido')}
 const row=await db.prepare('SELECT p.telefono,p.tutor_parentesco,p.archivado,f.promo_permission FROM dv2_patients p JOIN dv2_followup f ON f.patient_id=p.id WHERE p.id=?').bind(String(d?.patient_id||'')).first();
 if(!row||row.archivado||row.promo_permission!=='yes'||!/^(madre|mam[aá])$/i.test(String(row.tutor_parentesco||'').trim()))return E('Falta autorización o parentesco materno',403);
 let tel=String(row.telefono||'').replace(/\D/g,'');if(tel.length===10)tel='52'+tel;if(!/^52\d{10}$/.test(tel))return E('Teléfono inválido');
 await ensureAnnieLog(db);
 const previous=await db.prepare('SELECT sent_at FROM dv2_annie_sent WHERE phone=?').bind(tel).first();
 if(!annieDue(previous?.sent_at,clinicDay()))return J({ok:true});
 const window=dailyWindow();
 const saved=await db.prepare(`INSERT INTO dv2_annie_sent(phone) SELECT ?3 WHERE (${dailySentSQL})<?4
  ON CONFLICT(phone) DO UPDATE SET sent_at=CURRENT_TIMESTAMP WHERE dv2_annie_sent.sent_at=?5`).bind(...window,tel,dailyLimit,previous?.sent_at??null).run();
 if(!saved.meta?.changes&&await dailySent(db,window)>=dailyLimit)return E(limitMessage,409);
 return J({ok:true});
 }
 if(p==='/api/seguimiento'&&m==='GET'){
  const rows=(await db.prepare('SELECT * FROM dv2_followup').all()).results;
  const events=(await db.prepare("SELECT patient_id,event_key,status,message FROM dv2_followup_events WHERE kind IN ('cita','tratamiento','preventivo','primer_contacto','cumple','annie_joven','generaciones','actualizacion') ORDER BY created_at DESC").all()).results;
  await ensureAnnieLog(db);const today=clinicDay();const annie=(await db.prepare('SELECT phone,sent_at FROM dv2_annie_sent').all()).results.filter(row=>!annieDue(row.sent_at,today)).map(({phone})=>({phone}));const updates=(await db.prepare("SELECT * FROM dv2_followup_events WHERE kind='actualizacion'").all()).results;const hasAgenda=await db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='dv_appointments'").first();
  const appointments=hasAgenda?(await db.prepare("SELECT id,patient_id,nombre,inicio,permiso,telefono,source FROM dv_appointments WHERE estado='pendiente' AND inicio>=? ORDER BY inicio").bind(new Date().toISOString()).all()).results.filter(a=>!isTeachingActivity(a.nombre)):[];
  const attendance=hasAgenda?(await db.prepare("SELECT patient_id,nombre,inicio FROM dv_appointments WHERE estado='atendida' AND patient_id IS NOT NULL AND inicio<=? ORDER BY inicio").bind(new Date().toISOString()).all()).results:[];
  const lastAttendance=[...new Map(attendance.filter(a=>!isTeachingActivity(a.nombre)).map(a=>[a.patient_id,{patient_id:a.patient_id,inicio:a.inicio}])).values()];
  return J({rows,events,annie,updates,appointments,attendance:lastAttendance,daily:{sent:await dailySent(db),limit:dailyLimit}});
 }
 const match=p.match(/^\/api\/seguimiento\/([a-f0-9-]+)$/);
 if(match&&m==='PUT'){
  let d;try{d=await req.json()}catch{return E('JSON inválido')}
  if(!d||typeof d!=='object')return E('Datos inválidos');
  for(const k of keys)if(typeof d[k]!=='string'||d[k].length>100)return E('Campo inválido: '+k);
  if(!['preventive_date','next_date','treatment_review_date','appointment_date'].every(k=>date(d[k]))||!time(d.appointment_time)||d.birthday_coupon.length>80)return E('Fecha, hora o cupón inválido');
  for(const k of ['clinical_permission','billing_permission','promo_permission'])if(!statuses.includes(d[k]))return E('Permiso inválido: '+k);
  if(typeof d.first_contact_enabled!=='boolean'||typeof d.permission_method!=='string'||d.permission_method.length>60||typeof d.permission_evidence!=='string'||d.permission_evidence.length>500)return E('Datos de consentimiento inválidos');
  const id=match[1];if(!await db.prepare('SELECT id FROM dv2_patients WHERE id=?').bind(id).first())return E('Paciente inexistente',404);
  const old=await db.prepare('SELECT * FROM dv2_followup WHERE patient_id=?').bind(id).first();
  const changed=!old||['clinical_permission','billing_permission','promo_permission','permission_method','permission_evidence'].some(k=>String(old[k]||'')!==String(d[k]));
  const at=changed?new Date().toISOString():old.permission_updated_at;
  const consent=d.clinical_permission==='yes'?1:0;
  const consentAt=consent?(old?.clinical_permission==='yes'?old.consent_at:new Date().toISOString()):null;
  await db.prepare(`INSERT INTO dv2_followup(patient_id,consent,consent_at,preventive_date,next_date,treatment_review_date,appointment_date,appointment_time,birthday_coupon,clinical_permission,billing_permission,promo_permission,permission_method,permission_evidence,permission_updated_at,first_contact_enabled)
  VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(patient_id) DO UPDATE SET consent=excluded.consent,consent_at=excluded.consent_at,preventive_date=excluded.preventive_date,next_date=excluded.next_date,treatment_review_date=excluded.treatment_review_date,appointment_date=excluded.appointment_date,appointment_time=excluded.appointment_time,birthday_coupon=excluded.birthday_coupon,clinical_permission=excluded.clinical_permission,billing_permission=excluded.billing_permission,promo_permission=excluded.promo_permission,permission_method=excluded.permission_method,permission_evidence=excluded.permission_evidence,permission_updated_at=excluded.permission_updated_at,first_contact_enabled=excluded.first_contact_enabled,updated_at=CURRENT_TIMESTAMP`)
  .bind(id,consent,consentAt,...keys.map(k=>d[k]),d.clinical_permission,d.billing_permission,d.promo_permission,d.permission_method,d.permission_evidence,at,d.first_contact_enabled?1:0).run();return J({ok:true});
 }
 if(p==='/api/seguimiento/evento'&&m==='POST'){
  let d;try{d=await req.json()}catch{return E('JSON inválido')}
  if(!d||!/^[-a-f0-9]{36}$/.test(d.patient_id||'')||typeof d.event_key!=='string'||d.event_key.length>130||!['cumple','preventivo','tratamiento','cita','cobro','primer_contacto','actualizacion','annie_joven','generaciones'].includes(d.kind)||!['abierto','enviado','omitido'].includes(d.status)||typeof d.message!=='string'||!d.message.trim()||d.message.length>2500)return E('Evento inválido');
  const patient=await db.prepare('SELECT * FROM dv2_patients WHERE id=?').bind(d.patient_id).first();
  if(!patient||patient.archivado)return E('Paciente no disponible',404);
  const c=await db.prepare('SELECT * FROM dv2_followup WHERE patient_id=?').bind(d.patient_id).first();
  const response=d.kind==='actualizacion'&&d.status==='omitido'&&/^actualizacion:\d{4}-\d{2}-\d{2}:respuesta$/.test(d.event_key);
  if(!c&&!response)return E('Paciente sin configuración',403);
  const today=clinicDay(),birth=patient.fecha_nacimiento;
  const years=typeof birth==='string'&&birth&&date(birth)&&new Date(birth+'T00:00:00Z').toISOString().slice(0,10)===birth
    ?Number(today.slice(0,4))-Number(birth.slice(0,4))-(today.slice(5)<birth.slice(5)?1:0):null;
  const mayContactParent=Boolean(patient.tutor_nombre?.trim())&&/^(madre|mam[aá]|padre|pap[aá])$/i.test(String(patient.tutor_parentesco||'').trim());
  if(d.kind==='actualizacion'&&!response&&(years===null||years<0||years===15||years>=18||(years>=16&&!mayContactParent)))
    return E('Verifica la edad del paciente y el contacto de mamá o papá.',403);
  if(d.kind==='primer_contacto'){
   if(!c.first_contact_enabled||c.first_contact_done||c.clinical_permission!=='pending'||c.billing_permission!=='pending'||c.promo_permission!=='pending')return E('Primer contacto no habilitado o ya realizado',403);
  }else if(promoKinds.includes(d.kind)){
   if(c.promo_permission!=='yes')return E('Falta autorización promocional',403);
   if(d.kind!=='cumple'){
    if(years===null||years<16||(d.kind==='annie_joven'&&!/^(f|femenino|femenina|mujer)$/i.test(String(patient.sexo||'').trim())))return E('Paciente fuera del grupo de la campaña',403);
    if(d.kind==='generaciones'&&d.event_key==='generaciones:adultos:v1'&&years<18)return E('Este mensaje es para adultos',403);
    if(d.kind==='generaciones'&&years<18&&(!mayContactParent||c.clinical_permission!=='yes'))return E('Verifica el contacto y la autorización clínica de mamá o papá',403);
    if(d.kind==='generaciones'&&d.event_key==='generaciones:adolescente:v1'&&years>=18)return E('Este mensaje es para adolescentes',403);
   }
  }else if(d.kind==='cobro'){
   if(c.billing_permission!=='yes')return E('Falta autorización para avisos de cobro',403);
  }else if(!response&&c.clinical_permission!=='yes')return E('Falta autorización para recordatorios clínicos',403);
  const old=await db.prepare('SELECT status FROM dv2_followup_events WHERE patient_id=? AND event_key=?').bind(d.patient_id,d.event_key).first();
  if(old?.status==='enviado')return d.status==='enviado'?J({ok:true}):E('Mensaje ya marcado enviado');
  const values=[crypto.randomUUID(),d.patient_id,d.event_key,d.kind,d.status,d.message];
  const columns='id,patient_id,event_key,kind,status,message';
  const update="ON CONFLICT(patient_id,event_key) DO UPDATE SET status=excluded.status,message=excluded.message,updated_at=CURRENT_TIMESTAMP WHERE dv2_followup_events.status!='enviado'";
  if(d.status==='omitido'){
   await db.prepare(`INSERT INTO dv2_followup_events(${columns}) VALUES(?,?,?,?,?,?) ${update}`).bind(...values).run();
  }else{
   await ensureAnnieLog(db);
   const window=dailyWindow();
   const saved=await db.prepare(`INSERT INTO dv2_followup_events(${columns}) SELECT ?3,?4,?5,?6,?7,?8 WHERE (${dailySentSQL})<?9 ${update}`).bind(...window,...values,dailyLimit).run();
   if(!saved.meta?.changes&&await dailySent(db,window)>=dailyLimit)return E(limitMessage,409);
  }
  if(d.kind==='primer_contacto'&&d.status==='enviado')await db.prepare('UPDATE dv2_followup SET first_contact_done=1,first_contact_enabled=0,updated_at=CURRENT_TIMESTAMP WHERE patient_id=?').bind(d.patient_id).run();
  return J({ok:true});
 }
 return E('Ruta no disponible',404);
}
