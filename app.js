(() => {
  'use strict';
  const KEY = 'work-hours.pwa.entries.v1';
  const BACKUP_APP = 'work-hours-calendar';
  const BACKUP_VERSION = 1;
  const DATE_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;
  const shifts = ['白班', '夜班', '早班', '中班', '晚班', '休息'];
  const colors = {白班:'day',夜班:'night',早班:'early',中班:'middle',晚班:'late',休息:'rest'};
  const $ = (id) => document.getElementById(id);
  const dateKey = (date) => `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`;
  const parseDate = (key) => { const [y,m,d] = key.split('-').map(Number); return new Date(y,m-1,d,12); };
  const currency = (n) => `¥${(Number(n)||0).toFixed(2)}`;
  const monthLabel = new Intl.DateTimeFormat('zh-CN',{year:'numeric',month:'long'});
  const weekdayLabels = ['日','一','二','三','四','五','六'];
  const isIOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  let now = new Date(); now = new Date(now.getFullYear(),now.getMonth(),1);
  let entries = load();
  let selectedShift = '白班';
  let editingKey = null;
  let pendingImport = null;
  let toastTimer;

  function load(){ try { const value = JSON.parse(localStorage.getItem(KEY) || '{}'); return value && typeof value === 'object' && !Array.isArray(value) ? value : {}; } catch { return {}; } }
  function persist(){ try { localStorage.setItem(KEY,JSON.stringify(entries)); render(); return true; } catch { showToast('保存失败，请检查浏览器存储空间'); return false; } }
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

  function isValidDateKey(key) {
    if (!DATE_KEY_RE.test(key)) return false;
    const [y, m, d] = key.split('-').map(Number);
    const date = new Date(y, m - 1, d, 12);
    return date.getFullYear() === y && date.getMonth() === m - 1 && date.getDate() === d;
  }
  function normalizeEntry(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    if (!shifts.includes(raw.shift)) return null;
    const hours = Number(raw.hours), rate = Number(raw.rate), multiplier = Number(raw.multiplier);
    if (![hours, rate, multiplier].every(Number.isFinite)) return null;
    const updatedAt = Number(raw.updatedAt);
    return {
      shift: raw.shift,
      hours: raw.shift === '休息' ? 0 : Math.max(0, hours),
      rate: Math.max(0, rate),
      multiplier: Math.max(0, multiplier),
      note: typeof raw.note === 'string' ? raw.note.trim() : '',
      updatedAt: Number.isFinite(updatedAt) ? Math.max(0, updatedAt) : 0
    };
  }
  function buildBackup() {
    const sorted = {};
    Object.keys(entries).sort().forEach((key) => {
      if (!isValidDateKey(key)) return;
      const item = normalizeEntry(entries[key]);
      if (item) sorted[key] = item;
    });
    return { app: BACKUP_APP, version: BACKUP_VERSION, exportedAt: new Date().toISOString(), entries: sorted };
  }
  function parseBackup(text) {
    let data;
    try { data = JSON.parse(text); } catch { throw new Error('文件不是有效的 JSON 备份'); }
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('备份文件格式不正确');
    if (data.app && data.app !== BACKUP_APP) throw new Error('这不是工时日历的备份文件');
    if (Number(data.version) > BACKUP_VERSION) throw new Error('备份文件版本过新，请更新应用后再导入');
    const source = data.entries === undefined ? data : data.entries;
    if (!source || typeof source !== 'object' || Array.isArray(source)) throw new Error('备份文件里没有可导入的记录');
    const result = {};
    let skipped = 0;
    Object.keys(source).forEach((key) => {
      if (!isValidDateKey(key)) { skipped++; return; }
      const item = normalizeEntry(source[key]);
      if (!item) { skipped++; return; }
      result[key] = item;
    });
    const keys = Object.keys(result).sort();
    if (!keys.length) throw new Error(skipped ? '备份文件中的记录格式不正确' : '备份文件里没有可导入的记录');
    return { entries: result, count: keys.length, skipped, first: keys[0], last: keys[keys.length - 1] };
  }
  async function exportBackup() {
    const backup = buildBackup();
    const count = Object.keys(backup.entries).length;
    if (!count) { showToast('还没有可导出的记录'); return; }
    const filename = `工时日历备份-${dateKey(new Date())}.json`;
    const text = JSON.stringify(backup, null, 2);
    const file = new File([text], filename, { type: 'application/json' });
    if (isIOS && navigator.canShare && navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: '工时日历备份' });
        showToast(`已导出 ${count} 条记录`);
        return;
      } catch (error) {
        if (error && error.name === 'AbortError') return;
      }
    }
    const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.rel = 'noopener';
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
    showToast(`已导出 ${count} 条记录`);
  }
  async function handleImportFile(file) {
    try {
      if (file.size > 5 * 1024 * 1024) throw new Error('备份文件过大，无法导入');
      const parsed = parseBackup(await file.text());
      pendingImport = { ...parsed, fileName: file.name || '备份文件' };
      const range = parsed.first === parsed.last ? parsed.first : `${parsed.first} 至 ${parsed.last}`;
      $('importSummary').textContent = `${pendingImport.fileName} · ${parsed.count} 条记录（${range}）${parsed.skipped ? `，已忽略 ${parsed.skipped} 条无效记录` : ''}`;
      $('importPreview').hidden = false;
    } catch (error) {
      pendingImport = null;
      $('importPreview').hidden = true;
      showToast(error && error.message ? error.message : '导入失败，请检查备份文件');
    }
  }
  function applyImport(mode) {
    if (!pendingImport) return;
    const incoming = pendingImport.entries;
    let next, message;
    if (mode === 'overwrite') {
      next = {};
      Object.keys(incoming).forEach((key) => { next[key] = { ...incoming[key] }; });
      message = `已用备份覆盖当前记录，共 ${Object.keys(next).length} 条`;
    } else {
      next = { ...entries };
      let added = 0, updated = 0, kept = 0;
      Object.keys(incoming).forEach((key) => {
        const item = incoming[key];
        const current = entries[key];
        if (!current) { next[key] = { ...item }; added++; return; }
        const currentTime = Number(current.updatedAt) || 0;
        const incomingTime = Number(item.updatedAt) || 0;
        if (incomingTime >= currentTime) { next[key] = { ...item }; updated++; } else kept++;
      });
      message = `导入完成：新增 ${added} 条，更新 ${updated} 条${kept ? `，保留 ${kept} 条较新记录` : ''}`;
    }
    const previous = entries;
    entries = next;
    if (!persist()) { entries = previous; return; }
    pendingImport = null;
    $('importPreview').hidden = true;
    closeDialog('backupDialog');
    showToast(message);
  }

  $('prevMonth').addEventListener('click',()=>{now=new Date(now.getFullYear(),now.getMonth()-1,1);render();});
  $('nextMonth').addEventListener('click',()=>{now=new Date(now.getFullYear(),now.getMonth()+1,1);render();});
  $('addButton').addEventListener('click',()=>openEditor(dateKey(new Date())));
  $('detailsButton').addEventListener('click',()=>{renderDetails();$('detailsDialog').showModal();});
  $('helpButton').addEventListener('click',()=>$('helpDialog').showModal());
  $('settingsButton').addEventListener('click',()=>{
    pendingImport = null;
    $('importPreview').hidden = true;
    const count = Object.keys(entries).length;
    $('backupStats').textContent = count ? `当前设备共有 ${count} 条记录` : '当前设备还没有工时记录';
    $('backupDialog').showModal();
  });
  $('exportButton').addEventListener('click',exportBackup);
  $('importInput').addEventListener('change',(event)=>{
    const file = event.target.files && event.target.files[0];
    event.target.value = '';
    if (file) handleImportFile(file);
  });
  $('mergeImportButton').addEventListener('click',()=>applyImport('merge'));
  $('overwriteImportButton').addEventListener('click',()=>applyImport('overwrite'));
  $('cancelImportButton').addEventListener('click',()=>{pendingImport=null;$('importPreview').hidden=true;});
  document.querySelectorAll('[data-close]').forEach((button)=>button.addEventListener('click',()=>closeDialog(button.dataset.close)));
  document.querySelectorAll('.sheet-dialog').forEach((dialog)=>dialog.addEventListener('click',(event)=>{if(event.target===dialog)dialog.close();}));
  ['hours','rate','multiplier'].forEach((id)=>$(id).addEventListener('input',updatePreview));
  $('entryForm').addEventListener('submit',(event)=>{
    event.preventDefault(); const key=$('entryDate').value;
    if(!key){showToast('请先选择日期');return;}
    entries[key]={shift:selectedShift,hours:selectedShift==='休息'?0:Math.max(0,Number($('hours').value)||0),rate:Math.max(0,Number($('rate').value)||0),multiplier:Math.max(0,Number($('multiplier').value)||0),note:$('note').value.trim(),updatedAt:Date.now()};
    persist();closeDialog('entryDialog');showToast('记录已保存');
  });
  $('deleteButton').addEventListener('click',()=>{if(!editingKey)return;delete entries[editingKey];persist();closeDialog('entryDialog');showToast('记录已删除');});
  if('serviceWorker' in navigator && location.protocol==='https:') window.addEventListener('load',()=>navigator.serviceWorker.register('./sw.js').catch(()=>{}));
  render();
})();
