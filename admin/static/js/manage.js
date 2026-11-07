function initScatter() {
	const el = document.getElementById('scatter-data');
	const canvas = document.getElementById('scatter-chart');
	if (!el || !canvas || !window.Chart) return;
	const points = JSON.parse(el.textContent);
	if (!points.length) return;

	const colors = { prosumer: '#16a34a', consumer: '#2563eb', other: '#9ca3af' };
	const names  = { prosumer: 'Prosumer', consumer: 'Consumer', other: 'Unregistered' };
	const max = Math.max(...points.map(p => Math.max(p.x, p.y))) * 1.05;
	const grid = { color: 'rgba(128,128,128,.15)' };

	const datasets = ['prosumer', 'consumer', 'other']
		.map(g => ({ label: names[g], data: points.filter(p => p.group === g),
					backgroundColor: colors[g], pointRadius: 5, pointHoverRadius: 8 }))
		.filter(ds => ds.data.length);

	// y = x reference line: on it, a household generates exactly what it consumes
	datasets.push({ type: 'line', label: 'Self-sufficient (y = x)',
					data: [{ x: 0, y: 0 }, { x: max, y: max }],
					borderColor: 'rgba(128,128,128,.8)', borderDash: [6, 4], borderWidth: 1.5, pointRadius: 0 });

	new Chart(canvas, {
		type: 'scatter',
		data: { datasets },
		options: {
			responsive: true, maintainAspectRatio: false,
			plugins: {
				legend: { position: 'bottom' },
				tooltip: {
				filter: item => item.raw.name,    // no tooltip on the reference line
				callbacks: { label: c => `${c.raw.name} (${c.raw.id}): used ${c.raw.x} kWh, generated ${c.raw.y} kWh` },
				},
			},
			scales: {
				x: { beginAtZero: true, max, title: { display: true, text: 'Consumption (kWh)' }, grid },
				y: { beginAtZero: true, max, title: { display: true, text: 'Generation (kWh)' }, grid },
			},
		},
	});
}
initScatter();