<template>
  <div class="app">
    <div class="bg-glow top"></div>
    <div class="bg-glow bottom"></div>

    <div class="card">

      <!-- Logo -->
      <div class="logo-wrap">
        <div class="logo-icon">
          <svg width="28" height="28" viewBox="0 0 24 24" fill="none">
            <path d="M13 2L4.09 12.11a1 1 0 0 0 .77 1.64H11l-2 8.25L19.91 11.9a1 1 0 0 0-.77-1.64H13L15 2z"
              fill="url(#bolt)" />
            <defs>
              <linearGradient id="bolt" x1="4" y1="2" x2="20" y2="22" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stop-color="#6effc8" />
                <stop offset="100%" stop-color="#00c97a" />
              </linearGradient>
            </defs>
          </svg>
        </div>
        <h1 class="brand-title">Grid<span>Share</span></h1>
        <div class="brand-badge">Household Portal</div>
        <p>Decentralized peer-to-peer energy sharing on blockchain</p>
      </div>

      <!-- Form -->
      <div class="form">

        <!-- Household ID -->
        <div class="field">
          <label>HOUSEHOLD ID</label>
          <div class="input-row" :class="{ error: errors.id, success: touched.id && !errors.id }">
            <svg class="ico" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
              <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
              <polyline points="9 22 9 12 15 12 15 22" />
            </svg>
            <input
              v-model="household.id"
              type="text"
              placeholder="e.g. HH-00421"
              maxlength="10"
              @blur="validateId"
              @input="clearError('id')"
            />
            <svg v-if="touched.id && !errors.id" class="check-ico" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
              <polyline points="20 6 9 17 4 12" />
            </svg>
          </div>
          <span v-if="errors.id" class="error-msg">{{ errors.id }}</span>
        </div>

        <!-- PIN -->
        <div class="field">
          <label>4-DIGIT PIN</label>
          <div class="pin-row">
            <input
              v-for="(_, i) in 4"
              :key="i"
              :ref="el => pinRefs[i] = el"
              v-model="household.pin[i]"
              type="password"
              inputmode="numeric"
              maxlength="1"
              class="pin-box"
              :class="{
                filled:        household.pin[i],
                'pin-error':   errors.pin && pinTouched,
                'pin-success': !errors.pin && pinTouched && household.pin.every(d => d !== '')
              }"
              @input="onPinInput(i)"
              @keydown.backspace="onPinBackspace(i)"
              @paste.prevent="onPinPaste($event)"
              @blur="validatePin"
            />
          </div>
          <span v-if="errors.pin && pinTouched" class="error-msg center">{{ errors.pin }}</span>
        </div>

        <!-- Login error banner -->
        <transition name="shake">
          <div v-if="loginError" class="login-error">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <circle cx="12" cy="12" r="10"/>
              <line x1="12" y1="8" x2="12" y2="12"/>
              <line x1="12" y1="16" x2="12.01" y2="16"/>
            </svg>
            {{ loginError }}
          </div>
        </transition>

        <button class="btn-sign" @click="handleLogin" :disabled="!isReady || loading">
          <span v-if="!loading">Sign In Securely</span>
          <span v-else class="spinner"></span>
        </button>

      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, reactive } from 'vue'
import { useRouter } from 'vue-router'

const router = useRouter()
const loading    = ref(false)
const loginError = ref('')
const pinTouched = ref(false)
const pinRefs    = ref([])

const household = reactive({ id: '', pin: ['', '', '', ''] })
const errors    = reactive({ id: '', pin: '' })
const touched   = reactive({ id: false })

// API Configuration
const API_BASE_URL = 'http://localhost:8000'

const isReady = computed(() =>
  !errors.id && !errors.pin &&
  household.id.trim().length >= 3 &&
  household.pin.every(d => d !== '')
)

function validateId() {
  touched.id = true
  const val = household.id.trim().toUpperCase()
  if (!val) {
    errors.id = 'Household ID is required.'
  } else if (!val.startsWith('HH')) {
    errors.id = 'ID must start with "HH" (e.g. HH-00421).'
  } else if (!/^HH-\d+$/.test(val)) {
    errors.id = 'Format must be HH-XXXXX (e.g. HH-00421).'
  } else {
    errors.id = ''
  }
}

function validatePin() {
  pinTouched.value = true
  if (household.pin.some(d => d === '')) {
    errors.pin = 'Please enter all 4 digits.'
  } else {
    errors.pin = ''
  }
}

