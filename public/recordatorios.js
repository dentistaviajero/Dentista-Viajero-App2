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
const promotion={annie_joven:'Annie · Invitación de partería',generaciones:'Generaciones · Tu opinión'};
const isFemale=p=>/^(f|femenino|femenina|mujer)$/i.test(String(p.sexo||'').trim());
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
 const clinic=[], prevention=[], update=[], review=[], mothers=[], young=[], generations=[], other=[];
 const sent=new Set(annie.map(e=>e.phone));
 const byId=new Map(people.map(p=>[p.id,p]));
 const scheduled=new Set();
 const attended=new Map(attendance.map(a=>[a.patient_id,a.inicio]));
 const canMessage=(p,c)=>phone(p.telefono)&&c.clinical_permission==='yes';
 const add=(queue,p,kind,label,key,message,date='',send=true,reason='')=>{
  if(send&&['enviado','omitido'].includes(log.get(p.id+'|'+key)?.status))return;
  queue.push({p,kind,label,key,message,date,send,reason});
 };
 const clinicalBlock=(p,c)=>{
  if(!phone(p.telefono))return 'Registra un teléfono válido en Identificación.';
  if(c.clinical_permission!=='yes')return 'Registra la autorización clínica para WhatsApp en Identificación.';
  return '';
 };
 const localDateTime=at=>new Intl.DateTimeFormat('es-MX',{timeZone:clinicZone,dateStyle:'medium',timeStyle:'short'}).format(new Date(at));
 for(const a of appointments){
  const p=byId.get(a.patient_id);
  if(p?.archivado)continue;
  if(p)scheduled.add(p.id);
  const reason=!p?'Vincula esta cita a un expediente desde Agenda.':clinicalBlock(p,state.get(p.id)||blank())||(!a.permiso?'Confirma el permiso de recordatorio en Agenda.':'');
  const patient=p||{id:'',nombre:a.nombre};
  add(clinic,patient,'cita','Cita programada','agenda:'+a.id+':'+a.inicio,
    '¡Hola! Te recordamos que '+patient.nombre+' tiene cita con Dentista Viajero el '+localDateTime(a.inicio)+'. ¿Nos confirmas su asistencia?',a.inicio,!reason,reason);
 }
 for(const p of people){
  if(p.archivado)continue;
  const c=state.get(p.id)||blank(), first=(p.nombre||'').trim().split(/\s+/)[0]||'paciente';
  const tutor=p.tutor_nombre?.trim()||'familia', years=age(p.fecha_nacimiento,now);
  const clinical=canMessage(p,c), promotional=phone(p.telefono)&&c.promo_permission==='yes';
  const manualAt=valid(c.appointment_date)&&c.appointment_time?c.appointment_date+'T'+c.appointment_time+':00-06:00':'';
  const manualUpcoming=Boolean(manualAt&&Date.parse(manualAt)>=+clock);
  if(manualUpcoming&&!scheduled.has(p.id)){
   add(clinic,p,'cita','Cita programada','cita:'+c.appointment_date+'T'+c.appointment_time,
    '¡Hola! Te recordamos que '+first+' tiene cita con Dentista Viajero el '+localDateTime(manualAt)+'. ¿Nos confirmas su asistencia?',new Date(manualAt).toISOString(),Boolean(clinical),clinicalBlock(p,c));
  }
  const hasAppointment=scheduled.has(p.id)||manualUpcoming;
  const active=p.tratamiento_activo||['activo','en_tratamiento','operatoria','ortopedia'].includes(String(p.estado||'').trim().toLowerCase());
  const treatmentDue=valid(c.treatment_review_date)&&c.treatment_review_date<=now;
  if(!hasAppointment&&(active||treatmentDue)){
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
    '¡Hola! A '+first+' ya le toca su limpieza preventiva con Dentista Viajero. ¿Agendamos su cita?',due);
  }
  const attendedAt=attended.get(p.id);
  const absence=latest(attendedAt?day(attendedAt):'',p.ultima_atencion_real,p.fecha_ingreso,p.created_at?.slice(0,10),preventive);
  if(!hasAppointment&&p.historia_revisada!=='yes'&&absence&&months(absence,3)<now){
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
    if(cycles.length&&next>now)update.push({p,label:'En espera de respuesta',date:'',send:false,responseKey});
    if(cycles.length<6&&next<=now&&clinical){
     const key=prefix+cycles.length;
     add(update,p,'actualizacion','Actualizar expediente · '+(cycles.length+1)+' de 6',key,
      '¡Hola! Nos gustaría volver a ver a '+first+' para actualizar su expediente. Te ofrecemos un 40% de descuento en el paquete preventivo infantil. ¿Agendamos su visita?',next);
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
   if(years!==null&&years>=16){
    const eligible=months(p.fecha_nacimiento,16*12);
    if(isFemale(p))add(young,p,'annie_joven',promotion.annie_joven,'annie_joven:v1',
     '¡Hola, '+first+'! Por formar parte de Generaciones de Dentista Viajero, tenemos un cupón especial para ti con Annie Arenas. Si quieres conocer el beneficio o agendar, escríbele a https://wa.me/522292111554.',eligible);
    add(generations,p,'generaciones',promotion.generaciones,'generaciones:v1',
     '¡Hola, '+first+'! Soy Pippo, de Odontología Divertida. Nos da mucho gusto saber que quienes nos visitaban de pequeños ya son adolescentes o adultos. Nos encantaría conocer tu opinión sobre cómo viviste las visitas al dentista infantil con nuestra técnica de Odontología Divertida. Si te apetece, ven a contárnoslo al consultorio, deja tu opinión en nuestra página o escríbenos por aquí. ¡Gracias por crecer con nosotros!',eligible);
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
 for(const queue of [prevention,update,review,young,generations])queue.sort((a,b)=>a.date.localeCompare(b.date));
 return {clinic,prevention,update,review,mothers,young,generations,other,log};
}

async function open(){
 window.dvNav?.enter('reminders',open);
 active=true;
 const app=$('#app');
 app.innerHTML='<main class="dv-followup"><h2>Cargando…</h2></main>';
 let queues;
 try{
  const [people,{rows,events,annie=[],updates=[],appointments=[],attendance=[]}]=await Promise.all([api('patients'),api2('')]);
  queues=buildQueues(people,rows,events,annie,updates,appointments,new Date(),attendance);
 }catch(e){
  app.innerHTML='<main class="dv-followup"><h2>Error de seguimiento</h2><p>'+esc(e.message)+'</p><button id="dv-back">Volver</button></main>';
  $('#dv-back').onclick=back;
  return;
 }
 const actions=[], responseActions=[];
 const {clinic,prevention,update,review,mothers,young,generations,other,log}=queues;
 const responseButton=(p,key)=>{
  const i=responseActions.push({p,key})-1;
  return '<button class="secondary" data-response="'+i+'">Registrar respuesta</button>';
 };
 const imageButton=kind=>reminderImages[kind]?
  '<button type="button" class="secondary" data-image="'+kind+'">Compartir imagen y texto</button>':'';
 const render=(x)=>{
  const title='<span class="badge">'+esc(x.label)+'</span><h3>'+esc(x.p.nombre)+'</h3>';
  if(!x.send&&x.reason)return '<article class="msg">'+title+
    '<textarea readonly aria-label="Mensaje preparado">'+esc(x.message)+'</textarea><p class="muted">'+esc(x.reason)+'</p>'+
    '<div class="actions"><button class="primary" disabled>Enviar por WhatsApp</button><button class="secondary" disabled>Marcar enviado</button></div></article>';
  if(!x.send)return '<article class="msg">'+title+(x.responseKey?responseButton(x.p,x.responseKey):'')+(x.date?'<p>'+esc(new Intl.DateTimeFormat('es-MX',{timeZone:clinicZone,dateStyle:'medium',timeStyle:'short'}).format(new Date(x.date)))+'</p>':'')+'</article>';
  const i=actions.push(x)-1;
  return '<article class="msg" data-msg="'+i+'">'+title+'<textarea aria-label="Mensaje">'+esc(x.kind==='actualizacion'?x.message:(log.get(x.p.id+'|'+x.key)?.message||x.message))+
    '</textarea><div class="actions">'+imageButton(x.kind)+'<button class="primary" data-act="abrir">Abrir WhatsApp</button><button class="secondary" data-act="enviado">Marcar enviado</button>'+
    '<button class="warn" data-act="omitido">Omitir</button>'+(x.responseKey?responseButton(x.p,x.responseKey):'')+'</div></article>';
 };
 const panel=(title,cards)=>'<section class="panel"><h2>'+title+'</h2>'+(cards.join('')||'<p class="empty">Sin recordatorios pendientes.</p>')+'</section>';
 app.innerHTML='<main class="dv-followup"><div class="top"><button class="back" id="dv-back">← Inicio</button><h1>Recordatorios</h1><div>'+day(new Date())+'</div></div>'+
   panel('Dentista Viajero · Citas y pacientes activos',clinic.map(render))+
   panel('Control preventivo',prevention.map(render))+
   panel('Actualización de expedientes',update.map(render))+
   panel('Revisión interna · Séptimo mes',review.map(({p,key})=>'<article class="msg"><h3>'+esc(p.nombre)+'</h3><p>Folio '+esc(p.folio)+
    ' · Seis avisos confirmados. Sin respuesta registrada. Revisa si corresponde dar de baja el expediente digital y conservar el físico.</p>'+responseButton(p,key)+'</article>'))+
   (other.length?panel('Otros recordatorios',other.map(render)):'')+
   panel('Annie · Cupón para mamás',mothers.map(({p,message},i)=>'<article class="msg"><h3>'+esc(p.tutor_nombre||p.nombre)+'</h3><textarea aria-label="Invitación">'+esc(message)+
    '</textarea><div class="actions">'+imageButton('annie_mama')+'<button data-annie-open="'+i+'">Abrir WhatsApp</button><button data-annie-sent="'+i+'">Confirmar envío</button></div></article>'))+
   panel('Annie · Invitación de partería desde los 16 años',young.map(render))+
   panel('Generaciones · Desde los 16 años',generations.map(render))+'</main>';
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
    const text=b.closest('article').querySelector('textarea').value.trim();
    if(!text)return alert('Escribe un mensaje');
    if(canShare){
     try{await navigator.share({files:[file],text});return}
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
