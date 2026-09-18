<template>
    <ion-page>
        <main-header :headerTitle="'Energy Forecast'" />

        <ion-content class="ion-padding">

            <!-- Meta row -->
            <ion-card>
                <ion-card-content>
                    <div class="forecast-meta">
                        <p class="forecast-sub" v-if="hours.length">
                            AI prediction · next {{ hours.length }} hours
                        </p>

                        <p class="forecast-sub" v-else>
                            AI prediction
                        </p>

                        <ion-badge color="medium" class="accuracy-badge">
                            {{ confidence != null ? confidence + '% confident' : '—' }}
                        </ion-badge>
                    </div>
                </ion-card-content>
            </ion-card>

            <!-- Loading -->
            <ion-card v-if="loading">
                <ion-card-content class="status-card">
                    <ion-spinner name="crescent" />
                    <p>Loading forecast…</p>
                </ion-card-content>
            </ion-card>

            <!-- Error -->
            <ion-card v-else-if="error">
                <ion-card-content class="status-card">
                    <p class="text-danger">{{ error }}</p>
                </ion-card-content>
            </ion-card>

            <!-- Loaded but empty -->
            <ion-card v-else-if="!hours.length">
                <ion-card-content class="status-card">
                    <p>No forecast data is available right now.</p>
                </ion-card-content>
            </ion-card>

            <!-- Loaded forecast -->
            <template v-else>

                <!-- Summary + Chart -->
                <ion-card>
                    <ion-card-content>

                        <div class="summary-row">

                            <div>
                                <p class="summary-label">
                                    EXPECTED {{ totalSurplus >= 0 ? 'SURPLUS' : 'DEFICIT' }}
                                </p>

                                <p
                                    class="summary-val"
                                    :class="totalSurplus >= 0 ? 'text-primary' : 'text-danger'"
                                >
                                    {{ Math.abs(totalSurplus).toFixed(2) }} kWh
                                </p>
                            </div>

                            <div class="text-right">
                                <p class="summary-label">
                                    GENERATION
                                </p>

                                <p class="summary-val">
                                    {{ totalForecast }} kWh
                                </p>
                            </div>

                        </div>

                        <div class="stats-row">
                            <div class="stat">
                                <p class="stat-label">
                                    Consumption
                                </p>

                                <p class="stat-val">
                                    {{ totalConsumption.toFixed(2) }} kWh
                                </p>
                            </div>
                        </div>

                        <div class="chart-wrap">
                            <Bar
                                :key="chartKey"
                                :data="chartData"
                                :options="chartOptions"
                            />
                        </div>

                        <div class="legend">
                            <span class="legend-item">
                                <span class="dot dot-primary" />
                                Surplus
                            </span>

                            <span class="legend-item">
                                <span class="dot dot-danger" />
                                Deficit
                            </span>
                        </div>

                    </ion-card-content>
                </ion-card>

                <!-- Hourly Breakdown -->
                <p class="section-label">
                    HOURLY BREAKDOWN
                </p>

                <ion-card>
                    <ion-list lines="full">

                        <ion-item
                            v-for="h in hours"
                            :key="h.time"
                            :class="{ 'is-now': isCurrentHour(h.time) }"
                        >

                            <ion-label>

                                <h3
                                    :class="{
                                        'text-danger':
                                            h.energy_status === 'deficit'
                                    }"
                                >
                                    {{ hourLabel(h.time) }}

                                    <ion-badge
                                        v-if="isCurrentHour(h.time)"
                                        color="primary"
                                        class="now-tag"
                                    >
                                        NOW
                                    </ion-badge>

                                    <span
                                        v-if="h.energy_status === 'deficit'"
                                        aria-hidden="true"
                                    >
                                        ⚠️
                                    </span>
                                </h3>

                                <p>
                                    {{ h.predicted_generation.toFixed(2) }}
                                    gen ·
                                    {{ h.predicted_consumption.toFixed(2) }}
                                    used
                                </p>

                            </ion-label>

                            <div slot="end" class="text-right">

                                <p
                                    class="breakdown-val"
                                    :class="
                                        h.energy_balance >= 0
                                            ? 'text-primary'
                                            : 'text-danger'
                                    "
                                >
                                    {{ Math.abs(h.energy_balance).toFixed(3) }}
                                    kWh
                                </p>

                                <ion-badge
                                    :color="
                                        h.energy_balance >= 0
                                            ? 'primary'
                                            : 'danger'
                                    "
                                >
                                    {{ h.energy_status }}
                                </ion-badge>

                            </div>

                        </ion-item>

                    </ion-list>
                </ion-card>

            </template>

        </ion-content>
    </ion-page>
</template>


<script setup lang="ts">

