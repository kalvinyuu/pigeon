import { useSignal } from '@preact/signals';
import { route } from 'preact-router';
import { login } from '../stores/auth';
import './Auth.css';

function LoginPage() {
  const email = useSignal('');
  const password = useSignal('');
  const error = useSignal('');
  const loading = useSignal(false);

  const handleSubmit = async (e: Event) => {
    e.preventDefault();
    error.value = '';
    loading.value = true;
    try {
      await login(email.value, password.value);
      route('/');
    } catch {
      error.value = 'Invalid email or password';
    } finally {
      loading.value = false;
    }
  };

  return (
    <div class="auth-page">
      <div class="auth-card">
        <h1>Pigeon</h1>
        <p class="subtitle">Sign in to your account</p>
        {error.value && <div class="error">{error}</div>}
        <form onSubmit={handleSubmit}>
          <div class="form-group">
            <label>Email</label>
            <input type="email" value={email} onInput={(e) => email.value = (e.target as HTMLInputElement).value} required />
          </div>
          <div class="form-group">
            <label>Password</label>
            <input type="password" value={password} onInput={(e) => password.value = (e.target as HTMLInputElement).value} required />
          </div>
          <button type="submit" disabled={loading.value}>
            {loading.value ? 'Signing in...' : 'Sign In'}
          </button>
        </form>
        <p class="auth-link">
          Don't have an account? <a href="/register" onClick={(e) => { e.preventDefault(); route('/register'); }}>Sign up</a>
        </p>
      </div>
    </div>
  );
}

export default LoginPage;
