<template>
  <ion-page>
    <ion-content class="ion-no-padding">
      <div class="rankings-page">

        <!-- Header -->
        <div class="header">
          <h1>Rankings & Badges</h1>
          <p>Community of 47 households</p>
        </div>

        <!-- Tabs -->
        <div class="tabs">
          <button :class="['tab', activeTab === 'leaderboard' ? 'active' : 'inactive']"
                  @click="activeTab = 'leaderboard'">Leaderboard</button>
          <button :class="['tab', activeTab === 'achievements' ? 'active' : 'inactive']"
                  @click="activeTab = 'achievements'">My Achievements</button>
        </div>

        <!-- Position Card -->
        <div class="position-card">
          <div class="pos-label">YOUR POSITION</div>
          <div class="pos-number">#{{ myPosition }}</div>
          <div class="pos-sub">{{ myPoints }} pts · of {{ totalHouseholds }} households</div>
          <div class="progress-wrap">
            <div class="progress-bar-bg">
              <div class="progress-bar-fill" :style="{ width: progressPct + '%' }"></div>
            </div>
            <div class="progress-labels">
              <span>0</span>
              <span class="mid">{{ ptsToNext }} pts to reach #{{ myPosition - 1 }}</span>
              <span>{{ nextThreshold }}</span>
            </div>
          </div>
        </div>

        <!-- Leaderboard -->
        <div class="leaderboard">
          <div
            v-for="(entry, index) in leaderboard"
            :key="entry.id"
            :class="['list-item', entry.isMe ? 'highlighted' : '']"
          >
            <span v-if="index < 3" class="medal">{{ medals[index] }}</span>
            <span v-else class="rank-badge">#{{ index + 1 }}</span>

            <div class="name-wrap">
              <div :class="['name', entry.isMe ? 'highlight' : '']">
                {{ entry.name }}
              </div>
            </div>

            <div class="score-wrap">
              <div :class="['score', entry.isMe ? 'highlight' : '']">
                {{ entry.points.toLocaleString() }}
              </div>
              <div :class="['delta', entry.delta >= 0 ? 'up' : 'down']">
                {{ entry.delta >= 0 ? '+' : '' }}{{ entry.delta }} today
              </div>
            </div>
          </div>
        </div>

      </div>
    </ion-content>
  </ion-page>
</template>

<script setup lang="ts">
import { ref, computed } from 'vue';
import { IonPage, IonContent } from '@ionic/vue';

const activeTab = ref<'leaderboard' | 'achievements'>('leaderboard');
const medals = ['🥇', '🥈', '🥉'];

const myPosition = 4;
const myPoints = 847;
const totalHouseholds = 47;
const nextThreshold = 1175;
const ptsToNext = nextThreshold - myPoints;
const progressPct = Math.round((myPoints / nextThreshold) * 100);

const leaderboard = ref([
  { id: 1, name: 'Al Barsha · HH-1102', points: 1175, delta: 18,  isMe: false },
  { id: 2, name: 'Deira · HH-0234',     points: 1048, delta: 5,   isMe: false },
  { id: 3, name: 'Jumeirah · HH-3301',  points: 970,  delta: 31,  isMe: false },
  { id: 4, name: 'HH-2847',             points: 847,  delta: 23,  isMe: true  },
  { id: 5, name: 'Mirdif · HH-0891',    points: 803,  delta: -4,  isMe: false },
  { id: 6, name: 'Karama · HH-1455',    points: 754,  delta: 12,  isMe: false },
]);
</script>

<style scoped>
.rankings-page {
  background: #12151e;
  min-height: 100%;
  padding-bottom: 80px;
  font-family: 'DM Sans', sans-serif;
}

.header { 
  padding: 20px 20px 0; 
}

.header h1 { 
  font-size: 24px; 
  font-weight: 700; 
  color: #fff; 
  letter-spacing: -0.5px; 
}

.header p  { 
  font-size: 13px; 
  color: #4a5568; 
  margin-top: 2px; 
}

.tabs { 
  display: flex; 
  gap: 8px; 
  padding: 16px 20px; 
}

.tab { 
  padding: 8px 18px; 
  border-radius: 20px; 
  font-size: 14px; 
  font-weight: 600; 
  cursor: pointer; 
  border: none; 
}

.tab.active   
{ 
  background: #2dff6e; 
  color: #0a0a1a; 
}

.tab.inactive 
{ 
  background: transparent; 
  color: #4a5568; 
  border: 1.5px solid #1e2336; 
}

.position-card {
  margin: 0 20px;
  background: #1a1f2e;
  border: 1px solid #1e2336;
  border-radius: 16px;
  padding: 20px;
}

.pos-label  { 
  font-size: 11px; 
  color: #1adf50; 
  font-weight: 600; 
  letter-spacing: 1.5px; 
  text-align: center; 
}

.pos-number { 
  font-size: 56px; 
  font-weight: 700; 
  color: #2dff6e; 
  text-align: center; 
  line-height: 1; 
  margin: 8px 0 4px; 
}

.pos-sub    { 
  font-size: 13px; 
  color: #4a5568; 
  text-align: center; 
}

.progress-wrap { 
  margin-top: 16px; 
}

.progress-bar-bg   
{ 
  height: 6px; 
  background: #1e2336; 
  border-radius: 3px; 
  overflow: hidden; 
}

.progress-bar-fill { 
  height: 100%; 
  background: linear-gradient(90deg, #1adf50, #2dff6e); 
  border-radius: 3px; 
}

.progress-labels   
{ 
  display: flex; 
  justify-content: space-between; 
  margin-top: 6px; 
  font-size: 11px; 
  color: #4a5568; 
}

.progress-labels .mid { 
  color: #1adf50; 
}

.leaderboard { 
  margin: 16px 20px 0; 
  display: flex; 
  flex-direction: column; 
  gap: 2px; 
}

.list-item {
  display: flex; align-items: center;
  padding: 14px 16px; border-radius: 12px;
  background: #1a1f2e;
}

.list-item.highlighted { 
  background: #0f1e18; 
  border: 1px solid #1a3a28; 
}

.rank-badge { 
  width: 28px; 
  font-size: 12px; 
  color: #1adf50; 
  font-weight: 700; 
  flex-shrink: 0; 
}

.medal      { 
  font-size: 20px; 
  width: 28px; 
  flex-shrink: 0; 
}

.name-wrap { 
  flex: 1; 
  margin-left: 8px; 
}

.name { 
  font-size: 14px; 
  font-weight: 600; 
  color: #c9d1e9; 
}

.name.highlight { 
  color: #2dff6e; 
}

.score-wrap { 
  text-align: right; 
}

.score { 
  font-size: 16px; 
  font-weight: 700; 
  color: #e2e8f0; 
}

.score.highlight { 
  color: #2dff6e; 
}

.delta    { 
  font-size: 11px; 
  font-weight: 600; 
}

.delta.up { 
  color: #2dff6e; 
}

.delta.down { 
  color: #f87171; 
}
</style>