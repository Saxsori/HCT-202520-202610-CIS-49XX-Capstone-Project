const searchInput = document.getElementById('hh-search');
const filterButtons = document.querySelectorAll('.filter-btn');
const rows = document.querySelectorAll('.hh-table tbody tr');
const visibleCount = document.getElementById('hh-visible');
const emptyState = document.getElementById('hh-empty');

let activeType = 'all';

function applyFilters() {
  const query = searchInput.value.trim().toLowerCase();
  let shown = 0;

  rows.forEach(row => {
    const matchesId = !query || row.dataset.id.includes(query);
    const matchesType = activeType === 'all' || row.dataset.type === activeType;
    const visible = matchesId && matchesType;
    row.hidden = !visible;
    if (visible) shown++;
  });

  visibleCount.textContent = shown;
  emptyState.hidden = shown > 0;
}

filterButtons.forEach(btn => {
  btn.addEventListener('click', () => {
    activeType = btn.dataset.type;
    filterButtons.forEach(b => b.classList.toggle('active', b === btn));
    applyFilters();
  });
});

searchInput.addEventListener('input', applyFilters);
