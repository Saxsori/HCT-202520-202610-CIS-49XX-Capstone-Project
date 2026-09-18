function tick() {
  const now = new Date();
  document.getElementById('clock').textContent = now.toTimeString().slice(0, 8);
}
tick();
setInterval(tick, 1000);

function updateGridStatus() {
  const totalProduced = 142;
  const totalConsumed = 128;
  const diff = totalProduced - totalConsumed;
  const statusEl = document.getElementById('grid-status');
  if (!statusEl) return; // element isn't in current markup, guard against null

  if (diff > 0) {
    statusEl.textContent = `↑ Surplus  +${diff} kWh`;
    statusEl.style.color = 'var(--primary)';
  } else if (diff < 0) {
    statusEl.textContent = `↓ Deficit  ${diff} kWh`;
    statusEl.style.color = 'var(--danger)';
  } else {
    statusEl.textContent = '⇌ Balanced  0 kWh';
    statusEl.style.color = 'var(--info)';
  }
}
updateGridStatus();