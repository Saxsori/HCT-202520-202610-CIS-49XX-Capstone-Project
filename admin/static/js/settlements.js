(() => {
	const select = document.getElementById('range-select');
	const customInputs = document.querySelectorAll('.custom-only');
	const toggle = () => customInputs.forEach(el => (el.hidden = select.value !== 'custom'));
	select.addEventListener('change', toggle);
	toggle();

	const el = document.getElementById('chart-data');
	if (!el || !window.Chart) return;
	const d = JSON.parse(el.textContent);

	const css = getComputedStyle(document.documentElement);
	const primary = css.getPropertyValue('--primary').trim() || '#6366f1';
	const colors = { sold: '#16a34a', bought: '#2563eb', import: '#dc2626', export: '#16a34a', curtail: '#d97706' };

	const options = stacked => ({
		responsive: true,
		maintainAspectRatio: false,
		plugins: { legend: { position: 'bottom' } },
		scales: {
			x: { stacked, ticks: { maxRotation: 0, autoSkip: true } },
			y: { stacked, beginAtZero: true, title: { display: true, text: 'kWh' } },
		},
	});

	new Chart(document.getElementById('trade-chart'), {
		type: 'bar',
		data: {
			labels: d.labels,
			datasets: d.household
			? [{ label: 'Sold', data: d.sold, backgroundColor: colors.sold },
				{ label: 'Bought', data: d.bought, backgroundColor: colors.bought }]
			: [{ label: 'P2P energy', data: d.energy, backgroundColor: primary }],
		},
		options: options(false),
	});

	new Chart(document.getElementById('grid-chart'), {
		type: 'bar',
		data: {
			labels: d.labels,
			datasets: [
			{ label: 'Import', data: d.grid_import, backgroundColor: colors.import },
			{ label: 'Export', data: d.grid_export, backgroundColor: colors.export },
			{ label: 'Curtail', data: d.grid_curtail, backgroundColor: colors.curtail },
			],
		},
		options: options(true),
	});
})();