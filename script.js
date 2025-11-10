// Constants
const TASKS_KEY = 'agenda_tasks_v1';
const PAGE_CONTENT_KEY = 'agenda_page_content_v1';

// App state
const state = {
  calYear: null,
  calMonth: null, // 0-based
  selected: null, // 'YYYY-MM-DD'
  filter: 'all',
  currentList: 'all',
  activeTag: null, // New state for active tag filter
};

// DOM Ready
document.addEventListener('DOMContentLoaded', () => {
  initState();
  bindUI();
  bindSidebarLists();
  bindTagFilters(); // Bind tag filter clicks
  bindBulkActions();
  loadPageContent();
  enablePageEditing();
  renderCalendar();
  renderTasks();
  const yearElement = document.getElementById('year');
  if (yearElement) {
    yearElement.textContent = new Date().getFullYear();
  }
});

// --- Page Content Persistence ---
function loadPageContent() {
  try {
    const raw = localStorage.getItem(PAGE_CONTENT_KEY);
    if (!raw) return;
    const map = JSON.parse(raw);
    Object.keys(map).forEach(key => {
      const el = document.querySelector(`[data-editable="${key}"]`);
      if (el) el.textContent = map[key];
    });
  } catch (e) {
    console.error('Failed to load page content:', e);
  }
}

function savePageContent(key, value) {
  try {
    const raw = localStorage.getItem(PAGE_CONTENT_KEY);
    const map = raw ? JSON.parse(raw) : {};
    map[key] = value;
    localStorage.setItem(PAGE_CONTENT_KEY, JSON.stringify(map));
  } catch (e) {
    console.error('Failed to save page content:', e);
  }
}

function enablePageEditing() {
  document.querySelectorAll('[data-editable]').forEach(el => {
    el.addEventListener('dblclick', () => {
      el.setAttribute('contenteditable', 'true');
      el.classList.add('editing');
      el.focus();
      el.dataset._original = el.textContent;
    });

    el.addEventListener('blur', () => {
      if (!el.hasAttribute('contenteditable')) return;
      el.removeAttribute('contenteditable');
      el.classList.remove('editing');
      savePageContent(el.dataset.editable, el.textContent.trim());
    });

    el.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter') {
        ev.preventDefault();
        el.blur();
      } else if (ev.key === 'Escape') {
        el.textContent = el.dataset._original || el.textContent;
        el.blur();
      }
    });
  });
}

// --- App Initialization ---
function initState() {
  const today = new Date();
  state.calYear = today.getFullYear();
  state.calMonth = today.getMonth();
  state.selected = formatDate(today);
}

function bindUI() {
  const taskForm = document.getElementById('task-form');
  const taskInput = document.getElementById('task-input');
  const tagSelect = document.getElementById('task-tag');
  if (taskForm) {
    taskForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const text = taskInput.value && taskInput.value.trim();
      const tag = tagSelect ? tagSelect.value : '';
      if (!text) return;
      addTask({ text, due: state.selected, tag });
      taskInput.value = '';
      taskInput.focus();
    });
  }

  document.getElementById('prev-month')?.addEventListener('click', () => changeMonth(-1));
  document.getElementById('next-month')?.addEventListener('click', () => changeMonth(1));

  document.querySelectorAll('.filter').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.filter').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      state.filter = btn.dataset.filter || 'all';
      renderTasks();
    });
  });
}

function bindSidebarLists() {
  document.querySelectorAll('.lists [data-list]').forEach(li => {
    li.addEventListener('click', () => {
      document.querySelectorAll('.lists [data-list]').forEach(x => x.classList.remove('active'));
      li.classList.add('active');
      state.currentList = li.dataset.list || 'all';
      renderTasks();
    });
  });
}

function bindTagFilters() {
  document.querySelectorAll('.tags [data-tag]').forEach(li => {
    li.addEventListener('click', () => {
      if (li.classList.contains('active')) {
        li.classList.remove('active');
        state.activeTag = null;
      } else {
        document.querySelectorAll('.tags [data-tag]').forEach(x => x.classList.remove('active'));
        li.classList.add('active');
        state.activeTag = li.dataset.tag;
      }
      renderTasks();
    });
  });
}

