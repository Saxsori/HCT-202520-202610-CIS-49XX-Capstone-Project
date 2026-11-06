#!/usr/bin/env python3
"""
End-to-end known-answer test: send known data to the energyhub, then verify InfluxDB against a reference model.
Usage:  python e2e.py				 setup + send + verify
		python e2e.py --verify-only   re-verify the last run (reads last_run.json)
		python e2e.py --skip-setup	skip wallet registration/approvals
"""
import argparse, csv, io, json, os, random, re, sys, time, requests
from eth_account import Account
from eth_account.messages import encode_defunct
from web3 import Web3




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






CFG = json.loads(_expand(open("config.json").read()))
_normalize_addresses()
STEP = CFG["resolution"]["step_seconds"]
CAP = CFG["resolution"]["export_cap_kwh"]
CO2 = CFG["resolution"]["co2_factor"]
SC = CFG["scenario"]
N = SC["steps"]
PRO, CON = CFG["households"]["prosumer"], CFG["households"]["consumer"]
IDS = [PRO["id"], CON["id"]]
TOL = 1e-4
ERC20 = [
	{"name": "approve", "type": "function", "stateMutability": "nonpayable",
	 "inputs": [{"name": "s", "type": "address"}, {"name": "a", "type": "uint256"}], "outputs": [{"name": "", "type": "bool"}]},
	{"name": "balanceOf", "type": "function", "stateMutability": "view",
	 "inputs": [{"name": "a", "type": "address"}], "outputs": [{"name": "", "type": "uint256"}]},
]









################## SETUP ##################
def setup():
	"""
		Setup function to prepare the environment for the end-to-end test.
		This function performs the following tasks:
		1. Connects to the blockchain using the provided RPC URL.
		2. Checks if the required smart contracts (energy_token, payment_token, settlement) are deployed on the blockchain.
		3. Registers the prosumer and consumer households with the admin dashboard by signing a message with their private keys.
		4. Approves the settlement contract to spend the energy and payment tokens on behalf of the households.
		5. Verifies that the consumer household has a non-zero payment token balance, exiting if the balance is zero.
		6. Prints the status of each step, including any errors encountered during the setup process.
		7. Exits the program if any critical errors are encountered during the setup process.
		preconditions:
		- The blockchain is running and accessible at the specified RPC URL.
		- The smart contracts are deployed and their addresses are correctly specified in the configuration.
		- The households' private keys and addresses are correctly specified in the configuration.
		- The admin dashboard is running and accessible at the specified URL.
		- The required Python packages (web3, requests, eth_account) are installed.
		- The configuration file (config.json) is correctly formatted and contains the necessary information for the setup.
		- The environment variables for the households' private keys and addresses are correctly set.
		- The households' wallets have sufficient funds to cover the gas fees for the approval transactions.
		- The households' wallets have sufficient payment token balance for the consumer household to avoid a zero balance situation.
		- The setup function is called before sending any energy data to the energyhub to ensure that the environment is properly configured and ready for the end-to-end test.
	"""
	w3 = Web3(Web3.HTTPProvider(CFG["chain"]["rpc_url"]))
	if not w3.is_connected():
		sys.exit(f"[setup] cannot reach chain at {CFG['chain']['rpc_url']}")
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

		for name in ("energy_token", "payment_token"):
			c = w3.eth.contract(address=CFG["chain"][name], abi=ERC20)
			tx = c.functions.approve(CFG["chain"]["settlement"], 2**256 - 1).build_transaction({
				"from": h["address"], "nonce": w3.eth.get_transaction_count(h["address"], "pending"),
				"gasPrice": w3.eth.gas_price, "chainId": w3.eth.chain_id})
			tx["gas"] = w3.eth.estimate_gas(tx)
			signed = Account.sign_transaction(tx, h["private_key"])
			raw = getattr(signed, "raw_transaction", None) or signed.rawTransaction
			w3.eth.wait_for_transaction_receipt(w3.eth.send_raw_transaction(raw))

		bal = w3.eth.contract(address=CFG["chain"]["payment_token"], abi=ERC20).functions.balanceOf(h["address"]).call()
		print(f"[setup] {role} approvals done, payment balance={bal}")
		if role == "consumer" and bal == 0:
			sys.exit("[setup] consumer payment balance is ZERO: the onboarding mint failed, every trade would be dropped")



