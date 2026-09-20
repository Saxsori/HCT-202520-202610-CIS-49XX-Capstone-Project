function tick() {
  const now = new Date();
  const clockEl = document.getElementById('clock');
  if (clockEl) clockEl.textContent = now.toTimeString().slice(0, 8);
}
tick();
setInterval(tick, 1000);

//  Avatar dropdown 
const avatarMenu = document.querySelector('.avatar-menu');
const avatarBtn = document.getElementById('avatarBtn');
const logoutBtn = document.getElementById('logoutBtn');

if (avatarMenu && avatarBtn) {
  avatarBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    const isOpen = avatarMenu.classList.toggle('open');
    avatarBtn.setAttribute('aria-expanded', isOpen);
  });

  document.addEventListener('click', (e) => {
    if (!avatarMenu.contains(e.target)) {
      avatarMenu.classList.remove('open');
      avatarBtn.setAttribute('aria-expanded', 'false');
    }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      avatarMenu.classList.remove('open');
      avatarBtn.setAttribute('aria-expanded', 'false');
    }
  });
}

if (logoutBtn) {
  logoutBtn.addEventListener('click', async () => {
    logoutBtn.disabled = true;
    try {
      await fetch('/api/admin/logout', { method: 'POST', credentials: 'include' });
    } finally {
      window.location.href = '/';
    }
  });
}