// --- Bulk actions (clear tasks, clear tags, remove empty tasks) ---
function bindBulkActions(){
  const clearAllBtn = document.getElementById('clear-all-btn');
  const clearTagsBtn = document.getElementById('clear-tags-btn');
  const removeEmptyBtn = document.getElementById('remove-empty-btn');

  clearAllBtn?.addEventListener('click', ()=>{
    if(!confirm('Clear ALL tasks? This cannot be undone.')) return;
    localStorage.removeItem(TASKS_KEY);
    renderTasks(); renderCalendar(); updateSidebarCounts();
  });

  clearTagsBtn?.addEventListener('click', ()=>{
    if(!confirm('Remove tags from ALL tasks?')) return;
    const tasks = loadTasks().map(t=>({ ...t, tags: [] }));
    saveTasks(tasks); renderTasks(); renderCalendar();
  });

  removeEmptyBtn?.addEventListener('click', ()=>{
    if(!confirm('Remove tasks with empty text?')) return;
    const tasks = loadTasks().filter(t=> (t.text && t.text.trim().length>0));
    saveTasks(tasks); renderTasks(); renderCalendar(); updateSidebarCounts();
  });
}

// update the small badges in the sidebar to show counts per list
function updateSidebarCounts(){
  const tasks = loadTasks();
  const counts = tasks.reduce((acc,t)=>{ acc[t.list] = (acc[t.list]||0)+1; acc['all']=(acc['all']||0)+1; return acc; },{});
  document.querySelectorAll('.lists [data-list]').forEach(li=>{
    const key = li.dataset.list || 'all';
    const badge = li.querySelector('.badge');
    if(badge) badge.textContent = counts[key] || 0;
  });
}

// --- Calendar Logic ---
function changeMonth(delta) {
  state.calMonth += delta;
  if (state.calMonth < 0) {
    state.calMonth = 11;
    state.calYear -= 1;
  }
  if (state.calMonth > 11) {
    state.calMonth = 0;
    state.calYear += 1;
  }
  renderCalendar();
}

function renderCalendar() {
  const root = document.getElementById('calendar-root');
  const monthLabel = document.getElementById('month-label');
  if (!root || !monthLabel) return;

  root.innerHTML = '';
  const { calYear: year, calMonth: month } = state;
  const first = new Date(year, month, 1);
  const startDay = first.getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();

  const months = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  monthLabel.textContent = `${months[month]} ${year}`;

  const weekdays = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
  weekdays.forEach(w => {
    const el = document.createElement('div');
    el.className = 'day day-header';
    el.textContent = w;
    root.appendChild(el);
  });

  for (let i = 0; i < startDay; i++) {
    const el = document.createElement('div');
    el.className = 'day';
    el.innerHTML = '&nbsp;';
    root.appendChild(el);
  }

  for (let d = 1; d <= daysInMonth; d++) {
    const dateObj = new Date(year, month, d);
    const dateStr = formatDate(dateObj);
    const el = document.createElement('div');
    el.className = 'day';
    el.textContent = d;
    el.dataset.date = dateStr;

    if (dateStr === formatDate(new Date())) el.classList.add('today');
    if (dateStr === state.selected) el.classList.add('selected');

    if (hasTasksOn(dateStr)) {
      el.classList.add('has-events');
      const dot = document.createElement('span');
      dot.className = 'dot';
      el.appendChild(dot);
    }

    el.addEventListener('click', () => {
      state.selected = dateStr;
      updateSelectedHeader();
      renderCalendar();
      renderTasks();
    });
    root.appendChild(el);
  }
  updateSelectedHeader();
}

function updateSelectedHeader() {
  const el = document.getElementById('selected-date');
  if (!el) return;
  const d = parseDate(state.selected);
  const opts = { weekday: 'long', month: 'long', day: 'numeric' };
  el.textContent = d.toLocaleDateString(undefined, opts);
}

// --- Task Management (CRUD) ---
function loadTasks() {
  try {
    const raw = localStorage.getItem(TASKS_KEY);
    const arr = raw ? JSON.parse(raw) : [];
    return arr.map(t => ({
      ...t,
      due: t.due === 'today' ? formatDate(new Date()) : (t.due === 'tomorrow' ? formatDate(addDays(new Date(), 1)) : t.due),
      list: t.list || 'all',
      tags: t.tags || [],
    }));
  } catch (e) {
    console.error('Failed to load tasks:', e);
    return [];
  }
}

