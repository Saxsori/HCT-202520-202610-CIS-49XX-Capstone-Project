(() => {
	const search = document.getElementById('hh-search');
	const rows = [...document.querySelectorAll('#hh-rows tr[data-search]')];
	const empty = document.getElementById('hh-empty');
	const state = { type: 'all', status: 'all' };

	function apply() {
	const q = search.value.trim().toLowerCase();
	let visible = 0;
	for (const tr of rows) {
		const show =
		(state.type === 'all' || tr.dataset.type === state.type) &&
		(state.status === 'all' || tr.dataset.status === state.status) &&
		tr.dataset.search.includes(q);
		tr.hidden = !show;
		if (show) visible++;
	}
	empty.hidden = visible > 0 || rows.length === 0;
	}

	search.addEventListener('input', apply);
	document.querySelectorAll('.chips[data-filter]').forEach(group => {
		group.addEventListener('click', e => {
			const btn = e.target.closest('.chip');
			if (!btn) return;
			state[group.dataset.filter] = btn.dataset.value;
			group.querySelectorAll('.chip').forEach(c => c.classList.toggle('active', c === btn));
			apply();
		});
	});
})();