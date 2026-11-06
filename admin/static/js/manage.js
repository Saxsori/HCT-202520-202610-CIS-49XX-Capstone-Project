(() => {
	const search = document.getElementById('hh-search');
	const chips = document.getElementById('hh-chips');
	const rows = [...document.querySelectorAll('#hh-rows tr[data-search]')];
	const empty = document.getElementById('hh-empty');
	const show = (type === 'all' || tr.dataset.type === type) && tr.dataset.search.includes(q);
	let type = 'all';

	function apply() {
		const q = search.value.trim().toLowerCase();
		let visible = 0;
		for (const tr of rows) {
			const show = (type === 'all' || tr.dataset.type === type) && tr.dataset.id.includes(q);
			tr.hidden = !show;
			if (show) visible++;
		}
		empty.hidden = visible > 0 || rows.length === 0;
	}

	search.addEventListener('input', apply);
	chips.addEventListener('click', e => {
	const btn = e.target.closest('.chip');
		if (!btn) return;
		type = btn.dataset.type;
		chips.querySelectorAll('.chip').forEach(c => c.classList.toggle('active', c === btn));
		apply();
	});
})();