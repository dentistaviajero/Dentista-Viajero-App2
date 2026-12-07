/* Dentista Viajero: permisos independientes y revisión manual de mensajes. */
(()=>{'use strict';
const $=s=>document.querySelector(s),esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const clinicZone='America/Mexico_City';
const day=value=>new Intl.DateTimeFormat('en-CA',{timeZone:clinicZone,year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(value));
const valid=s=>{if(!/^\d{4}-\d{2}-\d{2}$/.test(s||''))return false;const d=new Date(s+'T12:00:00Z');return Number.isFinite(+d)&&d.toISOString().slice(0,10)===s};
const months=(s,n)=>{if(!valid(s))return '';const d=new Date(s+'T12:00:00'),day=d.getDate();d.setDate(1);d.setMonth(d.getMonth()+n);d.setDate(Math.min(day,new Date(d.getFullYear(),d.getMonth()+1,0).getDate()));return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')};
const age=(b,s)=>{if(!valid(b))return null;let y=+s.slice(0,4)- +b.slice(0,4);if(s.slice(5)<b.slice(5))y--;return y};
const phone=s=>{let v=String(s||'').replace(/\D/g,'');if(v.length===10)v='52'+v;return /^52\d{10}$/.test(v)?v:''};
const blank=()=>({clinical_permission:'pending',billing_permission:'pending',promo_permission:'pending',permission_method:'',permission_evidence:'',first_contact_enabled:0,first_contact_done:0,preventive_date:'',next_date:'',treatment_review_date:'',appointment_date:'',appointment_time:'',birthday_coupon:''});
const api2=async(path,method='GET',body)=>{const r=await fetch('/api/seguimiento'+path,{method,credentials:'same-origin',headers:{'content-type':'application/json'},body:body?JSON.stringify(body):undefined});const j=await r.json();if(!r.ok)throw Error(j.error||'Error');return j};
let active=false;
function addButton(){if(active)return;const menu=$('.dv-home .dv-menu');if(!menu||$('#dv-reminders-open'))return;const b=document.createElement('button');b.id='dv-reminders-open';b.type='button';b.textContent='✉ WhatsApp · Recordatorios';b.style.cssText='grid-column:1/-1;width:100%;min-height:66px;border:0;border-radius:20px;background:linear-gradient(110deg,#09aa60,#067b43);color:white;font-weight:800;font-size:clamp(16px,4vw,23px)';b.onclick=open;menu.append(b)}
new MutationObserver(addButton).observe($('#app')||document.body,{subtree:true,childList:true});addButton();
const reminderImages={
 actualizacion:'/campanas/actualizacion-expediente.png',
 annie_mama:'/campanas/cupon-annie.jpg'
};
const normalize=value=>String(value||'').normalize('NFD').replace(/\p{Diacritic}/gu,'').trim().toLowerCase().replace(/\s+/g,' ');
const excluded=p=>p.archivado||p.perfil_prueba==='yes';
const hasParent=p=>Boolean(p.tutor_nombre?.trim())&&/^(madre|mama|padre|papa)$/.test(normalize(p.tutor_parentesco));
const opinion='Nos encantaría conocer tu experiencia con la Odontología Divertida. Puedes responder a este mensaje. Tu opinión nos ayuda a crecer y a que más niñas y niños se sientan tranquilos al ir al dentista. 💙';
const benefits='Si recomiendas a una niña o un niño que no sea de tu familia, recibirá una promoción especial. Si viene tu hija, tu hijo u otro familiar de sangre, tendrá un descuento permanente en nuestro consultorio.';
function recoveryText(first,greeting,includeGenerations){
 const start=greeting+' Te saluda Dentista Viajero Odontopediatra. Hace tiempo, '+first+' vino a consulta con nosotros. Estamos modernizando nuestro sistema y actualizando los expedientes de nuestros pacientes.';
 const discount=' Nos encantaría volver a ver a '+first+'. Le ofrecemos un 40 % de descuento en su paquete preventivo, aplicable en la próxima visita.';
 const joining=' '+first+' todavía puede atenderse con nosotros y ya puede participar en Generaciones. El programa ofrece promociones para niñas y niños que recomiende y descuentos para su familia. Si '+first+' quiere contarnos cómo vivió la Odontología Divertida, nos encantará leer su opinión.';
 return start+discount+(includeGenerations?joining:'')+' ¡Nos dará mucho gusto saludarlos! ¿Les ayudamos a agendar su cita? 🦷';
}
const latest=(...dates)=>dates.filter(valid).sort().at(-1);
const eventDay=e=>{
 const value=String(e.updated_at||e.created_at).replace(' ','T');
 const date=new Date(/(?:Z|[+-]\d{2}:\d{2})$/.test(value)?value:value+'Z');
 return Number.isFinite(+date)?day(date):'';
};

function buildQueues(people,rows,events,annie,updates,appointments,clock,attendance=[]){
 const now=day(clock), state=new Map(rows.map(r=>[r.patient_id,r]));
 const log=new Map(events.map(e=>[e.patient_id+'|'+e.event_key,e]));
 const updatesByPatient=Map.groupBy(updates,e=>e.patient_id);
 const clinic=[], prevention=[], update=[], review=[], mothers=[], generations=[], other=[];
 const sent=new Set(annie.map(e=>e.phone));
 const byId=new Map(people.map(p=>[p.id,p]));
 const matchKey=(name,tel)=>normalize(name)+'|'+phone(tel);
 const possible=new Map();
 for(const p of people){
  if(!phone(p.telefono)||!normalize(p.nombre))continue;
  const key=matchKey(p.nombre,p.telefono);
  possible.set(key,possible.has(key)?null:p);
 }
 const scheduled=new Set();
 const attended=new Map(attendance.map(a=>[a.patient_id,a.inicio]));
 const canMessage=(p,c)=>phone(p.telefono)&&c.clinical_permission==='yes';
 const add=(queue,p,kind,label,key,message,date='',send=true,reason='')=>{
  if(['enviado','omitido'].includes(log.get(p.id+'|'+key)?.status))return;
  queue.push({p,kind,label,key,message,date,send,reason});
 };
 const clinicalBlock=(p,c)=>{
  if(!phone(p.telefono))return 'Registra un teléfono válido en Identificación.';
  if(c.clinical_permission!=='yes')return 'Registra la autorización clínica para WhatsApp en Identificación.';
  return '';
 };
 const localDateTime=at=>new Intl.DateTimeFormat('es-MX',{timeZone:clinicZone,dateStyle:'medium',timeStyle:'short'}).format(new Date(at));
 for(const a of appointments){
  if(normalize(a.nombre)==='foro nomada')continue;
  const patient=a.patient_id?byId.get(a.patient_id):
    a.source==='app'&&phone(a.telefono)?possible.get(matchKey(a.nombre,a.telefono)):null;
  if(!patient||excluded(patient))continue;
  scheduled.add(patient.id);
  const reason=clinicalBlock(patient,state.get(patient.id)||blank())||(!a.permiso?'Confirma el permiso de recordatorio en Agenda.':'');
  const greeting=patient.tutor_nombre?.trim()?'¡Hola, '+patient.tutor_nombre.trim()+'!':'¡Hola!';
  add(clinic,patient,'cita','Cita programada','agenda:'+a.id+':'+a.inicio,
    greeting+' Te recordamos que '+patient.nombre+' tiene cita con Dentista Viajero el '+localDateTime(a.inicio)+'. ¿Nos confirmas su asistencia?',a.inicio,!reason,reason);
 }
 for(const p of people){
  if(excluded(p))continue;
  const c=state.get(p.id)||blank(), first=(p.nombre||'').trim().split(/\s+/)[0]||'paciente';
  const tutor=p.tutor_nombre?.trim()||'familia', years=age(p.fecha_nacimiento,now);
  const greeting=p.tutor_nombre?.trim()?'¡Hola, '+p.tutor_nombre.trim()+'!':'¡Hola!';
  const clinical=canMessage(p,c), promotional=phone(p.telefono)&&c.promo_permission==='yes';
  const manualAt=valid(c.appointment_date)&&c.appointment_time?c.appointment_date+'T'+c.appointment_time+':00-06:00':'';
  const manualUpcoming=Boolean(manualAt&&Date.parse(manualAt)>=+clock);
  if(manualUpcoming&&!scheduled.has(p.id)){
   add(clinic,p,'cita','Cita programada','cita:'+c.appointment_date+'T'+c.appointment_time,
    greeting+' Te recordamos que '+first+' tiene cita con Dentista Viajero el '+localDateTime(manualAt)+'. ¿Nos confirmas su asistencia?',new Date(manualAt).toISOString(),Boolean(clinical),clinicalBlock(p,c));
  }
  const hasAppointment=scheduled.has(p.id)||manualUpcoming;
  const patientState=normalize(p.estado).replace(/\s+/g,'_');
  const absent=['ausente','pendiente_regresar','pendiente_de_regresar'].includes(patientState);
  const active=p.tratamiento_activo||['activo','en_tratamiento','operatoria','ortopedia'].includes(patientState);
  const treatmentDue=valid(c.treatment_review_date)&&c.treatment_review_date<=now;
  if(!hasAppointment&&!absent&&(active||treatmentDue)){
   add(clinic,p,'tratamiento',active?'Paciente activo · seguimiento':'Revisión de tratamiento',
    'trat:'+(treatmentDue?c.treatment_review_date:'activo:'+(latest(p.ultima_atencion_real,p.fecha_ingreso,p.created_at?.slice(0,10))||'sin-fecha')),
    'Hola, '+tutor+'. Te saludamos de Dentista Viajero. ¿Desean agendar una revisión de seguimiento para '+first+'?', '',
    Boolean(clinical),clinicalBlock(p,c));
  }
  const preventive=latest(c.preventive_date,p.ultima_prevencion_real);
  const due=preventive&&valid(c.next_date)&&c.next_date>preventive?c.next_date:
    preventive&&years!==null&&years>=0?months(preventive,years<6?3:6):'';
  if(!hasAppointment&&clinical&&due&&due<=now){
   add(prevention,p,'preventivo','Control preventivo','prev:'+due,
    greeting+' A '+first+' ya le toca su limpieza preventiva con Dentista Viajero. ¿Agendamos su cita?',due);
  }
  const attendedAt=attended.get(p.id);
  const absence=latest(attendedAt?day(attendedAt):'',p.ultima_atencion_real,p.fecha_ingreso,p.created_at?.slice(0,10),preventive);
  const minor=years!==null&&years>=0&&years<18;
  const teen=minor&&years>=16;
  const recovering=minor&&years!==15&&!hasAppointment&&absent&&(!p.tiene_odontograma||p.historia_revisada!=='yes')&&Boolean(absence);
  if(recovering){
   const prefix='actualizacion:'+absence+':';
   const prior=(updatesByPatient.get(p.id)||[]).filter(e=>
    e.event_key.startsWith(prefix)||(/^actualizacion:\d+$/.test(e.event_key)&&eventDay(e)>absence));
   if(!prior.some(e=>e.status==='omitido')){
    const sentDays=[...new Set(prior.filter(e=>e.status==='enviado').map(eventDay).filter(valid))].sort();
    const cycles=[];
    for(const date of sentDays)if(!cycles.length||date>=months(cycles.at(-1),1))cycles.push(date);
    const next=cycles.length?months(cycles.at(-1),1):now;
    const responseKey=prefix+'respuesta';
    if(cycles.length>=6&&next<=now)review.push({p,key:responseKey,date:next});
    if(cycles.length<6&&next<=now){
     const key=prefix+cycles.length;
     const reason=clinicalBlock(p,c)||(teen&&!hasParent(p)?'Confirma en Identificación el nombre y el teléfono de mamá o papá.':'');
     add(update,p,'actualizacion','Actualizar expediente · '+(cycles.length+1)+' de 6',key,
      recoveryText(first,greeting,teen&&promotional),next,!reason,reason);
     if(update.at(-1)?.key===key&&update.at(-1)?.p.id===p.id)update.at(-1).responseKey=responseKey;
    }
   }
  }
  if(promotional){
   const tel=phone(p.telefono);
   if(/^(madre|mam[aá])$/i.test(String(p.tutor_parentesco||'').trim())&&!sent.has(tel)){
    sent.add(tel);
    mothers.push({p,message:'¡Hola, '+(p.tutor_nombre?.trim()||'mamá')+'! Por ser mamá de uno de nuestros pacientes, tienes $200 de descuento en tu consulta de partería o masaje con Annie Arenas. Agenda en https://wa.me/522292111554.'});
   }
   if(years!==null&&years>=18){
    const eligible=months(p.fecha_nacimiento,18*12);
    add(generations,p,'generaciones','Generaciones · Adultos','generaciones:adultos:v1',
     '¡Hola, '+first+'! Te saluda el equipo de Dentista Viajero. Nos da gusto que hayas crecido con nosotros. Ahora que concluiste tu etapa de atención odontopediátrica, te damos la bienvenida a Generaciones, el programa para quienes vivieron la Odontología Divertida y quieren seguir siendo parte del consultorio. '+benefits+' También puedes consultar los beneficios de partería con Annie Arenas, para ti o tu pareja, según corresponda. '+opinion,eligible);
   }else if(teen&&!recovering&&hasParent(p)){
    const eligible=months(p.fecha_nacimiento,16*12);
    const reason=clinicalBlock(p,c);
    add(generations,p,'generaciones','Generaciones · Para mamá o papá','generaciones:adolescente:v1',
     recoveryText(first,greeting,true),eligible,!reason,reason);
   }
   if(years!==null&&years>=1&&p.fecha_nacimiento.slice(5)===now.slice(5))add(other,p,'cumple','Cumpleaños','cumple:'+now.slice(0,4),
     '¡Feliz cumpleaños, '+first+'! 🎉 Hoy celebramos contigo tus '+years+(years===1?' añito':' años')+'. De parte de todo el equipo de Dentista Viajero, ¡te mandamos un abrazo enorme y te deseamos un día lleno de sonrisas! '+(c.birthday_coupon||'Cuando quieras, pasa al consultorio por una sorpresa de nuestro baúl de premios. 🎁'));
  }
  if(phone(p.telefono)&&c.first_contact_enabled&&!c.first_contact_done&&['clinical_permission','billing_permission','promo_permission'].every(k=>c[k]==='pending')){
   add(other,p,'primer_contacto','Solicitar autorización','contacto:inicial',
    'Buen día. Le saludamos de Dentista Viajero Odontopediatra. ¿Desea recibir por WhatsApp avisos de próximas revisiones dentales? Si está de acuerdo, responda SÍ; si no desea recibirlos, responda NO. Gracias.');
  }
 }
 clinic.sort((a,b)=>Number(b.kind==='cita')-Number(a.kind==='cita')||a.date.localeCompare(b.date)||a.p.nombre.localeCompare(b.p.nombre,'es'));
 for(const queue of [prevention,update,review,generations])queue.sort((a,b)=>a.date.localeCompare(b.date));
 return {clinic,prevention,update,review,mothers,generations,other,log};
}

async function open(){
 window.dvNav?.enter('reminders',open);
 active=true;
 const app=$('#app');
 app.innerHTML='<main class="dv-followup"><h2>Cargando…</h2></main>';
 let queues,daily;
 try{
  const [people,{rows,events,annie=[],updates=[],appointments=[],attendance=[],daily:usage}]=await Promise.all([api('patients'),api2('')]);
  daily=usage||{sent:0,limit:30};
  queues=buildQueues(people,rows,events,annie,updates,appointments,new Date(),attendance);
 }catch(e){
  app.innerHTML='<main class="dv-followup"><h2>Error de seguimiento</h2><p>'+esc(e.message)+'</p><button id="dv-back">Volver</button></main>';
  $('#dv-back').onclick=back;
  return;
 }
 const actions=[], responseActions=[];
 const {clinic,prevention,update,review,mothers,generations,other,log}=queues;
 const eligible=[...[...clinic,...prevention,...update,...other].filter(x=>x.send),...mothers,...generations.filter(x=>x.send)];
 const remaining=Math.max(0,daily.limit-daily.sent);
 const slots=new Map(eligible.slice(0,remaining).map((x,i)=>[x,daily.sent+i+1]));
 const inBatch=x=>!x.send||slots.has(x);
 const numberBadge=x=>slots.has(x)?'<span class="badge">N.º '+slots.get(x)+' de '+daily.limit+'</span> ':'';
 const responseButton=(p,key)=>{
  const i=responseActions.push({p,key})-1;
  return '<button class="secondary" data-response="'+i+'">Registrar respuesta</button>';
 };
 const imageButton=kind=>reminderImages[kind]?
  '<button type="button" class="secondary" data-image="'+kind+'">Compartir imagen</button>':'';
 const render=(x)=>{
  const title=numberBadge(x)+'<span class="badge">'+esc(x.label)+'</span><h3>'+esc(x.p.nombre)+'</h3>';
  if(!x.send&&x.reason)return '<article class="msg">'+title+
    '<textarea readonly aria-label="Mensaje preparado">'+esc(x.message)+'</textarea><p class="muted">'+esc(x.reason)+'</p>'+
    '<div class="actions">'+(x.responseKey?responseButton(x.p,x.responseKey):'')+'</div></article>';
  if(!x.send)return '<article class="msg">'+title+(x.responseKey?responseButton(x.p,x.responseKey):'')+(x.date?'<p>'+esc(new Intl.DateTimeFormat('es-MX',{timeZone:clinicZone,dateStyle:'medium',timeStyle:'short'}).format(new Date(x.date)))+'</p>':'')+'</article>';
  const i=actions.push(x)-1;
  return '<article class="msg" data-msg="'+i+'">'+title+'<textarea aria-label="Mensaje">'+esc(x.kind==='actualizacion'?x.message:(log.get(x.p.id+'|'+x.key)?.message||x.message))+
    '</textarea><div class="actions">'+imageButton(x.kind)+'<button class="primary" data-act="abrir">Abrir WhatsApp</button><button class="secondary" data-act="enviado">Marcar enviado</button>'+
    '<button class="warn" data-act="omitido">Omitir</button>'+(x.responseKey?responseButton(x.p,x.responseKey):'')+'</div></article>';
 };
 const panel=(title,cards)=>'<section class="panel"><h2>'+title+'</h2>'+(cards.join('')||'<p class="empty">Sin recordatorios pendientes.</p>')+'</section>';
 app.innerHTML='<main class="dv-followup"><div class="top"><button class="back" id="dv-back">← Inicio</button><h1>Recordatorios</h1><div>'+day(new Date())+'</div></div>'+
   '<section class="panel" aria-live="polite"><h2>Tanda diaria</h2><p><b>'+daily.sent+' de '+daily.limit+'</b> envíos confirmados · '+slots.size+' disponibles ahora</p>'+
   (eligible.length>slots.size?'<p>'+ (eligible.length-slots.size)+' pendientes fuera de la tanda de hoy.</p>':'')+'</section>'+
   panel('Dentista Viajero · Citas y pacientes activos',clinic.filter(inBatch).map(render))+
   panel('Control preventivo',prevention.filter(inBatch).map(render))+
   panel('Actualización de expedientes',update.filter(inBatch).map(render))+
   panel('Revisión interna · Séptimo mes',review.map(({p,key})=>'<article class="msg"><h3>'+esc(p.nombre)+'</h3><p>Folio '+esc(p.folio)+
    ' · Seis avisos confirmados. Sin respuesta registrada. Revisa si corresponde dar de baja el expediente digital y conservar el físico.</p>'+responseButton(p,key)+'</article>'))+
   (other.length?panel('Otros recordatorios',other.filter(inBatch).map(render)):'')+
   panel('Annie · Cupón para mamás',mothers.map((x,i)=>slots.has(x)?'<article class="msg">'+numberBadge(x)+'<h3>'+esc(x.p.tutor_nombre||x.p.nombre)+'</h3><textarea aria-label="Invitación">'+esc(x.message)+
    '</textarea><div class="actions">'+imageButton('annie_mama')+'<button data-annie-open="'+i+'">Abrir WhatsApp</button><button data-annie-sent="'+i+'">Confirmar envío</button></div></article>':'').filter(Boolean))+
   panel('Generaciones · Desde los 16 años',generations.filter(inBatch).map(render))+'</main>';
 $('#dv-back').onclick=back;
 const whatsapp=(p,message)=>{window.location.href='https://wa.me/'+phone(p.telefono)+'?text='+encodeURIComponent(message)};
 const availableImages=new Map();
 for(const b of document.querySelectorAll('[data-image]')){
  const kind=b.dataset.image;
  const path=reminderImages[kind];
  if(!availableImages.has(kind))availableImages.set(kind,fetch(path).then(async r=>{
   if(!r.ok)throw Error('Imagen no disponible');
   const blob=await r.blob();
   if(!blob.type.startsWith('image/'))throw Error('Imagen no disponible');
   return new File([blob],path.split('/').pop(),{type:blob.type});
  }).catch(()=>null));
  b.disabled=true;
  availableImages.get(kind).then(file=>{
   b.disabled=false;
   const canShare=Boolean(file&&navigator.canShare?.({files:[file]}));
   if(!canShare)b.textContent='Descargar imagen';
   b.onclick=async()=>{
    if(canShare){
     try{await navigator.share({files:[file]});return}
     catch(e){if(e.name==='AbortError')return}
    }
    const a=document.createElement('a');
    a.href=path;
    a.download=path.split('/').pop();
    a.click();
   };
  });
 }
 document.querySelectorAll('[data-annie-open]').forEach(b=>b.onclick=()=>{
  const {p}=mothers[Number(b.dataset.annieOpen)];
  const message=b.closest('article').querySelector('textarea').value.trim();
  if(message)whatsapp(p,message);
 });
 document.querySelectorAll('[data-annie-sent]').forEach(b=>b.onclick=async()=>{
  b.disabled=true;
  try{await api2('/annie','POST',{patient_id:mothers[Number(b.dataset.annieSent)].p.id});await open()}
  catch(e){alert(e.message);b.disabled=false}
 });
 document.querySelectorAll('[data-response]').forEach(b=>b.onclick=async()=>{
  if(!confirm('¿Confirmas que la familia respondió? Se detendrán los avisos de este periodo de ausencia.'))return;
  const {p,key}=responseActions[Number(b.dataset.response)];
  b.disabled=true;
  try{await api2('/evento','POST',{patient_id:p.id,event_key:key,kind:'actualizacion',status:'omitido',message:'Respuesta registrada'});await open()}
  catch(e){alert(e.message);b.disabled=false}
 });
 document.querySelectorAll('[data-msg]').forEach(el=>el.querySelectorAll('[data-act]').forEach(b=>b.onclick=async()=>{
  const x=actions[Number(el.dataset.msg)],act=b.dataset.act,txt=el.querySelector('textarea').value.trim();
  if(!txt)return alert('Escribe un mensaje');
  if(act==='omitido'&&!confirm('¿Omitir este mensaje?'))return;
  b.disabled=true;
  try{
   await api2('/evento','POST',{patient_id:x.p.id,event_key:x.key,kind:x.kind,status:act==='abrir'?'abierto':act,message:txt});
   if(act==='abrir'){whatsapp(x.p,txt);b.disabled=false;return}
   await open();
  }catch(e){alert(e.message);b.disabled=false}
 }));
}
function back(){active=false;home()}
})();
