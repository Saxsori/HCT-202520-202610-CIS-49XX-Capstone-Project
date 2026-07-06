<template>
  <ion-page>
    <ion-content class="ion-no-padding">
      <div class="ai-page">

        <!-- Header -->
        <div class="header">
          <div>
            <h1>AI Recommendations</h1>
            <p>Energy prediction model</p>
          </div>
        </div>

        <!-- Top Card -->
        <div class="card card-top">
          <div class="card-top-row">
            <span class="badge-impact">● HIGH IMPACT · TODAY</span>
            <span class="badge-pts">+34 pts</span>
          </div>
          <h2>Shift Laundry to Peak Solar Hours</h2>
          <p class="card-desc">Solar peaks 11am–2pm at 4.8 kWh surplus. Running laundry during this window avoids grid draw.</p>
          <div class="stats-row">
            <div class="stat">
              <span class="stat-val green">+34</span>
              <span class="stat-label">score pts</span>
            </div>
            <div class="stat">
              <span class="stat-val blue">1.4</span>
              <span class="stat-label">kWh saved</span>
            </div>
            <div class="stat">
              <span class="stat-val orange">92%</span>
              <span class="stat-label">confidence</span>
            </div>
          </div>
          <button class="apply-btn" @click="applySuggestion">Apply This Suggestion</button>
        </div>

        <!-- Medium Card -->
        <div class="card card-medium">
          <div class="card-header-row">
            <h3>Reduce Evening Consumption</h3>
            <span class="badge-medium">Medium</span>
          </div>
          <p class="card-desc">3 neighbors need energy 6–9pm. Dimming lights 20% frees 0.6 kWh for transfer — earns 12 bonus pts.</p>
          <div class="tag-row">
            <span class="tag green-tag">+12 pts</span>
            <span class="tag blue-tag">0.6 kWh</span>
          </div>
        </div>

        <!-- Timing Card -->
        <div class="card card-timing">
          <div class="card-header-row">
            <h3>Pre-Cool Before Peak</h3>
            <span class="badge-timing">Timing</span>
          </div>
          <p class="card-desc">Run A/C 1–3pm using solar surplus. Reduces evening grid demand.</p>
        </div>
      </div>
    </ion-content>
  </ion-page>
</template>

<script setup lang="ts">
import { reactive } from 'vue';
import { IonPage, IonContent } from '@ionic/vue';
import { useRouter } from 'vue-router';

const router = useRouter();

const toggles = reactive({
  surplus: true,
  neighbors: false,
  scheduling: true,
});

const toggleSetting = (setting: keyof typeof toggles) => {
  toggles[setting] = !toggles[setting];
};

const goBack = () => {
  router.back();
};

const applySuggestion = () => {
  console.log('Applying suggestion');
  // Add your logic here
};
</script>

<style scoped>
.ai-page {
  background: #12151e;
  min-height: 100%;
  padding-bottom: 80px;
  font-family: 'DM Sans', sans-serif;
}

.header {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 20px 20px 0;
}

.back-btn {
  width: 32px;
  height: 32px;
  border-radius: 10px;
  background: #1a1f2e;
  border: 1px solid #1e2336;
  color: #fff;
  font-size: 20px;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.back-btn:hover {
  background: #252b3b;
}

.header h1 {
  font-size: 22px;
  font-weight: 700;
  color: #fff;
  letter-spacing: -0.5px;
  margin: 0;
}

.header p {
  font-size: 12px;
  color: #4a5568;
  margin-top: 1px;
  margin-bottom: 0;
}

/* Cards */
.card {
  margin: 16px 20px 0;
  border-radius: 16px;
  padding: 18px;
}

.card-top {
  background: #1a1f2e;
  border: 1px solid #1e2336;
}

.card-medium {
  background: #1a1f2e;
  border: 1px solid #1e2336;
}

.card-timing {
  background: #1e1a10;
  border: 1px solid #2e2510;
}

.card-top-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 10px;
}