import {
    ref,
    computed,
    onMounted,
    onUnmounted
} from 'vue';

import {
    IonPage,
    IonContent,
    IonCard,
    IonCardContent,
    IonList,
    IonItem,
    IonLabel,
    IonBadge,
    IonSpinner
} from '@ionic/vue';

import MainHeader from '@/components/MainHeader.vue';

import {
    getForecast
} from '@/services/forcastApi';

import { useAuth } from '@/composables/useAuth';

import {
    Chart as ChartJS,
    Title,
    Tooltip,
    Legend,
    BarElement,
    CategoryScale,
    LinearScale
} from 'chart.js';

import ChartDataLabels from 'chartjs-plugin-datalabels';

import { Bar } from 'vue-chartjs';

import { getCssVar } from '@/utils/theme';


ChartJS.register(
    Title,
    Tooltip,
    Legend,
    BarElement,
    CategoryScale,
    LinearScale,
    ChartDataLabels
);


// ── Authentication ─────────────────────────────────────────────

const { user } = useAuth();


// ── State ───────────────────────────────────────────────────────

const loading = ref(true);

const error = ref('');

const hours = ref<any[]>([]);

const confidence = ref<number | null>(null);

const chartKey = ref(0);

let hourlyTimer: ReturnType<typeof setTimeout> | null = null;

let safetyTimer: ReturnType<typeof setInterval> | null = null;


// ── Data loading ───────────────────────────────────────────────

async function loadForecast(isInitial = false) {

    const householdId = user.value?.household_id;

    if (!householdId) {
        error.value = 'Household ID is not available.';
        loading.value = false;
        return;
    }

    if (isInitial) {
        loading.value = true;
    }

    error.value = '';

    try {

        const data = await getForecast(householdId);

        const records = Array.isArray(data)
            ? data
            : [];

        hours.value = records;

        // Read confidence off the first record
        confidence.value =
            records.length && records[0].confidence != null
                ? Number(records[0].confidence)
                : null;

        chartKey.value++;

    } catch (e: any) {

        error.value =
            e?.message ??
            'Failed to load forecast';

        confidence.value = null;

    } finally {

        if (isInitial) {
            loading.value = false;
        }

    }

}


// ── Scheduling ─────────────────────────────────────────────────

function scheduleHourlyRefresh() {

    const now = new Date();

    const next = new Date(now);

    next.setHours(
        now.getHours() + 1,
        0,
        5,
        0
    );

    const delay =
        next.getTime() - now.getTime();


    hourlyTimer = setTimeout(async () => {

        await loadForecast(false);

        scheduleHourlyRefresh();

    }, delay);

}


// ── Lifecycle ──────────────────────────────────────────────────

onMounted(async () => {

    await loadForecast(true);

    scheduleHourlyRefresh();

    safetyTimer = setInterval(
        () => loadForecast(false),
        5 * 60 * 1000
    );

});


onUnmounted(() => {

    if (hourlyTimer) {
        clearTimeout(hourlyTimer);
    }

    if (safetyTimer) {
        clearInterval(safetyTimer);
    }

});


// ── Formatting helpers ─────────────────────────────────────────

function hourLabel(time: string) {

    return new Date(time).toLocaleTimeString(
        'en-US',
        {
            hour: 'numeric'
        }
    );

}


function isCurrentHour(time: string) {

    const now = new Date();

    const t = new Date(time);

    return (
        now.getFullYear() === t.getFullYear() &&
        now.getMonth() === t.getMonth() &&
        now.getDate() === t.getDate() &&
        now.getHours() === t.getHours()
    );

}


// ── Totals ─────────────────────────────────────────────────────

const totalForecast = computed(() =>
    hours.value
        .reduce(
            (sum, h) =>
                sum + h.predicted_generation,
            0
        )
        .toFixed(2)
);


const totalConsumption = computed(() =>
    hours.value.reduce(
        (sum, h) =>
            sum + h.predicted_consumption,
        0
    )
);


const totalSurplus = computed(() =>
    hours.value.reduce(
        (sum, h) =>
            sum + h.energy_balance,
        0
    )
);


// ── Chart ──────────────────────────────────────────────────────

const chartData = computed(() => {

    const primary = getCssVar(
        '--ion-color-primary',
        '#497d00'
    );

    const danger = getCssVar(
        '--ion-color-danger',
        '#e7000b'
    );

    return {

        labels: hours.value.map(
            h => hourLabel(h.time)
        ),

        datasets: [

            {
                label: 'kWh',

                // Use absolute value so all bars go UP
                data: hours.value.map(
                    h => Math.abs(h.energy_balance)
                ),

                backgroundColor: hours.value.map(
                    h =>
                        h.energy_balance >= 0
                            ? primary
                            : danger
                ),

                borderRadius: 4,

                maxBarThickness: 24
            }

        ]

    };

});


