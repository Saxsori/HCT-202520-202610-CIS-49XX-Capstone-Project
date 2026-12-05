#!/usr/bin/env python3
"""
End-to-end known-answer test: send known data to the energyhub, then verify InfluxDB against a reference model.
Scenario data comes from household_energy_processed.csv (best 24h prosumer/consumer window for the export cap,
filtered so the attestors accept every generation claim).
Usage:  python e2e.py				 setup + send + verify
		python e2e.py --verify-only   re-verify the last run (reads last_run.json)
		python e2e.py --skip-setup	skip wallet registration/approvals
"""
import argparse, csv, io, json, os, random, re, socket, sys, time, requests
from urllib.parse import urlparse
from eth_account import Account
from eth_account.messages import encode_defunct
from web3 import Web3
from web3.exceptions import TimeExhausted


################## DATASET SETTINGS ##################
# Defaults live here; a "dataset" key in config.json (same fields) overrides them.
DATASET = {
	"csv": "household_energy_processed.csv",   # path to the dataset
	"steps": 24,                               # hours in the test window
	"max_hourly_kwh": 15.0,
	"combine_consumers": True,                 # also try summing all zero-generation households into one consumer
	"min_gen_kwh": 0.1,                        # generation below this is treated as 0 (night/sensor noise)
	"max_ramp_ratio": 3.0,                     # attestors reject a claim that jumps too far from the previous one (3.0 passed, 7.07 was rejected)
	"max_gen_kwh": 4.0,                        # peak generation per step (4.0 is what the hand-made scenario proved safe)
	# realism rules: reject windows whose KPIs look cherry-picked or trivially small
	"min_baseline_curtail_kwh": 1.0,           # baseline curtailment must be material
	"min_curtail_reduction_pct": 50.0,         # P2P must clearly cut curtailment ...
	"max_curtail_reduction_pct": 95.0,         # ... but not eliminate it (100% looks unrealistic)
	"min_ssr_gain_pp": 10.0,                   # SSR must rise by at least this many percentage points
	"max_ssr_rel_increase_pct": 100.0,         # and not more than double (a 252% rise comes from a tiny baseline SSR)
}

# On-chain transaction settings (override with a "tx" key in config.json)
TX = {
	"receipt_timeout_seconds": 300,            # how long to wait for one transaction to be mined
	"base_fee_multiplier": 2,                  # maxFeePerGas = base_fee * multiplier + priority fee (headroom for base fee rises)
	"min_priority_fee_wei": 1_000_000_000,     # 1 gwei floor for the tip, some RPCs return 0
}


################## helper functions ##################
def _expand(text):
	"""
		Expand ${json:filename:key} and ${ENV_VAR:-default} references in the given text.
		this allows for dynamic configuration based on external JSON files and environment variables.
		Parameters:
		- text (str): The input text containing references to be expanded.
		for example _expand('{"address": "${json:contracts/contract-address.json:energy_token}"}') will replace the reference with the actual value from the JSON file.
		Returns:
		- str: The expanded text.
		methods:
		- json_ref: A function to replace ${json:filename:key} references.
		- env_ref: A function to replace ${ENV_VAR:-default} references.
	"""
	def json_ref(m):
		return str(json.load(open(m.group(1)))[m.group(2)])
	text = re.sub(r"\$\{json:([^:}]+):([^}]+)\}", json_ref, text)

	def env_ref(m):
		name, default = m.group(1), m.group(3)
		val = os.environ.get(name)
		if val is None or val == "":
			if default is None:
				sys.exit(f"[config] missing environment variable: {name}")
			return default
		return val
	return re.sub(r"\$\{([A-Za-z_][A-Za-z0-9_]*)(:-([^}]*))?\}", env_ref, text)


def _normalize_addresses():
	"""
		Normalize Ethereum addresses in the configuration to checksum format and verify that the private keys match the corresponding addresses.
		This function iterates through the households defined in the configuration and converts their addresses to checksum format using Web3.to_checksum_address.
	"""
	for role, household in CFG["households"].items():
		household["address"] = Web3.to_checksum_address(household["address"])
		if Account.from_key(household["private_key"]).address != household["address"]:
			sys.exit(f"[config] {role}: private key does not match address {household['address']}")
	for contract in ("energy_token", "payment_token", "settlement"):
		CFG["chain"][contract] = Web3.to_checksum_address(CFG["chain"][contract])


################## DATASET SCENARIO ##################
def _ramp_ok(pg, lim):
	"""
		True if every consecutive pair of generation claims (steps with generation > 0) stays within a factor of `lim`
		in both directions. The attestors reject a claim that jumps too far from the previous approved claim,
		and one rejection poisons every later claim, so a single steep step ruins the whole run.
	"""
	claims = [x for x in pg if x > 0]
	return all(1 / lim <= b / a <= lim for a, b in zip(claims, claims[1:]))