.badge-impact {
  font-size: 10px;
  font-weight: 700;
  color: #2dff6e;
  letter-spacing: 0.8px;
}

.badge-pts {
  font-size: 11px;
  font-weight: 700;
  color: #2dff6e;
  background: #0f2016;
  border: 1px solid #1a3a28;
  border-radius: 20px;
  padding: 2px 10px;
}

.card h2 {
  font-size: 17px;
  font-weight: 700;
  color: #fff;
  margin-bottom: 6px;
}

.card h3 {
  font-size: 15px;
  font-weight: 700;
  color: #fff;
  margin: 0;
}

.card-desc {
  font-size: 13px;
  color: #4a5568;
  line-height: 1.5;
  margin-bottom: 14px;
}

.card-header-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 8px;
}

.badge-medium {
  font-size: 11px;
  font-weight: 600;
  color: #c9d1e9;
  background: #252b3b;
  border-radius: 20px;
  padding: 3px 10px;
}

.badge-timing {
  font-size: 11px;
  font-weight: 600;
  color: #f59e0b;
  background: #2a1f0a;
  border-radius: 20px;
  padding: 3px 10px;
}

.stats-row {
  display: flex;
  gap: 24px;
  margin-bottom: 16px;
}

.stat {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.stat-val {
  font-size: 22px;
  font-weight: 700;
}

.stat-val.green  { color: #2dff6e; }
.stat-val.blue   { color: #60a5fa; }
.stat-val.orange { color: #f59e0b; }

.stat-label {
  font-size: 11px;
  color: #4a5568;
}

.apply-btn {
  width: 100%;
  padding: 14px;
  background: #2dff6e;
  color: #0a0f0a;
  border: none;
  border-radius: 12px;
  font-size: 15px;
  font-weight: 700;
  cursor: pointer;
}

.apply-btn:hover {
  background: #22c55e;
}

.tag-row {
  display: flex;
  gap: 8px;
}

.tag {
  font-size: 11px;
  font-weight: 700;
  border-radius: 20px;
  padding: 3px 10px;
}

.green-tag { color: #2dff6e; background: #0f2016; border: 1px solid #1a3a28; }
.blue-tag  { color: #60a5fa; background: #0f1a2e; border: 1px solid #1a2a4a; }

/* Section label */
.section-label {
  font-size: 11px;
  font-weight: 700;
  color: #4a5568;
  letter-spacing: 1.2px;
  padding: 20px 20px 8px;
}

/* Automation */
.automation-list {
  margin: 0 20px;
  background: #1a1f2e;
  border: 1px solid #1e2336;
  border-radius: 16px;
  overflow: hidden;
}

.auto-item {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 14px 16px;
  border-bottom: 1px solid #1e2336;
}

.auto-item:last-child {
  border-bottom: none;
}

.auto-icon {
  width: 36px;
  height: 36px;
  border-radius: 10px;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 16px;
  flex-shrink: 0;
}

.green-icon  { background: #0f2016; }
.blue-icon   { background: #0f1a2e; }
.purple-icon { background: #1a1030; }

.auto-info { flex: 1; }

.auto-title {
  font-size: 13px;
  font-weight: 600;
  color: #c9d1e9;
}

.auto-sub {
  font-size: 11px;
  color: #4a5568;
  margin-top: 2px;
}

/* Toggle - Fixed */
.toggle {
  width: 44px;
  height: 26px;
  border-radius: 13px;
  cursor: pointer;
  position: relative;
  transition: background 0.2s;
  flex-shrink: 0;
}

.toggle::after {
  content: '';
  position: absolute;
  top: 3px;
  width: 20px;
  height: 20px;
  border-radius: 50%;
  background: #fff;
  transition: left 0.2s;
}

.toggle.on {
  background: #2dff6e;
}

.toggle.on::after {
  left: 21px;
}

.toggle.off {
  background: #2a2f3e;
}

.toggle.off::after {
  left: 3px;
}
</style>