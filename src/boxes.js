(function(){
  'use strict';
  const $=selector=>document.querySelector(selector), db=()=>window.wmsLocalDB;
  let host, actor, deviceId, syncing=false, syncAgain=false, paused=false, locationInfo, productInfo, movingBox, movingAddress, lastRecordId, moveMode='putaway',moveBusy=false;
  const node=(tag,text,cls)=>{const el=document.createElement(tag);if(text!==undefined)el.textContent=String(text);if(cls)el.className=cls;return el;};
  const networkError=error=>!error.status||error.status>=500||error.status===408||error.status===429;
  const cacheKey=(kind,value)=>`box:${host.cacheScope()}:${kind}:${value}`;
  function connection(text){$('#connection-state').hidden=!text;$('#connection-state').textContent=text||'';}
  let serverAvailable=null, connectionRevision=0;
  async function reportConnection(available){
    serverAvailable=available;const revision=++connectionRevision;
    if(!actor)return;
    const rows=await db().records(actor.id);if(revision!==connectionRevision)return;
    const queued=rows.filter(row=>row.phase==='queued').length,blocked=rows.filter(row=>row.phase==='blocked').length;
    let text=available===false?'Нет соединения с сервером.':'';
    if(queued)text+=(text?' ':'')+'Ожидают отправки: '+queued+' операций. Сохранены на этом ТСД.';
    if(blocked)text+=(text?' ':'')+'Требуют проверки: '+blocked+' операций. Откройте очередь.';
    connection(text);
  }
  async function checkConnection(){
    const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),8000);
    try{const response=await fetch('/health',{cache:'no-store',signal:controller.signal});const data=await response.json();return response.ok&&data.status==='ok';}catch{return false;}finally{clearTimeout(timer);}
  }
  function info(selector,title,description){$('#notice').hidden=true;const el=$(selector);el.replaceChildren(node('strong',title),node('small',description));el.hidden=false;}
  function ready(){const q=Number($('#box-quantity').value),address=$('#box-address').value.trim(),warehouse=$('#box-warehouse').value.trim();let reason='';if(address&&!locationInfo)reason='Адрес не определён. Сканируйте адрес склада или очистите поле для размещения позже.';else if(!productInfo)reason='Отсканируйте товар';else if(!Number.isSafeInteger(q)||q<1||q>1000000000)reason='Укажите целое количество больше нуля';else if(!locationInfo&&!warehouse)reason='Укажите склад';else if(!locationInfo&&$('#box-receipt').value)reason='Для приёмки по документу укажите ячейку';$('#box-confirm').disabled=!!reason;$('#box-confirm').title=reason||'Сохранить коробку';$('#box-ready-status').textContent=reason||(locationInfo?'Коробка будет размещена в '+locationInfo.code:'Коробка будет принята: ожидает размещения');}
  function moveReady(){$('#move-box-confirm').disabled=moveBusy||!(movingBox&&movingAddress&&movingAddress.code!==movingBox.locationCode&&movingBox.warehouse===movingAddress.warehouse);const batch=$('#move-box-batch');if(batch){batch.disabled=moveBusy;const hint=$('#move-box-batch-hint');hint.hidden=!batch.checked;hint.textContent=movingAddress?'Адрес серии: '+movingAddress.code+' · проверяйте BOX и подтверждайте каждую коробку':'Сначала выберите адрес серии';}}
  function moveContext(){return movingBox?{warehouse:movingBox.warehouse,quantity:movingBox.quantity,source:movingBox.locationCode}:{error:'Сначала сканируйте или введите BOX коробки'};}
  async function lookup(kind,value){
    const receiptId=kind==='product'?$('#box-receipt').value:'';
    const cachedKey=cacheKey(kind,value+(receiptId?'@'+receiptId:'')+(kind==='product'&&$('#box-resolve-owner').value?'@owner:'+$('#box-resolve-owner').value:''));
    const path=kind==='box'?'/wms/boxes/'+encodeURIComponent(value):'/wms/scan/'+kind+'?barcode='+encodeURIComponent(value)+(receiptId?'&receipt_id='+encodeURIComponent(receiptId):kind==='product'&&$('#box-resolve-owner').value?'&client_id='+encodeURIComponent($('#box-resolve-owner').value):'');
    try{const result=await host.api(path);await reportConnection(true);if(kind==='product'&&host.rememberProduct)await host.rememberProduct(result);await db().cachePut(cachedKey,result);return result;}
    catch(error){if(!networkError(error)){await db().cachePut(cachedKey,null);throw error;}const saved=await db().cacheGet(cachedKey);if(saved){await reportConnection(false);return saved;}throw new Error(kind==='product'?'Товар не сохранён на ТСД. Подключитесь для определения ИП.':kind==='box'?'Эта коробка не сохранена на ТСД. Подключитесь для проверки.':'Адрес не сохранён на ТСД. Подключитесь для проверки.');}
  }
  async function validateLocation(input,display,moving=false){
    const value=input.value.trim();if(moving)movingAddress=null;else locationInfo=null;$(display).hidden=true;ready();moveReady();if(!value)return;
    try{if(/^WB-GI-/i.test(value))throw new Error('Это код поставки WB, а не адрес склада. Для ячейки используйте этикетку из «Адреса склада».');const result=await lookup('location',value);if(input.value.trim()!==value)return;if(result.blocked)throw new Error('Ячейка заблокирована');if(moving&&movingBox&&result.warehouse!==movingBox.warehouse)throw new Error('Выберите адрес склада '+movingBox.warehouse);if(moving)movingAddress=result;else locationInfo=result;input.dataset.validated=value;await wmsScanLogs.record('accepted',value,'',crypto.randomUUID(),result.code,'',input.id);info(display,result.code,'Место хранения определено · склад '+result.warehouse);if(!moving)$('#box-product-code').focus();}
    catch(error){if(input.value.trim()===value){$(display).hidden=true;await wmsScanLogs.record('error',value,'',crypto.randomUUID(),error.message,'',input.id);host.notice(error.message,true);}}finally{ready();moveReady();}
  }
  async function validateProduct(){
    const input=$('#box-product-code'),value=input.value.trim();productInfo=null;ready();if(!value)return;
    try{if(/^WB-GI-/i.test(value))throw new Error('Это код поставки WB. Отсканируйте товарный штрихкод на единице товара.');const result=await lookup('product',value);if(input.value.trim()!==value)return;productInfo=result;input.dataset.validated=value;const sku=result.article?'Артикул '+result.article:'SKU '+result.sku;$('#box-owner-choice').hidden=true;await wmsScanLogs.record('accepted',value,'',crypto.randomUUID(),result.name+' · '+result.clientName,'','box-product-code');info('#box-product-info',result.name,sku+' · '+result.clientName+' · '+Object.values(result.attributes||{}).join(' / '));wmsProductPreview.show($('#box-product-info'),result);$('#box-quantity').focus();}
    catch(error){if(input.value.trim()===value){$('#box-product-info').hidden=true;if(error.ownerIds&&error.ownerIds.length>1){const select=$('#box-resolve-owner');select.replaceChildren(node('option','Выберите ИП'));select.firstChild.value='';for(const owner of host.state().clients.filter(row=>error.ownerIds.includes(row.id))){const option=node('option',(host.ownerName?.(owner)||owner.companyName||owner.name));option.value=owner.id;select.append(option);}$('#box-owner-choice').hidden=false;}await wmsScanLogs.record('error',value,'',crypto.randomUUID(),error.message,'','box-product-code');host.notice(error.message,true);}}finally{ready();}
  }
  function appendContents(target,box){for(const item of box.items||[{productName:box.productName,article:box.article,barcode:box.productBarcode,attributes:box.attributes,quantity:box.quantity}]){const attrs=item.attributes||{};target.append(node('p',[item.productName,'Артикул: '+(item.article||item.sku||item.productId),attrs.size&&('Размер: '+attrs.size),attrs.color&&('Цвет: '+attrs.color),'Товарный ШК: '+(item.barcode||'не указан'),item.quantity+' шт.'].filter(Boolean).join(' · ')));}}
  async function validateBox(){
    const input=$('#move-box-code'),value=input.value.trim();movingBox=null;$('#move-box-info').hidden=true;moveReady();if(!value)return;
    try{const result=await lookup('box',value);if(input.value.trim()!==value)return;if(result.fboShipmentId)throw new Error('Коробка зарезервирована для FBO');if(result.countPendingId)throw new Error('Коробка на пересчёте');if(moveMode==='putaway'&&result.status!=='awaiting_putaway')throw new Error(result.status==='stored'?'Коробка уже размещена: '+result.locationCode+'. Для смены адреса откройте «Переместить коробку».':'Эту коробку нельзя разместить: её состояние — '+result.status);if(moveMode==='transfer'&&result.status!=='stored')throw new Error('Для перемещения нужна коробка в ячейке');movingBox=result;if(movingAddress&&movingAddress.warehouse!==result.warehouse){movingAddress=null;$('#move-box-address').value='';$('#move-box-address-info').hidden=true;}input.dataset.validated=value;await wmsScanLogs.record('accepted',value,'',crypto.randomUUID(),result.barcode+' · '+result.clientName,'',input.id);info('#move-box-info',result.barcode+' · '+result.productName,result.clientName+' · склад '+result.warehouse+' · '+result.quantity+' шт. · '+(result.locationCode||'Ожидает размещения'));appendContents($('#move-box-info'),result);moveReady();if($('#move-box-batch').checked&&movingAddress)$('#move-box-confirm').focus();else $('#move-box-address').focus();}
    catch(error){if(input.value.trim()===value){$('#move-box-info').hidden=true;host.notice(error.message,true);}}finally{moveReady();}
  }
  function scanner(input,validate){input.addEventListener('input',()=>delete input.dataset.validated);input.addEventListener('keydown',event=>{if(event.key==='Enter'){event.preventDefault();event.stopImmediatePropagation();wmsScanLogs.record('input',input.value,'Enter',crypto.randomUUID(),'','',input.id);validate();}},true);input.addEventListener('blur',()=>{if(input.value&&input.dataset.validated!==input.value.trim())validate();});}
  async function renderLast(record){
    const target=record.kind==='move'?$('#box-move-result'):$('#last-box');target.hidden=false;target.dataset.state=record.phase;target.replaceChildren();
    if(record.phase==='registered'){
      const box=record.kind==='move'?record.result:record.result.box;
      target.append(node('strong',record.kind==='register'?'Коробка создана: '+box.barcode:(record.payload.sourceCode?'Перемещено: ':'Размещено: ')+box.barcode+' → '+box.locationCode),node('small',record.kind==='move'?(record.payload.sourceCode?'Коробка перемещена · ':'Коробка размещена · ')+box.locationCode:box.clientName+' · '+box.quantity+' шт. · '+(box.locationCode||'Ожидает размещения')));
      if(record.kind==='register'){
        target.append(node('small',record.printState==='confirmed'?'Печать подтверждена':'Этикетка готова · ожидает принтера'));
        if(record.printState!=='confirmed'){const button=node('button','Печать этикетки');button.onclick=()=>manualPrint(record.id);target.append(button);}
      }
    }else{target.append(node('strong',record.phase==='blocked'?'Нужна проверка':'Сохранено на устройстве · ожидает отправки'),node('small',record.snapshot.productName+' · '+record.snapshot.quantity+' шт. · '+record.snapshot.locationCode),node('small',record.phase==='blocked'?record.error:'Сервер ещё не подтвердил операцию. Передадим автоматически после восстановления связи.'));}
  }
  async function renderQueue(){
    const rows=await db().records(actor.id),pending=rows.filter(r=>r.phase!=='registered'),printing=rows.filter(r=>r.phase==='registered'&&r.kind==='register'&&r.printState!=='confirmed'),target=$('#box-outbox');
    target.replaceChildren();$('#sync-boxes').disabled=syncing||paused||!pending.some(r=>r.phase==='queued');
    target.append(node('h3','Отправка данных · '+pending.length));
    target.append(node('p',pending.length?'Передача выполняется автоматически. Вмешательство нужно только при ошибке.':'Все операции переданы на сервер.','muted'));
    function cardFor(record){const card=node('div',undefined,'outbox-row '+(record.phase==='blocked'?'blocked':'')),barcode=record.result?.box?.barcode||record.result?.barcode;
      card.append(node('strong',barcode||'Коробка · запись '+record.id.slice(0,8)),node('small',record.snapshot.productName+' · '+record.snapshot.quantity+' шт. · '+record.snapshot.locationCode));return card;}
    for(const record of pending.slice(-200).reverse()){
      const card=cardFor(record);card.append(node('small',record.phase==='blocked'?'Нужна проверка: '+record.error:'Сохранено на этом устройстве. Сервер ещё не подтвердил операцию.'));
      if(record.phase==='blocked'){const retry=node('button','Повторить проверку');retry.type='button';retry.onclick=async()=>{retry.disabled=true;record.phase='queued';record.error=null;await db().save(record);paused=false;await sync();};card.append(retry);}target.append(card);
    }
    if(pending.length>200)target.append(node('small','Показаны последние 200. Остальные также будут переданы автоматически.'));
    target.append(node('h3','Печать этикеток · '+printing.length));
    if(!printing.length)target.append(node('p','Нет этикеток, ожидающих подтверждения печати.','muted'));
    else target.append(node('p','Эти коробки уже сохранены на сервере. Здесь подтверждается только печать.','muted'));
    for(const record of printing.slice(-200).reverse()){
      const card=cardFor(record);let status='Данные переданы · этикетка готова к печати';
      if(['sending','uncertain','claiming'].includes(record.printState))status='Данные переданы · проверьте, вышла ли этикетка из принтера';
      if(record.printState==='acknowledged')status='Этикетка напечатана · передаём подтверждение печати';
      card.append(node('small',status));if(record.printError)card.append(node('small',record.printError));
      const print=node('button','Печать этикетки');print.type='button';print.onclick=()=>manualPrint(record.id);print.disabled=record.printState==='acknowledged';card.append(print);
      const confirm=node('button','Этикетка напечатана');confirm.type='button';confirm.onclick=()=>confirmManual(record.id);card.append(confirm);target.append(card);
    }
    if(printing.length>200)target.append(node('small','Показаны последние 200 этикеток.'));
  }
  async function claim(record){
    if(!record.claimId){record.claimId=crypto.randomUUID();record.claimKey=crypto.randomUUID();await db().save(record);}
    return host.api('/wms/print-jobs/'+encodeURIComponent(record.result.label.jobId)+'/claim',{method:'POST',body:JSON.stringify({operationKey:record.claimKey,claimId:record.claimId,deviceId})});
  }
  async function confirm(record,method){
    const keyName=method==='manual'?'manualConfirmKey':'adapterConfirmKey';if(!record[keyName]){record[keyName]=crypto.randomUUID();await db().save(record);}
    await host.api('/wms/print-jobs/'+encodeURIComponent(record.result.label.jobId)+'/confirm',{method:'POST',body:JSON.stringify({operationKey:record[keyName],claimId:record.claimId||null,method})});
    record.printState='confirmed';await db().save(record);
  }
  async function autoPrint(record){
    const adapter=window.fulfillmentPrinterAdapter;if(!adapter?.print)return;
    if(record.printState==='acknowledged'){await confirm(record,'adapter');return;}
    if(record.printState)return;
    record.printState='claiming';await db().save(record);
    try{
      const current=await host.api('/wms/boxes/'+encodeURIComponent(record.result.box.barcode)+'/label-data');if(current.label.jobId!==record.result.label.jobId){for(const key of ['claimId','claimKey','manualConfirmKey','adapterConfirmKey'])delete record[key];}record.result=current;
      await claim(record);record.printState='sending';await db().save(record);
      const label=record.result.label,box=record.result.box;
      const ack=await adapter.print({jobId:label.jobId,idempotencyKey:label.jobId,boxId:box.id,barcode:box.barcode,svg:label.svg,widthMm:label.widthMm,heightMm:label.heightMm});
      if(ack?.printed!==true||ack.jobId!==label.jobId)throw new Error('Принтер не подтвердил печать этой этикетки');
      record.printState='acknowledged';await db().save(record);await confirm(record,'adapter');
    }catch(error){if(record.printState!=='acknowledged')record.printState='uncertain';record.printError=error.message;await db().save(record);}
  }
  function openLabelPreview(){
    const dialog=node('dialog',undefined,'label-preview-dialog'),frame=node('iframe'),close=node('button','Закрыть');frame.title='Этикетка 58 × 40 мм';close.type='button';close.onclick=()=>{dialog.close();dialog.remove();};dialog.addEventListener('cancel',()=>dialog.remove());dialog.append(close,frame);document.body.append(dialog);dialog.showModal();
    return {document:frame.contentDocument,print:()=>{frame.contentWindow.focus();frame.contentWindow.print();},close:()=>{dialog.close();dialog.remove();}};
  }
  function preview(windowRef,label){
    if(!windowRef)throw new Error('Разрешите окно просмотра этикетки');
    const document=windowRef.document;document.title=label.title||'Этикетка коробки';
    const style=document.createElement('style');document.head.append(style);
    style.textContent='@page{size:58mm 40mm;margin:0}body{margin:0;font:14px sans-serif}.print-controls{padding:12px;display:flex;gap:12px;align-items:center}.print-controls button{padding:10px}img{display:block;width:58mm;height:40mm;object-fit:contain;margin:0;padding:0}@media print{.print-controls{display:none}img{break-after:page;page-break-after:always}img:last-child{break-after:auto;page-break-after:auto}}';
    const controls=document.createElement('div');controls.className='print-controls';const size=document.createElement('span');size.textContent=(label.printSummary?label.printSummary+' · ': '')+'Этикеток: '+(label.svgs||[label.svg]).length+' · 58 × 40 мм · 1 копия каждой';const button=document.createElement('button');button.textContent='Напечатать';button.disabled=true;button.onclick=()=>{if(!button.disabled)windowRef.print();};controls.append(size,button);document.body.append(controls);
    const svgs=label.svgs||[label.svg];let pending=svgs.length;const urls=[];for(const svg of svgs){const img=document.createElement('img'),url=URL.createObjectURL(new Blob([svg],{type:'image/svg+xml'}));urls.push(url);img.onload=()=>{pending--;if(!pending)button.disabled=false;};img.onerror=()=>{size.textContent='Не удалось загрузить этикетку';button.disabled=true;};img.alt=label.title||'Этикетка';document.body.append(img);img.src=url;}
    setTimeout(()=>urls.forEach(url=>URL.revokeObjectURL(url)),60000);
  }
  async function manualPrint(id){
    const windowRef=openLabelPreview();
    try{const record=await db().get(id);if(!record||record.phase!=='registered')throw new Error('Сначала зарегистрируйте коробку');
      const current=await host.api('/wms/boxes/'+encodeURIComponent(record.result.box.barcode)+'/label-data');
      if(current.box.countPendingId)throw new Error('Коробка ожидает согласования пересчёта');
      if(current.label.jobId!==record.result.label.jobId){record.result=current;record.printState=null;for(const key of ['claimId','claimKey','manualConfirmKey','adapterConfirmKey'])delete record[key];await db().save(record);}
      if(record.printState!=='confirmed')await claim(record);
      record.result=current;preview(windowRef,current.label);record.printState=record.printState==='confirmed'?'confirmed':'uncertain';await db().save(record);await renderQueue();
    }catch(error){windowRef?.close();host.notice(error.message,true);}
  }
  async function confirmManual(id){
    try{const record=await db().get(id);await confirm(record,'manual');await renderQueue();if(lastRecordId===id)await renderLast(record);host.notice('Подтверждение печати сохранено');}
    catch(error){host.notice(error.message,true);}
  }
  async function sync(){
    if(!host||actor.role==='client_manager'||paused)return;
    if(syncing){syncAgain=true;return;}
    syncing=true;$('#sync-boxes').disabled=true;let changed=false;
    try{
      if(!await checkConnection()){await reportConnection(false);await renderQueue();return;}
      await reportConnection(true);
      const rows=await db().records(actor.id);
      for(const record of rows){
        if(record.phase==='blocked')continue;
        if(record.dependsOn){const previous=await db().get(record.dependsOn);if(!previous||previous.phase!=='registered'){if(previous?.phase==='blocked'){record.phase='blocked';record.error='Предыдущее перемещение этой коробки требует проверки';await db().save(record);}continue;}}
        if(record.phase==='queued'){
          try{const result=await host.api(record.kind==='move'?'/wms/boxes/move':(record.payload.items?'/wms/boxes/close':'/wms/boxes/register'),{method:'POST',body:JSON.stringify(record.payload)});if(record.kind==='register'&&(result.box?.id!==record.id||!result.label?.jobId))throw new Error('Не получено подтверждение регистрации этой коробки');record.result=result;record.phase='registered';record.error=null;await db().save(record);changed=true;
            if(record.kind==='register'){const box=record.result.box;await db().cachePut(cacheKey('box',box.barcode),box);}
            if(record.kind==='move'){const saved=await db().cacheGet(cacheKey('box',record.result.barcode));if(saved)await db().cachePut(cacheKey('box',record.result.barcode),{...saved,...record.result});}
            if(lastRecordId===record.id)await renderLast(record);
          }catch(error){if(error.status===401){paused=true;connection('Войдите тем же сотрудником, чтобы передать сохранённые операции.');break;}
            if(networkError(error)){await reportConnection(false);break;}
            record.phase='blocked';record.error=error.message;await db().save(record);if(lastRecordId===record.id)await renderLast(record);
          }
        }
        if(record.phase==='registered'&&record.kind==='register'){
          try{if(record.printState==='acknowledged')await confirm(record,'adapter');else await autoPrint(record);}catch(error){record.printError=error.message;await db().save(record);}
        }
      }
      // The server has already confirmed the operation. List refresh must not
      // hold up the next box or the rest of the durable queue.
      if(changed)host.refresh().catch(()=>host.notice('Операции сохранены. Списки не обновились — нажмите «Обновить».'));
      await renderQueue();if(!paused)await reportConnection(serverAvailable);
    }catch(error){host.notice(error.message,true);}finally{syncing=false;$('#sync-boxes').disabled=paused||!(await db().records(actor.id)).some(r=>r.phase==='queued');if(syncAgain){syncAgain=false;queueMicrotask(()=>sync());}}
  }
  async function submitBox(event){
    event.preventDefault();ready();if($('#box-confirm').disabled||!productInfo)return;
    const quantity=Number($('#box-quantity').value);if(!Number.isSafeInteger(quantity)||quantity<=0||quantity>1000000000)return;
    if($('#box-receipt').value){const receipt=host.state().receipts.find(row=>row.id===$('#box-receipt').value);if(!receipt||receipt.clientId!==productInfo.clientId){host.notice('ИП товара не совпадает с выбранным поступлением',true);return;}}
    $('#box-confirm').disabled=true;
    try{const id=crypto.randomUUID(),occurredAt=new Date().toISOString();
      const record={id,userId:actor.id,kind:'register',phase:'queued',createdAt:occurredAt,
        payload:{operationKey:id,boxId:id,employeeId:actor.id,occurredAt,locationCode:$('#box-address').value.trim(),productBarcode:$('#box-product-code').value.trim(),expectedProductId:productInfo.id,expectedClientId:productInfo.clientId,quantity,ownerConfirmed:!!$('#box-resolve-owner').value,receiptId:$('#box-receipt').value||null},
        snapshot:{productName:productInfo.name,quantity,locationCode:locationInfo?locationInfo.code:'Ожидает размещения',clientId:productInfo.clientId,clientName:productInfo.clientName}};
      if(!locationInfo)record.payload={operationKey:id,boxId:id,employeeId:actor.id,occurredAt,clientId:productInfo.clientId,warehouse:$('#box-warehouse').value.trim(),items:[{barcode:$('#box-product-code').value.trim(),expectedProductId:productInfo.id,quantity,ownerConfirmed:!!$('#box-resolve-owner').value}]};
      await db().save(record);window.wmsExperience?.feedback('success');lastRecordId=id;await renderLast(record);
      await wmsScanLogs.record('accepted',record.payload.productBarcode,'',crypto.randomUUID(),'Коробка сохранена · '+quantity+' шт. · '+record.snapshot.clientName,id,'box-confirm');$('#box-product-code').value='';$('#box-quantity').value='';$('#box-product-info').hidden=true;$('#box-resolve-owner').value='';productInfo=null;$('#box-product-code').focus();
      await renderQueue();await sync();
    }catch(error){host.notice(error.message,true);}finally{ready();}
  }
  async function submitMove(event){
    event.preventDefault();moveReady();if(moveBusy||$('#move-box-confirm').disabled)return;moveBusy=true;moveReady();
    try{const id=crypto.randomUUID(),occurredAt=new Date().toISOString();const previous=(await db().records(actor.id)).filter(row=>row.kind==='move'&&row.payload.boxBarcode===movingBox.barcode&&row.phase!=='registered').at(-1);const record={id,userId:actor.id,kind:'move',phase:'queued',createdAt:occurredAt,dependsOn:previous?.id||null,
      payload:{operationKey:id,employeeId:actor.id,occurredAt,boxBarcode:movingBox.barcode,sourceCode:movingBox.locationCode||null,destinationCode:$('#move-box-address').value.trim()},
      snapshot:{productName:movingBox.productName,quantity:movingBox.quantity,locationCode:movingAddress.code}};
      await db().save(record);await db().cachePut(cacheKey('box',movingBox.barcode),{...movingBox,locationCode:movingAddress.code,pendingMoveId:id});lastRecordId=id;await renderLast(record);movingBox=null;$('#move-box-code').value='';$('#move-box-info').hidden=true;if(!$('#move-box-batch').checked){movingAddress=null;$('#move-box-address').value='';$('#move-box-address-info').hidden=true;}$('#move-box-code').focus();await renderQueue();await sync();
    }catch(error){host.notice(error.message,true);}finally{moveBusy=false;moveReady();}
  }
  async function showHistory(box){try{const history=await host.api('/wms/boxes/'+encodeURIComponent(box.barcode)+'/history');const target=$('#box-history');target.replaceChildren(node('h3','История '+box.barcode));for(const row of history)target.append(node('p',new Date(row.occurredAt||row.createdAt).toLocaleString('ru-RU')+' · '+(row.source||'Поступление')+' → '+row.destination+' · сотрудник '+row.userId));target.scrollIntoView({behavior:'smooth'});}catch(error){host.notice(error.message,true);}}
  function boxDate(value){if(!value)return 'Нет данных';const date=new Date(value);return Number.isNaN(date.getTime())?'Нет данных':date.toLocaleString('ru-RU',{year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit'});}
  let stockPage=0,stockStatus='',stockSerial=0,stockActiveOnly=false;
  function stockPrefs(){return {...(stockActiveOnly?{active_only:'true'}:{}),q:$('#stock-query').value.trim(),status:stockStatus,client_id:$('#stock-owner').value,warehouse:$('#stock-warehouse').value.trim(),zone:$('#stock-zone').value.trim(),rack:$('#stock-rack').value.trim()};}
  async function renderBoxes(){
    const serial=++stockSerial,prefs=stockPrefs(),params=new URLSearchParams({...prefs,page:String(stockPage),limit:'30'}),key=cacheKey('boxes-v2',params.toString());if(!prefs.client_id)params.delete('client_id');let data;
    $('#stock-results-status').textContent='Загружаем коробки…';
    try{data=await host.api('/wms/boxes?'+params);await db().cachePut(key,data);}
    catch(error){if(!networkError(error))throw error;data=await db().cacheGet(key);if(!data){$('#stock-results-status').textContent='Не удалось загрузить список. Проверьте связь и повторите поиск.';return;}}
    await db().cachePutMany(data.items.map(box=>[cacheKey('box',box.barcode),box]));
    if(serial!==stockSerial)return;
    $('#stock-results-status').textContent='Коробок: '+data.total+(data.productSearch?' · этого товара ':' · в учёте ')+(data.units??0)+' шт.';
    await db().cachePut('stock-prefs:'+host.cacheScope(),prefs);
    const selectedOwner=host.state().clients.find(row=>String(row.id)===String(prefs.client_id));wmsBrowse.ownerContext($('#box-register'),prefs.client_id,(selectedOwner?.companyName||selectedOwner?.name||'ИП № '+prefs.client_id)+(stockActiveOnly?' · на складе':''),()=>{stockActiveOnly=false;$('#stock-owner').value='';stockPage=0;renderBoxes().catch(e=>host.notice(e.message,true));});
    const labelCodes=data.items.filter(box=>!['cancelled','empty','shipped'].includes(box.status)).map(box=>box.barcode);const pdfButton=$('#stock-labels-pdf');pdfButton.disabled=!labelCodes.length;pdfButton.textContent='PDF этикеток этой страницы · '+labelCodes.length;pdfButton.onclick=()=>wmsExperience.downloadPdf('box-labels?'+labelCodes.map(code=>'barcodes='+encodeURIComponent(code)).join('&'),'box-labels-'+labelCodes.length+'-58x40',pdfButton);
    document.querySelectorAll('[data-stock-status]').forEach(button=>{const selected=button.dataset.stockStatus===stockStatus;button.classList.toggle('selected',selected);button.setAttribute('aria-pressed',String(selected));const labels={awaiting_putaway:'Ожидают размещения',stored:'На хранении','':'Все'};button.textContent=labels[button.dataset.stockStatus]+' · '+(data.counts?.[button.dataset.stockStatus||'all']??0);});
    $('#box-rows').replaceChildren();$('#empty-boxes').hidden=data.items.length>0;$('#box-page-info').textContent=data.total?(stockPage*30+1)+'–'+(stockPage*30+data.items.length)+' из '+data.total+' коробок':'';
    $('#stock-prev').disabled=stockPage===0;$('#stock-next').disabled=(stockPage+1)*30>=data.total;
    for(const box of data.items){const card=node('details',undefined,'box-card stock-box'),heading=node('summary'),line=node('div',undefined,'stock-box-top');
      line.append(node('strong',box.barcode),node('span',box.quantity+' шт.','stock-box-quantity'));heading.append(line,node('span',box.clientName,'stock-box-owner'),node('span',box.productName,'stock-box-product'),node('span',box.status==='awaiting_putaway'?'Ожидает размещения':box.status==='stored'?(box.locationCode||'На хранении')+(box.fboShipmentId?' · резерв FBO':''):box.status==='empty'?'Пустая коробка':box.status==='shipped'?'Отгружена FBO':box.status==='cancelled'?'Отменена':box.status,'stock-box-location'));const times=node('span',undefined,'stock-box-times');for(const [label,value] of [['Закрыт',boxDate(box.occurredAt)],['В системе',boxDate(box.createdAt)],['Размещён',box.status==='awaiting_putaway'?'Ещё не размещён':box.firstStoredAt?boxDate(box.firstStoredOccurredAt||box.firstStoredAt):'Нет данных']]){times.append(node('span',label),node('span',value));}heading.append(times);card.append(heading);
      const content=node('div',undefined,'stock-box-content');appendContents(content,box);const actions=node('div',undefined,'compact-actions');const writable=['admin','warehouse_manager','employee'].includes(host.state().me.role);
      if(writable&&['stored','awaiting_putaway'].includes(box.status)&&!box.fboShipmentId&&!box.countPendingId){const move=node('button',box.status==='stored'?'Переместить':'Разместить');move.className='primary';move.onclick=()=>{wmsNavigation.open('operations',box.status==='stored'?'transfer-box':'putaway-box');$('#move-box-code').value=box.barcode;validateBox();};actions.append(move);const edit=node('button','Изменить количество');edit.onclick=()=>wmsBoxCounts.edit(box.barcode);actions.append(edit);if(box.status==='stored'&&['admin','warehouse_manager'].includes(host.state().me.role)){const fbo=node('button','Отобрать FBO');fbo.onclick=()=>wmsFbo.prepareBox(box.barcode);actions.append(fbo);}}
      if(box.fboShipmentId)content.append(node('p','Зарезервирована для FBO. Изменение и перемещение недоступны.'));
      const contentsPdf=node('button','PDF состава');contentsPdf.onclick=()=>wmsExperience.downloadPdf('box/'+encodeURIComponent(box.barcode),box.barcode+'-contents',contentsPdf);actions.append(contentsPdf);const history=node('button','История');history.onclick=()=>showHistory(box);actions.append(history);
      const label=node('button','Этикетка');label.onclick=async()=>{const record=await db().get(box.id);if(record?.result?.label){await manualPrint(record.id);return;}const windowRef=openLabelPreview();try{const response=await fetch('/api/v1/wms/boxes/'+encodeURIComponent(box.barcode)+'/label',{headers:{Authorization:'Bearer '+host.getToken()}});if(!response.ok)throw new Error('Этикетка недоступна');preview(windowRef,{svg:await response.text(),widthMm:58,heightMm:40});}catch(error){windowRef?.close();host.notice(error.message,true);}};if(!['cancelled','empty'].includes(box.status))actions.append(label);content.append(actions);card.append(content);$('#box-rows').append(card);
    }
  }
  async function refresh(){
    if(!host)return;
    const state=host.state();
    const cachedAddresses=[];for(const address of state.locations){cachedAddresses.push([cacheKey('location',address.code),address]);if(address.barcode)cachedAddresses.push([cacheKey('location',address.barcode),address]);}await db().cachePutMany(cachedAddresses);
    const select=$('#box-receipt'),current=select.value;select.replaceChildren();const none=node('option','Новое поступление — ИП определяется по товару');none.value='';select.append(none);
    for(const receipt of state.receipts){const option=node('option','Поступление '+receipt.id.slice(0,8));option.value=receipt.id;select.append(option);}select.value=Array.from(select.options).some(option=>option.value===current)?current:'';
    await renderBoxes();if(actor.role!=='client_manager')await renderQueue();
  }
  async function init(app){
    if(host)return;host=app;actor=host.state().me;
    deviceId=await db().cacheGet('device-id');if(!deviceId){deviceId=crypto.randomUUID();await db().cachePut('device-id',deviceId);}
    $('#move-box-batch').onchange=moveReady;$('#box-form').addEventListener('submit',submitBox);$('#box-move-form').addEventListener('submit',submitMove);
    $('#box-immediate-location').addEventListener('toggle',()=>{if($('#box-immediate-location').open){$('#box-address').focus();}else{if($('#box-address').value.trim()){$('#box-immediate-location').open=true;host.notice('Сначала очистите адрес, если хотите разместить коробку позже',true);return;}$('#box-product-code').focus();}ready();});$('#box-resolve-owner').onchange=validateProduct;
    scanner($('#box-address'),()=>validateLocation($('#box-address'),'#box-address-info'));
    scanner($('#box-product-code'),validateProduct);scanner($('#move-box-code'),validateBox);
    scanner($('#move-box-address'),()=>validateLocation($('#move-box-address'),'#move-box-address-info',true));
    $('#box-address').oninput=()=>{locationInfo=null;$('#box-address-info').hidden=true;ready();};$('#box-product-code').oninput=()=>{productInfo=null;$('#box-product-info').hidden=true;$('#box-resolve-owner').value='';$('#box-owner-choice').hidden=true;ready();};$('#box-quantity').oninput=ready;$('#box-quantity').onchange=ready;$('#box-warehouse').oninput=ready;
    $('#box-receipt').onchange=()=>{productInfo=null;ready();if($('#box-product-code').value)validateProduct();};
    $('#move-box-code').oninput=()=>{movingBox=null;$('#move-box-info').hidden=true;moveReady();};$('#move-box-address').oninput=()=>{movingAddress=null;$('#move-box-address-info').hidden=true;moveReady();};
    $('#sync-boxes').onclick=()=>{paused=false;sync();};const searchStock=()=>{stockPage=0;renderBoxes().catch(error=>host.notice(error.message,true));};$('#box-filter-form').onsubmit=event=>{event.preventDefault();searchStock();};$('#stock-query').addEventListener('keydown',event=>{if(event.key==='Enter'){event.preventDefault();event.stopImmediatePropagation();searchStock();}},true);$('#stock-apply').onclick=searchStock;$('#stock-reset').onclick=()=>{for(const id of ['stock-query','stock-owner','stock-warehouse','stock-zone','stock-rack'])$('#'+id).value='';stockStatus='';stockActiveOnly=false;searchStock();};document.querySelectorAll('[data-stock-status]').forEach(button=>button.onclick=()=>{stockStatus=button.dataset.stockStatus;searchStock();});$('#stock-prev').onclick=()=>{if(stockPage>0){stockPage--;renderBoxes().catch(e=>host.notice(e.message,true));}};$('#stock-next').onclick=()=>{stockPage++;renderBoxes().catch(e=>host.notice(e.message,true));};
    for(const owner of host.state().clients){const option=node('option',(host.ownerName?.(owner)||owner.companyName||owner.name));option.value=owner.id;$('#stock-owner').append(option);}const stockSaved=await db().cacheGet('stock-prefs:'+host.cacheScope());if(stockSaved){stockActiveOnly=stockSaved.active_only==='true';stockStatus=stockSaved.status||'';for(const [id,k] of [['stock-query','q'],['stock-owner','client_id'],['stock-warehouse','warehouse'],['stock-zone','zone'],['stock-rack','rack']])$('#'+id).value=stockSaved[k]||'';}
    window.addEventListener('offline',()=>sync());
    window.addEventListener('online',()=>{sync().then(()=>host.refresh()).catch(()=>{});});
    setInterval(()=>sync(),15000);
    if(actor.role!=='client_manager')await renderQueue();
  }
  function setMoveMode(mode){if(moveMode!==mode){movingBox=null;movingAddress=null;$('#box-move-form').reset();$('#move-box-batch').checked=false;$('#move-box-info').hidden=true;$('#move-box-address-info').hidden=true;$('#box-move-result').hidden=true;}moveMode=mode;$('#box-move-title').textContent=mode==='putaway'?'Разместить коробку':'Переместить коробку';$('#move-box-confirm').textContent=mode==='putaway'?'Подтвердить размещение':'Подтвердить перемещение';moveReady();}
  async function prepareMove(barcode){wmsNavigation.open('operations','putaway-box');movingAddress=null;$('#move-box-address').value='';$('#move-box-address-info').hidden=true;$('#box-move-result').hidden=true;$('#move-box-code').value=barcode;await validateBox();}
  async function openOwner(id){for(const field of ['stock-query','stock-warehouse','stock-zone','stock-rack'])$('#'+field).value='';$('#stock-owner').value=String(id);stockPage=0;stockStatus='';stockActiveOnly=true;wmsNavigation.open('stock','box-register');try{await renderBoxes();}catch(e){host.notice(e.message,true);}}
  window.wmsBoxes={init,openOwner,refresh,sync,networkError,connection,reportConnection,print:manualPrint,prepareMove,setMoveMode,moveContext,previewLabel:preview};
})();