def select_scenario(csv_path, cap, steps, max_hourly=15.0, combine=True, min_gen=0.1, max_ramp=3.0, max_gen=4.0, rules=None):
	"""
		Pick the best consecutive-hour (prosumer, consumer) window from the household CSV and return a scenario dict:
		{"steps": N, "prosumer_consumption": [...], "prosumer_generation": [...], "consumer_consumption": [...]}
		Selection rules (deterministic, so --verify-only re-selects the same window):
		- prosumer: household whose max hourly surplus (generation - consumption) exceeds the export cap, no outlier values.
		- consumer: household with zero generation over the whole dataset (optionally all of them summed into one consumer).
		- window: `steps` consecutive hourly rows starting at 00:00 where all needed households have data.
		- generation below `min_gen` is set to 0; peak generation must be <= `max_gen`.
		- consecutive generation claims must stay within a factor of `max_ramp` (so the attestors accept them).
		- window must contain real solar generation (>= 4 hours), baseline curtailment > 0 and at least one P2P trade.
		- ranked by curtailment AVOIDED in kWh (baseline - P2P), then by baseline curtailment.
	"""
	import pandas as pd
	if not os.path.exists(csv_path):
		sys.exit(f"[dataset] file not found: {csv_path}")
	d = pd.read_csv(csv_path, parse_dates=["timestamp"])
	d = d[["timestamp", "household_id", "generation_kwh", "consumption_kwh"]].dropna()
	d = d[(d.generation_kwh >= 0) & (d.consumption_kwh >= 0)]
	gen = d.pivot_table(index="timestamp", columns="household_id", values="generation_kwh", aggfunc="first")
	con = d.pivot_table(index="timestamp", columns="household_id", values="consumption_kwh", aggfunc="first")

	net_max = (gen - con).max()
	prosumers = [h for h in gen.columns if net_max[h] > cap and gen[h].max() < max_hourly and con[h].max() < max_hourly]
	consumers = [h for h in gen.columns if gen[h].sum() == 0]
	groups = [[c] for c in consumers]
	if combine and len(consumers) > 1:
		groups.append(list(consumers))
	print(f"[dataset] prosumer candidates={prosumers} consumer candidates={['+'.join(g) for g in groups]}")

	def sim(pc, pg, cc):
		"""Same flow logic as model(): returns (baseline curtailment, P2P curtailment, traded kWh, baseline import, P2P import)."""
		cb = cp = tr = ib = ip = 0.0
		for c_p, g_p, c_c in zip(pc, pg, cc):
			pn = g_p - c_p
			trade = min(pn, c_c) if (pn > 0 and c_c > 0) else 0.0
			tr += trade
			if pn >= 0:
				cb += pn - min(pn, cap)
				left = pn - trade
				cp += left - min(left, cap)
			else:
				ib += -pn; ip += -pn
			ib += c_c; ip += c_c - trade
		return cb, cp, tr, ib, ip

	R = {**DATASET, **(rules or {})}
	best, n_valid = None, 0
	for p in prosumers:
		for grp in groups:
			ok = gen[p].notna() & con[p].notna()
			for c in grp:
				ok &= con[c].notna()
			idx = gen.index[ok]
			if len(idx) < steps: continue
			for s in idx[idx.hour == 0]:
				w = pd.date_range(s, periods=steps, freq="h")
				if not w.isin(idx).all(): continue
				pc, pg = con.loc[w, p].values, gen.loc[w, p].values.copy()
				cc = con.loc[w, grp].sum(axis=1).values
				pg[pg < min_gen] = 0.0
				if max(pc.max(), pg.max(), cc.max()) > max_hourly: continue
				if pg.max() > max_gen: continue
				if (pg > 0).sum() < 4 or cc.sum() == 0: continue
				if not _ramp_ok(pg, max_ramp): continue
				cb, cp, tr, ib, ip = sim(pc, pg, cc)
				if cb <= 0 or tr <= 0: continue
				dem = pc.sum() + cc.sum()
				sb, sp = 1 - ib / dem, 1 - ip / dem
				cred = (cb - cp) / cb * 100
				if sb <= 0: continue
				if cb < R["min_baseline_curtail_kwh"]: continue
				if not (R["min_curtail_reduction_pct"] <= cred <= R["max_curtail_reduction_pct"]): continue
				if (sp - sb) * 100 < R["min_ssr_gain_pp"] or (sp / sb - 1) * 100 > R["max_ssr_rel_increase_pct"]: continue
				n_valid += 1
				key = (cb - cp, cb)
				if best is None or key > best[0]:
					best = (key, p, "+".join(grp), s, cb, cp, tr, pc, pg, cc, sb, sp, ib, ip)
	if best is None:
		sys.exit(f"[dataset] no valid {steps}h window for export cap {cap} with min_gen={min_gen}, "
				 f"max_ramp={max_ramp}, max_gen={max_gen} and the realism rules. Relax min_curtail_reduction_pct / min_ssr_gain_pp or raise max_ramp_ratio.")
	_, p, c, s, cb, cp, tr, pc, pg, cc, sb, sp, ib, ip = best
	red = (cb - cp) / cb * 100
	print(f"[dataset] {n_valid} valid windows. Selected {p} (prosumer) -> {c} (consumer), start {s}: "
		  f"baseline curtailment={cb:.2f} kWh, p2p curtailment={cp:.2f} kWh "
		  f"(avoided {cb - cp:.2f} kWh, {red:.1f}%), SSR {sb:.3f} -> {sp:.3f} (+{(sp - sb) * 100:.1f} pp, +{(sp / sb - 1) * 100:.0f}%), "
		  f"CO2 -{(ib - ip) / ib * 100:.1f}%, traded={tr:.2f} kWh, "
		  f"{int((pg > 0).sum())} generation claims, peak {pg.max():.2f} kWh")
	r4 = lambda x: [round(float(v), 4) for v in x]
	return {"steps": steps, "prosumer_consumption": r4(pc), "prosumer_generation": r4(pg), "consumer_consumption": r4(cc), "start": str(s), "prosumer": p, "consumer": c}


