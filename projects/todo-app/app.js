/* ================================================
   TASKFLOW — app.js
   Vanilla JavaScript — no frameworks, no libraries
   
   ARCHITECTURE:
   ┌─────────────────────────────────────────────┐
   │  STATE (tasks array + currentFilter)         │
   │       ↓                                      │
   │  ACTIONS (addTask, deleteTask, toggleTask)   │
   │       ↓                                      │
   │  STORAGE (saveToStorage, loadFromStorage)    │
   │       ↓                                      │
   │  RENDER  (renderTasks → DOM updates)         │
   └─────────────────────────────────────────────┘
   
   Data flows in ONE direction:
   User action → update state → save to storage → re-render
   ================================================ */

'use strict'; // catch common JS mistakes early

/* -----------------------------------------------
   1. STATE
   Single source of truth for the entire application.
   Never mutate this directly — always go through
   the action functions below.
----------------------------------------------- */
let tasks = [];          // array of task objects
let currentFilter = 'all'; // 'all' | 'active' | 'completed'

/* Shape of a task object:
   {
     id:          string   — unique identifier (timestamp-based)
     text:        string   — the task description
     completed:   boolean  — completion status
     createdAt:   string   — human-readable time string
   }
*/

/* -----------------------------------------------
   2. DOM REFERENCES
   Grab all elements once at startup.
   Avoids repeated querySelector calls inside loops.
----------------------------------------------- */
const taskInput     = document.getElementById('taskInput');
const addBtn        = document.getElementById('addBtn');
const taskList      = document.getElementById('taskList');
const errorMessage  = document.getElementById('errorMessage');
const emptyState    = document.getElementById('emptyState');
const activeCount   = document.getElementById('activeCount');
const charCount     = document.getElementById('charCount');
const clearBtn      = document.getElementById('clearCompleted');
const filterBtns    = document.querySelectorAll('.filter-btn');

/* -----------------------------------------------
   3. STORAGE UTILITIES
   Handles reading/writing to localStorage.
   localStorage only stores strings, so we
   JSON.stringify on save and JSON.parse on load.
----------------------------------------------- */

const STORAGE_KEY = 'taskflow_tasks';

/**
 * Persist the current tasks array to localStorage.
 * Called every time state changes.
 */
function saveToStorage() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(tasks));
}

/**
 * Load tasks from localStorage on page load.
 * Returns an empty array if nothing is saved yet.
 */
function loadFromStorage() {
  const stored = localStorage.getItem(STORAGE_KEY);
  // If stored is null (first visit), return empty array
  // JSON.parse converts the string back into an array of objects
  return stored ? JSON.parse(stored) : [];
}

/* -----------------------------------------------
   4. VALIDATION
   Checks the input before allowing a task to be added.
   Returns: { valid: boolean, message: string }
----------------------------------------------- */

/**
 * Validate the input value.
 * Checks for: empty string, whitespace-only, duplicate.
 */
function validateInput(value) {
  const trimmed = value.trim();

  if (trimmed.length === 0) {
    return { valid: false, message: '⚠ Task cannot be empty.' };
  }

  // Case-insensitive duplicate check
  const isDuplicate = tasks.some(
    task => task.text.toLowerCase() === trimmed.toLowerCase()
  );

  if (isDuplicate) {
    return { valid: false, message: '⚠ This task already exists.' };
  }

  return { valid: true, message: '' };
}

/* -----------------------------------------------
   5. ERROR DISPLAY
----------------------------------------------- */

/**
 * Show an error message below the input.
 * Auto-clears after 3 seconds.
 */
function showError(message) {
  errorMessage.textContent = message;
  errorMessage.classList.add('visible');
  taskInput.classList.add('is-error');

  // Auto-dismiss after 3s
  setTimeout(clearError, 3000);
}

function clearError() {
  errorMessage.classList.remove('visible');
  taskInput.classList.remove('is-error');
}

/* -----------------------------------------------
   6. TASK ACTIONS
   Each action:
   1. Mutates the `tasks` array
   2. Calls saveToStorage()
   3. Calls renderTasks()
----------------------------------------------- */

