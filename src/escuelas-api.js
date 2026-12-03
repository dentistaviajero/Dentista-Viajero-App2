// Módulo de campañas escolares. Importar y llamar desde src/index.js DESPUÉS de autenticar la sesión.
const out=(v,status=200)=>new Response(JSON.stringify(v),{status,headers:{'content-type':'application/json; charset=utf-8','cache-control':'no-store'}});
const err=(m,status=400)=>out({error:m},status);
const newid=()=>crypto.randomUUID();
const validId=x=>typeof x==='string'&&/^[a-f0-9-]{36}$/i.test(x);
const clean=(x,max=180)=>typeof x==='string'?x.trim().slice(0,max):'';
const labels={"SRB":"Respiración bucal","CL":"Chuparse el labio","CD":"Chuparse el dedo","CB":"Manchas blancas / caries blanca","BX":"Bruxismo","HMI":"Hipoplasia molar incisiva","MS":"Mesiodens","UN":"Morderse las uñas","AI":"Amelogénesis imperfecta","DI":"Dentinogénesis imperfecta","MT":"Manchas de esmalte asociadas a temperatura","MR":"Miedo durante la revisión","PR":"Pena durante la revisión","Otro":"Otro hallazgo"};
const findings=Object.keys(labels);
const normalize=x=>clean(x).normalize('NFD').replace(/\p{Diacritic}/gu,'').toLowerCase().replace(/\s+/g,' ');
const schoolFields=['municipio','zona','nivel','sostenimiento'];
const basicSchool=d=>['nombre','clave','localidad',...schoolFields].map(k=>clean(d[k]));
const studentColumns='nombre,edad,sexo,caries,hallazgos,otro,fecha_evaluacion,clave_alumno,observaciones,recomendaciones,adaptaciones,caries_resueltas,hallazgos_resueltos,seguimiento,ciclo';
const statuses=['','pendiente','escuela','consultorio_propio','consultorio_externo','no_acepta'];
const dateValid=s=>s===''||(/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s);
function studentValues(d){
 if(!d||!clean(d.nombre)||!integer(d.edad,25)||!integer(d.caries,32)||!['Femenino','Masculino','No especificado'].includes(d.sexo)||!Array.isArray(d.hallazgos)||!d.hallazgos.every(x=>findings.includes(x)))return null;
 const date=typeof d.fecha_evaluacion==='string'?d.fecha_evaluacion.trim():'', resolved=d.caries_resueltas??0, corrected=d.hallazgos_resueltos??[], status=d.seguimiento??'';
 if(!dateValid(date)||!integer(resolved,Number(d.caries))||!Array.isArray(corrected)||!corrected.every(x=>d.hallazgos.includes(x))||!statuses.includes(status))return null;
 return [clean(d.nombre),Number(d.edad),d.sexo,Number(d.caries),JSON.stringify([...new Set(d.hallazgos)]),clean(d.otro,400),date,clean(d.clave_alumno,80),clean(d.observaciones,3000),clean(d.recomendaciones,1000),clean(d.adaptaciones,1000),Number(resolved),JSON.stringify([...new Set(corrected)]),status,clean(d.ciclo,30)];
}
function insertStudent(db,id,group,values){
 return db.prepare('INSERT OR IGNORE INTO dv2_school_students(id,group_id,'+studentColumns+') VALUES('+Array(17).fill('?').join(',')+')').bind(id,group,...values);
}
async function keyId(...parts){
 const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(parts)));
 const hex=Array.from(new Uint8Array(hash).slice(0,16),x=>x.toString(16).padStart(2,'0')).join('');
 return [hex.slice(0,8),hex.slice(8,12),hex.slice(12,16),hex.slice(16,20),hex.slice(20)].join('-');
}
async function importSchool(db,d){
 const source=d?.plantel;
 if(!source||!clean(source.nombre)||!['preview','commit'].includes(d.accion)||!Array.isArray(d.grupos)||!d.grupos.length||d.grupos.length>30)return err('Incluye un plantel y de 1 a 30 grupos.');
 if(!d.grupos.every(g=>g&&clean(g.grado,30)&&Array.isArray(g.alumnos)&&g.alumnos.length))return err('Cada grupo requiere grado y alumnos.');
 const count=d.grupos.reduce((n,g)=>n+g.alumnos.length,0);
 if(count>250)return err('Importa hasta 250 alumnos por archivo. Puedes dividir la carga por grupo.');
 const schools=(await db.prepare('SELECT * FROM dv2_schools').all()).results;
 const matching=schools.filter(s=>source.id?s.id===source.id:clean(source.clave)?normalize(s.clave)===normalize(source.clave):normalize(s.nombre)===normalize(source.nombre)&&(!clean(source.municipio)||normalize(s.municipio)===normalize(source.municipio)));
 if(source.id&&!matching.length)return err('No existe el plantel indicado',404);
 if(matching.length>1)return err('Hay varios planteles con ese nombre. Selecciona el plantel existente en la vista previa.',409);
 const saved=matching[0];
 if(saved?.archivado)return err('Este plantel está archivado. Restáuralo antes de importar.',409);
 const schoolId=saved?.id||await keyId('plantel',normalize(source.clave)||normalize(source.nombre),normalize(source.clave)?'':normalize(source.municipio));
 const groups=saved?(await db.prepare('SELECT * FROM dv2_school_groups WHERE school_id=?').bind(schoolId).all()).results:[];
 const students=saved?(await db.prepare('SELECT s.* FROM dv2_school_students s JOIN dv2_school_groups g ON g.id=s.group_id WHERE g.school_id=?').bind(schoolId).all()).results:[];
 const rows=[],pending=[],indexes=new Map(),seen=new Set();
 const identity=(group,date,key,name,cycle='')=>JSON.stringify([group,date||cycle,key?'clave':'nombre',normalize(key||name)]);
 for(const student of students){
  indexes.set(identity(student.group_id,student.fecha_evaluacion,student.clave_alumno,student.nombre,student.ciclo),true);
 }
 for(const g of d.grupos){
  const grade=clean(g.grado,30), group=clean(g.grupo,30);
  const matches=groups.filter(x=>normalize(x.grado)===normalize(grade)&&normalize(x.grupo)===normalize(group));
  if(matches.length>1||matches[0]?.archivado)return err('El grupo '+grade+' '+group+' está archivado o es ambiguo.',409);
  const old=matches[0],gid=old?.id||await keyId('grupo',schoolId,normalize(grade),normalize(group));
  for(const a of g.alumnos){
   const row={grado:grade,grupo:group,nombre:clean(a?.nombre),estado:'Listo'};
   rows.push(row);
   const student={...a,sexo:a?.sexo||'No especificado',hallazgos:a?.hallazgos??[],fecha_evaluacion:a?.fecha_evaluacion??g.fecha_evaluacion??'',ciclo:a?.ciclo??g.ciclo??''};
   const values=studentValues(student);
   if(!values){row.estado='Revisar edad, caries, fecha o hallazgos';continue}
   const key=identity(gid,values[6],values[7],values[0],values[14]);
   if(indexes.has(key)||seen.has(key)){row.estado='Posible duplicado';continue}
   seen.add(key);
   const sid=await keyId('alumno',key);
   pending.push({gid,old,grade,group,maestro:clean(g.maestro),sid,values});
  }
 }
 const result={plantel:saved?.nombre||clean(source.nombre),rows,listos:pending.length,nuevo:!saved};
 if(d.accion==='preview'||!pending.length)return out(result);
 const statements=[];
 if(!saved)statements.push(db.prepare('INSERT OR IGNORE INTO dv2_schools(id,nombre,clave,localidad,municipio,zona,nivel,sostenimiento) VALUES(?,?,?,?,?,?,?,?)').bind(schoolId,...basicSchool(source)));
 const createdGroups=new Set();
 for(const x of pending)if(!x.old&&!createdGroups.has(x.gid)){
  createdGroups.add(x.gid);
  statements.push(db.prepare('INSERT OR IGNORE INTO dv2_school_groups(id,school_id,grado,grupo,maestro) VALUES(?,?,?,?,?)').bind(x.gid,schoolId,x.grade,x.group,x.maestro));
 }
 const before=statements.length;
 statements.push(...pending.map(x=>insertStudent(db,x.sid,x.gid,x.values)));
 const savedRows=await db.batch(statements);
 return out({...result,school_id:schoolId,guardados:savedRows.slice(before).reduce((n,r)=>n+(r.meta?.changes||0),0)});
}
const integer=(x,max)=>x!==null&&x!==''&&typeof x!=='boolean'&&Number.isInteger(Number(x))&&Number(x)>=0&&Number(x)<=max;
async function body(req){try{return await req.json()}catch{return null}}
export async function escuelasAPI(req,env){
 const db=env.DB,u=new URL(req.url),p=u.pathname,m=req.method;
 if(!p.startsWith('/api/escuelas/'))return null;
 const route=p.slice('/api/escuelas/'.length).split('/').filter(Boolean);
 const [kind,id,sub]=route;
 if(kind==='importar'&&m==='POST'){
  const raw=await req.text();if(new TextEncoder().encode(raw).length>185000)return err('Divide el archivo en tandas más pequeñas.',413);
  let data;try{data=JSON.parse(raw)}catch{return err('El archivo debe ser JSON válido.')}
  return importSchool(db,data);
 }
 if(kind==='estadisticas'&&m==='GET'){
  const rows=(await db.prepare(`SELECT s.id AS school_id,s.nombre AS plantel,s.municipio,s.zona,s.nivel,s.sostenimiento,g.grado,g.grupo,a.ciclo,a.fecha_evaluacion,
    a.caries,a.caries_resueltas,a.hallazgos,a.hallazgos_resueltos,a.seguimiento
    FROM dv2_school_students a JOIN dv2_school_groups g ON g.id=a.group_id JOIN dv2_schools s ON s.id=g.school_id
    WHERE s.archivado=0 AND g.archivado=0 AND a.archivado=0`).all()).results;
  return out(rows);
 }
 if(kind==='plantel'&&!id&&m==='POST'){
  const d=await body(req);if(!d||!clean(d.nombre))return err('Nombre obligatorio');
  const sid=newid();
  await db.prepare('INSERT INTO dv2_schools(id,nombre,clave,localidad,municipio,zona,nivel,sostenimiento) VALUES(?,?,?,?,?,?,?,?)').bind(sid,...basicSchool(d)).run();
  return out({id:sid},201);
 }
 if(validId(id)&&sub==='archivo'&&m==='PATCH'){
  const tables={plantel:'dv2_schools',grupos:'dv2_school_groups',alumnos:'dv2_school_students'};
  const d=await body(req);
  if(!Object.hasOwn(tables,kind)||typeof d?.archivado!=='boolean')return err('Estado de archivo inválido');
  await db.prepare('UPDATE '+tables[kind]+' SET archivado=? WHERE id=?').bind(d.archivado?1:0,id).run();
  return out({ok:true});
 }
 if(kind==='plantel'&&validId(id)&&m==='PATCH'){
 const d=await body(req);if(!d||!clean(d.nombre))return err('Nombre obligatorio');
 const old=await db.prepare('SELECT * FROM dv2_schools WHERE id=?').bind(id).first();if(!old)return err('Plantel no encontrado',404);
 await db.prepare('UPDATE dv2_schools SET nombre=?,clave=?,localidad=?,municipio=?,zona=?,nivel=?,sostenimiento=? WHERE id=?').bind(...basicSchool({...old,...d}),id).run();return out({ok:true});
 }
 if(kind==='plantel'&&validId(id)&&m==='DELETE'){
 const count=await db.prepare('SELECT COUNT(*) n FROM dv2_school_students a JOIN dv2_school_groups g ON g.id=a.group_id WHERE g.school_id=?').bind(id).first();
 if(count?.n)return err('La escuela contiene alumnos; no se puede eliminar sin preservar sus evaluaciones.',409);
 await db.batch([db.prepare('DELETE FROM dv2_school_groups WHERE school_id=? AND NOT EXISTS (SELECT 1 FROM dv2_school_students a JOIN dv2_school_groups g ON g.id=a.group_id WHERE g.school_id=?)').bind(id,id),db.prepare('DELETE FROM dv2_schools WHERE id=? AND NOT EXISTS (SELECT 1 FROM dv2_school_groups WHERE school_id=?)').bind(id,id)]);return out({ok:true});
 }
 if(kind==='grupos'&&m==='GET'){
  if(!validId(u.searchParams.get('escuela')))return err('Escuela inválida');
  return out((await db.prepare('SELECT * FROM dv2_school_groups WHERE school_id=? AND archivado=? ORDER BY grado,grupo').bind(u.searchParams.get('escuela'),u.searchParams.get('archivados')==='1'?1:0).all()).results);
 }
 if(kind==='grupos'&&m==='POST'){
  const d=await body(req);if(!d||!validId(d.school_id)||!clean(d.grado,30))return err('Faltan escuela o grado');
  const school=await db.prepare('SELECT id FROM dv2_schools WHERE id=?').bind(d.school_id).first();if(!school)return err('Escuela no encontrada',404);
  const gid=newid();await db.prepare('INSERT INTO dv2_school_groups(id,school_id,grado,grupo,maestro) VALUES(?,?,?,?,?)').bind(gid,d.school_id,clean(d.grado,30),clean(d.grupo,30),clean(d.maestro)).run();return out({id:gid},201);
 }
 if(kind==='grupos'&&validId(id)&&m==='PATCH'){
  const d=await body(req);if(!d||!clean(d.grado,30))return err('Grado obligatorio');
  await db.prepare('UPDATE dv2_school_groups SET grado=?,grupo=?,maestro=? WHERE id=?').bind(clean(d.grado,30),clean(d.grupo,30),clean(d.maestro),id).run();return out({ok:true});
 }
 if(kind==='grupos'&&validId(id)&&m==='DELETE'){
  const count=await db.prepare('SELECT COUNT(*) n FROM dv2_school_students WHERE group_id=?').bind(id).first();if(count?.n)return err('El grupo contiene alumnos. Muévelos o elimínalos antes.',409);
  await db.prepare('DELETE FROM dv2_school_groups WHERE id=?').bind(id).run();return out({ok:true});
 }
 if(kind==='alumnos'&&m==='GET'){
  if(!validId(u.searchParams.get('grupo')))return err('Grupo inválido');
  return out((await db.prepare('SELECT * FROM dv2_school_students WHERE group_id=? AND archivado=? ORDER BY nombre COLLATE NOCASE').bind(u.searchParams.get('grupo'),u.searchParams.get('archivados')==='1'?1:0).all()).results);
 }
 if(kind==='alumnos'&&!sub&&(m==='POST'||(m==='PATCH'&&validId(id)))){
  const d=await body(req);if(!d)return err('Datos del alumno inválidos');
  if(m==='PATCH'){
   const previous=await db.prepare('SELECT * FROM dv2_school_students WHERE id=?').bind(id).first();
   if(!previous)return err('Alumno no encontrado',404);
   for(const k of ['fecha_evaluacion','clave_alumno','observaciones','recomendaciones','adaptaciones','caries_resueltas','seguimiento','ciclo'])if(!Object.hasOwn(d,k))d[k]=previous[k];
   if(!Object.hasOwn(d,'hallazgos_resueltos'))d.hallazgos_resueltos=JSON.parse(previous.hallazgos_resueltos||'[]').filter(x=>d.hallazgos?.includes?.(x));
  }
  const values=studentValues(d);if(!values)return err('Datos del alumno inválidos');
  if(m==='POST'){
   if(!validId(d.group_id))return err('Grupo inválido');const group=await db.prepare('SELECT id FROM dv2_school_groups WHERE id=?').bind(d.group_id).first();if(!group)return err('Grupo no encontrado',404);
   const sid=newid();await insertStudent(db,sid,d.group_id,values).run();return out({id:sid},201);
  }
  await db.prepare('UPDATE dv2_school_students SET '+studentColumns.split(',').map(k=>k+'=?').join(',')+',updated_at=CURRENT_TIMESTAMP WHERE id=?').bind(...values,id).run();return out({ok:true});
 }
 if(kind==='alumnos'&&validId(id)&&m==='DELETE'){
  await db.prepare('DELETE FROM dv2_school_students WHERE id=?').bind(id).run();return out({ok:true});
 }
 if(kind==='alumnos'&&validId(id)&&sub==='vincular'&&m==='POST'){
  const d=await body(req);if(!d||!validId(d.patient_id))return err('Expediente inválido');
  const patient=await db.prepare('SELECT id FROM dv2_patients WHERE id=?').bind(d.patient_id).first();if(!patient)return err('Expediente no encontrado',404);
  await db.prepare('UPDATE dv2_school_students SET patient_id=?,updated_at=CURRENT_TIMESTAMP WHERE id=?').bind(d.patient_id,id).run();return out({ok:true});
 }
 if(kind==='resumen'&&m==='GET'){
  if(!validId(u.searchParams.get('escuela')))return err('Escuela inválida');
  const rows=(await db.prepare(`SELECT a.*,g.grado,g.grupo,g.maestro FROM dv2_school_students a JOIN dv2_school_groups g ON g.id=a.group_id WHERE g.school_id=? AND g.archivado=0 AND a.archivado=0 ORDER BY g.grado,g.grupo,a.nombre COLLATE NOCASE`).bind(u.searchParams.get('escuela')).all()).results;
  const total=rows.length,conCaries=rows.filter(x=>x.caries>0).length,dientes=rows.reduce((n,x)=>n+Number(x.caries||0),0);
  const hallazgos=Object.fromEntries(findings.map(f=>[f,rows.filter(x=>{try{return JSON.parse(x.hallazgos||'[]').includes(f)}catch{return false}}).length]));
  const pendientes=rows.reduce((n,x)=>n+Math.max(0,x.caries-x.caries_resueltas),0);
  return out({pendientes,total,conCaries,sinCaries:total-conCaries,dientes,hallazgos,porcentajeCaries:total?Math.round(conCaries*10000/total)/100:0,filas:rows});
 }
 return err('Ruta escolar desconocida',404);
}