def print_scenario(sc, cap):
	"""
		Print the selected scenario hour by hour with the reference model's expected result, so it can be copied into a report.
		Columns: prosumer consumption / generation / net, consumer consumption, energy traded P2P, prosumer export,
		prosumer curtailment with and without P2P, and total grid import with and without P2P. All values in kWh.
		The last line is a CSV block of the three input series.
	"""
	import pandas as pd
	pc, pg, cc = sc["prosumer_consumption"], sc["prosumer_generation"], sc["consumer_consumption"]
	hours = pd.date_range(sc["start"], periods=sc["steps"], freq="h")
	cols = ("P.cons", "P.gen", "P.net", "C.cons", "Traded", "P.export", "P.curt(P2P)", "P.curt(base)", "Import(P2P)", "Import(base)")
	print(f"\n[scenario] prosumer {sc['prosumer']} -> consumer {sc['consumer']}, {sc['steps']} steps from {sc['start']} (kWh per step)")
	print(f"{'hour (UTC)':<17}" + "".join(f"{c:>14}" for c in cols))
	tot = [0.0] * len(cols)
	for h, a, g, c in zip(hours, pc, pg, cc):
		pn = g - a
		trade = min(pn, c) if (pn > 0 and c > 0) else 0.0
		left = pn - trade if pn >= 0 else 0.0
		exp_ = min(left, cap)
		cur_p2p = left - exp_
		cur_base = pn - min(pn, cap) if pn >= 0 else 0.0
		deficit = -pn if pn < 0 else 0.0
		row = [a, g, pn, c, trade, exp_, cur_p2p, cur_base, deficit + c - trade, deficit + c]
		tot = [t + v for t, v in zip(tot, row)]
		print(f"{h.strftime('%Y-%m-%d %H:%M'):<17}" + "".join(f"{v:>14.3f}" for v in row))
	print(f"{'TOTAL':<17}" + "".join(f"{v:>14.3f}" for v in tot))
	print("[scenario] input series as CSV:")
	print("hour_utc,prosumer_consumption_kwh,prosumer_generation_kwh,consumer_consumption_kwh")
	for h, a, g, c in zip(hours, pc, pg, cc):
		print(f"{h.strftime('%Y-%m-%d %H:%M')},{a},{g},{c}")
	print()






CFG = json.loads(_expand(open("config.json").read()))
_normalize_addresses()
STEP = CFG["resolution"]["step_seconds"]
CAP = CFG["resolution"]["export_cap_kwh"]
CO2 = CFG["resolution"]["co2_factor"]
DS = {**DATASET, **CFG.get("dataset", {})}
TXC = {**TX, **CFG.get("tx", {})}
SC = select_scenario(DS["csv"], CAP, DS["steps"], DS["max_hourly_kwh"], DS["combine_consumers"],
					 DS["min_gen_kwh"], DS["max_ramp_ratio"], DS["max_gen_kwh"], DS)
print_scenario(SC, CAP)
N = SC["steps"]
PRO, CON = CFG["households"]["prosumer"], CFG["households"]["consumer"]
IDS = [PRO["id"], CON["id"]]
TOL = 1e-4
POST_TIMEOUT = CFG["timing"].get("post_timeout_seconds", 120)     # how long to wait for the hub to answer one reading
RECOVER_WAIT = CFG["timing"].get("recover_wait_seconds", 120)     # how long to wait for a timed-out reading to show up in InfluxDB
ERC20 = [
	{"name": "approve", "type": "function", "stateMutability": "nonpayable",
	 "inputs": [{"name": "s", "type": "address"}, {"name": "a", "type": "uint256"}], "outputs": [{"name": "", "type": "bool"}]},
	{"name": "allowance", "type": "function", "stateMutability": "view",
	 "inputs": [{"name": "o", "type": "address"}, {"name": "s", "type": "address"}], "outputs": [{"name": "", "type": "uint256"}]},
	{"name": "balanceOf", "type": "function", "stateMutability": "view",
	 "inputs": [{"name": "a", "type": "address"}], "outputs": [{"name": "", "type": "uint256"}]},
]
MAX_UINT = 2**256 - 1









################## FLUX ##################
def flux(q):
	"""
		Execute a Flux query against the InfluxDB instance and return the results as a list of dictionaries.
		This function sends a POST request to the InfluxDB API with the specified query and headers, 
		then reads the CSV response and parses it into rows and headers. 
		Each row is converted into a dictionary with column names as keys and corresponding values as values.
		A rejected token (HTTP 401/403) stops the run with a clear message instead of being retried or hidden.
		Parameters:
		- q (str): The Flux query to be executed.
		Returns:
		- list: A list of dictionaries representing the rows returned by the query, where each dictionary contains the column names as keys and the corresponding values as values.
		Methods:
		- requests.post: Sends a POST request to the InfluxDB API with the specified query and headers.
		- csv.reader: Reads the CSV response from InfluxDB and parses it into rows and headers.
		- io.StringIO: Creates an in-memory text stream to read the CSV response from InfluxDB.
	"""
	i = CFG["influx"]
	r = requests.post(i["url"] + "/api/v2/query", params={"org": i["org"]}, data=q, timeout=60,
					  headers={"Authorization": f"Token {i['token']}", "Content-Type": "application/vnd.flux", "Accept": "application/csv"})
	if r.status_code in (401, 403):
		sys.exit(f"[influx] token rejected (HTTP {r.status_code}: {r.text[:120]}). InfluxDB is up, but influx.token in config.json "
				 f"is not valid there. Make it match the token in .env.prod (compare: docker compose exec influxdb influx auth list)")
	r.raise_for_status()
	rows, header = [], None
	for line in csv.reader(io.StringIO(r.text)):
		if not line or all(c == "" for c in line): header = None; continue
		if line[0].startswith("#"): continue
		if header is None: header = line; continue
		rows.append(dict(zip(header, line)))
	return rows


def check_influx_auth():
	"""Run a trivial authenticated read on the bucket so a bad token or bucket is caught before any data is sent."""
	flux(f'from(bucket: "{CFG["influx"]["bucket"]}") |> range(start: -1m) |> limit(n: 1)')
	print("[preflight] InfluxDB token accepted")



################## PREFLIGHT ##################
def preflight():
	"""
		Fail early with a clear message if a service is unreachable or rejects us, instead of crashing mid-run.
		Checks: energyhub TCP port, InfluxDB health AND token, blockchain RPC.
		The hub being reachable does not prove it is healthy, but a dead hub is caught here and not at step 1.
	"""
	u = urlparse(CFG["energyhub_url"])
	host, port = u.hostname, u.port or (443 if u.scheme == "https" else 80)
	try:
		socket.create_connection((host, port), timeout=5).close()
		print(f"[preflight] energyhub reachable at {host}:{port}")
	except OSError as e:
		sys.exit(f"[preflight] cannot reach energyhub at {host}:{port} ({e}). Check: docker compose ps")
	try:
		r = requests.get(CFG["influx"]["url"] + "/health", timeout=10)
		if r.status_code >= 300:
			sys.exit(f"[preflight] InfluxDB unhealthy: HTTP {r.status_code}")
		print("[preflight] InfluxDB healthy")
	except requests.exceptions.RequestException as e:
		sys.exit(f"[preflight] cannot reach InfluxDB at {CFG['influx']['url']} ({e})")
	check_influx_auth()
	try:
		w3 = Web3(Web3.HTTPProvider(CFG["chain"]["rpc_url"], request_kwargs={"timeout": 10}))
		if not w3.is_connected():
			sys.exit(f"[preflight] cannot reach chain at {CFG['chain']['rpc_url']}")
		print(f"[preflight] chain reachable (chain id {w3.eth.chain_id})")
	except Exception as e:
		sys.exit(f"[preflight] chain check failed: {e}")



