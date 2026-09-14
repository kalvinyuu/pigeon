import { useSignal } from '@preact/signals';
import { route } from 'preact-router';
import { register } from '../stores/auth';
import './Auth.css';

function RegisterPage() {
  const email = useSignal('');
  const password = useSignal('');
  const name = useSignal('');
  const error = useSignal('');
  const loading = useSignal(false);

  const handleSubmit = async (e: Event) => {
    e.preventDefault();
    error.value = '';
    loading.value = true;
    try {
      await register(email.value, password.value, name.value);
      route('/');
    } catch {
      error.value = 'Registration failed. Try again.';
    } finally {
      loading.value = false;
    }
  };

  return (
    <div class="auth-page">
      <div class="auth-card">
        <h1>Pigeon</h1>
        <p class="subtitle">Create your account</p>
        {error.value && <div class="error">{error}</div>}
        <form onSubmit={handleSubmit}>
          <div class="form-group">
            <label>Name</label>
            <input type="text" value={name} onInput={(e) => name.value = (e.target as HTMLInputElement).value} required />
          </div>
          <div class="form-group">
            <label>Email</label>
            <input type="email" value={email} onInput={(e) => email.value = (e.target as HTMLInputElement).value} required />
          </div>
          <div class="form-group">
            <label>Password</label>
            <input type="password" value={password} onInput={(e) => password.value = (e.target as HTMLInputElement).value} required minLength={8} />
          </div>
          <button type="submit" disabled={loading.value}>
            {loading.value ? 'Creating account...' : 'Create Account'}
          </button>
        </form>
        <p class="auth-link">
          Already have an account? <a href="/login" onClick={(e) => { e.preventDefault(); route('/login'); }}>Sign in</a>
        </p>
      </div>
    </div>
  );
}

export default RegisterPage;
