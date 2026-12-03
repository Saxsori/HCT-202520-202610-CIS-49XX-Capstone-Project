import {
	ref, computed, shallowRef, watch, onScopeDispose, toValue,
	type MaybeRefOrGetter, type Ref,
} from 'vue';
import { io, Socket } from 'socket.io-client';
 
export interface EnergyUpdate {
	householdId: string;
	consumption: number;
	generation: number;
	net: number;
	timestamp: number;
}
 
export interface EnergyPoint {
	t: number;     // when the update was received (ms)
	gen: number;
	cons: number;
}
 
const CACHE_TTL_MS = 5 * 60 * 1000;   // keep 5 minutes of data
const MAX_POINTS = 300;
const CLOSE_GRACE_MS = 5000;          // keep the socket briefly after the last consumer leaves (route changes)
 
/* ------------------------------------------------------------------ */
/* Cache helpers (localStorage, so it survives reloads)                */
/* ------------------------------------------------------------------ */
 
interface CacheShape {
	latest: EnergyUpdate | null;
	at: number;                 // when `latest` was received
	history: EnergyPoint[];
}
 
const storageKey = (id: string) => `energy-cache:${id}`;
 
const pruneHistory = (list: EnergyPoint[]): EnergyPoint[] => {
	const cutoff = Date.now() - CACHE_TTL_MS;
	return list.filter(p => p.t >= cutoff).slice(-MAX_POINTS);
};
 
const isValidPoint = (p: any): p is EnergyPoint =>
	Number.isFinite(p?.t) && Number.isFinite(p?.gen) && Number.isFinite(p?.cons);
 
const loadCache = (id: string): CacheShape => {
	const empty: CacheShape = { latest: null, at: 0, history: [] };
	try {
		const raw = localStorage.getItem(storageKey(id));
		if (!raw) return empty;
		const parsed = JSON.parse(raw);
		const history = Array.isArray(parsed?.history) ? pruneHistory(parsed.history.filter(isValidPoint)) : [];
		const fresh = Number.isFinite(parsed?.at) && Date.now() - parsed.at <= CACHE_TTL_MS;
		return {
			latest: fresh && parsed.latest ? parsed.latest : null,
			at: fresh ? parsed.at : 0,
			history,
		};
	} catch {
		return empty;
	}
};
 
const saveCache = (id: string, data: CacheShape) => {
	try {
		localStorage.setItem(storageKey(id), JSON.stringify(data));
	} catch {
		/* storage full or unavailable: live data still works */
	}
};
 
/** Call on logout or when the user switches household. */
export function clearEnergyCache(id?: string) {
	try {
		if (id) {
			localStorage.removeItem(storageKey(id));
		} else {
			Object.keys(localStorage)
				.filter(k => k.startsWith('energy-cache:'))
				.forEach(k => localStorage.removeItem(k));
		}
	} catch { /* ignore */ }
}
 
/* ------------------------------------------------------------------ */
/* One shared channel (socket + state) per household                   */
/* ------------------------------------------------------------------ */
 
interface Channel {
	key: string;
	id: string;
	socket: Socket;
	refs: number;
	closeTimer: ReturnType<typeof setTimeout> | null;
	pruneTimer: ReturnType<typeof setInterval>;
	isConnected: Ref<boolean>;
	error: Ref<string | null>;
	latestData: Ref<EnergyUpdate | null>;
	lastUpdatedAt: Ref<number>;
	history: Ref<EnergyPoint[]>;
}
 
const channels = new Map<string, Channel>();
 
