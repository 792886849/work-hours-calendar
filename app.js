(() => {
  'use strict';
  const KEY = 'work-hours.pwa.entries.v1';
  const shifts = ['白班', '夜班', '早班', '中班', '晚班', '休息'];
  const colors = {白班:'day',夜班:'night',早班:'early',中班:'middle',晚班:'late',休息:'rest'};
  const $ = (id) => document.getElementById(id);
  const dateKey = (date) => `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`;
  const parseDate = (key) => { const [y,m,d] = key.split('-').map(Number); return new Date(y,m-1,d,12); };
  const currency = (n) => `¥${(Number(n)||0).toFixed(2)}`;
  const monthLabel = new Intl.DateTimeFormat('zh-CN',{year:'numeric',month:'long'});
  const weekdayLabels = ['日','一','二','三','四','五','六'];
  let now = new Date(); now = new Date(now.getFullYear(),now.getMonth(),1);
  let entries = load();
  let selectedShift = '白班';
  let editingKey = null;
  let toastTimer;

  function load(){ try { const value = JSON.parse(localStorage.getItem(KEY) || '{}'); return value && typeof value === 'object' ? value : {}; } catch { return {}; } }
  function persist(){ try { localStorage.setItem(KEY,JSON.stringify(entries)); render(); } catch { showToast('保存失败，请检查浏览器存储空间'); } }
  function entryIncome(item){ return item.shift === '休息' ? 0 : Math.max(0,Number(item.hours)||0)*Math.max(0,Number(item.rate)||0)*Math.max(0,Number(item.multiplier)||0); }
  function render(){
    $('monthTitle').textContent = monthLabel.format(now);
    $('weekdays').innerHTML = weekdayLabels.map((x)=>`<div>${x}</div>`).join('');
    const first = new Date(now.getFullYear(),now.getMonth(),1);
    const offset = first.getDay();
    const count = new Date(now.getFullYear(),now.getMonth()+1,0).getDate();
    const cells = [];
    for(let i=0;i<offset;i++) cells.push('<div class="day-cell empty"></div>');
    for(let day=1;day<=count;day++){
      const date = new Date(now.getFullYear(),now.getMonth(),day);
      const key = dateKey(date), item = entries[key], today = key === dateKey(new Date());
      let content = `<span class="day-number">${day}</span>`;
      if(item){
        const kind = colors[item.shift] || 'day';
        content += `<span class="shift-label shift-${kind}">${escapeHTML(item.shift)}</span>`;
        if(item.shift !== '休息') content += `<span class="hours-label shift-${kind}">${formatHours(item.hours)}h</span>`;
      }
      cells.push(`<button class="day-cell${today?' today':''}" data-day="${key}" aria-label="${key}${item?`，${item.shift}，${formatHours(item.hours)}小时`:''}">${content}</button>`);
    }
    $('daysGrid').innerHTML = cells.join('');
    $('daysGrid').querySelectorAll('[data-day]').forEach((button)=>button.addEventListener('click',()=>openEditor(button.dataset.day)));
    const monthEntries = Object.entries(entries).filter(([key])=>key.startsWith(`${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}-`));
    const totalHours = monthEntries.reduce((sum,[,x])=>sum+(x.shift==='休息'?0:(Number(x.hours)||0)),0);
    const totalIncome = monthEntries.reduce((sum,[,x])=>sum+entryIncome(x),0);
    $('totalHours').textContent = `${formatHours(totalHours)} h`;
    $('totalIncome').textContent = currency(totalIncome);
  }
  function formatHours(value){ return (Number(value)||0).toLocaleString('zh-CN',{maximumFractionDigits:2}); }
  function escapeHTML(value){ return String(value??'').replace(/[&<>"']/g,(ch)=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch])); }
  function openEditor(key){
    editingKey = key; const item = entries[key];
    $('editorTitle').textContent = item ? '修改记录' : '记录工时';
    $('entryDate').value = key;
    selectedShift = item?.shift || '白班';
    $('hours').value = item?.hours ?? '';
    $('rate').value = item?.rate ?? 25;
    $('multiplier').value = item?.multiplier ?? 1.5;
    $('note').value = item?.note || '';
    $('deleteButton').hidden = !item;
    renderShifts(); updatePreview(); updateFields(); $('entryDialog').showModal();
  }
  function renderShifts(){ $('shiftGrid').innerHTML = shifts.map((shift)=>`<button type="button" class="shift-option${shift===selectedShift?' selected':''}" data-shift="${shift}">${shift}</button>`).join(''); $('shiftGrid').querySelectorAll('[data-shift]').forEach((button)=>button.addEventListener('click',()=>{selectedShift=button.dataset.shift;renderShifts();updateFields();})); }
  function updateFields(){ $('hoursFields').hidden = selectedShift === '休息'; }
  function updatePreview(){ $('previewIncome').textContent = currency((Number($('hours').value)||0)*(Number($('rate').value)||0)*(Number($('multiplier').value)||0)); }
  function closeDialog(id){ $(id).close(); }
  function showToast(message){ const toast=$('toast');toast.textContent=message;toast.classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>toast.classList.remove('show'),2200); }
  function renderDetails(){
    const prefix = `${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}-`;
    const rows = Object.entries(entries).filter(([key])=>key.startsWith(prefix)).sort(([a],[b])=>b.localeCompare(a));
    $('detailsTitle').textContent = `${monthLabel.format(now)}明细`;
    $('detailsList').innerHTML = rows.length ? rows.map(([key,item])=>{
      const date = parseDate(key); const label = new Intl.DateTimeFormat('zh-CN',{month:'numeric',day:'numeric',weekday:'short'}).format(date);
      const hours = item.shift === '休息' ? '休息' : `${formatHours(item.hours)} 小时`;
      return `<div class="detail-row" data-detail-day="${key}"><div class="detail-main"><div class="detail-date">${label} · ${escapeHTML(item.shift)}</div><div class="detail-note">${escapeHTML(item.note||'')}</div></div><div class="detail-side"><strong>${hours}</strong>${item.shift==='休息'?'':`<span>${currency(entryIncome(item))}</span>`}</div></div>`;
    }).join('') : '<div class="empty-state">本月还没有记录<br>点月历上的日期开始记工时</div>';
    $('detailsList').querySelectorAll('[data-detail-day]').forEach((row)=>row.addEventListener('click',()=>{closeDialog('detailsDialog');openEditor(row.dataset.detailDay);}));
  }

  $('prevMonth').addEventListener('click',()=>{now=new Date(now.getFullYear(),now.getMonth()-1,1);render();});
  $('nextMonth').addEventListener('click',()=>{now=new Date(now.getFullYear(),now.getMonth()+1,1);render();});
  $('addButton').addEventListener('click',()=>openEditor(dateKey(new Date())));
  $('detailsButton').addEventListener('click',()=>{renderDetails();$('detailsDialog').showModal();});
  $('helpButton').addEventListener('click',()=>$('helpDialog').showModal());
  document.querySelectorAll('[data-close]').forEach((button)=>button.addEventListener('click',()=>closeDialog(button.dataset.close)));
  document.querySelectorAll('.sheet-dialog').forEach((dialog)=>dialog.addEventListener('click',(event)=>{if(event.target===dialog)dialog.close();}));
  ['hours','rate','multiplier'].forEach((id)=>$(id).addEventListener('input',updatePreview));
  $('entryForm').addEventListener('submit',(event)=>{
    event.preventDefault(); const key=$('entryDate').value;
    if(!key){showToast('请先选择日期');return;}
    entries[key]={shift:selectedShift,hours:selectedShift==='休息'?0:Math.max(0,Number($('hours').value)||0),rate:Math.max(0,Number($('rate').value)||0),multiplier:Math.max(0,Number($('multiplier').value)||0),note:$('note').value.trim()};
    persist();closeDialog('entryDialog');showToast('记录已保存');
  });
  $('deleteButton').addEventListener('click',()=>{if(!editingKey)return;delete entries[editingKey];persist();closeDialog('entryDialog');showToast('记录已删除');});
  if('serviceWorker' in navigator && location.protocol==='https:') window.addEventListener('load',()=>navigator.serviceWorker.register('./sw.js').catch(()=>{}));
  render();
})();
