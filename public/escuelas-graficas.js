/* Gráficas de los reportes escolares ya autenticados. */
window.dvSchoolCharts=function(root,snapshot,school,groups,refresh,selected=''){
 const section=document.createElement('section');
 section.innerHTML='<h3>Gráficas del plantel</h3><div class="es-row es-wrap"><label>Grupo <select></select></label><button type="button" data-update>Actualizar datos</button><button type="button" data-project>Proyectar gráfica</button><button type="button" data-save>Descargar PNG</button></div><canvas role="img" aria-label="Gráfica escolar. Los totales también aparecen en el reporte." style="display:block;width:100%;height:auto;margin:10px 0"></canvas>';
 root.prepend(section);
 const filter=section.querySelector('select'),canvas=section.querySelector('canvas');
 filter.add(new Option('Todos los grupos',''));
 for(const g of groups)filter.add(new Option([g.grado,g.grupo].filter(Boolean).join(' '),g.id));
 if(groups.some(g=>g.id===selected))filter.value=selected;
 const draw=()=>{
  const rows=snapshot.filas.filter(r=>!filter.value||r.group_id===filter.value);
  const withCaries=rows.filter(r=>r.caries>0).length,total=rows.length;
  const legend=[['Con caries',withCaries,'#087c83'],['Sin caries',total-withCaries,'#f0ae3e']];
  const labels={SRB:'Respiración bucal',CL:'Chuparse el labio',CD:'Chuparse el dedo',CB:'Manchas blancas',BX:'Bruxismo',HMI:'Hipoplasia molar incisiva',MS:'Mesiodens',Otro:'Otros hallazgos'};
  const tallies=Object.fromEntries(Object.keys(labels).map(k=>[k,0]));
  for(const r of rows){
   let marks;
   try{marks=JSON.parse(r.hallazgos||'[]')}catch{continue}
   if(Array.isArray(marks))for(const k of new Set(marks))if(Object.hasOwn(tallies,k))tallies[k]++;
  }
  const ctx=canvas.getContext('2d');
  canvas.width=1200;canvas.height=540;
  ctx.fillStyle='#fff';ctx.fillRect(0,0,1200,540);
  const text=(s,x,y,n,max=undefined)=>{
   ctx.font=n+'px system-ui, sans-serif';ctx.fillStyle='#173748';ctx.fillText(s,x,y,max);
  };
  text('Dentista Viajero · Estadísticas escolares',40,54,34,1120);
  text(school.nombre+' · '+filter.selectedOptions[0].text+' · '+total+' evaluaciones',40,92,21,1120);
  text('Evaluaciones con y sin caries',40,145,24,390);
  text('Alumnos por hallazgo',460,145,24);
  if(!total){text('Sin evaluaciones en este grupo.',40,216,24);return}
  let angle=-Math.PI/2;
  for(const [label,n,color] of legend){
   if(n){
    const end=angle+n/total*Math.PI*2;
    ctx.beginPath();ctx.moveTo(210,271);ctx.arc(210,271,100,angle,end);ctx.closePath();
    ctx.fillStyle=color;ctx.fill();angle=end;
   }
   const y=410+(label==='Sin caries'?40:0);
   ctx.fillStyle=color;ctx.fillRect(40,y-19,19,19);
   text(label+': '+n+' ('+(n*100/total).toFixed(1)+' %)',72,y,22);
  }
  Object.entries(labels).forEach(([k,label],i)=>{
   const y=184+i*40;
   text(label,460,y+18,19,300);ctx.fillStyle='#087c83';
   ctx.fillRect(780,y,tallies[k]/total*350,22);text(String(tallies[k]),1140,y+18,19);
  });
 };
 filter.onchange=draw;draw();
 section.querySelector('[data-update]').onclick=()=>refresh(filter.value);
 section.querySelector('[data-save]').onclick=()=>canvas.toBlob(blob=>{
  if(!blob)return;
  const href=URL.createObjectURL(blob),a=document.createElement('a');
  a.href=href;a.download='estadisticas-escolares.png';a.click();
  setTimeout(()=>URL.revokeObjectURL(href),1000);
 },'image/png');
 section.querySelector('[data-project]').onclick=()=>{
  const dialog=document.createElement('dialog');
  dialog.style.cssText='width:min(95vw,1400px);max-width:95vw;max-height:94vh;background:#fff';
  dialog.innerHTML='<form method="dialog"><button>Cerrar proyección</button></form>';
  const display=document.createElement('canvas');
  display.width=canvas.width;display.height=canvas.height;
  display.style.cssText='display:block;width:100%;height:auto;max-height:82vh;object-fit:contain';
  display.getContext('2d').drawImage(canvas,0,0);
  dialog.append(display);dialog.addEventListener('close',()=>dialog.remove(),{once:true});
  root.append(dialog);dialog.showModal();
 };
};