################## SEND ##################
def send():
	"""
		Send known energy data to the energyhub for the end-to-end test.
		This function performs the following tasks:
		1. Calculates a base step based on the current time and a random offset to simulate
		2. Iterates through the predefined number of steps (N) and sends energy data for both the consumer and prosumer households to the energyhub.
		3. For each step, it calculates the timestamp and sends a POST request to the energyhub with the household ID, consumption, generation, and timestamp.
		4. Prints the status of each step, including the household ID, consumption, generation, and timestamp.
		5. Waits for a specified gap between sending each step to avoid overwhelming the energyhub.
		6. Saves the base step to a JSON file (last_run.json) for later verification.
		Returns:
		- dict: A dictionary containing the base step used for sending the energy data.
	"""
	base_step = int(time.time() // STEP) - N * random.randint(1, 4)
	json.dump({"base_step": base_step}, open("last_run.json", "w"))
	print(f"[send] base step {base_step} ({base_step * STEP}s epoch), {N} steps")
	for i in range(N):
		ts = (base_step + i) * STEP * 1000
		for h, c, g in ((CON, SC["consumer_consumption"][i], 0.0),
						(PRO, SC["prosumer_consumption"][i], SC["prosumer_generation"][i])):
			r = requests.post(CFG["energyhub_url"], json={"householdId": h["id"], "consumption": c, "generation": g, "timestamp": ts}, timeout=10)
			print(f"[send] step {i} {h['id']}: consumption={c:.4f} kWh, generation={g:.4f} kWh, timestamp={ts} ({ts/1000:.0f}s epoch)")
			if r.status_code >= 200:
				print(f"[send] step {i} {h['id']}: HTTP {r.status_code} {r.text}")
		time.sleep(CFG["timing"]["send_gap_seconds"])
	return {"base_step": base_step}



################## FLUX ##################
def flux(q):
	"""
		Execute a Flux query against the InfluxDB instance and return the results as a list of dictionaries.
		This function sends a POST request to the InfluxDB API with the specified query and headers, 
		then reads the CSV response and parses it into rows and headers. 
		Each row is converted into a dictionary with column names as keys and corresponding values as values.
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
	r.raise_for_status()
	rows, header = [], None
	for line in csv.reader(io.StringIO(r.text)):
		if not line or all(c == "" for c in line): header = None; continue
		if line[0].startswith("#"): continue
		if header is None: header = line; continue
		rows.append(dict(zip(header, line)))
	return rows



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



################## SEND ##################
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
		- Exits the program if the timeout is reached and not all expected rows are present.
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
		Comparison:
		- model(true) vs model(false) to verify the expected energy flows with and without peer-to-peer trading.
		- model(true) vs influx data to verify the actual energy flows against the expected model with peer-to-peer trading.
		- influx data vs expected model to verify the actual energy flows against the predefined scenario configuration.
		- kpis(model(true), traded) vs kpis(model(false), 0.0) to compare KPIs with and without peer-to-peer trading.
		- kpis(model(true), traded) vs kpis(expected_model, expected_traded) to compare KPIs with the expected model and traded energy.
		- kpis(model(false), 0.0) vs kpis(expected_model, expected_traded) to compare KPIs without peer-to-peer trading against the expected model and traded energy.
		- close(p2p["ssr"], want["ssr"]) to verify that the self-sufficiency ratio (SSR) with peer-to-peer trading is close to the expected SSR.
		- abs(cr(base["cur"], p2p["cur"]) - cr(base["cur"], want["cur"])) < 0.01 to verify that the curtailment reduction percentage with peer-to-peer trading is close to the expected curtailment reduction percentage.
		- abs(cr(base["co2"], p2p["co2"]) - cr(base["co2"], want["co2"])) < 0.01 to verify that the CO2 reduction percentage with peer-to-peer trading is close to the expected CO2 reduction percentage.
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
		("SSR",              f"{base['ssr']:.4f}", f"{p2p['ssr']:.4f}", ""),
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
		run = json.load(open("last_run.json"))
	else:
		if not a.skip_setup: setup()
		run = send()
	verify(run)
