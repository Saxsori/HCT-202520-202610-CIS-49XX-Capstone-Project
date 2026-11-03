// This file contains timing-related constants and functions for the energyhub service.


// Converts a string to a number, returning a default value if the string is undefined, empty, or not a finite number.
const num = (v: string | undefined, d: number) => {
	const n = Number(v);
	return v !== undefined && v !== '' && Number.isFinite(n) ? n : d;
};

// The steps is the duration of a single time step in seconds. It is used to group energy updates into discrete intervals for processing.
// the measurement interval of the simulator is 60 seconds, so we use that as the default value for STEP_SECONDS.
// it means that each step represents 60 seconds of energy data, and the energyhub service will process energy updates in these discrete intervals.
// the resolution of the energyhub service is one update per household per step, which means that each household can only send one energy update for each step interval.
// This ensures that the matching engine receives a consistent and manageable stream of data for processing.


// ---------- data resolution ----------
// Data resolution: one update per household per step. Must equal the simulator's STEP_SECONDS.
// STEP_SECONDS is the duration of a single time step in seconds. It is used to group energy updates into discrete intervals for processing.
export const STEP_SECONDS = num(process.env.STEP_SECONDS, 60);
// STEP_MS is the duration of a single time step in milliseconds. It is derived from STEP_SECONDS and is used for time calculations in the energyhub service.
export const STEP_MS = STEP_SECONDS * 1000;
// Converts a timestamp in milliseconds to the corresponding step timestamp, which is the start of the step interval that contains the given timestamp.
export const toStepTs = (ms: number) => Math.floor(ms / STEP_MS) * STEP_MS;


// ---------- engine timing (independent of the resolution, except where noted) ----------
// How long after the FIRST update of a step we wait for the other households to report.
// Scales with the step, capped so hourly data does not wait 9 minutes.
export const CLOSE_DELAY_MS = num(process.env.STEP_CLOSE_DELAY_SECONDS, Math.min(STEP_SECONDS * 0.15, 30)) * 1000;
// Max extra wait for in-flight claims of a step. This is chain latency (submit + 2 approvals + execute + event
// + queueing behind other transactions), so it does NOT scale with STEP_SECONDS.
// A longer wait only delays matching, it never loses data. Too short = the prosumer's step is matched without P2P.
export const CLAIM_WAIT_MS = num(process.env.CLAIM_WAIT_SECONDS, 60) * 1000;
// Sweeper: a pending claim older than this is resolved from the chain state
// Always kept above CLAIM_WAIT, otherwise the sweeper would expire claims the engine is still waiting for.
export const CLAIM_EXPIRY_MS = Math.max(
	num(process.env.CLAIM_EXPIRY_SECONDS, 120) * 1000,
	CLAIM_WAIT_MS + 30_000,
);


// ---------- Scenario-specific constants ----------
// kWh per step each household may export; the rest is curtailed. Scale it if you change STEP_SECONDS semantics.
export const EXPORT_CAP_KWH = num(process.env.EXPORT_CAP_KWH, 1.0);
export const P2P_ENABLED = process.env.P2P_ENABLED !== 'false';


// How often the matching engine checks for due steps and pending claims. This is the polling interval for the matching engine.
export const ENGINE_POLL_MS = num(process.env.ENGINE_POLL_MS, 1000);
// How often the chain watchdog checks for chain resets. This is the polling interval for the chain watchdog.
export const WATCHDOG_INTERVAL_MS = num(process.env.WATCHDOG_INTERVAL_MS, 5000);



// ---------- state ----------
// How long Redis keeps step and claim state. At least 24 h, and at least 10 steps.
export const STATE_TTL_SECONDS = Math.max(24 * 3600, STEP_SECONDS * 10);


// Print the effective values once at startup, so a wrong .env is visible in the log.
console.log(
	`[Timing] step=${STEP_SECONDS}s closeDelay=${CLOSE_DELAY_MS / 1000}s claimWait=${CLAIM_WAIT_MS / 1000}s ` +
	`claimExpiry=${CLAIM_EXPIRY_MS / 1000}s exportCap=${EXPORT_CAP_KWH}kWh p2p=${P2P_ENABLED}`,
);