import { route, Router } from 'preact-router';
import { user, authLoading, logout } from '../stores/auth';
import { searchInput, searchQuery } from '../lib/search';
import { pluginNav } from '../plugins/registry';
import './Layout.css';

function Layout({ children }: any) {
  if (authLoading.value) {
    return <div class="layout"><div class="loading">Loading...</div></div>;
  }

  if (!user.value) {
    route('/login');
    return null;
  }

  const currentUser = user.value;

  const handleLogout = async () => {
    await logout();
    route('/login');
  };

  return (
    <div class="layout">
      <aside class="sidebar">
        <div class="logo">
          <h1>Pigeon</h1>
        </div>
        <button class="compose-btn" onClick={() => route('/compose')}>
          Compose
        </button>
        <input
          class="search-input"
          type="search"
          placeholder="Search mail…"
          value={searchInput.value}
          onInput={(e) => (searchInput.value = (e.target as HTMLInputElement).value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              searchQuery.value = searchInput.value;
              route('/search');
            }
          }}
        />
        <nav class="nav">
          <a href="/inbox" class={location.pathname === '/' || location.pathname.startsWith('/inbox') ? 'active' : ''} onClick={(e) => { e.preventDefault(); route('/inbox'); }}>
            <span class="icon">📥</span> Inbox
          </a>
          <a href="/sent" class={location.pathname.startsWith('/sent') ? 'active' : ''} onClick={(e) => { e.preventDefault(); route('/sent'); }}>
            <span class="icon">📤</span> Sent
          </a>
          <a href="/drafts" class={location.pathname.startsWith('/drafts') ? 'active' : ''} onClick={(e) => { e.preventDefault(); route('/drafts'); }}>
            <span class="icon">📝</span> Drafts
          </a>
          <a href="/trash" class={location.pathname.startsWith('/trash') ? 'active' : ''} onClick={(e) => { e.preventDefault(); route('/trash'); }}>
            <span class="icon">🗑️</span> Trash
          </a>
          <div class="nav-divider"></div>
          <a href="/chat" class={location.pathname.startsWith('/chat') ? 'active' : ''} onClick={(e) => { e.preventDefault(); route('/chat'); }}>
            <span class="icon">💬</span> Chat
          </a>
          <a href="/notes" class={location.pathname.startsWith('/notes') ? 'active' : ''} onClick={(e) => { e.preventDefault(); route('/notes'); }}>
            <span class="icon">📝</span> Notes
          </a>
          <a href="/todos" class={location.pathname.startsWith('/todos') ? 'active' : ''} onClick={(e) => { e.preventDefault(); route('/todos'); }}>
            <span class="icon">✅</span> Todos
          </a>
          <a href="/calendar" class={location.pathname.startsWith('/calendar') ? 'active' : ''} onClick={(e) => { e.preventDefault(); route('/calendar'); }}>
            <span class="icon">📅</span> Calendar
          </a>
          {pluginNav.map((item) => (
            <a
              key={item.path}
              href={item.path}
              class={location.pathname.startsWith(item.path) ? 'active' : ''}
              onClick={(e) => { e.preventDefault(); route(item.path); }}
            >
              {item.icon && <span class="icon">{item.icon}</span>} {item.label}
            </a>
          ))}
          <a href="/settings" class={location.pathname.startsWith('/settings') ? 'active' : ''} onClick={(e) => { e.preventDefault(); route('/settings'); }}>
            <span class="icon">⚙️</span> Settings
          </a>
        </nav>
        <div class="user-section">
          <div class="user-info">
            <span class="avatar">{currentUser?.name?.[0] || currentUser?.email?.[0] || '?'}</span>
            <span class="email">{currentUser?.email}</span>
          </div>
          <button onClick={handleLogout} class="logout-btn">Logout</button>
        </div>
      </aside>
      <main class="main-content">
        <Router>{children}</Router>
      </main>
    </div>
  );
}

export default Layout;