################## TRANSACTIONS ##################
def send_tx(w3, fn, h, label="tx"):
	"""
		Build, sign, send and confirm one contract transaction. Returns the receipt.
		- Uses EIP-1559 fees with headroom (maxFee = base_fee * multiplier + tip) so a rising base fee
		  cannot leave the transaction stuck unmined. Falls back to a legacy gasPrice on chains without a base fee.
		- Uses the "pending" nonce so a queued transaction from the same wallet is not overwritten.
		- Waits up to receipt_timeout_seconds, then stops with the tx hash and a hint instead of a traceback.
		- Stops if the transaction was mined but reverted (receipt.status != 1).
	"""
	params = {"from": h["address"], "nonce": w3.eth.get_transaction_count(h["address"], "pending"),
			  "chainId": w3.eth.chain_id}
	base = w3.eth.get_block("latest").get("baseFeePerGas")
	if base is not None:
		tip = max(w3.eth.max_priority_fee, TXC["min_priority_fee_wei"])
		params["maxPriorityFeePerGas"] = tip
		params["maxFeePerGas"] = int(base * TXC["base_fee_multiplier"]) + tip
	else:
		params["gasPrice"] = w3.eth.gas_price
	tx = fn.build_transaction(params)          # estimates gas
	signed = Account.sign_transaction(tx, h["private_key"])
	raw = getattr(signed, "raw_transaction", None) or signed.rawTransaction
	tx_hash = w3.eth.send_raw_transaction(raw)
	print(f"[setup] {label}: sent {tx_hash.hex()}, waiting up to {TXC['receipt_timeout_seconds']}s")
	try:
		receipt = w3.eth.wait_for_transaction_receipt(tx_hash, timeout=TXC["receipt_timeout_seconds"])
	except TimeExhausted:
		sys.exit(f"[setup] {label}: transaction {tx_hash.hex()} not mined after {TXC['receipt_timeout_seconds']}s. "
				 f"Likely fee too low, a stuck earlier tx from {h['address']} (pending nonce > latest nonce), "
				 f"or the wrong chain (rpc: {CFG['chain']['rpc_url'].split('/v2/')[0]}).")
	if receipt.status != 1:
		sys.exit(f"[setup] {label}: transaction {tx_hash.hex()} was mined but REVERTED")
	return receipt



################## SETUP ##################
def setup():
	"""
		Setup function to prepare the environment for the end-to-end test.
		This function performs the following tasks:
		1. Connects to the blockchain using the provided RPC URL.
		2. Checks if the required smart contracts (energy_token, payment_token, settlement) are deployed on the blockchain.
		3. Registers the prosumer and consumer households with the admin dashboard by signing a message with their private keys.
		4. Approves the settlement contract to spend the energy and payment tokens on behalf of the households
		   (skipped when the allowance is already large, so re-runs spend no gas).
		5. Verifies that the consumer household has a non-zero payment token balance, exiting if the balance is zero.
		6. Prints the status of each step, including any errors encountered during the setup process.
		7. Exits the program if any critical errors are encountered during the setup process.
		preconditions:
		- The blockchain is running and accessible at the specified RPC URL.
		- The smart contracts are deployed and their addresses are correctly specified in the configuration.
		- The households' private keys and addresses are correctly specified in the configuration.
		- The admin dashboard is running and accessible at the specified URL.
		- The required Python packages (web3, requests, eth_account, pandas) are installed.
		- The configuration file (config.json) is correctly formatted and contains the necessary information for the setup.
		- The environment variables for the households' private keys and addresses are correctly set.
		- The households' wallets have sufficient funds to cover the gas fees for the approval transactions.
		- The households' wallets have sufficient payment token balance for the consumer household to avoid a zero balance situation.
		- The setup function is called before sending any energy data to the energyhub to ensure that the environment is properly configured and ready for the end-to-end test.
	"""
	w3 = Web3(Web3.HTTPProvider(CFG["chain"]["rpc_url"]))
	if not w3.is_connected():
		sys.exit(f"[setup] cannot reach chain at {CFG['chain']['rpc_url']}")
	print(f"[setup] chain id {w3.eth.chain_id}")
	for name in ("energy_token", "payment_token", "settlement"):
		if w3.eth.get_code(CFG["chain"][name]) in (b"", b"\x00"):
			sys.exit(f"[setup] no contract at {name} {CFG['chain'][name]} (wrong addresses file, or chain was reset and not redeployed)")

	for role, h in (("prosumer", PRO), ("consumer", CON)):
		msg = CFG["signature_message"] + f" for household {h['id']}"
		sig = Account.sign_message(encode_defunct(text=msg), h["private_key"]).signature.hex()
		sig = sig if sig.startswith("0x") else "0x" + sig
		r = requests.post(CFG["admin_url"] + CFG["wallet_connect_path"],
						  json={"address": h["address"], "householdId": h["id"], "signature": sig}, timeout=60)
		print(f"[setup] register {role} {h['id']}: HTTP {r.status_code} {r.text[:200]}")
		already = r.status_code in (400, 409) and "already" in r.text.lower()
		if r.status_code >= 300 and not already:
			sys.exit(f"[setup] registration failed for {h['id']}. Check: docker compose logs admin-dash --tail 50")

		if w3.eth.get_balance(h["address"]) == 0:
			sys.exit(f"[setup] {role} wallet {h['address']} has no native balance to pay gas")
		latest = w3.eth.get_transaction_count(h["address"], "latest")
		pending = w3.eth.get_transaction_count(h["address"], "pending")
		if pending > latest:
			print(f"[setup] WARNING {role}: {pending - latest} transaction(s) already pending for {h['address']}, new ones queue behind them")

		for name in ("energy_token", "payment_token"):
			c = w3.eth.contract(address=CFG["chain"][name], abi=ERC20)
			if c.functions.allowance(h["address"], CFG["chain"]["settlement"]).call() >= MAX_UINT // 2:
				print(f"[setup] {role} {name}: allowance already set, skipping approve")
				continue
			send_tx(w3, c.functions.approve(CFG["chain"]["settlement"], MAX_UINT), h, label=f"{role} approve {name}")

		bal = w3.eth.contract(address=CFG["chain"]["payment_token"], abi=ERC20).functions.balanceOf(h["address"]).call()
		print(f"[setup] {role} approvals done, payment balance={bal}")
		if role == "consumer" and bal == 0:
			sys.exit("[setup] consumer payment balance is ZERO: the onboarding mint failed, every trade would be dropped")



