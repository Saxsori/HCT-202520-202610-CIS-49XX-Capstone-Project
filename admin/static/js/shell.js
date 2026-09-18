function tick() {
  const now = new Date();
  const clockEl = document.getElementById('clock');
  if (clockEl) clockEl.textContent = now.toTimeString().slice(0, 8);
}
tick();
setInterval(tick, 1000);
document.getElementById('adminAvatar')?.addEventListener('click', async () => {
	await fetch('/api/admin/logout', { method: 'POST', credentials: 'include' });
	window.location.href = '/';
});