/**
 * ADD TASK
 * Creates a new task object and pushes it to the array.
 */
function addTask() {
  const rawValue = taskInput.value;
  const validation = validateInput(rawValue);

  if (!validation.valid) {
    showError(validation.message);
    return; // stop here — don't add the task
  }

  clearError();

  // Build the task object
  const newTask = {
    id:        'task_' + Date.now(),   // unique ID using current timestamp
    text:      rawValue.trim(),
    completed: false,
    createdAt: formatTime(new Date())  // e.g. "14:32"
  };

  // Add to the front of the array so newest tasks appear at top
  tasks.unshift(newTask);

  saveToStorage();
  renderTasks();

  // Reset the input field
  taskInput.value = '';
  updateCharCount('');
  taskInput.focus();
}

/**
 * DELETE TASK
 * Removes a task from the array by its ID.
 * Uses Array.filter() to create a new array without the target task.
 */
function deleteTask(id) {
  // Find the list item element to animate it out
  const listItem = taskList.querySelector(`[data-id="${id}"]`);

  if (listItem) {
    // Trigger exit animation first
    listItem.classList.add('exiting');

    // Wait for animation to finish, then remove from state + re-render
    // The timeout matches the CSS transition duration (--t-slow = 0.45s)
    setTimeout(() => {
      tasks = tasks.filter(task => task.id !== id);
      saveToStorage();
      renderTasks();
    }, 380);
  }
}

/**
 * TOGGLE COMPLETION
 * Flips the `completed` boolean for a given task ID.
 * Uses Array.map() to return a new array with the updated task.
 */
function toggleTask(id) {
  tasks = tasks.map(task => {
    if (task.id === id) {
      return { ...task, completed: !task.completed }; // spread + override
    }
    return task; // other tasks stay unchanged
  });

  saveToStorage();
  renderTasks();
}

/**
 * CLEAR COMPLETED
 * Removes all tasks where completed === true.
 */
function clearCompleted() {
  // Animate all completed items out before removing
  const completedItems = taskList.querySelectorAll('.task-item.is-completed');
  completedItems.forEach(item => item.classList.add('exiting'));

  setTimeout(() => {
    tasks = tasks.filter(task => !task.completed);
    saveToStorage();
    renderTasks();
  }, 380);
}

/* -----------------------------------------------
   7. FILTER LOGIC
   Filters the tasks array based on currentFilter.
   Does NOT mutate the original array — just returns a view.
----------------------------------------------- */

/**
 * Returns a filtered copy of the tasks array.
 * The original `tasks` array is always the full list.
 */
function getFilteredTasks() {
  switch (currentFilter) {
    case 'active':
      return tasks.filter(task => !task.completed);
    case 'completed':
      return tasks.filter(task => task.completed);
    default: // 'all'
      return tasks;
  }
}

/* -----------------------------------------------
   8. RENDER
   The ONLY function that touches the DOM.
   Called after every state change.
   Rebuilds the visible task list from scratch.
----------------------------------------------- */

/**
 * Main render function.
 * Clears the task list and re-renders from current state.
 */
function renderTasks() {
  const filtered = getFilteredTasks();

  // Clear existing DOM nodes
  taskList.innerHTML = '';

  // Show/hide empty state
  if (filtered.length === 0) {
    emptyState.classList.add('visible');
  } else {
    emptyState.classList.remove('visible');
  }

  // Update the counter (active tasks only, regardless of filter)
  updateCounter();

  // Show/hide "Clear done" button
  const hasCompleted = tasks.some(task => task.completed);
  clearBtn.classList.toggle('visible', hasCompleted);

  // Build and append each task item
  filtered.forEach(task => {
    const listItem = createTaskElement(task);
    taskList.appendChild(listItem);

    // Trigger entrance animation:
    // We add 'entering' (opacity 0) BEFORE appending,
    // then remove it immediately so CSS transition fires.
    // requestAnimationFrame ensures the browser has painted
    // the initial state before we remove the class.
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        listItem.classList.remove('entering');
      });
    });
  });
}

