// Importación de identidad: no crea historia, visitas, citas ni saldos.
export const normalizeName=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim().replace(/\s+/g,' ');
export const normalizePhone=s=>String(s||'').replace(/\D/g,'').replace(/^52(?=\d{10}$)/,'');
export function inspect(rows,existing,today){
 const seen=new Set();
 const date=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s&&s<=today;
 return rows.map((r,i)=>{
 const nombre=typeof r?.nombre==='string'?r.nombre.trim():'',telefono=normalizePhone(r?.telefono),key=normalizeName(nombre);
 const matches=existing.filter(p=>normalizeName(p.nombre)===key);
 const shared=existing.some(p=>normalizePhone(p.telefono)===telefono)||rows.some((p,j)=>j!==i&&normalizePhone(p?.telefono)===telefono);
 const errors=[];
 if(!nombre||nombre.length>200)errors.push('Nombre inválido');
 if(!/^\d{10}$/.test(telefono)||r?.whatsapp!==true)errors.push('WhatsApp no verificado');
 if(!date(r?.fecha_ingreso))errors.push('Confirmar fecha exacta de ingreso');
 if(r?.fecha_nacimiento&&!date(r.fecha_nacimiento))errors.push('Nacimiento inválido');
 if(r?.fecha_nacimiento&&r.fecha_nacimiento>r.fecha_ingreso)errors.push('Nacimiento posterior al ingreso');
 if(matches.length||seen.has(key))errors.push('Posible duplicado: revisar manualmente');
 seen.add(key);
 const cutoff=new Date(today+'T12:00:00Z');cutoff.setUTCMonth(cutoff.getUTCMonth()-3);
 return {index:i,nombre,telefono,fecha_ingreso:r?.fecha_ingreso||'',fecha_nacimiento:r?.fecha_nacimiento||'',tutor_nombre:String(r?.tutor_nombre||'').slice(0,200),tutor_parentesco:r?.tutor_nombre?'Madre':'',ciudad:String(r?.ciudad||'').slice(0,200),colonia:String(r?.colonia||'').slice(0,200),edad_historica:String(r?.edad_historica||'').slice(0,100),nacimiento_estimado:String(r?.nacimiento_estimado||'').slice(0,100),origen:r?.recomendacion?'Recomendación':'',origen_otro:String(r?.recomendacion||'').slice(0,200),estado:r?.fecha_ingreso<cutoff.toISOString().slice(0,10)?'ausente':'pendiente_regresar',shared,errors};
 });
}
export async function importIdentity(req,db,helpers){
 const {J,E,read,uid,ensurePatientSexColumn}=helpers;
 if(req.method!=='POST')return E('Método no permitido',405);
 const d=await read(req);if(!d||!Array.isArray(d.rows)||!d.rows.length||d.rows.length>25||!['preview','commit'].includes(d.action))return E('Lote inválido: máximo 25 registros');
 const today=new Date(Date.now()-21600000).toISOString().slice(0,10);
 const existing=(await db.prepare('SELECT id,nombre,telefono FROM dv2_patients').all()).results;
 const rows=inspect(d.rows,existing,today);
 if(d.action==='preview')return J({rows});
 if(rows.some(r=>r.errors.length))return E('Hay registros pendientes de revisión. No se importó el lote.',409);
 await ensurePatientSexColumn(db);
 await db.prepare("CREATE TABLE IF NOT EXISTS dv_identity_import (patient_id TEXT PRIMARY KEY, edad_historica TEXT NOT NULL DEFAULT '', nacimiento_estimado TEXT NOT NULL DEFAULT '', imported_at TEXT DEFAULT CURRENT_TIMESTAMP)").run();
 const statements=[];
 for(const r of rows){
 const id=uid();
 statements.push(db.prepare("UPDATE dv2_counter SET value=value+1 WHERE name='patient'"),db.prepare("INSERT INTO dv2_patients(id,folio,nombre,telefono,fecha_ingreso,fecha_nacimiento,tutor_nombre,tutor_parentesco,ciudad,colonia,estado,origen,origen_otro) VALUES(?,(SELECT value FROM dv2_counter WHERE name='patient'),?,?,?,?,?,?,?,?,?,?,?)").bind(id,r.nombre,r.telefono,r.fecha_ingreso,r.fecha_nacimiento||null,r.tutor_nombre,r.tutor_parentesco,r.ciudad,r.colonia,r.estado,r.origen,r.origen_otro),db.prepare("INSERT INTO dv2_audit(id,entity,entity_id,action) VALUES(?,?,?,?)").bind(uid(),'patient',id,'import_identity'),db.prepare('INSERT INTO dv_identity_import(patient_id,edad_historica,nacimiento_estimado) VALUES(?,?,?)').bind(id,r.edad_historica,r.nacimiento_estimado));
 }
 await db.batch(statements);return J({created:rows.length},201);
}
