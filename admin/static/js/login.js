document.getElementById('loginBtn').addEventListener('click', handleLogin);

async function handleLogin() {
  const username = document.getElementById('username').value.trim();
  const password = document.getElementById('password').value.trim();
  const msg = document.getElementById('msg');

  try {
	const response = await fetch('/api/admin/login', {
		method: 'POST',
		credentials: 'include',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify({ username, password })
	});

    const data = await response.json();

    if (response.ok && data.success) {
      msg.className = 'message success';
      msg.textContent = '✓ Access granted. Redirecting to system dashboard…';
      setTimeout(() => window.location.href = '/admin/systemDashboard', 1500);
    } else {
      msg.className = 'message error';
      msg.textContent = '✗ ' + (data.detail || 'Invalid credentials.');
    }
  } catch (err) {
    msg.className = 'message error';
    msg.textContent = '✗ Server error. Please try again.';
  }
}