function saveTasks(list) {
  try {
    localStorage.setItem(TASKS_KEY, JSON.stringify(list));
  } catch (e) {
    console.error('Failed to save tasks:', e);
  }
}

function parseTags(text) {
  return text.split(' ').filter(word => word.startsWith('#')).map(tag => tag.substring(1));
}

function capitalizeTag(t){
  if(!t) return '';
  return t.charAt(0).toUpperCase() + t.slice(1);
}

function formatDateDisplay(dateStr){
  if(!dateStr) return '';
  const d = parseDate(dateStr);
  const opts = { day: 'numeric', month: 'short', year: 'numeric' };
  return d.toLocaleDateString(undefined, opts);
}

function addTask({ text, due }) {
  const list = loadTasks();
  const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const tags = parseTags(text);
  // if a tag selector was passed as part of the payload, merge it
  const explicitTag = (typeof arguments[0] === 'object' && arguments[0].tag) ? arguments[0].tag : '';
  if (explicitTag && !tags.includes(explicitTag)) tags.unshift(explicitTag);
  list.push({ id, text, completed: false, due, list: state.currentList || 'all', tags });
  saveTasks(list);
  renderTasks();
  renderCalendar(); // To show dot for new task
}

function updateTask(id, patch) {
  const list = loadTasks();
  const index = list.findIndex(t => t.id === id);
  if (index === -1) return;
  const updatedTask = { ...list[index], ...patch };
  // If text changed, recompute tags from inline hashtags; if explicit tags were provided, use them
  if (patch.text) {
    updatedTask.tags = parseTags(patch.text);
  }
  if (patch.tags) {
    // patch.tags expected to be an array
    updatedTask.tags = Array.isArray(patch.tags) ? patch.tags : [patch.tags];
  }
  list[index] = updatedTask;
  saveTasks(list);
  renderTasks();
}

function deleteTask(id) {
  let list = loadTasks();
  list = list.filter(t => t.id !== id);
  saveTasks(list);
  renderTasks();
  renderCalendar(); // To remove dot if last task on a date is deleted
}

function renderTasks() {
  const tasks = loadTasks();
  const mainRoot = document.getElementById('task-list');
  const upcomingRoot = document.getElementById('tomorrow-list');
  if (!mainRoot || !upcomingRoot) return;

  mainRoot.innerHTML = '';
  upcomingRoot.innerHTML = '';

  const upcomingTasks = [];
  tasks.forEach(task => {
    if (!passesList(task) || !passesTagFilter(task)) return;

    if (task.due === state.selected) {
      if (passesFilter(task)) {
        mainRoot.appendChild(createTaskNode(task));
      }
    } else if (task.due > state.selected && daysBetween(state.selected, task.due) <= 7) {
      upcomingTasks.push(task);
    }
  });

  upcomingTasks.sort((a, b) => a.due.localeCompare(b.due));
  upcomingTasks.forEach(t => upcomingRoot.appendChild(createTaskNode(t)));

  updateFilterCounts(tasks);
  updateSidebarCounts();
}