const chartOptions = computed(() => {

    const medium = getCssVar(
        '--ion-color-medium',
        '#737373'
    );

    const text = getCssVar(
        '--ion-text-color',
        '#0a0a0a'
    );

    const cardBg = getCssVar(
        '--ion-card-background',
        '#ffffff'
    );

    const border = getCssVar(
        '--ion-border-color',
        '#e5e5e5'
    );


    return {

        responsive: true,

        maintainAspectRatio: true,

        aspectRatio: 3.2,

        animation: {
            duration: 400,
            easing: 'easeOutQuart' as const
        },

        plugins: {

            legend: {
                display: false
            },

            tooltip: {

                backgroundColor: cardBg,

                borderColor: border,

                borderWidth: 1,

                titleColor: medium,

                bodyColor: text,

                padding: 8,

                callbacks: {

                    label: (ctx: any) => {
                        const raw = hours.value[ctx.dataIndex]?.energy_balance ?? 0;
                        const sign = raw >= 0 ? '+' : '-';
                        return `${sign}${Math.abs(raw).toFixed(3)} kWh`;
                    }

                }

            },

            datalabels: {

                display: true,

                anchor: 'end',

                align: 'end',

                offset: 2,

                clamp: true,

                color: text,

                font: {
                    size: 9,
                    weight: '600' as const
                },

                formatter: (value: number, ctx: any) => {
                    const raw = hours.value[ctx.dataIndex]?.energy_balance ?? 0;
                    const sign = raw >= 0 ? '+' : '';
                    return `${sign}${Math.abs(raw).toFixed(3)}`;
                }

            }

        },

        scales: {

            x: {

                grid: {
                    display: false
                },

                ticks: {
                    color: medium,
                    font: {
                        size: 10
                    },
                    maxTicksLimit: 8
                },

                border: {
                    display: false
                }

            },

            y: {

                // Add headroom so labels aren't clipped
                grace: '15%',

                grid: {
                    color: border
                },

                ticks: {

                    color: medium,

                    callback: (v: any) =>
                        `${v} kWh`

                },

                border: {
                    display: false
                }

            }

        }

    };

});

</script>

<style scoped>

.ion-page {
    background: var(--ion-background-color);
}


.forecast-meta {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
}


.forecast-sub {
    font-size: 12px;
    color: var(--ion-color-medium);
    margin: 0;
}


.accuracy-badge {
    font-size: 10px;
    text-transform: uppercase;
    letter-spacing: 1px;
}


.status-card {
    text-align: center;
    padding: 24px 18px;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 10px;
}


.status-card p {
    margin: 0;
    color: var(--ion-color-medium);
}


.summary-row {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    margin-bottom: 16px;
}


.summary-label {
    font-size: 10px;
    font-weight: 700;
    color: var(--ion-color-medium);
    letter-spacing: 1px;
    margin: 0 0 4px;
}


.summary-val {
    font-size: 28px;
    font-weight: 700;
    margin: 0;
}


.text-primary {
    color: var(--ion-color-primary);
}


.text-danger {
    color: var(--ion-color-danger);
}


.text-right {
    text-align: right;
}


.stats-row {
    padding: 12px 0 16px;
    border-bottom: 1px solid var(--ion-border-color);
    margin-bottom: 16px;
}


.stat-label {
    font-size: 10px;
    font-weight: 600;
    color: var(--ion-color-medium);
    letter-spacing: 0.5px;
    margin: 0 0 3px;
}


.stat-val {
    font-size: 15px;
    font-weight: 700;
    margin: 0;
}


.chart-wrap {
    width: 100%;
    max-height: 160px;
    margin-bottom: 12px;
}


.chart-wrap canvas {
    max-height: 160px !important;
}


.legend {
    display: flex;
    gap: 16px;
}


.legend-item {
    display: flex;
    align-items: center;
    gap: 6px;
    font-size: 12px;
    color: var(--ion-color-medium);
}


.dot {
    width: 10px;
    height: 10px;
    border-radius: 2px;
}


.dot-primary {
    background: var(--ion-color-primary);
}


.dot-danger {
    background: var(--ion-color-danger);
}


.section-label {
    font-size: 11px;
    font-weight: 700;
    color: var(--ion-color-medium);
    letter-spacing: 1.2px;
    margin: 20px 4px 8px;
}


.breakdown-val {
    font-size: 15px;
    font-weight: 700;
    margin: 0 0 4px;
}


.now-tag {
    font-size: 9px;
    margin-left: 6px;
}


ion-item.is-now {
    --background: rgba(
        var(--ion-color-primary-rgb),
        0.06
    );
}

</style>