function clearError(field) {
  if (field === 'id') errors.id = ''
}

function onPinInput(i) {
  if (household.pin[i] && !/^\d$/.test(household.pin[i])) {
    household.pin[i] = ''
    return
  }
  errors.pin = ''
  if (household.pin[i] && i < 3) pinRefs.value[i + 1]?.focus()
  if (i === 3 && household.pin[i]) validatePin()
}

function onPinBackspace(i) {
  if (!household.pin[i] && i > 0) {
    household.pin[i - 1] = ''
    pinRefs.value[i - 1]?.focus()
  }
}

function onPinPaste(e) {
  const digits = (e.clipboardData.getData('text') || '').replace(/\D/g, '').slice(0, 4)
  digits.split('').forEach((d, i) => { household.pin[i] = d })
  pinRefs.value[Math.min(digits.length, 3)]?.focus()
  validatePin()
}

async function handleLogin() {
  validateId()
  validatePin()
  if (!isReady.value) return

  loginError.value = ''
  loading.value = true

  try {
    const response = await fetch(`${API_BASE_URL}/api/login`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        householdID: household.id.trim().toUpperCase(),
        pin: household.pin.join('')
      })
    })

    const data = await response.json()

    if (!response.ok) {
      throw new Error(data.detail || 'Invalid Household ID or PIN')
    }

    if (data.success) {
      // Store user data in localStorage
      localStorage.setItem('user', JSON.stringify(data.user))
      localStorage.setItem('householdID', household.id.trim().toUpperCase())
      
      // Redirect to dashboard/home page
      router.push('/home')
    } else {
      throw new Error(data.message || 'Login failed')
    }
  } catch (error) {
    loginError.value = error.message || 'Invalid Household ID or PIN. Please try again.'
    // Clear PIN fields on error
    household.pin = ['', '', '', '']
    pinRefs.value[0]?.focus()
  } finally {
    loading.value = false
  }
}
</script>

<style scoped>
@import url('https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@700;800&family=DM+Sans:wght@400;500&display=swap');

*, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }

.app {
  min-height: 100vh;
  display: flex;
  align-items: center;
  justify-content: center;
  background: #090d14;
  font-family: 'DM Sans', sans-serif;
  position: relative;
  overflow: hidden;
  padding: 20px;
}

.bg-glow {
  position: absolute;
  border-radius: 50%;
  filter: blur(80px);
  pointer-events: none;
}
.bg-glow.top {
  width: 360px; height: 360px;
  top: -120px; left: 50%; transform: translateX(-50%);
  background: radial-gradient(circle, rgba(0,201,122,0.12) 0%, transparent 70%);
}
.bg-glow.bottom {
  width: 300px; height: 300px;
  bottom: -100px; right: 10%;
  background: radial-gradient(circle, rgba(0,100,255,0.07) 0%, transparent 70%);
}

/* ── Card ── */
.card {
  width: 100%;
  max-width: 390px;
  background: #0e1520;
  border-radius: 28px;
  border: 1px solid rgba(255,255,255,0.06);
  padding: 36px 28px 40px;
  box-shadow: 0 30px 80px rgba(0,0,0,0.5);
}