function createTaskNode(task) {
  const li = document.createElement('li');
  li.className = task.completed ? 'task-item completed' : 'task-item';

  const label = document.createElement('label');
  const checkbox = document.createElement('input');
  checkbox.type = 'checkbox';
  checkbox.checked = !!task.completed;
  checkbox.addEventListener('change', () => updateTask(task.id, { completed: checkbox.checked }));

  const span = document.createElement('span');
  span.innerHTML = task.text.replace(/#(\w+)/g, '<span class="task-tag">#$1</span>');
  span.className = 'task-text';
  if (task.completed) span.style.textDecoration = 'line-through';

  // show explicit tag badge (first tag) if present
  if (task.tags && task.tags.length > 0) {
    const tb = document.createElement('span');
    tb.className = `tag-badge ${task.tags[0]}`;
    tb.textContent = capitalizeTag(task.tags[0]);
    label.appendChild(tb);
  }

  label.appendChild(checkbox);
  label.appendChild(span);

  // show due date meta
  const dateMeta = document.createElement('span');
  dateMeta.className = 'task-meta-date';
  dateMeta.textContent = formatDateDisplay(task.due);
  label.appendChild(dateMeta);

  const actions = document.createElement('div');
  actions.className = 'task-actions';

  const editBtn = document.createElement('button');
  editBtn.className = 'btn-icon btn-edit';
  editBtn.title = 'Edit Task';
  editBtn.innerHTML = '✏️';
  editBtn.setAttribute('aria-label', `Edit task: ${task.text}`);
  editBtn.addEventListener('click', () => enterEditMode(task, span, editBtn));

  const delBtn = document.createElement('button');
  delBtn.className = 'btn-icon btn-delete';
  delBtn.title = 'Delete Task';
  delBtn.innerHTML = '🗑️';
  delBtn.setAttribute('aria-label', `Delete task: ${task.text}`);
  delBtn.addEventListener('click', () => {
    if (confirm('Are you sure you want to delete this task?')) {
      deleteTask(task.id);
    }
  });

  actions.appendChild(editBtn);
  actions.appendChild(delBtn);

  li.appendChild(label);
  li.appendChild(actions);

  span.addEventListener('dblclick', () => enterEditMode(task, span, editBtn));
  return li;
}

function enterEditMode(task, textNode, editBtn) {
  const li = editBtn.closest('li');
  if (!li) return;

  const input = document.createElement('input');
  input.type = 'text';
  input.value = task.text;
  input.className = 'edit-task-input';

  const originalLabel = li.querySelector('label');
  // replace text node (span) with input and add a tag select for editing
  originalLabel.replaceChild(input, textNode);
  const editTagSelect = document.createElement('select');
  editTagSelect.className = 'edit-tag-select';
  ['','important','critical','backlog'].forEach(v=>{
    const opt = document.createElement('option'); opt.value = v; opt.textContent = v ? capitalizeTag(v) : 'No tag';
    editTagSelect.appendChild(opt);
  });
  editTagSelect.value = (task.tags && task.tags[0]) ? task.tags[0] : '';
  originalLabel.insertBefore(editTagSelect, input.nextSibling);
  editBtn.disabled = true;

  const onSave = () => {
    const newValue = input.value.trim();
    if (newValue) {
      const newTag = editTagSelect ? editTagSelect.value : '';
      const tags = [];
      if (newTag) tags.push(newTag);
      // also preserve hashtags in the text
      const parsed = parseTags(newValue);
      parsed.forEach(t=>{ if(!tags.includes(t)) tags.push(t); });
      updateTask(task.id, { text: newValue, tags });
    } else {
      alert('Task text cannot be empty.');
      renderTasks(); // Re-render to restore original state
    }
  };

  const onCancel = () => {
    renderTasks(); // Re-render to cancel edit
  };

  input.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter') {
      ev.preventDefault();
      onSave();
    } else if (ev.key === 'Escape') {
      ev.preventDefault();
      onCancel();
    }
  });

  input.addEventListener('blur', onSave);
  input.focus();
  input.select();
}

// --- Filtering and Counts ---
function passesFilter(task) {
  if (state.filter === 'all') return true;
  if (state.filter === 'active') return !task.completed;
  if (state.filter === 'completed') return !!task.completed;
  return true;
}

function passesList(task) {
  if (!state.currentList || state.currentList === 'all') return true;
  return task.list === state.currentList;
}

function passesTagFilter(task) {
  if (!state.activeTag) return true;
  return task.tags.includes(state.activeTag);
}

function updateFilterCounts(list) {
  const filteredList = list.filter(task => passesList(task) && passesTagFilter(task));
  const all = filteredList.length;
  const completed = filteredList.filter(t => t.completed).length;
  const active = all - completed;

  document.querySelector('.filter[data-filter="all"]').textContent = `All (${all})`;
  document.querySelector('.filter[data-filter="active"]').textContent = `Active (${active})`;
  document.querySelector('.filter[data-filter="completed"]').textContent = `Completed (${completed})`;
}

// --- Utilities ---
function formatDate(d) {
  const dt = new Date(d);
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const day = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function parseDate(s) {
  return new Date(`${s}T00:00:00`);
}

function addDays(d, n) {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
}

function daysBetween(aStr, bStr) {
  const a = parseDate(aStr);
  const b = parseDate(bStr);
  const ms = b - a;
  return Math.round(ms / (1000 * 60 * 60 * 24));
}

function hasTasksOn(dateStr) {
  const list = loadTasks();
  return list.some(t => t.due === dateStr && passesList(t) && passesTagFilter(t));
}


