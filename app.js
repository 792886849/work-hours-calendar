(() => {
  'use strict';
  const KEY = 'work-hours.pwa.entries.v1';
  const BACKUP_APP = 'work-hours-calendar';
  const BACKUP_VERSION = 2;
  const DATE_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;
  const DAILY_NORMAL_HOURS = 8;
  const DEFAULT_HOURS = 8;
  const HOUR_OPTIONS = Array.from({length: 49}, (_, i) => i / 2);
  const shifts = ['白班', '夜班', '早班', '中班', '晚班', '休息'];
  const colors = {白班:'day',夜班:'night',早班:'early',中班:'middle',晚班:'late',休息:'rest'};
  const HOLIDAYS = window.WORK_HOLIDAYS || {};
  const formatLunar = window.LunarCalendar ? window.LunarCalendar.format : () => '';
  const $ = (id) => document.getElementById(id);
  const dateKey = (date) => `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`;
  const parseDate = (key) => { const [y,m,d] = key.split('-').map(Number); return new Date(y,m-1,d,12); };
  const monthLabel = new Intl.DateTimeFormat('zh-CN',{year:'numeric',month:'long'});
  const weekdayLabels = ['日','一','二','三','四','五','六'];
  const isIOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  let now = new Date(); now = new Date(now.getFullYear(),now.getMonth(),1);
  let entries = load();
  let selectedShift = '白班';
  let editingKey = null;
  let pendingImport = null;
  let toastTimer;
  let pickerYear = now.getFullYear();
  let monthChanging = false;
  let monthAnimationTimer = null;
  const MONTH_ANIMATION_CLASSES = ['slide-out-left', 'slide-out-right', 'slide-in-from-right', 'slide-in-from-left'];

  function load(){ try { const value = JSON.parse(localStorage.getItem(KEY) || '{}'); return value && typeof value === 'object' && !Array.isArray(value) ? value : {}; } catch { return {}; } }
  function persist(){ try { localStorage.setItem(KEY,JSON.stringify(entries)); render(); return true; } catch { showToast('保存失败，请检查浏览器存储空间'); return false; } }
  function formatHours(value){ return (Number(value)||0).toLocaleString('zh-CN',{maximumFractionDigits:2}); }
  function escapeHTML(value){ return String(value??'').replace(/[&<>"']/g,(ch)=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch])); }

  function dayInfo(key){
    const holiday = HOLIDAYS[key];
    if (holiday) {
      if (!holiday.off) return { kind: 'adjustedWorkday', name: holiday.name, label: '调休上班' };
      if (holiday.statutory) return { kind: 'statutory', name: holiday.name, label: `法定节假日·${holiday.name}` };
      return { kind: 'holidayRest', name: holiday.name, label: `${holiday.name}假期` };
    }
    const dow = parseDate(key).getDay();
    if (dow === 0 || dow === 6) return { kind: 'weekend', name: '周末', label: '周末' };
    return { kind: 'workday', name: '', label: '工作日' };
  }

  function monthStats(year, monthIndex){
    const prefix = `${year}-${String(monthIndex+1).padStart(2,'0')}-`;
    const stats = { total: 0, normal: 0, ot15: 0, ot2: 0, ot3: 0, overtime: 0 };
    Object.keys(entries).forEach((key) => {
      if (!key.startsWith(prefix)) return;
      const item = entries[key];
      if (!item || item.shift === '休息') return;
      const hours = Math.max(0, Number(item.hours) || 0);
      if (!hours) return;
      stats.total += hours;
      const kind = dayInfo(key).kind;
      if (kind === 'statutory') { stats.ot3 += hours; return; }
      if (kind === 'weekend' || kind === 'holidayRest') { stats.ot2 += hours; return; }
      const normal = Math.min(hours, DAILY_NORMAL_HOURS);
      stats.normal += normal;
      stats.ot15 += Math.max(0, hours - normal);
    });
    stats.overtime = stats.ot15 + stats.ot2 + stats.ot3;
    return stats;
  }

  function render(){
    $('monthTitle').textContent = monthLabel.format(now);
    $('weekdays').innerHTML = weekdayLabels.map((x)=>`<div>${x}</div>`).join('');
    const first = new Date(now.getFullYear(),now.getMonth(),1);
    const offset = first.getDay();
    const count = new Date(now.getFullYear(),now.getMonth()+1,0).getDate();
    const todayKey = dateKey(new Date());
    const cells = [];
    for(let i=0;i<offset;i++) cells.push('<div class="day-cell empty"></div>');
    for(let day=1;day<=count;day++){
      const date = new Date(now.getFullYear(),now.getMonth(),day);
      const key = dateKey(date), item = entries[key], today = key === todayKey;
      const info = dayInfo(key);
      const hasNote = !!(item && typeof item.note === 'string' && item.note.trim());
      let cls = 'day-cell';
      if(today) cls += ' today';
      if(info.kind === 'statutory') cls += ' statutory';
      else if(info.kind === 'holidayRest') cls += ' holiday';
      else if(info.kind === 'weekend') cls += ' weekend';
      else if(info.kind === 'adjustedWorkday') cls += ' adjusted-workday';
      const lunarText = formatLunar(date.getFullYear(), date.getMonth() + 1, day);
      let content = `<div class="day-head"><span class="day-number${hasNote?' has-note':''}">${day}</span><span class="lunar-date">${escapeHTML(lunarText)}</span></div>`;
      if(info.kind === 'statutory') content += `<span class="day-tag statutory">${escapeHTML(info.name)}</span>`;
      else if(info.kind === 'holidayRest') content += `<span class="day-tag holiday">${escapeHTML(info.name)}</span>`;
      else if(info.kind === 'weekend') content += `<span class="day-tag weekend">周末</span>`;
      else if(info.kind === 'adjustedWorkday') content += `<span class="day-tag work">班</span>`;
      if(item){
        const kind = colors[item.shift] || 'day';
        content += `<span class="shift-label shift-${kind}">${escapeHTML(item.shift)}</span>`;
        if(item.shift !== '休息') content += `<span class="hours-label shift-${kind}">${formatHours(item.hours)}h</span>`;
      }
      const aria = `${key}，${info.label}${item?`，${item.shift}，${formatHours(item.hours)}小时`:''}${hasNote?`，备注：${item.note}`:''}`;
      cells.push(`<button class="${cls}" data-day="${key}" aria-label="${escapeHTML(aria)}">${content}</button>`);
    }
    $('daysGrid').innerHTML = cells.join('');
    $('daysGrid').querySelectorAll('[data-day]').forEach((button)=>button.addEventListener('click',()=>openEditor(button.dataset.day)));
    const stats = monthStats(now.getFullYear(), now.getMonth());
    $('totalOvertime').textContent = `${formatHours(stats.overtime)} h`;
    $('totalHours').textContent = `${formatHours(stats.total)} h`;
  }

  function defaultShiftFor(key){
    const previous = Object.keys(entries)
      .filter((date)=>date < key && entries[date] && shifts.includes(entries[date].shift))
      .sort()
      .slice(-3);
    if(previous.length === 3){
      const shift = entries[previous[0]].shift;
      if(previous.every((date)=>entries[date].shift === shift)) return shift;
    }
    return '白班';
  }
  function renderHoursOptions(value){
    const numeric = Number(value);
    const hasValue = value !== '' && value !== null && value !== undefined && Number.isFinite(numeric) && numeric >= 0;
    const options = HOUR_OPTIONS.slice();
    if(hasValue && !options.includes(numeric)){ options.push(numeric); options.sort((a,b)=>a-b); }
    $('hours').innerHTML = options.map((h)=>`<option value="${h}">${h}</option>`).join('');
    $('hours').value = String(hasValue ? numeric : DEFAULT_HOURS);
  }
  function openEditor(key){
    editingKey = key; const item = entries[key];
    $('editorTitle').textContent = item ? '修改记录' : '记录工时';
    $('entryDate').value = key;
    selectedShift = item && shifts.includes(item.shift) ? item.shift : defaultShiftFor(key);
    renderHoursOptions(item ? item.hours : DEFAULT_HOURS);
    $('note').value = item?.note || '';
    $('deleteButton').hidden = !item;
    renderShifts(); updateFields(); $('entryDialog').showModal();
  }
  function renderShifts(){ $('shiftGrid').innerHTML = shifts.map((shift)=>`<button type="button" class="shift-option${shift===selectedShift?' selected':''}" data-shift="${shift}">${shift}</button>`).join(''); $('shiftGrid').querySelectorAll('[data-shift]').forEach((button)=>button.addEventListener('click',()=>{selectedShift=button.dataset.shift;renderShifts();updateFields();})); }
  function updateFields(){ $('hoursFields').hidden = selectedShift === '休息'; }
  function closeDialog(id){ $(id).close(); }
  function showToast(message){ const toast=$('toast');toast.textContent=message;toast.classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>toast.classList.remove('show'),2800); }

  function renderMonthPicker(){
    $('pickerYear').textContent = `${pickerYear}年`;
    const actual = new Date();
    $('monthGrid').innerHTML = Array.from({length:12},(_,m)=>{
      const selected = pickerYear === now.getFullYear() && m === now.getMonth();
      const current = pickerYear === actual.getFullYear() && m === actual.getMonth();
      return `<button type="button" class="month-option${selected?' selected':''}${current?' current':''}" data-month="${m}" aria-label="${pickerYear}年${m+1}月${selected?'，当前查看':''}">${m+1}月</button>`;
    }).join('');
    $('monthGrid').querySelectorAll('[data-month]').forEach((button)=>button.addEventListener('click',()=>{
      now = new Date(pickerYear, Number(button.dataset.month), 1);
      closeDialog('monthDialog');
      render();
    }));
  }
  function openMonthPicker(){ pickerYear = now.getFullYear(); renderMonthPicker(); $('monthDialog').showModal(); }
  function moveMonth(amount, animate = true){
    if (monthChanging) return;
    const grid = $('daysGrid');
    const reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!animate || reduceMotion) {
      now = new Date(now.getFullYear(), now.getMonth() + amount, 1);
      render();
      return;
    }
    monthChanging = true;
    clearTimeout(monthAnimationTimer);
    grid.classList.remove(...MONTH_ANIMATION_CLASSES);
    const outClass = amount > 0 ? 'slide-out-left' : 'slide-out-right';
    const inClass = amount > 0 ? 'slide-in-from-right' : 'slide-in-from-left';
    grid.style.pointerEvents = 'none';
    grid.classList.add(outClass);
    monthAnimationTimer = setTimeout(() => {
      grid.classList.remove(outClass);
      now = new Date(now.getFullYear(), now.getMonth() + amount, 1);
      render();
      grid.classList.add(inClass);
      monthAnimationTimer = setTimeout(() => {
        grid.classList.remove(inClass);
        grid.style.pointerEvents = '';
        monthChanging = false;
      }, 190);
    }, 110);
  }
  function setupSwipe(){
    const area = document.querySelector('.calendar');
    let start = null;
    let mouseDown = false;
    let suppressUntil = 0;
    const finish = (x, y) => {
      if (!start) return;
      const dx = x - start.x, dy = y - start.y;
      start = null;
      if (Math.abs(dx) >= 45 && Math.abs(dx) > Math.abs(dy) * 1.4) {
        suppressUntil = Date.now() + 400;
        moveMonth(dx < 0 ? 1 : -1);
      }
    };
    area.addEventListener('touchstart', (event) => {
      if (event.touches.length === 1) start = { x: event.touches[0].clientX, y: event.touches[0].clientY };
      else start = null;
    }, { passive: true });
    area.addEventListener('touchend', (event) => {
      if (!start || !event.changedTouches.length) return;
      finish(event.changedTouches[0].clientX, event.changedTouches[0].clientY);
    }, { passive: true });
    area.addEventListener('touchcancel', () => { start = null; });
    area.addEventListener('mousedown', (event) => {
      if (event.button !== 0) return;
      mouseDown = true;
      start = { x: event.clientX, y: event.clientY };
    });
    window.addEventListener('mouseup', (event) => {
      if (!mouseDown) return;
      mouseDown = false;
      finish(event.clientX, event.clientY);
    });
    area.addEventListener('click', (event) => {
      if (Date.now() < suppressUntil) { event.preventDefault(); event.stopPropagation(); }
    }, true);
  }

  function renderDetails(){
    const stats = monthStats(now.getFullYear(), now.getMonth());
    $('detailsTitle').textContent = `${monthLabel.format(now)}明细`;
    $('detailsOt15').textContent = `${formatHours(stats.ot15)} h`;
    $('detailsOt2').textContent = `${formatHours(stats.ot2)} h`;
    $('detailsOt3').textContent = `${formatHours(stats.ot3)} h`;
    const prefix = `${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}-`;
    const rows = Object.entries(entries).filter(([key])=>key.startsWith(prefix)).sort(([a],[b])=>b.localeCompare(a));
    $('detailsList').innerHTML = rows.length ? rows.map(([key,item])=>{
      const date = parseDate(key); const label = new Intl.DateTimeFormat('zh-CN',{month:'numeric',day:'numeric',weekday:'short'}).format(date);
      const info = dayInfo(key);
      const holidayTag = info.kind === 'statutory' || info.kind === 'holidayRest' ? `<span class="detail-tag">${escapeHTML(info.name)}</span>` : '';
      const hours = item.shift === '休息' ? '休息' : `${formatHours(item.hours)} 小时`;
      return `<div class="detail-row" data-detail-day="${key}"><div class="detail-main"><div class="detail-date">${label} · ${escapeHTML(item.shift)}${holidayTag}</div><div class="detail-note">${escapeHTML(item.note||'')}</div></div><div class="detail-side"><strong>${hours}</strong></div></div>`;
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
    const hours = Number(raw.hours);
    if (!Number.isFinite(hours)) return null;
    const updatedAt = Number(raw.updatedAt);
    return {
      shift: raw.shift,
      hours: raw.shift === '休息' ? 0 : Math.max(0, hours),
      note: typeof raw.note === 'string' ? raw.note.trim() : '',
      updatedAt: Number.isFinite(updatedAt) ? Math.max(0, updatedAt) : 0
    };
  }
  function buildBackup(monthKey) {
    const sorted = {};
    Object.keys(entries).sort().forEach((key) => {
      if (!isValidDateKey(key)) return;
      if (monthKey && !key.startsWith(`${monthKey}-`)) return;
      const item = normalizeEntry(entries[key]);
      if (item) sorted[key] = item;
    });
    return { app: BACKUP_APP, version: BACKUP_VERSION, exportedAt: new Date().toISOString(), entries: sorted };
  }
  function renderExportMonths(){
    const select = $('exportMonth');
    if (!select) return;
    const previous = select.value;
    const counts = {};
    Object.keys(entries).forEach((key) => {
      if (!isValidDateKey(key)) return;
      const monthKey = key.slice(0, 7);
      counts[monthKey] = (counts[monthKey] || 0) + 1;
    });
    const months = Object.keys(counts).sort().reverse();
    const total = months.reduce((sum, monthKey) => sum + counts[monthKey], 0);
    select.innerHTML = `<option value="all">全部月份（共 ${total} 条）</option>` + months.map((monthKey) => `<option value="${monthKey}">${monthKey.slice(0,4)}年${Number(monthKey.slice(5,7))}月（${counts[monthKey]} 条）</option>`).join('');
    select.value = previous && Array.from(select.options).some((option) => option.value === previous) ? previous : 'all';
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
    const selected = $('exportMonth') ? $('exportMonth').value : 'all';
    const monthKey = selected && selected !== 'all' ? selected : '';
    const backup = buildBackup(monthKey);
    const count = Object.keys(backup.entries).length;
    if (!count) { showToast(monthKey ? '所选月份没有可导出的记录' : '还没有可导出的记录'); return; }
    const filename = monthKey ? `工时日历备份-${monthKey}.json` : `工时日历备份-${dateKey(new Date())}.json`;
    const text = JSON.stringify(backup, null, 2);
    const file = new File([text], filename, { type: 'application/json' });
    if (isIOS && navigator.canShare && navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: monthKey ? `工时日历备份 ${monthKey.slice(0,4)}年${Number(monthKey.slice(5,7))}月` : '工时日历备份' });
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

  $('prevMonth').addEventListener('click',()=>moveMonth(-1));
  $('nextMonth').addEventListener('click',()=>moveMonth(1));
  $('monthButton').addEventListener('click',openMonthPicker);
  $('prevYear').addEventListener('click',()=>{pickerYear=Math.max(1900,pickerYear-1);renderMonthPicker();});
  $('nextYear').addEventListener('click',()=>{pickerYear=Math.min(2100,pickerYear+1);renderMonthPicker();});
  $('goTodayButton').addEventListener('click',()=>{const today=new Date();now=new Date(today.getFullYear(),today.getMonth(),1);closeDialog('monthDialog');render();});
  $('addButton').addEventListener('click',()=>openEditor(dateKey(new Date())));
  $('detailsButton').addEventListener('click',()=>{renderDetails();$('detailsDialog').showModal();});
  $('settingsButton').addEventListener('click',()=>{
    pendingImport = null;
    $('importPreview').hidden = true;
    const count = Object.keys(entries).length;
    $('backupStats').textContent = count ? `当前设备共有 ${count} 条记录` : '当前设备还没有工时记录';
    renderExportMonths();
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
  $('entryForm').addEventListener('submit',(event)=>{
    event.preventDefault(); const key=$('entryDate').value;
    if(!key){showToast('请先选择日期');return;}
    entries[key]={shift:selectedShift,hours:selectedShift==='休息'?0:Math.max(0,Number($('hours').value)||0),note:$('note').value.trim(),updatedAt:Date.now()};
    persist();closeDialog('entryDialog');showToast('记录已保存');
  });
  $('deleteButton').addEventListener('click',()=>{if(!editingKey)return;delete entries[editingKey];persist();closeDialog('entryDialog');showToast('记录已删除');});
  if('serviceWorker' in navigator && location.protocol==='https:') window.addEventListener('load',()=>navigator.serviceWorker.register('./sw.js',{updateViaCache:'none'}).then((registration)=>registration.update()).catch(()=>{}));
  setupSwipe();
  renderHoursOptions(DEFAULT_HOURS);
  render();
})();