/* ── Title ── */
.logo-wrap {
  text-align: center;
  margin-bottom: 36px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
}
.logo-icon {
  width: 62px; height: 62px;
  background: linear-gradient(145deg, #0a2e1e, #0d3a22);
  border-radius: 18px;
  border: 1px solid rgba(0,201,122,0.3);
  display: inline-flex;
  align-items: center; justify-content: center;
  box-shadow: 0 0 30px rgba(0,201,122,0.2), inset 0 1px 0 rgba(255,255,255,0.05);
  margin-bottom: 2px;
}
.brand-title {
  font-family: 'Plus Jakarta Sans', sans-serif;
  font-size: 26px;
  font-weight: 800;
  color: #ffffff;
  letter-spacing: -0.3px;
  line-height: 1;
}
.brand-title span {
  background: linear-gradient(135deg, #00e68a, #00c97a);
  -webkit-background-clip: text;
  -webkit-text-fill-color: transparent;
  background-clip: text;
}
.brand-badge {
  display: inline-block;
  padding: 4px 14px;
  background: rgba(0,230,138,0.07);
  border: 1px solid rgba(0,230,138,0.18);
  border-radius: 20px;
  font-size: 10px;
  font-weight: 600;
  letter-spacing: 1.8px;
  text-transform: uppercase;
  color: #00c97a;
}
.logo-wrap p {
  color: #4a5a6e;
  font-size: 12.5px;
  line-height: 1.7;
  max-width: 220px;
}

/* ── Form ── */
.form { display: flex; flex-direction: column; gap: 20px; }

.field label {
  display: block;
  font-size: 10.5px;
  font-weight: 600;
  letter-spacing: 1px;
  color: #4a5a6e;
  margin-bottom: 8px;
  text-transform: uppercase;
}

.input-row {
  display: flex;
  align-items: center;
  background: #131c28;
  border-radius: 12px;
  border: 1.5px solid rgba(255,255,255,0.06);
  padding: 0 14px;
  gap: 10px;
  transition: border-color 0.2s;
}
.input-row:focus-within { border-color: rgba(0,230,138,0.35); }
.input-row.error        { border-color: rgba(255,80,80,0.5); }
.input-row.success      { border-color: rgba(0,230,138,0.35); }

.ico       { color: #3a4d61; flex-shrink: 0; }
.check-ico { color: #00e68a; flex-shrink: 0; }

.input-row input {
  flex: 1;
  background: transparent;
  border: none; outline: none;
  color: #c8d8e8;
  font-family: 'DM Sans', sans-serif;
  font-size: 14.5px;
  padding: 14px 0;
}
.input-row input::placeholder { color: #2e3e50; }

/* ── Validation messages ── */
.error-msg {
  display: block;
  font-size: 11.5px;
  color: #ff6b6b;
  margin-top: 6px;
  padding-left: 4px;
}
.error-msg.center { text-align: center; padding-left: 0; }

.login-error {
  display: flex;
  align-items: center;
  gap: 8px;
  background: rgba(255,80,80,0.08);
  border: 1px solid rgba(255,80,80,0.2);
  border-radius: 10px;
  padding: 11px 14px;
  font-size: 13px;
  color: #ff7b7b;
}

/* ── PIN ── */
.pin-row {
  display: flex;
  gap: 12px;
  justify-content: center;
}
.pin-box {
  width: 68px; height: 68px;
  background: #131c28;
  border: 1.5px solid rgba(255,255,255,0.07);
  border-radius: 14px;
  text-align: center;
  font-size: 24px;
  font-family: 'Plus Jakarta Sans', sans-serif;
  color: #00e68a;
  outline: none;
  caret-color: #00e68a;
  transition: all 0.2s;
}
.pin-box:focus {
  border-color: rgba(0,230,138,0.5);
  box-shadow: 0 0 0 3px rgba(0,230,138,0.1);
  background: #162030;
}
.pin-box.filled      { border-color: rgba(0,230,138,0.3); background: #132820; }
.pin-box.pin-error   { border-color: rgba(255,80,80,0.5); background: #1f1218; }
.pin-box.pin-success { border-color: rgba(0,230,138,0.4); }

/* ── Button ── */
.btn-sign {
  width: 100%;
  padding: 16px;
  background: linear-gradient(135deg, #00e68a, #00c97a);
  border: none;
  border-radius: 14px;
  font-family: 'Plus Jakarta Sans', sans-serif;
  font-size: 15px;
  font-weight: 700;
  color: #041a0e;
  cursor: pointer;
  letter-spacing: 0.2px;
  transition: all 0.25s ease;
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 52px;
}
.btn-sign:hover:not(:disabled) {
  background: linear-gradient(135deg, #12ffaa, #00e68a);
  box-shadow: 0 8px 24px rgba(0,230,138,0.3);
  transform: translateY(-1px);
}
.btn-sign:disabled { opacity: 0.35; cursor: not-allowed; }

.spinner {
  width: 20px; height: 20px;
  border: 2px solid rgba(4,26,14,0.3);
  border-top-color: #041a0e;
  border-radius: 50%;
  animation: spin 0.7s linear infinite;
}
@keyframes spin { to { transform: rotate(360deg); } }

/* ── Shake ── */
.shake-enter-active { animation: shake 0.4s ease; }
@keyframes shake {
  0%, 100% { transform: translateX(0); }
  20%       { transform: translateX(-6px); }
  40%       { transform: translateX(6px); }
  60%       { transform: translateX(-4px); }
  80%       { transform: translateX(4px); }
}
</style>