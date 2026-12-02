(function(){
window.dvImportIdentity=function(){
 window.dvNav?.enter('importIdentity',window.dvImportIdentity);
 shell('<div class="card"><h2>Importación masiva de identidad</h2><p>Pega un lote JSON de hasta 25 pacientes con WhatsApp verificado. No se crearán historias clínicas, citas ni cuentas.</p><label>Seleccionar archivo JSON<input type="file" id="di-file" accept=".json,application/json"></label><textarea id="di-data" rows="12" autocomplete="off" spellcheck="false" placeholder="Pega aquí el lote JSON generado por ChatGPT"></textarea><button class="btn" id="di-preview">Revisar lote</button><div id="di-result"></div></div>');
 const input=document.getElementById('di-data'),out=document.getElementById('di-result'),preview=document.getElementById('di-preview');let approved=null;
 input.oninput=()=>{approved=null;out.textContent='';};
 document.getElementById('di-file').onchange=async e=>{approved=null;out.textContent='';const f=e.target.files[0];if(!f)return;if(f.size>150000){out.textContent='Archivo demasiado grande';return;}try{input.value=await f.text();input.oninput();}catch(err){out.textContent=err.message;}};
 preview.onclick=async()=>{
 approved=null;preview.disabled=true;
 try{
 const rows=JSON.parse(input.value);const result=await api('import-identity','POST',{action:'preview',rows});
 if(!out.isConnected)return;
 out.innerHTML='<h3>Vista previa</h3>'+result.rows.map(r=>'<section style="padding:12px;border-bottom:1px solid #ddd"><strong>'+esc(r.nombre)+'</strong><p>'+esc(r.telefono)+' · '+esc(r.fecha_ingreso)+' · '+esc(r.estado)+'</p><p>'+esc([r.tutor_nombre,r.colonia,r.ciudad,r.fecha_nacimiento||r.nacimiento_estimado,r.origen_otro].filter(Boolean).join(' · '))+'</p><small>'+esc(r.shared?'Teléfono compartido. ':'')+esc(r.errors.join('; ')||'Listo para importar')+'</small></section>').join('');
 if(result.rows.every(r=>!r.errors.length)){
 approved=rows;
 const b=document.createElement('button');b.className='btn';b.textContent='Confirmar creación de '+rows.length+' fichas';out.append(b);
 b.onclick=async()=>{if(!approved||!confirm('¿Crear las fichas de identidad sin historias clínicas ni cuentas?'))return;b.disabled=true;preview.disabled=true;input.disabled=true;try{const r=await api('import-identity','POST',{action:'commit',rows:approved});approved=null;input.value='';out.textContent='Fichas creadas: '+r.created;}catch(e){out.textContent=e.message;approved=null;}finally{input.disabled=false;preview.disabled=false;}};
 }
 }catch(e){out.textContent=e.message;}finally{preview.disabled=false;}
 };
};
})();