const createChannel = (key: string, id: string, serverUrl: string): Channel => {
	const cached = loadCache(id);
 
	const isConnected = ref(false);
	const error = ref<string | null>(null);
	const latestData = ref<EnergyUpdate | null>(cached.latest);
	const lastUpdatedAt = ref(cached.at);
	const history = ref<EnergyPoint[]>(cached.history);
 
	// 'websocket' only: no polling fallback. The householdId query lets the server
	// associate this socket with the household so it receives that household's updates.
	const socket = io(serverUrl, {
		path: import.meta.env.VITE_ENERGYHUB_WS_PATH,
		query: { householdId: id },
		transports: ['websocket'],
	});
 
	socket.on('connect', () => {
		console.log(`WebSocket connected for ${id}`);
		isConnected.value = true;
		error.value = null;
	});
 
	socket.on('disconnect', () => {
		isConnected.value = false;
	});
 
	socket.on('connect_error', (err) => {
		error.value = err.message;
		isConnected.value = false;
	});
 
	socket.on('energy-update', (data: Partial<EnergyUpdate>) => {
	const now = Date.now();
	const prev = latestData.value;

	const gen = Number(data.generation ?? 0);
	const cons = Number(data.consumption ?? prev?.consumption ?? 0);
	if (!Number.isFinite(gen) || !Number.isFinite(cons)) return;

	const merged: EnergyUpdate = {
		householdId: data.householdId ?? prev?.householdId ?? id,
		consumption: cons,
		generation: gen,
		net: gen - cons,
		timestamp: data.timestamp ?? now,
	};

	history.value = pruneHistory([...history.value, { t: now, gen, cons }]);
	latestData.value = merged;
	lastUpdatedAt.value = now;
	saveCache(id, { latest: merged, at: now, history: history.value });
	});
 
	// Drop points older than 5 min even when no new data arrives
	const pruneTimer = setInterval(() => {
		const pruned = pruneHistory(history.value);
		if (pruned.length !== history.value.length) history.value = pruned;
	}, 30_000);
 
	return {
		key, id, socket, refs: 0, closeTimer: null, pruneTimer,
		isConnected, error, latestData, lastUpdatedAt, history,
	};
};
 
const acquire = (id: string, serverUrl: string): Channel => {
	const key = `${serverUrl}|${id}`;
	let ch = channels.get(key);
	if (!ch) {
		ch = createChannel(key, id, serverUrl);
		channels.set(key, ch);
	}
	if (ch.closeTimer) {
		clearTimeout(ch.closeTimer);
		ch.closeTimer = null;
	}
	ch.refs++;
	return ch;
};
 
const release = (ch: Channel) => {
	ch.refs--;
	if (ch.refs > 0) return;
 
	// Grace period so quick remounts reuse the open socket instead of reconnecting
	ch.closeTimer = setTimeout(() => {
		if (ch.refs > 0) return;
		ch.socket.disconnect();
		clearInterval(ch.pruneTimer);
		channels.delete(ch.key);
	}, CLOSE_GRACE_MS);
};
 
/* ------------------------------------------------------------------ */
/* Composable                                                          */
/* ------------------------------------------------------------------ */
 
export function useHouseholdWebSocket(householdId: MaybeRefOrGetter<string>, serverUrl: string) {
	const channel = shallowRef<Channel | null>(null);
 
	const detach = () => {
		if (channel.value) release(channel.value);
		channel.value = null;
	};
 
	const attach = (id: string) => {
		detach();
		if (id) channel.value = acquire(id, serverUrl);
	};
 
	watch(() => toValue(householdId), attach, { immediate: true });
	onScopeDispose(detach);
 
	const reconnect = () => {
		channel.value?.socket.disconnect().connect();
	};
 
	return {
		isConnected: computed(() => channel.value?.isConnected.value ?? false),
		error: computed(() => channel.value?.error.value ?? null),
		/** Last known update. Hydrated from the cache (max 5 min old), so it is available immediately on remount. */
		latestData: computed(() => channel.value?.latestData.value ?? null),
		/** Epoch ms of the last update, 0 if none. Compare with Date.now() to show "updated Xs ago". */
		lastUpdatedAt: computed(() => channel.value?.lastUpdatedAt.value ?? 0),
		/** Rolling 5-minute history, oldest first. */
		history: computed(() => channel.value?.history.value ?? []),
		reconnect,
	};
}
 