################## SEND ##################
def reading_landed(household_id, ts_ms):
	"""
		True if InfluxDB already holds the energy row for this household and timestamp.
		Used after a timeout so a reading is never re-sent (a re-send could double-count it or trigger a second on-chain claim).
		A rejected token stops the run (via flux()); only transient network errors count as "not there yet".
	"""
	s = ts_ms // 1000
	q = f'''from(bucket: "{CFG["influx"]["bucket"]}") |> range(start: {s}, stop: {s + STEP})
	  |> filter(fn: (r) => r._measurement == "energy" and r.householdId == "{household_id}" and r._field == "consumption")
	  |> count()'''
	try:
		return any(float(r["_value"]) > 0 for r in flux(q))
	except requests.exceptions.RequestException:
		return False


def post_reading(i, h, c, g, ts):
	"""
		POST one reading to the energyhub. Never crashes with a traceback and never re-sends.
		- Normal answer: prints HTTP status and how long the hub took.
		- Timeout: polls InfluxDB for up to RECOVER_WAIT seconds to see whether the reading was stored anyway.
		  If it appears, the run continues; if not, the run stops with a clear message.
		- Connection error: stops with a clear message.
	"""
	payload = {"householdId": h["id"], "consumption": c, "generation": g, "timestamp": ts}
	t0 = time.time()
	try:
		r = requests.post(CFG["energyhub_url"], json=payload, timeout=POST_TIMEOUT)
	except requests.exceptions.Timeout:
		print(f"[send] step {i} {h['id']}: no answer in {POST_TIMEOUT}s, checking whether InfluxDB received it (NOT re-sending)...")
		deadline = time.time() + RECOVER_WAIT
		while time.time() < deadline:
			if reading_landed(h["id"], ts):
				print(f"[send] step {i} {h['id']}: reading found in InfluxDB after {time.time() - t0:.0f}s, continuing")
				return
			time.sleep(5)
		sys.exit(f"[send] step {i} {h['id']}: hub never stored the reading ({time.time() - t0:.0f}s). "
				 f"Likely stuck claims. Check: docker compose logs attestor-2 relayer energy-hub --tail 100 (look for REJECTED / executing claim loops)")
	except requests.exceptions.ConnectionError as e:
		sys.exit(f"[send] step {i} {h['id']}: cannot connect to the hub ({e}). Check: docker compose ps")
	print(f"[send] step {i} {h['id']}: consumption={c:.4f} kWh, generation={g:.4f} kWh, "
		  f"HTTP {r.status_code} in {time.time() - t0:.1f}s {r.text[:100]}")
	if r.status_code >= 300:
		print(f"[send] WARNING step {i} {h['id']}: hub rejected the reading")


def claim_executed(household_id, ts_ms):
	"""True if InfluxDB holds an 'executed' claim event for this household at this step's timestamp."""
	s = ts_ms // 1000
	q = f'''from(bucket: "{CFG["influx"]["bucket"]}") |> range(start: {s}, stop: {s + STEP})
	  |> filter(fn: (r) => r._measurement == "claim_events" and r.householdId == "{household_id}" and r.status == "executed")
	  |> count()'''
	try:
		return any(float(r["_value"]) > 0 for r in flux(q))
	except requests.exceptions.RequestException:
		return False


def claim_failed(household_id, ts_ms):
	"""True if the hub logged a 'failed' claim event for this household at this step's timestamp."""
	s = ts_ms // 1000
	q = f'''from(bucket: "{CFG["influx"]["bucket"]}") |> range(start: {s}, stop: {s + STEP})
	  |> filter(fn: (r) => r._measurement == "claim_events" and r.householdId == "{household_id}" and r.status == "failed")
	  |> count()'''
	try:
		return any(float(r["_value"]) > 0 for r in flux(q))
	except requests.exceptions.RequestException:
		return False


def residuals_written(ts_ms):
	"""True if the hub has written the grid_residual row for BOTH households at this step's timestamp."""
	s = ts_ms // 1000
	q = f'''from(bucket: "{CFG["influx"]["bucket"]}") |> range(start: {s}, stop: {s + STEP})
	  |> filter(fn: (r) => r._measurement == "grid_residual" and r._field == "export")
	  |> group(columns: ["householdId"]) |> count()'''
	try:
		got = {r["householdId"] for r in flux(q) if float(r["_value"]) > 0}
	except requests.exceptions.RequestException:
		return False
	return all(h in got for h in IDS)


