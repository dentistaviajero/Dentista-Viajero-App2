(function(){
window.dvImportIdentity=function(){
 window.dvNav?.enter('importIdentity',window.dvImportIdentity);
 shell('<div class="card"><h2>Importación masiva de identidad</h2><p>Selecciona un JSON con hasta 10000 pacientes. Se procesa automáticamente en grupos de 25. Solo se guardan fichas válidas.</p><label>Archivo JSON<input type="file" id="di-file" accept=".json,application/json"></label><textarea id="di-data" rows="8" autocomplete="off" spellcheck="false" placeholder="O pega el JSON aquí"></textarea><button class="btn" id="di-preview">Revisar pacientes</button><p id="di-status" role="status"></p><div style="margin:16px 0;padding:12px 0;border-top:1px solid #ccc"><button class="btn" style="width:100%;min-height:48px;font-weight:bold" id="di-save" disabled>Guardar pacientes</button><small>Primero revisa el archivo para habilitar el guardado.</small></div><div id="di-result"></div></div>');
 const input=document.getElementById('di-data'),file=document.getElementById('di-file'),out=document.getElementById('di-result'),preview=document.getElementById('di-preview'),save=document.getElementById('di-save'),status=document.getElementById('di-status');let approved=[];
 const reset=()=>{approved=[];save.disabled=true;out.textContent='';status.textContent='';};
 const busy=v=>{input.disabled=file.disabled=preview.disabled=v;save.disabled=v||!approved.length;save.style.background=save.disabled?'':'#16803c';save.style.color=save.disabled?'':'white';};
 input.oninput=reset;
 file.onchange=async()=>{reset();const f=file.files[0];if(!f)return;busy(true);try{if(f.size>20000000)throw Error('Archivo mayor de 20 MB');input.value=await f.text();}catch(e){status.textContent=e.message;}finally{busy(false);}};
 const key=r=>String(r?.nombre||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim().replace(/\s+/g,' ');
 const chunks=function*(rows){for(let i=0;i<rows.length;i+=25)yield rows.slice(i,i+25);};
 preview.onclick=async()=>{reset();busy(true);try{
 const raw=JSON.parse(input.value),source=Array.isArray(raw)?raw:raw.pacientes||raw.rows;const rows=Array.isArray(source)?source.map(r=>({...r,telefono:r.telefono??r.telefono_whatsapp??r.celular,whatsapp:[true,'si','sí','verificado','confirmado','yes'].includes(typeof (r.whatsapp_verificado??r.whatsapp_confirmado??r.whatsapp)==='string'?(r.whatsapp_verificado??r.whatsapp_confirmado??r.whatsapp).trim().toLowerCase():(r.whatsapp_verificado??r.whatsapp_confirmado??r.whatsapp)),fecha_ingreso:r.fecha_ingreso||r.fecha_consulta||r.fecha_primera_consulta||r.fecha_ultima_consulta||r.ultima_consulta})):source;
 if(!Array.isArray(rows)||!rows.length||rows.length>10000)throw Error('Se requiere una lista de 1 a 10000 pacientes');
 const seen=new Set(),valid=[],review=[];let n=0;
 for(const batch of chunks(rows)){const result=await api('import-identity','POST',{action:'preview',rows:batch});if(!Array.isArray(result?.rows)||result.rows.length!==batch.length)throw Error('Respuesta de revisión inválida');
 for(const r of result.rows){const original=batch[r.index],k=key(original),errors=[...r.errors];if(seen.has(k)&&!errors.some(x=>x.includes('duplicado')))errors.push('Posible duplicado dentro del archivo');seen.add(k);if(errors.length)review.push({nombre:r.nombre,errors});else valid.push(original);}
 n+=batch.length;status.textContent='Revisados '+n+' de '+rows.length;
 }
 approved=valid;status.textContent='Listos: '+valid.length+' · Duplicados: '+review.filter(r=>r.errors.some(e=>e.includes('duplicado'))).length+' · Requieren revisión: '+review.length;
 out.innerHTML='<details open><summary>Registros pendientes ('+review.length+')</summary>'+review.map(r=>'<p>'+esc(r.nombre)+' — '+esc(r.errors.join('; '))+'</p>').join('')+'</details><details><summary>Pacientes listos para guardar ('+valid.length+')</summary>'+valid.map(r=>'<p>'+esc(r.nombre)+'</p>').join('')+'</details>';
 save.textContent=valid.length?'Guardar '+valid.length+' pacientes':'Sin pacientes válidos para guardar';
 }catch(e){approved=[];status.textContent=e.message;}finally{busy(false);}};
 save.onclick=async()=>{if(!approved.length||!confirm('¿Guardar '+approved.length+' fichas válidas? Los registros pendientes no se guardarán.'))return;busy(true);const total=approved.length;let saved=0;try{while(approved.length){const batch=approved.slice(0,25);const r=await api('import-identity','POST',{action:'commit',rows:batch});if(r?.created!==batch.length)throw Error('No se pudo confirmar el guardado del lote');saved+=r.created;approved=approved.slice(batch.length);status.textContent='Guardados '+saved+' de '+total;}status.textContent='Guardado terminado: '+saved+' pacientes nuevos.';save.textContent='Guardado terminado';}catch(e){status.textContent='Guardados confirmados: '+saved+' de '+total+'. Error: '+e.message+'. Revisa nuevamente el archivo antes de continuar.';approved=[];save.textContent='Guardar pacientes';}finally{busy(false);}};
};
})();