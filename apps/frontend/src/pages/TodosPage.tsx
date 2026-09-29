import { useSignal, useComputed } from '@preact/signals';
import { queryClient, useQuery } from '@shopg41/ui';
import { api, type Todo } from '../lib/api';

const RECURRENCE_OPTIONS = [
  { value: 'none', label: 'Once' },
  { value: 'hourly', label: 'Hourly' },
  { value: 'daily', label: 'Daily' },
  { value: 'weekly', label: 'Weekly' },
  { value: 'monthly', label: 'Monthly' },
  { value: 'custom', label: 'Custom' },
];

const DAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const FILTERS: { key: string; label: string }[] = [
  { key: '', label: 'All' },
  { key: 'today', label: 'Today' },
  { key: 'this_week', label: 'This Week' },
  { key: 'overdue', label: 'Overdue' },
  { key: 'done', label: 'Done' },
];

function formatDate(d: string | null): string {
  if (!d) return '';
  const date = new Date(d);
  const now = new Date();
  if (date.toDateString() === now.toDateString()) {
    return `Today ${date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
  }
  const tomorrow = new Date(now);
  tomorrow.setDate(tomorrow.getDate() + 1);
  if (date.toDateString() === tomorrow.toDateString()) return `Tomorrow ${date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
  return date.toLocaleDateString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}

function recurrenceLabel(todo: Todo): string {
  if (todo.recurrenceType === 'none') return '';
  if (todo.recurrenceType === 'custom') return `Every ${(todo.recurrenceDays || '').split(',').map(d => DAY_LABELS[parseInt(d)] || d).join(', ')}`;
  const interval = todo.recurrenceInterval > 1 ? todo.recurrenceInterval : '';
  return `Every ${interval} ${todo.recurrenceType}`.trim();
}

function TodosPage() {
  const filter = useSignal('');
  const showForm = useSignal(false);
  const editId = useSignal<string | null>(null);

  const title = useSignal('');
  const description = useSignal('');
  const priority = useSignal('medium');
  const dueDate = useSignal('');
  const recurrenceType = useSignal('none');
  const recurrenceInterval = useSignal(1);
  const recurrenceDays = useSignal<number[]>([]);

  const todosQuery = useQuery<Todo[]>(() => {
    const f = filter.value;
    return {
      queryKey: ['todos', f],
      queryFn: () =>
        f === 'done' ? api.todos(undefined, 'done') : api.todos((f as any) || undefined, 'pending'),
    };
  });
  const todos = useComputed(() => todosQuery.data.value ?? []);
  const loading = useComputed(() => todosQuery.isLoading.value);

  const resetForm = () => {
    title.value = '';
    description.value = '';
    priority.value = 'medium';
    dueDate.value = '';
    recurrenceType.value = 'none';
    recurrenceInterval.value = 1;
    recurrenceDays.value = [];
    editId.value = null;
  };

  const openCreate = () => {
    resetForm();
    showForm.value = true;
  };

  const openEdit = (todo: Todo) => {
    title.value = todo.title;
    description.value = todo.description || '';
    priority.value = todo.priority;
    dueDate.value = todo.dueDate ? todo.dueDate.slice(0, 16) : '';
    recurrenceType.value = todo.recurrenceType;
    recurrenceInterval.value = todo.recurrenceInterval;
    recurrenceDays.value = (todo.recurrenceDays || '').split(',').filter(Boolean).map(Number);
    editId.value = todo.id;
    showForm.value = true;
  };

  const saveTodo = async () => {
    if (!title.value.trim()) return;
    try {
      if (editId.value) {
        await api.patchTodo(editId.value, {
          title: title.value.trim(),
          description: description.value,
          priority: priority.value,
          dueDate: dueDate.value || null,
          recurrenceType: recurrenceType.value,
          recurrenceInterval: recurrenceInterval.value,
          recurrenceDays: recurrenceDays.value.length > 0 ? recurrenceDays.value.join(',') : null,
        });
      } else {
        await api.createTodo({
          title: title.value.trim(),
          description: description.value,
          priority: priority.value,
          dueDate: dueDate.value || undefined,
          recurrenceType: recurrenceType.value,
          recurrenceInterval: recurrenceInterval.value,
          recurrenceDays: recurrenceDays.value.length > 0 ? recurrenceDays.value.join(',') : undefined,
        });
      }
      resetForm();
      showForm.value = false;
      await queryClient.invalidateQueries({ queryKey: ['todos'] });
    } catch (e: any) {
      alert(e.message || 'Failed to save todo');
      console.error('Failed to save todo:', e);
    }
  };

  const toggleDone = async (todo: Todo) => {
    try {
      await api.patchTodo(todo.id, { status: todo.status === 'done' ? 'pending' : 'done' });
      await queryClient.invalidateQueries({ queryKey: ['todos'] });
    } catch (e) {
      console.error('Failed to toggle todo:', e);
    }
  };

  const deleteTodo = async (id: string) => {
    if (!confirm('Delete this todo?')) return;
    try {
      await api.deleteTodo(id);
      await queryClient.invalidateQueries({ queryKey: ['todos'] });
    } catch (e) {
      console.error('Failed to delete todo:', e);
    }
  };

  const toggleRecurrenceDay = (day: number) => {
    const current = recurrenceDays.value;
    recurrenceDays.value = current.includes(day) ? current.filter(d => d !== day) : [...current, day].sort();
  };

  const priorityColors: Record<string, string> = { low: 'var(--sg-color-text-muted)', medium: '#f59e0b', high: 'var(--sg-color-danger)' };

  return (
    <div class="todos-page">
      <div class="todos-header">
        <h2>Todos</h2>
        <button class="compose-btn" onClick={openCreate}>Add todo</button>
      </div>

      <div class="todos-filters">
        {FILTERS.map((f) => (
          <button
            key={f.key}
            class={`filter-btn ${filter.value === f.key ? 'active' : ''}`}
            aria-pressed={filter.value === f.key}
            onClick={() => filter.value = f.key}
          >
            {f.label}
          </button>
        ))}
      </div>

      {showForm.value && (
        <div class="todo-form">
          <input
            type="text"
            class="todo-form-title"
            aria-label="Todo title"
            placeholder="Todo title…"
            value={title}
            onInput={(e) => title.value = (e.target as HTMLInputElement).value}
            autoFocus
          />
          <textarea
            class="todo-form-desc"
            aria-label="Description"
            placeholder="Description (optional)…"
            value={description}
            rows={2}
            onInput={(e) => description.value = (e.target as HTMLTextAreaElement).value}
          />
          <div class="todo-form-row">
            <label>
              Priority
              <select value={priority} onChange={(e) => priority.value = (e.target as HTMLSelectElement).value}>
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
              </select>
            </label>
            <label>
              Due
              <input type="datetime-local" value={dueDate} onInput={(e) => dueDate.value = (e.target as HTMLInputElement).value} />
            </label>
            <label>
              Repeat
              <select value={recurrenceType} onChange={(e) => recurrenceType.value = (e.target as HTMLSelectElement).value}>
                {RECURRENCE_OPTIONS.map(o => (
                  <option key={o.value} value={o.value}>{o.label}</option>
                ))}
              </select>
            </label>
            {recurrenceType.value !== 'none' && recurrenceType.value !== 'custom' && (
              <label>
                Every
                <input
                  type="number"
                  min="1"
                  max="99"
                  style="width:60px"
                  value={recurrenceInterval}
                  onInput={(e) => recurrenceInterval.value = parseInt((e.target as HTMLInputElement).value) || 0}
                />
                {` ${recurrenceType.value}${recurrenceInterval.value > 1 ? 's' : ''}`}
              </label>
            )}
          </div>
          {recurrenceType.value === 'custom' && (
            <div class="todo-recurrence-days">
              {DAY_LABELS.map((label, idx) => (
                <button
                  key={idx}
                  class={`day-btn ${recurrenceDays.value.includes(idx) ? 'active' : ''}`}
                  aria-pressed={recurrenceDays.value.includes(idx)}
                  onClick={() => toggleRecurrenceDay(idx)}
                >
                  {label}
                </button>
              ))}
            </div>
          )}
          <div class="todo-form-actions">
            <button class="compose-btn" onClick={saveTodo} disabled={!title.value.trim()}>
              {editId.value ? 'Save' : 'Add'}
            </button>
            <button class="cancel-btn" onClick={() => { showForm.value = false; resetForm(); }}>Cancel</button>
          </div>
        </div>
      )}

      {loading.value ? (
        <div class="loading-state">Loading todos…</div>
      ) : todos.value.length === 0 ? (
        <div class="empty-state">
          <p>No todos here. Add one above!</p>
        </div>
      ) : (
        <div class="todos-list">
          {todos.value.map((todo) => (
            <div key={todo.id} class={`todo-item ${todo.status === 'done' ? 'done' : ''}`} style={{ borderLeftColor: priorityColors[todo.priority] }}>
              <input
                type="checkbox"
                class="todo-checkbox"
                aria-label={`Mark “${todo.title}” as ${todo.status === 'done' ? 'not done' : 'done'}`}
                checked={todo.status === 'done'}
                onChange={() => toggleDone(todo)}
              />
              <button type="button" class="todo-content" onClick={() => openEdit(todo)}>
                <span class="todo-title">{todo.title}</span>
                <div class="todo-meta">
                  {todo.dueDate && <span class="todo-due">{formatDate(todo.dueDate)}</span>}
                  {todo.recurrenceType !== 'none' && (
                    <span class="todo-recurrence" title={recurrenceLabel(todo)}>
                      🔁 {recurrenceLabel(todo)}
                    </span>
                  )}
                </div>
              </button>
              <button class="todo-delete" aria-label="Delete todo" onClick={() => deleteTodo(todo.id)}>
                ✕
              </button>
            </div>
          ))}
        </div>
      )}

      <style>{`
        .todos-page {
          max-width: 700px;
          margin: 0 auto;
          padding: 24px;
        }
        .todos-header {
          display: flex;
          justify-content: space-between;
          align-items: center;
          margin-bottom: 20px;
        }
        .todos-header h2 {
          margin: 0;
          font-size: 24px;
          color: var(--sg-color-text);
        }
        .compose-btn {
          background: var(--sg-color-primary);
          color: white;
          border: none;
          padding: 10px 20px;
          border-radius: 8px;
          font-weight: 600;
          cursor: pointer;
          font-size: 14px;
        }
        .compose-btn:disabled { opacity: 0.5; cursor: default; }

        .cancel-btn {
          background: var(--sg-color-border);
          color: var(--sg-color-text);
          border: none;
          padding: 10px 20px;
          border-radius: 8px;
          font-weight: 600;
          cursor: pointer;
          font-size: 14px;
        }

        .todos-filters {
          display: flex;
          gap: 6px;
          margin-bottom: 20px;
          flex-wrap: wrap;
        }
        .filter-btn {
          padding: 6px 14px;
          border: 1px solid var(--sg-color-border);
          border-radius: 20px;
          background: var(--sg-color-surface);
          font-size: 13px;
          cursor: pointer;
          color: var(--sg-color-text-muted);
          transition: all 0.15s;
        }
        .filter-btn:hover { border-color: var(--sg-color-primary); color: var(--sg-color-text); }
        .filter-btn.active {
          background: var(--sg-color-primary);
          color: white;
          border-color: var(--sg-color-primary);
        }

        .todo-form {
          background: var(--sg-color-surface);
          border: 1px solid var(--sg-color-border);
          border-radius: 12px;
          padding: 20px;
          margin-bottom: 20px;
        }
        .todo-form-title {
          width: 100%;
          border: none;
          font-size: 18px;
          font-weight: 600;
          padding: 4px 0;
          margin-bottom: 8px;
          outline: none;
          color: var(--sg-color-text);
        }
        .todo-form-title::placeholder { color: var(--sg-color-text-muted); }
        .todo-form-desc {
          width: 100%;
          border: 1px solid var(--sg-color-border);
          border-radius: 6px;
          padding: 8px 12px;
          font-size: 14px;
          resize: none;
          outline: none;
          color: var(--sg-color-text);
          font-family: inherit;
          margin-bottom: 12px;
        }
        .todo-form-desc:focus { border-color: var(--sg-color-primary); }
        .todo-form-row {
          display: flex;
          gap: 16px;
          flex-wrap: wrap;
          align-items: center;
          margin-bottom: 12px;
        }
        .todo-form-row label {
          font-size: 13px;
          color: var(--sg-color-text-muted);
          display: flex;
          align-items: center;
          gap: 6px;
        }
        .todo-form-row select,
        .todo-form-row input {
          border: 1px solid var(--sg-color-border);
          border-radius: 6px;
          padding: 6px 10px;
          font-size: 14px;
          outline: none;
        }
        .todo-form-row select:focus,
        .todo-form-row input:focus { border-color: var(--sg-color-primary); }

        .todo-recurrence-days {
          display: flex;
          gap: 4px;
          margin-bottom: 12px;
        }
        .day-btn {
          width: 38px;
          height: 32px;
          border: 1px solid var(--sg-color-border);
          border-radius: 6px;
          background: var(--sg-color-surface);
          font-size: 12px;
          cursor: pointer;
          color: var(--sg-color-text-muted);
        }
        .day-btn:hover { border-color: var(--sg-color-primary); }
        .day-btn.active { background: var(--sg-color-primary); color: white; border-color: var(--sg-color-primary); }

        .todo-form-actions {
          display: flex;
          justify-content: flex-end;
          gap: 8px;
          padding-top: 12px;
          border-top: 1px solid var(--sg-color-border);
        }

        .todos-list {
          display: flex;
          flex-direction: column;
          gap: 8px;
        }
        .todo-item {
          display: flex;
          align-items: flex-start;
          gap: 12px;
          padding: 14px 16px;
          background: var(--sg-color-surface);
          border: 1px solid var(--sg-color-border);
          border-left-width: 3px;
          border-radius: 8px;
          transition: border-color 0.15s;
        }
        .todo-item:hover { border-color: var(--sg-color-border-strong); }
        .todo-item.done .todo-title { text-decoration: line-through; color: var(--sg-color-text-muted); }

        .todo-checkbox {
          margin-top: 2px;
          width: 18px;
          height: 18px;
          accent-color: var(--sg-color-primary);
          cursor: pointer;
          flex-shrink: 0;
        }

        .todo-content {
          flex: 1;
          min-width: 0;
          cursor: pointer;
          background: none;
          border: none;
          padding: 0;
          text-align: left;
          font: inherit;
        }
        .todo-title {
          font-size: 15px;
          color: var(--sg-color-text);
          display: block;
          margin-bottom: 4px;
        }
        .todo-meta {
          display: flex;
          gap: 12px;
          flex-wrap: wrap;
        }
        .todo-due {
          font-size: 12px;
          color: var(--sg-color-text-muted);
        }
        .todo-recurrence {
          font-size: 12px;
          color: var(--sg-color-primary);
        }

        .todo-delete {
          border: none;
          background: none;
          color: var(--sg-color-border-strong);
          cursor: pointer;
          padding: 4px 6px;
          font-size: 14px;
          flex-shrink: 0;
          border-radius: 4px;
        }
        .todo-delete:hover { color: var(--sg-color-danger); background: var(--sg-color-surface-muted); }

        .loading-state, .empty-state {
          text-align: center;
          padding: 48px 0;
          color: var(--sg-color-text-muted);
          font-size: 15px;
        }
      `}</style>
    </div>
  );
}

export default TodosPage;