def wait_step_settled(i, ts, has_claim):
	"""
		Block until step i is fully processed: the prosumer's generation claim is executed (if there is one)
		and both residual rows exist. Sending the next step earlier lets the hub close this step while the claim
		is still pending, which drops the P2P trade for it (hub log: "claim(s) still pending, matching without them").
		On timeout the run continues and verify() reports whatever is missing.
	"""
	limit = CFG["timing"].get("step_settle_seconds", 180)
	deadline = time.time() + limit
	t0 = time.time()
	while time.time() < deadline:
		if has_claim and claim_failed(PRO["id"], ts):
			sys.exit(f"[send] step {i}: the hub reports the generation claim FAILED. Most likely this epoch was already claimed "
					 f"on-chain by an earlier run (same household + timestamp = same claim id), or the relayer lacks gas. "
					 f"Check: docker compose logs relayer --tail 50. Wait until the earlier run's window is past, then rerun.")
		if (not has_claim or claim_executed(PRO["id"], ts)) and residuals_written(ts):
			print(f"[send] step {i} settled after {time.time() - t0:.0f}s")
			return
		time.sleep(2)
	print(f"[send] WARNING step {i} not settled within {limit}s, continuing (expect a verify failure for this step)")


def send():
	"""
		Send known energy data to the energyhub for the end-to-end test.
		This function performs the following tasks:
		1. Calculates a base step based on the current time and a random offset to simulate
		2. Iterates through the predefined number of steps (N) and sends energy data for both the consumer and prosumer households to the energyhub.
		3. For each step, it calculates the timestamp and sends a POST request (via post_reading) with the household ID, consumption, generation, and timestamp.
		4. Prints the status of each step, including the household ID, consumption, generation, HTTP status and hub response time.
		5. Waits for a specified gap between sending each step to avoid overwhelming the energyhub.
		6. Saves the base step to a JSON file (last_run.json) for later verification.
		Returns:
		- dict: A dictionary containing the base step used for sending the energy data.
	"""
	# Claim IDs depend on household + epoch and persist on-chain, so a window that overlaps an earlier run
	# makes the relayer's submitClaim revert. Ending the window at "now" keeps runs more than N steps apart disjoint.
	base_step = int(time.time() // STEP) - N
	json.dump({"base_step": base_step}, open("last_run.json", "w"))
	print(f"[send] base step {base_step} ({base_step * STEP}s epoch), {N} steps, hub timeout {POST_TIMEOUT}s")
	for i in range(N):
		ts = (base_step + i) * STEP * 1000
		for h, c, g in ((CON, SC["consumer_consumption"][i], 0.0),
						(PRO, SC["prosumer_consumption"][i], SC["prosumer_generation"][i])):
			post_reading(i, h, c, g, ts)
		wait_step_settled(i, ts, SC["prosumer_generation"][i] > 0)
		time.sleep(CFG["timing"]["send_gap_seconds"])
	return {"base_step": base_step}



################## AGGREGATE ##################
def agg(run, measurement, tag, fn="sum"):
	"""
		Aggregate data from InfluxDB for a specific measurement and tag using a specified aggregation function.
		This function constructs a Flux query to retrieve data from InfluxDB for the specified measurement and tag,
		and applies the specified aggregation function (default is "sum") to the data. 
		The results are returned as a dictionary where the keys are tuples of (tag value, field name) and the values are the aggregated results as floats.
		Parameters:
		- run (dict): A dictionary containing the base step used for sending the energy data.
		- measurement (str): The name of the measurement to query in InfluxDB.
		- tag (str): The tag to group the data by in InfluxDB.
		- fn (str): The aggregation function to apply to the data (default is "sum").
		Returns:
		- dict: A dictionary where the keys are tuples of (tag value, field name) and the values are the aggregated results as floats.
		Methods:
		- run["base_step"]: Retrieves the base step from the run dictionary to calculate the start and end time for the query.
		- flux(q): Executes the Flux query against InfluxDB and returns the results as a list of dictionaries.
	"""
	s = run["base_step"] * STEP
	e = s + (N + 1) * STEP
	q = f'''from(bucket: "{CFG["influx"]["bucket"]}") |> range(start: {s}, stop: {e})
	  |> filter(fn: (r) => r._measurement == "{measurement}")
	  |> group(columns: ["{tag}", "_field"]) |> {fn}()'''
	return {(r[tag], r["_field"]): float(r["_value"]) for r in flux(q)}



################## MODEL ##################
def model(p2p):
	"""
		Model function to calculate the expected energy flows for the prosumer and consumer households based on the scenario configuration.
		This function simulates the energy flows for both the prosumer and consumer households over a specified number of steps (N) based on the scenario configuration (SC).
		Parameters:
		- p2p (bool): A boolean indicating whether peer-to-peer energy trading is enabled.
		Returns:
		- dict: A dictionary containing the expected energy flows for each household.
		The dictionary contains the following keys for each household:
		- "cons": Total consumption (kWh)
		- "gen": Total generation (kWh)
		- "imp": Total import (kWh)
		- "exp": Total export (kWh)
		- "cur": Total curtailment (kWh)
		- "sold": Total energy sold (kWh)
		- "bought": Total energy bought (kWh)
		- "selfc": Total self-consumption (kWh)
	"""
	t = {h: dict(cons=0, gen=0, imp=0, exp=0, cur=0, sold=0, bought=0, selfc=0) for h in IDS}
	for i in range(N):
		pc, pg, cc = SC["prosumer_consumption"][i], SC["prosumer_generation"][i], SC["consumer_consumption"][i]
		pn, cn = pg - pc, -cc
		trade = min(pn, -cn) if (p2p and pn > 0 and cn < 0) else 0.0
		p, c = t[PRO["id"]], t[CON["id"]]
		p["cons"] += pc; p["gen"] += pg; p["selfc"] += min(pg, pc)
		c["cons"] += cc
		p["sold"] += trade; c["bought"] += trade
		if pn >= 0:
			left = pn - trade; e = min(left, CAP); p["exp"] += e; p["cur"] += left - e
		else:
			p["imp"] += -pn
		c["imp"] += cc - trade
	return t



################## KPIs ##################
def kpis(t, traded):
	"""
		Calculate key performance indicators (KPIs) based on the energy flows for the prosumer and consumer households.
		This function calculates the total demand, import, curtailment, self-sufficiency ratio (SSR), CO2 emissions, and total traded energy based on the energy flows for the prosumer and consumer households.
		Parameters:
		- t (dict): A dictionary containing the energy flows for each household.
		- traded (float): The total amount of energy traded.
		Returns:
		- dict: A dictionary containing the calculated KPIs.
		The dictionary contains the following keys:
		- "demand": Total demand (kWh)
		- "imp": Total import (kWh)
		- "cur": Total curtailment (kWh)
		- "ssr": Self-sufficiency ratio (1 - import/demand)
		- "co2": Total CO2 emissions (kg)
		- "traded": Total energy traded (kWh)
	"""
	demand = sum(v["cons"] for v in t.values())
	imp = sum(v["imp"] for v in t.values())
	cur = sum(v["cur"] for v in t.values())
	return dict(demand=demand, imp=imp, cur=cur, ssr=1 - imp / demand, co2=CO2 * imp, traded=traded)



################## CHECK ##################
FAILS = []
def check(name, ok, detail=""):
	"""
		Check function to evaluate a condition and record the result.
		This function checks whether a given condition (ok) is True or False and prints the result along with the test name and optional detail.
		Parameters:
		- name (str): The name of the test being checked.
		- ok (bool): The condition to be checked (True for pass, False for fail).
		- detail (str): Optional additional information to be printed if the test fails.
		Returns:
		- None
		Side Effects:
		- Prints the result of the check to the console.
		- Appends the test name to the FAILS list if the test fails.
	"""
	print((" \033[92mPASS\033[0m " if ok else " \033[91mFAIL\033[0m ") + name + (f"  [{detail}]" if detail and not ok else ""))
	if not ok: FAILS.append(name)
"""
	close function to compare two floating-point numbers within a specified tolerance.
	TOL is a predefined constant representing the tolerance level for comparison.
"""
close = lambda a, b: abs(a - b) <= TOL



################### WAIT ##################
def wait_done(run):
	"""
		Wait for the energyhub to process all energy data and ensure that the expected number of rows are present in InfluxDB for each household.
		This function checks the InfluxDB for the expected number of rows for each household's energy data and waits until all expected rows are present or a timeout occurs.
		Parameters:
		- run (dict): A dictionary containing the base step used for sending the energy data
		Returns:
		- None
		Side Effects:
		- Prints the status of the wait process to the console.
		- Verifies whatever exists if the timeout is reached and not all expected rows are present.
		IDS: A list of household IDs to check for expected rows in InfluxDB.
	"""
	deadline = time.time() + CFG["timing"]["settle_timeout_seconds"]
	while time.time() < deadline:
		cnt = agg(run, "grid_residual", "householdId", "count")
		if all(cnt.get((h, "export"), 0) >= N for h in IDS): return
		time.sleep(10)
	print("[wait] timeout, verifying what exists")



#################### VERIFY ##################
def verify(run):
	"""
		Verify the energy data in InfluxDB against the expected model and calculate key performance indicators (KPIs).
		This function performs the following tasks:
		1. Waits for the energyhub to process all energy data and ensures that the expected number of rows are present in InfluxDB for each household.
		2. Aggregates energy data, grid residuals, energy settlements, matches, and claim events from InfluxDB.
		3. Compares the aggregated data against the expected model and checks for completeness, balance, and expected values for each household.
		4. Calculates KPIs such as self-sufficiency ratio (SSR), curtailment reduction percentage, CO2 reduction percentage, and total traded energy.
		5. Prints the results of the verification process to the console, including any failed checks and KPI comparisons.
		Checklist:
		- Completeness of energy and residual rows for each household.
		- Balance of energy flows for each household.
		- Expected values for consumption, generation, import, export, curtailment, sold, and bought energy for each household.
		- Matches settled amount compared to energy settlements total.
		- No dropped or failed matches.
		- Claims executed for the expected number of prosumer generation claims.
		- KPI comparisons for SSR, curtailment reduction percentage, CO2 reduction percentage, and total traded energy.
		- Prints the final results of the verification process, including any failed checks and KPI comparisons.
		- Exits the program with a status code indicating success or failure based on the verification results.
		Parameters:
		- run (dict): A dictionary containing the base step used for sending the energy data.
		Returns:
		- None
		Side Effects:
		- Prints the results of the verification process to the console.
		- Exits the program with a status code indicating success or failure based on the verification results.
	"""
	wait_done(run)
	g = lambda d, k: d.get(k, 0.0)
	energy, res = agg(run, "energy", "householdId"), agg(run, "grid_residual", "householdId")
	rcount, ecount = agg(run, "grid_residual", "householdId", "count"), agg(run, "energy", "householdId", "count")
	sold, bought = agg(run, "energy_settlements", "from"), agg(run, "energy_settlements", "to")
	matches, claims = agg(run, "matches", "status"), agg(run, "claim_events", "status", "count")
	exp = model(True)

	for h in IDS:
		check(f"completeness {h}: {N} energy rows", ecount.get((h, "consumption")) == N, str(ecount.get((h, "consumption"))))
		check(f"completeness {h}: {N} residual rows", rcount.get((h, "export")) == N, str(rcount.get((h, "export"))))

	settled = g(matches, ("settled", "amount"))
	total_settle = sum(v for (k, f), v in sold.items() if f == "amount")
	check("matches settled == energy_settlements total", close(settled, total_settle), f"{settled} vs {total_settle}")
	check("no dropped/failed matches", g(matches, ("dropped", "amount")) == 0 and g(matches, ("failed", "amount")) == 0,
		  f"dropped={g(matches, ('dropped','amount'))} failed={g(matches, ('failed','amount'))}")

	for h in IDS:
		left = g(energy, (h, "generation")) + g(res, (h, "import")) + g(bought, (h, "amount"))
		right = g(energy, (h, "consumption")) + g(res, (h, "export")) + g(res, (h, "curtail")) + g(sold, (h, "amount"))
		check(f"balance {h}", close(left, right), f"gap={left - right:.6f}")

	for h in IDS:
		e = exp[h]
		for name, got in (("cons", g(energy, (h, "consumption"))), ("gen", g(energy, (h, "generation"))),
						  ("imp", g(res, (h, "import"))), ("exp", g(res, (h, "export"))), ("cur", g(res, (h, "curtail"))),
						  ("sold", g(sold, (h, "amount"))), ("bought", g(bought, (h, "amount")))):
			check(f"expected {h} {name}={e[name]:.4f}", close(got, e[name]), f"got {got:.4f}")

	n_gen = sum(1 for x in SC["prosumer_generation"] if x > 0)
	check(f"claims executed == {n_gen}", claims.get(("executed", "generation_claimed"), 0) == n_gen, str(claims))

	traded = total_settle
	p2p = kpis({h: dict(cons=g(energy, (h, "consumption")), imp=g(res, (h, "import")), cur=g(res, (h, "curtail"))) for h in IDS}, traded)
	base = kpis(model(False), 0.0)
	want = kpis(exp, sum(exp[h]["sold"] for h in IDS))
	check("KPI SSR(P2P)", close(p2p["ssr"], want["ssr"]), f"{p2p['ssr']:.5f} vs {want['ssr']:.5f}")
	lit = (sum(model(False)[h]["selfc"] for h in IDS) + traded) / p2p["demand"]
	check("KPI SSR literature def == 1 - import/demand", close(lit, p2p["ssr"]), f"{lit:.5f} vs {p2p['ssr']:.5f}")
	cr = lambda b, p: (b - p) / b * 100 if b else 0
	check("KPI curtailment reduction %", abs(cr(base["cur"], p2p["cur"]) - cr(base["cur"], want["cur"])) < 0.01,
		  f"{cr(base['cur'], p2p['cur']):.3f} vs {cr(base['cur'], want['cur']):.3f}")
	check("KPI CO2 reduction %", abs(cr(base["co2"], p2p["co2"]) - cr(base["co2"], want["co2"])) < 0.01,
		  f"{cr(base['co2'], p2p['co2']):.3f} vs {cr(base['co2'], want['co2']):.3f}")
	print(f"\n{'='*40}\n{'='*15} END-TO-END TEST SUMMARY {'='*15}\n{'='*40}")
	print(f"total steps={N} base_step={run['base_step']} | total traded={traded:.2f} kWh")
	print(f"total energy: base={base['demand']:.2f} kWh, p2p={p2p['demand']:.2f} kWh | total import: base={base['imp']:.2f} kWh, p2p={p2p['imp']:.2f} kWh")
	print(f"Comparison of KPIs: SSR, curtailment, CO2 emissions, and traded energy between the base model and the peer-to-peer model.")
	print("The base model represents the scenario without peer-to-peer trading, while the p2p model represents the scenario with peer-to-peer trading enabled.")
	print("The base model is expected to have lower self-sufficiency ratio (SSR), higher curtailment, and higher CO2 emissions compared to the p2p model.")
	print("The base model was calculated using the model function which simulates the energy flow")
	print("Running the same steps as the p2p model but without allowing for energy trading between households.")
	print("Expecting that consumption is met by the grid and excess generation is curtailed, leading to higher curtailment and CO2 emissions.")
	print("The Formulas used for calculating the KPIs are as follows:")
	print("SSR = 1 - (total import / total demand)")
	print("Curtailment reduction % = (base curtailment - p2p curtailment) / base curtailment * 100")
	print("CO2 reduction % = (base CO2 - p2p CO2) / base CO2 * 100")
	rows = [
		("SSR", f"{base['ssr']:.4f}", f"{p2p['ssr']:.4f}", f"+{(p2p['ssr'] - base['ssr']) * 100:.1f} pp (+{(p2p['ssr'] / base['ssr'] - 1) * 100:.0f}%)"),
		("Curtailment (kWh)", f"{base['cur']:.2f}", f"{p2p['cur']:.2f}", f"-{cr(base['cur'], p2p['cur']):.1f}%"),
		("CO2 (kg)",          f"{base['co2']:.2f}", f"{p2p['co2']:.2f}", f"-{cr(base['co2'], p2p['co2']):.1f}%"),
	]
	header = ("Metric", "Baseline", "P2P", "Reduction")

	widths = [max(len(str(r[i])) for r in [header, *rows]) for i in range(4)]
	line = "+-" + "-+-".join("-" * w for w in widths) + "-+"
	fmt = lambda r: "| " + " | ".join(
		str(c).ljust(widths[0]) if i == 0 else str(c).rjust(widths[i])
		for i, c in enumerate(r)
	) + " |"

	print()
	print(line)
	print(fmt(header))
	print(line)
	for r in rows:
		print(fmt(r))
	print(line)
	print(f"Traded: {traded:.2f} kWh")
	print(f"\n{'ALL CHECKS PASSED' if not FAILS else str(len(FAILS)) + ' CHECK(S) FAILED'}")
	print(f"\n{'='*40}\n{'='*15} END-TO-END TEST {'='*15}\n{'='*40}")
	sys.exit(1 if FAILS else 0)



if __name__ == "__main__":
	"""
		Main entry point for the end-to-end test script.
		This script can be run in three modes:
		1. Full run (setup + send + verify): `python e2e.py`
		2. Verify only (re-verify the last run): `python e2e.py --verify-only`
		3. Skip setup (send + verify without setup): `python e2e.py --skip-setup`
		The script uses command-line arguments to determine the mode of operation. 
		It reads the configuration from `config.json` and interacts with the energyhub, admin dashboard, and InfluxDB to perform the end-to-end test. 
		The results of the test are printed to the console, and the script exits with a status code indicating success or failure.
	"""
	ap = argparse.ArgumentParser()
	ap.add_argument("--verify-only", action="store_true")
	ap.add_argument("--skip-setup", action="store_true")
	a = ap.parse_args()
	if a.verify_only:
		check_influx_auth()
		run = json.load(open("last_run.json"))
	else:
		preflight()
		if not a.skip_setup: setup()
		run = send()
	verify(run)