/**
 * Creates a single task <li> DOM element.
 * Returns the element WITHOUT appending it.
 * Keeps renderTasks() clean and readable.
 */
function createTaskElement(task) {
  const li = document.createElement('li');
  li.className = 'task-item entering'; // 'entering' triggers animation
  li.setAttribute('data-id', task.id); // used to find element by ID later

  // Apply completed style if needed
  if (task.completed) {
    li.classList.add('is-completed');
  }

  // ---- CHECKBOX BUTTON ----
  const checkbox = document.createElement('button');
  checkbox.className = 'task-checkbox-btn';
  checkbox.setAttribute('aria-label', task.completed ? 'Mark as active' : 'Mark as completed');
  checkbox.addEventListener('click', () => toggleTask(task.id));

  // ---- TASK TEXT ----
  const text = document.createElement('span');
  text.className = 'task-text';
  text.textContent = task.text;

  // ---- TIMESTAMP ----
  const meta = document.createElement('span');
  meta.className = 'task-meta';
  meta.textContent = task.createdAt;

  // ---- DELETE BUTTON ----
  const deleteBtn = document.createElement('button');
  deleteBtn.className = 'task-delete-btn';
  deleteBtn.setAttribute('aria-label', `Delete task: ${task.text}`);
  deleteBtn.innerHTML = '&times;'; // × symbol
  deleteBtn.addEventListener('click', () => deleteTask(task.id));

  // Assemble the list item
  li.appendChild(checkbox);
  li.appendChild(text);
  li.appendChild(meta);
  li.appendChild(deleteBtn);

  return li;
}

/* -----------------------------------------------
   9. COUNTER UPDATE
----------------------------------------------- */

/**
 * Updates the "N remaining" counter in the header.
 * Triggers a quick pop animation on change.
 */
function updateCounter() {
  const activeTaskCount = tasks.filter(task => !task.completed).length;
  const current = activeCount.textContent;

  if (String(activeTaskCount) !== current) {
    activeCount.textContent = activeTaskCount;
    // Pop animation: remove + re-add class
    activeCount.classList.remove('counter-pop');
    void activeCount.offsetWidth; // force reflow to restart animation
    activeCount.classList.add('counter-pop');
  }
}

/* -----------------------------------------------
   10. CHARACTER COUNTER
----------------------------------------------- */

/**
 * Updates the character count display next to the input.
 * Highlights in red when approaching the 120-char limit.
 */
function updateCharCount(value) {
  const len = value.length;
  charCount.textContent = `${len} / 120`;
  charCount.classList.toggle('near-limit', len > 100);
}

/* -----------------------------------------------
   11. HELPERS
----------------------------------------------- */

/**
 * Format a Date object into a short time string.
 * e.g. new Date() → "14:32"
 */
function formatTime(date) {
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

/* -----------------------------------------------
   12. EVENT LISTENERS
----------------------------------------------- */

// --- Add task via button click ---
addBtn.addEventListener('click', addTask);

// --- Add task via Enter key ---
taskInput.addEventListener('keydown', (event) => {
  if (event.key === 'Enter') {
    addTask();
  }
  // Clear error as soon as user starts typing again
  if (errorMessage.classList.contains('visible')) {
    clearError();
  }
});

// --- Character counter: updates live as user types ---
taskInput.addEventListener('input', (event) => {
  updateCharCount(event.target.value);
});

// --- Filter buttons ---
filterBtns.forEach(btn => {
  btn.addEventListener('click', () => {
    // Update state
    currentFilter = btn.dataset.filter;

    // Update active class on buttons
    filterBtns.forEach(b => b.classList.remove('active'));
    btn.classList.add('active');

    // Re-render with new filter
    renderTasks();
  });
});

// --- Clear completed button ---
clearBtn.addEventListener('click', clearCompleted);

/* -----------------------------------------------
   13. INITIALIZATION
   Runs once when the page loads.
   Loads tasks from localStorage and renders.
----------------------------------------------- */

function init() {
  tasks = loadFromStorage();
  renderTasks();
}

// Entry point
init();
