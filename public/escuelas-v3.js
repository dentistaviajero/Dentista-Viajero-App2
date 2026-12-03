/* Dentista Viajero · Escuelas v3. Usa sesión/API existente. */
(function(){'use strict';
const H=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const labels={"SRB":"Respiración bucal","CL":"Chuparse el labio","CD":"Chuparse el dedo","CB":"Manchas blancas / caries blanca","BX":"Bruxismo","HMI":"Hipoplasia molar incisiva","MS":"Mesiodens","UN":"Morderse las uñas","AI":"Amelogénesis imperfecta","DI":"Dentinogénesis imperfecta","MT":"Manchas de esmalte asociadas a temperatura","MR":"Miedo durante la revisión","PR":"Pena durante la revisión","Otro":"Otro hallazgo"};
const opts=Object.keys(labels);
let showArchived=false;
let schoolsList=[],school=null,groupsList=[],group=null,students=[],tab='grupos',editing=null;
const get=(id)=>document.getElementById(id);
const req=(p,m='GET',d)=>api('escuelas/'+p,m,d);
const date=()=>new Date().toLocaleDateString('es-MX');
const parse=x=>{try{return JSON.parse(x||'[]')}catch{return []}};
const escAttr=H;
const percent=(n,t)=>t?(n*100/t).toFixed(1)+'%':'0%';
function button(label,id,cls=''){return `<button type="button" id="${id}" class="es-btn ${cls}">${label}</button>`}
function layout(){
 app.innerHTML=`<main class="es-app"><div class="es-head"><button id="es-back" class="es-back">←</button><div class="es-brand"><span>Dentista</span> Viajero <small>Clínica</small></div><div class="es-title">🏫 Escuelas <small>Salud Bucal Escolar</small></div></div>
 <div class="es-grid"><aside class="es-schools"><h2>🏫 Escuelas registradas</h2><div class="es-row"><input id="es-find" placeholder="Buscar escuela…">${button('+ Nueva escuela','es-new','green')}</div><div class="es-row">${button('Importar JSON','es-import')} ${button('Estadísticas generales','es-global')} ${button(showArchived?'Ver activos':'Ver archivados','es-archived')}</div><div id="es-list"></div></aside>
 <section class="es-work"><div id="es-main"></div></section></div><div id="es-message" role="status"></div></main>`;
 get('es-back').onclick=()=>go('home');get('es-new').onclick=newSchool;get('es-import').onclick=importDialog;get('es-global').onclick=()=>globalReport();get('es-archived').onclick=async()=>{showArchived=!showArchived;school=null;await refresh()};get('es-find').oninput=renderSchools;renderSchools();renderMain();
}

function importDialog(){
 const dialog=document.createElement('dialog');
 dialog.innerHTML=`<form method="dialog"><h2>Importar evaluaciones JSON</h2><label>Destino <select id="es-import-school"><option value="">Usar el plantel del archivo</option>${schoolsList.filter(s=>!s.archivado).map(s=>`<option value="${H(s.id)}">${H(s.nombre)}</option>`).join('')}</select></label><label>Archivo JSON <input id="es-import-file" type="file" accept=".json,application/json"></label><label>Contenido JSON <textarea id="es-import-json" rows="7" style="width:100%;min-width:min(55vw,28rem)"></textarea></label><p id="es-import-status" role="status"></p><div id="es-import-preview"></div><div class="es-row es-wrap"><button id="es-import-template" type="button">Descargar plantilla</button><button id="es-import-review" type="button">Revisar</button><button id="es-import-save" type="button" disabled>Guardar alumnos listos</button><button>Cerrar</button></div></form>`;
 const el=id=>dialog.querySelector('#es-import-'+id);
 let approved;
 const reset=()=>{approved=null;el('save').disabled=true;el('preview').replaceChildren();el('status').textContent=''};
 el('school').onchange=reset;el('json').oninput=reset;
 el('file').onchange=async()=>{
  reset();const file=el('file').files[0];
  if(!file)return;
  if(file.size>180000){el('status').textContent='Divide el archivo en grupos más pequeños (máximo 180 KB).';return}
  try{const content=await file.text();if(el('file').files[0]===file)el('json').value=content.replace(/^\uFEFF/,'')}
  catch{el('status').textContent='No se pudo leer el archivo.'}
 };
 el('template').onclick=()=>{
  const template={plantel:{nombre:'Escuela ficticia',clave:'',localidad:'',municipio:'Las Choapas',zona:'Urbana',nivel:'Primaria',sostenimiento:'Público'},grupos:[{grado:'2',grupo:'A',maestro:'Docente ficticia',ciclo:'2026-2027',fecha_evaluacion:'2026-12-03',alumnos:[{nombre:'Alumno ficticio',clave_alumno:'A-01',edad:7,caries:2,hallazgos:['CB','BX'],otro:'',adaptaciones:'',observaciones:'',recomendaciones:'Agendar valoración dental.'}]}]};
  const url=URL.createObjectURL(new Blob([JSON.stringify(template,null,2)],{type:'application/json'}));
  const a=document.createElement('a');a.href=url;a.download='plantilla-escuelas.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
 };
 el('review').onclick=async()=>{
  reset();const before=el('json').value,selected=el('school').value;
  el('review').disabled=true;
  try{
   const data=JSON.parse(before);
   if(selected){const s=schoolsList.find(x=>x.id===selected);data.plantel={...data.plantel,id:selected,nombre:s.nombre}}
   const d=await req('importar','POST',{...data,accion:'preview'});
   if(before!==el('json').value||selected!==el('school').value)return;
   el('status').textContent=d.plantel+' · '+d.listos+' listos de '+d.rows.length;
   el('preview').innerHTML='<details open><summary>Vista previa</summary><div class="es-scroll" style="max-height:13rem;overflow:auto"><table><thead><tr><th>Grupo</th><th>Alumno</th><th>Revisión</th></tr></thead><tbody>'+d.rows.map(r=>'<tr><td>'+H(r.grado+' '+r.grupo)+'</td><td>'+H(r.nombre)+'</td><td>'+H(r.estado)+'</td></tr>').join('')+'</tbody></table></div></details><p>Claves de hallazgos: '+opts.map(k=>H(k+' = '+labels[k])).join(' · ')+'</p>';
   if(d.listos){approved=data;el('save').disabled=false}
  }catch(e){el('status').textContent=e.message}finally{el('review').disabled=false}
 };
 el('save').onclick=async()=>{
  if(!approved)return;
  const data=approved;el('save').disabled=true;el('review').disabled=true;
  try{const r=await req('importar','POST',{...data,accion:'commit'});dialog.close();showArchived=false;await refresh(r.school_id);msg((r.guardados||0)+' evaluaciones guardadas; se omitieron las filas pendientes o duplicadas.')}
  catch(e){el('status').textContent=e.message;el('save').disabled=!approved}finally{el('review').disabled=false}
 };
 dialog.addEventListener('close',()=>dialog.remove(),{once:true});
 document.body.append(dialog);dialog.showModal();
}


function drawSchoolChart(canvas,list,counts,scope){
 const ctx=canvas.getContext('2d');
 const width=1200, bars=counts.filter(row=>row.initial>0);
 const height=Math.max(480,250+bars.length*43);
 canvas.width=width;canvas.height=height;
 ctx.fillStyle='#fff';ctx.fillRect(0,0,width,height);
 const write=(text,x,y,size=22,color='#163447',max=undefined)=>{
  ctx.font=size+'px system-ui,sans-serif';ctx.fillStyle=color;
  if(max===undefined)ctx.fillText(text,x,y);else ctx.fillText(text,x,y,max);
 };
 write('Dentista Viajero · Estadísticas escolares',40,60,36);
 write(scope,40,98,21,'#486171',1120);
 write('Evaluaciones con caries',40,157,26);
 write('Hallazgos: iniciales y pendientes',440,157,26);
 if(!list.length){write('Sin evaluaciones para los filtros seleccionados.',40,226,23);return}
 const caries=list.filter(r=>r.caries>0).length;
 const palette=['#087c83','#f4b344'];
 let angle=-Math.PI/2;
 for(const [i,n] of [caries,list.length-caries].entries()){
  if(!n)continue;
  const end=angle+n/list.length*2*Math.PI;
  ctx.beginPath();ctx.moveTo(194,278);ctx.arc(194,278,94,angle,end);ctx.closePath();
  ctx.fillStyle=palette[i];ctx.fill();angle=end;
 }
 ctx.beginPath();ctx.arc(194,278,58,0,2*Math.PI);ctx.fillStyle='#fff';ctx.fill();
 ctx.textAlign='center';write(percent(caries,list.length),194,286,26);ctx.textAlign='left';
 for(const [i,[label,n]] of [['Con caries',caries],['Sin caries',list.length-caries]].entries()){
  const y=405+i*35;
  ctx.fillStyle=palette[i];ctx.fillRect(40,y-19,19,19);write(label+': '+n,73,y,22);
 }
 ctx.fillStyle='#b7dedf';ctx.fillRect(440,174,18,13);write('Iniciales',467,186,17);
 ctx.fillStyle='#087c83';ctx.fillRect(565,174,18,13);write('Pendientes',592,186,17);
 const max=Math.max(1,...bars.map(r=>r.initial));
 if(!bars.length)write('Sin otros hallazgos registrados.',440,216,21);
 for(const [i,r] of bars.entries()){
  const y=221+i*43;
  write(r.label,440,y+16,17,'#163447',290);
  ctx.fillStyle='#b7dedf';ctx.fillRect(748,y,325*r.initial/max,22);
  ctx.fillStyle='#087c83';ctx.fillRect(748,y+6,325*r.pending/max,10);
  write(r.initial+' / '+r.pending,1090,y+16,17);
 }
}
async function globalReport(selection={}){
 const root=get('es-main');root.textContent='Calculando estadísticas…';
 try{
  const rows=await req('estadisticas');
  if(!root.isConnected)return;
  const fields=[['plantel','Plantel'],['municipio','Municipio'],['zona','Zona'],['nivel','Nivel'],['sostenimiento','Sostenimiento'],['grado','Grado'],['grupo','Grupo'],['ciclo','Ciclo']];
  const dimensions=r=>({...r,ciclo:r.ciclo||r.fecha_evaluacion?.slice(0,4)||'Sin especificar'});
  const data=rows.map(dimensions);
  root.innerHTML='<div class="es-card"><h2>Estadísticas generales</h2><div class="es-row es-wrap">'+fields.map(([k,label])=>'<label>'+label+'<select data-stat="'+k+'"><option value="">Todos</option>'+[...new Set(data.map(r=>r[k]).filter(Boolean))].sort().map(v=>'<option value="'+H(v)+'">'+H(v)+'</option>').join('')+'</select></label>').join('')+'</div><div class="es-row es-wrap">'+button('Actualizar datos','es-global-refresh')+button('Proyectar gráfica','es-global-project')+button('Descargar gráfica PNG','es-global-png')+'</div><canvas id="es-global-chart" role="img" aria-label="Gráficas de caries y de hallazgos escolares. La tabla inferior contiene los valores." style="display:block;width:100%;height:auto;margin:12px 0;border:1px solid #c5dce6;border-radius:8px"></canvas><div id="es-global-data"></div>'+button('Imprimir estadísticas','es-global-print')+'</div>';
  const filters=[...root.querySelectorAll('[data-stat]')],results=get('es-global-data');
  const canvas=get('es-global-chart');
  for(const input of filters)if(selection[input.dataset.stat])input.value=selection[input.dataset.stat];
  const draw=()=>{
   const list=data.filter(row=>filters.every(input=>!input.value||input.value===row[input.dataset.stat]));
   const totals=list.reduce((sum,x)=>sum+x.caries,0),pending=list.reduce((sum,x)=>sum+Math.max(0,x.caries-x.caries_resueltas),0);
   const counts=opts.map(k=>({label:labels[k],initial:list.filter(x=>parse(x.hallazgos).includes(k)).length,pending:list.filter(x=>parse(x.hallazgos).includes(k)&&!parse(x.hallazgos_resueltos).includes(k)).length}));
   const scope=filters.filter(x=>x.value).map(x=>fields.find(([k])=>k===x.dataset.stat)[1]+': '+x.value).join(' · ')||'Todos los planteles y grupos';
   drawSchoolChart(canvas,list,counts,scope+' · '+list.length+' evaluaciones');
   const statuses=Object.entries({escuela:'Escuela',consultorio_propio:'Consultorio propio',consultorio_externo:'Otro consultorio',no_acepta:'No acepta'});
   results.innerHTML='<p><b>'+list.length+'</b> evaluaciones · <b>'+totals+'</b> dientes con caries al evaluar · <b>'+pending+'</b> pendientes · <b>'+percent(list.filter(x=>x.caries>0).length,list.length)+'</b> de evaluaciones con caries</p><table><thead><tr><th>Hallazgo</th><th>Inicial</th><th>Pendiente</th></tr></thead><tbody>'+counts.map(r=>'<tr><td>'+H(r.label)+'</td><td>'+r.initial+'</td><td>'+r.pending+'</td></tr>').join('')+'</tbody></table><p>'+statuses.map(([k,n])=>H(n)+': '+list.filter(r=>r.seguimiento===k).length).join(' · ')+'</p>';
  };
  filters.forEach(x=>x.onchange=draw);draw();
  get('es-global-refresh').onclick=()=>globalReport(Object.fromEntries(filters.map(x=>[x.dataset.stat,x.value])));
  get('es-global-png').onclick=()=>canvas.toBlob(blob=>{
   if(!blob){msg('No se pudo preparar la imagen');return}
   const href=URL.createObjectURL(blob),a=document.createElement('a');
   a.href=href;a.download='estadisticas-escolares.png';a.click();
   setTimeout(()=>URL.revokeObjectURL(href),1000);
  },'image/png');
  get('es-global-project').onclick=()=>{
   const dialog=document.createElement('dialog');
   dialog.style.cssText='width:min(96vw,1400px);max-width:96vw;max-height:94vh;padding:12px;background:#fff';
   dialog.innerHTML='<form method="dialog"><button>Cerrar proyección</button></form>';
   const large=document.createElement('canvas');
   large.width=canvas.width;large.height=canvas.height;
   large.style.cssText='display:block;max-width:100%;max-height:83vh;margin:auto;object-fit:contain';
   large.setAttribute('role','img');large.setAttribute('aria-label',canvas.getAttribute('aria-label'));
   large.getContext('2d').drawImage(canvas,0,0);
   dialog.append(large);dialog.addEventListener('close',()=>dialog.remove(),{once:true});
   root.append(dialog);dialog.showModal();
  };
  get('es-global-print').onclick=()=>printDoc('Estadísticas escolares',filters.filter(x=>x.value).map(x=>'<p>'+H(fields.find(([k])=>k===x.dataset.stat)[1])+': '+H(x.value)+'</p>').join('')+results.innerHTML,true);
 }catch(e){root.textContent=e.message}
}
function msg(t){const n=get('es-message');if(n){n.textContent=t;setTimeout(()=>{if(n.textContent===t)n.textContent=''},5500)}}
function renderSchools(){const target=get('es-list');if(!target)return;const q=get('es-find').value.toLocaleLowerCase();target.innerHTML=schoolsList.filter(s=>s.nombre.toLocaleLowerCase().includes(q)).map(s=>`<button class="es-school ${school?.id===s.id?'on':''}" data-school="${s.id}"><b>🏫 ${H(s.nombre)}</b><small>${H(s.localidad||'Sin localidad')}</small></button>`).join('')||'<p>No hay escuelas registradas.</p>';target.querySelectorAll('[data-school]').forEach(b=>b.onclick=()=>selectSchool(b.dataset.school))}
async function newSchool(){const nombre=prompt('Nombre de la escuela:');if(!nombre?.trim())return;const localidad=prompt('Localidad (opcional):')||'';try{const r=await req('plantel','POST',{nombre:nombre.trim(),localidad,...schoolMetadata({})});showArchived=false;await refresh(r.id)}catch(e){msg(e.message)}}
async function refresh(selected){schoolsList=(await api('schools')).filter(s=>Boolean(s.archivado)===showArchived);school=schoolsList.find(s=>s.id===selected)||schoolsList.find(s=>s.id===school?.id)||schoolsList[0]||null;if(school){groupsList=await req('grupos?escuela='+encodeURIComponent(school.id));group=groupsList.find(g=>g.id===group?.id)||groupsList[0]||null;students=group?await req('alumnos?grupo='+encodeURIComponent(group.id)):[]}else{groupsList=[];group=null;students=[]}layout()}
async function selectSchool(id){editing=null;school=schoolsList.find(s=>s.id===id);groupsList=await req('grupos?escuela='+encodeURIComponent(id));group=groupsList[0]||null;students=group?await req('alumnos?grupo='+encodeURIComponent(group.id)):[];tab='grupos';layout()}
async function selectGroup(id){editing=null;group=groupsList.find(g=>g.id===id);students=await req('alumnos?grupo='+encodeURIComponent(id));tab='alumnos';renderMain()}
function renderMain(){const root=get('es-main');if(!root)return;if(!school){root.innerHTML='<div class="es-card"><h2>Comienza agregando una escuela</h2><p>Podrás organizar grupos, registrar alumnos y generar informes.</p></div>';return}
 root.innerHTML=`<div class="es-card"><div class="es-schoolhead"><h2>🏫 ${H(school.nombre)}</h2><div>${button('Editar escuela','es-edit')} ${button(school.archivado?'Restaurar escuela':'Archivar escuela','es-delete')}</div></div><p>📍 ${H(school.localidad||'Localidad sin registrar')} · ${H([school.municipio,school.zona,school.nivel,school.sostenimiento].filter(Boolean).join(' · '))} · ${groupsList.length} grupos</p><div class="es-tabs">${[['grupos','👥 Grupos'],['alumnos','🧒 Alumnos'],['reportes','📊 Reportes']].map(([v,l])=>`<button class="${tab===v?'on':''}" data-tab="${v}">${l}</button>`).join('')}</div><div id="es-content"></div></div>`;
 root.querySelectorAll('[data-tab]').forEach(b=>b.onclick=()=>{tab=b.dataset.tab;renderMain()});get('es-edit').onclick=editSchool;get('es-delete').onclick=async()=>{const id=school.id;if(await archive('plantel',id,!school.archivado)){school=null;await refresh()}};
 if(tab==='grupos')renderGroups();if(tab==='alumnos')renderStudents();if(tab==='reportes')renderReports();
}
function schoolMetadata(s){
 return Object.fromEntries([['clave','Clave del plantel'],['municipio','Municipio o ciudad'],['zona','Zona rural o urbana'],['nivel','Nivel educativo'],['sostenimiento','Público o privado']].flatMap(([key,label])=>{
  const value=prompt(label+' (opcional):',s[key]||'');
  return value===null?[]:[[key,value.trim()]];
 }));
}
async function archive(kind,id,archivado){
 if(!confirm(archivado?'¿Archivar este registro escolar? Podrás restaurarlo.':'¿Restaurar este registro escolar?'))return false;
 try{await req(kind+'/'+id+'/archivo','PATCH',{archivado});return true}catch(e){msg(e.message);return false}
}
async function archived(kind,filter,refreshList){
 try{
  const rows=await req(kind+'?'+filter+'&archivados=1');
  if(!rows.length){msg('Sin registros archivados');return}
  const number=Number(prompt('Escribe el número para restaurar:\n'+rows.map((r,i)=>(i+1)+'. '+(r.nombre||[r.grado,r.grupo].join(' '))).join('\n')));
  if(rows[number-1]&&await archive(kind,rows[number-1].id,false))await refreshList();
 }catch(e){msg(e.message)}
}
async function editSchool(){const nombre=prompt('Nombre de la escuela:',school.nombre);if(!nombre?.trim())return;const localidad=prompt('Localidad:',school.localidad||'');if(localidad===null)return;try{await req('plantel/'+school.id,'PATCH',{nombre,localidad,...schoolMetadata(school)});await refresh(school.id)}catch(e){alert(e.message)}}
function renderGroups(){const c=get('es-content');c.innerHTML=`<div class="es-row es-spread"><h3>Grupos de la escuela</h3>${button('+ Agregar grupo','es-addgroup','green')} ${button('Grupos archivados','es-archived-groups')}</div><div class="es-scroll"><table><thead><tr><th>Grado</th><th>Grupo</th><th>Maestro(a)</th><th>Acciones</th></tr></thead><tbody>${groupsList.map(g=>`<tr><td>${H(g.grado)}</td><td>${H(g.grupo)}</td><td>${H(g.maestro)}</td><td><button data-open="${g.id}">Alumnos</button> <button data-edit="${g.id}">Editar</button> <button data-remove="${g.id}">Archivar</button></td></tr>`).join('')||'<tr><td colspan="4">Sin grupos todavía</td></tr>'}</tbody></table></div>`;
 get('es-addgroup').onclick=()=>groupDialog();get('es-archived-groups').onclick=()=>archived('grupos','escuela='+school.id,()=>refresh(school.id));c.querySelectorAll('[data-open]').forEach(b=>b.onclick=()=>selectGroup(b.dataset.open));c.querySelectorAll('[data-edit]').forEach(b=>b.onclick=()=>groupDialog(groupsList.find(g=>g.id===b.dataset.edit)));c.querySelectorAll('[data-remove]').forEach(b=>b.onclick=()=>removeGroup(b.dataset.remove));}
async function groupDialog(g){const grado=prompt('Grado (ej. 2.º):',g?.grado||'');if(!grado?.trim())return;const grupo=prompt('Grupo (opcional, ej. A):',g?.grupo||'');if(grupo===null)return;const maestro=prompt('Nombre del maestro(a):',g?.maestro||'')||'';try{if(g)await req('grupos/'+g.id,'PATCH',{grado,grupo,maestro});else await req('grupos','POST',{school_id:school.id,grado,grupo,maestro});await refresh(school.id)}catch(e){msg(e.message)}}
async function removeGroup(id){if(await archive('grupos',id,true))await refresh(school.id)}
function renderStudents(){const c=get('es-content');if(!groupsList.length){c.innerHTML='<p>Primero agrega un grupo en la pestaña Grupos.</p>';return}
 c.innerHTML=`<div class="es-row es-wrap"><label>Grado y grupo <select id="es-group">${groupsList.map(g=>`<option value="${g.id}" ${g.id===group?.id?'selected':''}>${H(g.grado)} ${H(g.grupo)} · ${H(g.maestro)}</option>`).join('')}</select></label><span class="es-pill">${students.length} alumnos</span></div><div class="es-two"><div class="es-form"><h3>${editing?'Editar alumno':'Registro rápido de alumno'}</h3><form id="es-student-form"><label>Nombre (apellidos opcionales) *<input name="nombre" required maxlength="180" value="${H(editing?.nombre||'')}"></label><div class="es-row"><label>Edad *<input name="edad" type="number" min="0" max="25" required value="${editing?.edad??''}"></label><label>Sexo *<select name="sexo"><option value="Femenino" ${editing?.sexo==='Femenino'?'selected':''}>Niña</option><option value="Masculino" ${editing?.sexo==='Masculino'?'selected':''}>Niño</option><option value="No especificado" ${editing?.sexo==='No especificado'?'selected':''}>No especificado</option></select></label></div><label>Cantidad de dientes con caries *<input name="caries" type="number" min="0" max="32" value="${editing?.caries??0}" required></label><strong>Hallazgos (selección múltiple)</strong><div class="es-checks">${opts.map(x=>`<label><input type="checkbox" name="hallazgo" value="${x}" ${parse(editing?.hallazgos).includes(x)?'checked':''}> ${labels[x]}</label>`).join('')}</div><label>Otro hallazgo<input name="otro" maxlength="400" value="${H(editing?.otro||'')}" placeholder="Especificar si seleccionaste Otro"></label><label>Ciclo escolar (opcional)<input name="ciclo" maxlength="30" value="${H(editing?.ciclo||'')}"></label><label>Fecha de evaluación<input type="date" name="fecha_evaluacion" value="${H(editing?.fecha_evaluacion||'')}"></label><label>Clave del alumno (opcional)<input name="clave_alumno" maxlength="80" value="${H(editing?.clave_alumno||'')}"></label><label>Adaptaciones durante la revisión<textarea name="adaptaciones" maxlength="1000">${H(editing?.adaptaciones||'')}</textarea></label><label>Observaciones privadas<textarea name="observaciones" maxlength="3000">${H(editing?.observaciones||'')}</textarea></label><label>Recomendaciones para la familia (opcional)<textarea name="recomendaciones" maxlength="1000">${H(editing?.recomendaciones||'')}</textarea></label><label>Caries ya atendidas<input name="caries_resueltas" type="number" min="0" max="32" value="${editing?.caries_resueltas??0}"></label><label>Lugar de atención <select name="seguimiento">${[['','Sin registrar'],['pendiente','Pendiente'],['escuela','Escuela'],['consultorio_propio','Consultorio propio'],['consultorio_externo','Otro consultorio'],['no_acepta','No acepta']].map(([v,l])=>`<option value="${v}" ${editing?.seguimiento===v?'selected':''}>${l}</option>`).join('')}</select></label>${editing?`<fieldset><legend>Hallazgos ya resueltos</legend>${parse(editing.hallazgos).filter(x=>labels[x]).map(x=>`<label><input type="checkbox" name="hallazgo_resuelto" value="${x}" ${parse(editing.hallazgos_resueltos).includes(x)?'checked':''}> ${labels[x]}</label>`).join('')}</fieldset>`:''}<div class="es-row">${button('Guardar alumno','es-save','green')}${button('Limpiar','es-clear')}</div></form></div><div><h3>Alumnos del grupo</h3>${button('Alumnos archivados','es-archived-students')}<div class="es-scroll"><table><thead><tr><th>Nombre</th><th>Edad</th><th>Caries</th><th>Hallazgos</th><th>Acción</th></tr></thead><tbody>${students.map((s,i)=>`<tr><td>${i+1}. ${H(s.nombre)}${s.patient_id?' 🔗':''}</td><td>${s.edad}</td><td>${s.caries}</td><td>${H(parse(s.hallazgos).join(', '))}</td><td><button data-student="${s.id}">Editar</button> <button data-link="${s.id}">Vincular</button> <button data-del="${s.id}">Archivar</button></td></tr>`).join('')||'<tr><td colspan="5">Aún no hay alumnos</td></tr>'}</tbody></table></div></div></div>`;
 get('es-archived-students').onclick=()=>archived('alumnos','grupo='+group.id,()=>selectGroup(group.id));
 get('es-group').onchange=ev=>selectGroup(ev.target.value);get('es-save').onclick=saveStudent;get('es-clear').onclick=()=>{editing=null;renderStudents()};c.querySelectorAll('[data-student]').forEach(b=>b.onclick=()=>{editing=students.find(s=>s.id===b.dataset.student);renderStudents()});c.querySelectorAll('[data-link]').forEach(b=>b.onclick=()=>linkStudent(b.dataset.link));c.querySelectorAll('[data-del]').forEach(b=>b.onclick=()=>deleteStudent(b.dataset.del));}
async function saveStudent(){const f=get('es-student-form');if(!f.reportValidity())return;const d=new FormData(f),hallazgos=d.getAll('hallazgo');if(hallazgos.includes('Otro')&&!String(d.get('otro')).trim()){msg('Especifica el hallazgo Otro');return}
 const data={group_id:group.id,nombre:d.get('nombre').trim(),edad:Number(d.get('edad')),sexo:d.get('sexo'),caries:Number(d.get('caries')),hallazgos,otro:d.get('otro').trim(),caries_resueltas:Number(d.get('caries_resueltas')),hallazgos_resueltos:d.getAll('hallazgo_resuelto').filter(x=>hallazgos.includes(x)),...Object.fromEntries(['fecha_evaluacion','clave_alumno','ciclo','observaciones','recomendaciones','adaptaciones','seguimiento'].map(k=>[k,String(d.get(k)||'')]))};try{await req(editing?'alumnos/'+editing.id:'alumnos',editing?'PATCH':'POST',data);students=await req('alumnos?grupo='+encodeURIComponent(group.id));editing=null;renderStudents();msg('Alumno guardado')}catch(e){msg(e.message)}}
async function deleteStudent(id){if(await archive('alumnos',id,true)){editing=null;await selectGroup(group.id)}}
async function linkStudent(id){try{const all=await api('patients');const query=prompt('Busca el nombre o folio del expediente clínico. Deja vacío para cancelar:');if(!query?.trim())return;const matches=all.filter(p=>[p.nombre,String(p.folio)].join(' ').toLowerCase().includes(query.toLowerCase())).slice(0,8);if(!matches.length){msg('No existe expediente. Créalo desde Pacientes y luego vuelve a vincularlo.');return}const chosen=matches.length===1?matches[0]:matches.find(p=>String(p.folio)===prompt('Coincidencias: '+matches.map(x=>`${x.folio}: ${x.nombre}`).join(' | ')+'\nEscribe el folio exacto:'));if(!chosen)return;const s=students.find(x=>x.id===id);if(!confirm(`Vincular evaluación de ${s.nombre} al expediente ${chosen.folio}: ${chosen.nombre}? Comprueba identidad y tutor.`))return;await req('alumnos/'+id+'/vincular','POST',{patient_id:chosen.id});students=await req('alumnos?grupo='+encodeURIComponent(group.id));renderStudents();msg('Expediente vinculado')}catch(e){msg(e.message)}}
async function renderReports(chartGroup=''){const c=get('es-content');c.innerHTML='<p>Calculando resultados…</p>';try{const [r,campaign]=await Promise.all([req('resumen?escuela='+encodeURIComponent(school.id)),api('clinica-v4/escuela/'+encodeURIComponent(school.id))]);c.innerHTML=`<h3>Reportes de la escuela</h3><div class="es-stats"><div><b>${r.total}</b><small>Evaluados</small></div><div><b>${r.conCaries}</b><small>Con caries (${r.porcentajeCaries}%)</small></div><div><b>${r.sinCaries}</b><small>Sin caries</small></div><div><b>${r.dientes}</b><small>Dientes con caries al evaluar</small></div><div><b>${r.pendientes}</b><small>Caries pendientes</small></div></div><div class="es-row es-wrap">${opts.map(x=>`<span class="es-pill">${x}: ${r.hallazgos[x]} (${percent(r.hallazgos[x],r.total)})</span>`).join('')}</div><div class="es-reportbuttons"><div><h3>Informe por salón</h3><p>Una tira recortable por alumno para entregar individualmente a su familia.</p><select id="es-report-group">${groupsList.map(g=>`<option value="${g.id}">${H(g.grado)} ${H(g.grupo)}</option>`).join('')}</select>${button('Imprimir salón','es-print-group')}</div><div><h3>Informe general</h3><p>Totales, porcentajes y desglose de hallazgos por grupo.</p>${button('Imprimir informe general','es-print-all','green')}</div></div>`;
 const stats=rows=>{const n=rows.length,c=rows.reduce((a,x)=>a+Number(x.caries||0),0);return '<tr><td>'+n+'</td><td>'+c+'</td><td>'+(n?(c/n).toFixed(2):'—')+'</td>'+opts.map(f=>'<td>'+rows.filter(x=>parse(x.hallazgos).includes(f)).length+'</td>').join('')+'</tr>'};const subsets=[['Escuela',r.filas],['Niños',r.filas.filter(x=>x.sexo==='Masculino')],['Niñas',r.filas.filter(x=>x.sexo==='Femenino')],['No especificado',r.filas.filter(x=>!['Masculino','Femenino'].includes(x.sexo))],...groupsList.flatMap(g=>{const a=r.filas.filter(x=>x.group_id===g.id);return [[g.grado+' '+g.grupo,a],[g.grado+' '+g.grupo+' · Niños',a.filter(x=>x.sexo==='Masculino')],[g.grado+' '+g.grupo+' · Niñas',a.filter(x=>x.sexo==='Femenino')]]})];c.insertAdjacentHTML('beforeend','<h3>Estadísticas por grupo y sexo</h3><div class="es-scroll"><table><thead><tr><th>Segmento</th><th>Alumnos</th><th>Caries</th><th>Promedio</th>'+opts.map(x=>'<th>'+x+'</th>').join('')+'</tr></thead><tbody>'+subsets.map(([name,rows])=>stats(rows).replace('<tr>','<tr><td>'+H(name)+'</td>')).join('')+'</tbody></table></div>');get('es-print-group').onclick=()=>printGroup(r,get('es-report-group').value,campaign.prices);get('es-print-all').onclick=()=>printAll(r);window.dvSchoolCharts?.(c,r,school,groupsList,renderReports,chartGroup);
 }catch(e){c.innerHTML=`<p>${H(e.message)}</p>`}}
function printDoc(title,html,landscape=false){const w=window.open('','_blank');if(!w){msg('Permite ventanas emergentes para imprimir');return}w.document.write(`<!doctype html><html lang="es"><head><meta charset="utf-8"><title>${H(title)}</title><style>@page{size:letter ${landscape?'landscape':'portrait'};margin:10mm}body{font:12px Arial,sans-serif;color:#222}header{border-bottom:2px solid #444;padding-bottom:9px;margin-bottom:14px}h1{font-size:20px;margin:0}h2{font-size:16px}table{width:100%;border-collapse:collapse}td,th{border:1px solid #aaa;padding:6px;text-align:left}.slip{border:1px solid #999;padding:9px 12px;margin-bottom:7px;break-inside:avoid;page-break-inside:avoid}.cut{border-top:1px dashed #777;margin:10px 0}.muted{color:#555}.small{font-size:10px}footer{margin-top:15px;font-size:10px}table.school-strips{border-collapse:separate;border-spacing:0 2.6mm;table-layout:fixed}table.school-strips thead{display:table-header-group}table.school-strips tbody tr{break-inside:avoid;page-break-inside:avoid}table.school-strips td{border-right:0;vertical-align:top;overflow-wrap:anywhere;padding:2mm}table.school-strips td:last-child{border-right:1px solid #aaa}table.school-strips th:nth-child(1){width:20%}table.school-strips th:nth-child(2){width:27%}table.school-strips th:nth-child(3){width:29%}.strip-price{white-space:nowrap}.strip-note{white-space:pre-wrap}@media print{button{display:none}}</style></head><body><header><h1>Dentista Viajero · Odontopediatría</h1><b>${H(title)}</b><div class="small">Dr. Valentín Naif Hamsho Domínguez · Céd. prof. 5454147 · Céd. esp. 8536800 · 2291571065</div></header>${html}<footer>Resultados de tamizaje escolar. No sustituyen una valoración clínica individual. Fecha: ${date()}.</footer></body></html>`);w.document.close();setTimeout(()=>{try{w.focus();w.print()}catch(e){msg("Usa Imprimir en la pestaña nueva")}},350)}

function printGroup(r,id,prices){
 const g=groupsList.find(x=>x.id===id);if(!g)return;
 const rows=r.filas.filter(x=>x.group_id===id);
 const money=n=>new Intl.NumberFormat('es-MX',{style:'currency',currency:'MXN'}).format(n/100);
 const body=rows.map((x,i)=>{
  const pending=Math.max(0,x.caries-x.caries_resueltas);
  const findings=parse(x.hallazgos).filter(k=>!['MR','PR'].includes(k)).map(k=>labels[k]||k).join(', ');
  return `<tr><td><b>${i+1}. ${H(x.nombre)}</b><br>${H(x.edad)} años · ${H(g.grado)} ${H(g.grupo)}${x.fecha_evaluacion?'<br>'+H(x.fecha_evaluacion):''}</td><td><b>Caries:</b> ${H(x.caries)} · <b>Pendientes:</b> ${pending}${findings?'<br>'+H(findings):''}${x.otro?'<br>'+H(x.otro):''}</td><td class="strip-note">${H(x.recomendaciones||'')}</td><td class="strip-price">Escuela <b>${money(prices.preventive_cents+pending*prices.caries_cents)}</b><br>Consultorio <b>${money(78000+pending*54000)}</b><br><small>Incluye limpieza</small></td></tr>`;
 }).join('');
 printDoc('Informe por salón',`<h2>${H(school.nombre)} · ${H(g.grado)} ${H(g.grupo)}</h2><p>Docente: ${H(g.maestro)} · ${rows.length} evaluaciones</p>${body?'<table class="school-strips"><thead><tr><th>Alumno</th><th>Hallazgos dentales</th><th>Recomendaciones para la familia</th><th>Estimación MXN</th></tr></thead><tbody>'+body+'</tbody></table>':'<p>No hay alumnos registrados.</p>'}`,true);
}
function printAll(r){const rows=groupsList.map(g=>{const a=r.filas.filter(x=>x.group_id===g.id);return `<tr><td>${H(g.grado)} ${H(g.grupo)}</td><td>${a.length}</td><td>${a.filter(x=>x.caries>0).length}</td><td>${percent(a.filter(x=>x.caries>0).length,a.length)}</td>${opts.map(f=>`<td>${a.filter(x=>parse(x.hallazgos).includes(f)).length}</td>`).join('')}</tr>`}).join('');printDoc('Informe general de salud bucal',`<h2>${H(school.nombre)}</h2><p>Alumnos evaluados: <b>${r.total}</b> · Con caries: <b>${r.conCaries} (${r.porcentajeCaries}%)</b> · Sin caries: <b>${r.sinCaries}</b> · Dientes con caries: <b>${r.dientes}</b></p><table><thead><tr><th>Grupo</th><th>Alumnos</th><th>Con caries</th><th>%</th>${opts.map(x=>`<th>${x}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table><h2>Hallazgos de la escuela</h2><table>${opts.map(x=>`<tr><td>${x}</td><td>${r.hallazgos[x]} alumnos</td><td>${percent(r.hallazgos[x],r.total)}</td></tr>`).join('')}</table><p class="muted">Un alumno puede presentar varios hallazgos. Los porcentajes se calculan sobre los alumnos evaluados.</p>`)}
// Reemplaza solamente la vista Escuelas, sin alterar Pacientes ni el resto de la aplicación.
schools=async function(){try{await refresh(school?.id)}catch(e){app.innerHTML=`<main class="es-app"><h2>No se pudo abrir Escuelas</h2><p>${H(e.message)}</p><p>Verifica que ejecutaste la migración D1 y agregaste la ruta del servidor.</p><button id="es-return">Volver</button></main>`;get('es-return').onclick=()=>go('home')}};
})();
