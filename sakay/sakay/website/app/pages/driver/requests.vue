<script setup lang="ts">
import type { IncomingDriverRideRequest } from '~/types/driver'
useHead({ title: 'Ride Requests | SAKAY' })
const authStore = useAuthStore()
const api = useSakayApi()
const router = useRouter()
const dispatch = useDriverDispatch()
const { online: isOnline, active: activeRide, available: availableRequests } = dispatch
const feedback = ref('')
const driverNotice = useState('sakay-driver-cancellation-notice', () => '')
const notificationsOpen = ref(false)
const pendingRequests = computed(() => availableRequests.value.length)
const hasRideInProgress = computed(() => activeRide.value !== null && (
  activeRide.value.status !== 'completed' || activeRide.value.paymentStatus !== 'PAID'
))
const driverName = computed(() => authStore.user?.firstName || 'Driver')
const busy = ref(false)
onMounted(() => { if (driverNotice.value) { feedback.value = driverNotice.value; driverNotice.value = '' }; void dispatch.sync() })
function formatPeso(amount: number) { return '₱' + amount.toFixed(2) }
async function acceptRequest(request: IncomingDriverRideRequest) {
  if (busy.value || !isOnline.value || hasRideInProgress.value) return
  busy.value = true
  feedback.value = ''
  try {
    const trip = await api('/rides/' + request.id + '/status', { method: 'PATCH', body: { status: 'accepted' } })
    activeRide.value = trip.request
    await router.push('/driver/my-ride')
  } catch (error) { feedback.value = sakayError(error); await dispatch.sync() }
  finally { busy.value = false }
}
function declineRequest(request: IncomingDriverRideRequest) {
  dispatch.dismissed.value.push(request.id)
  dispatch.available.value = dispatch.available.value.filter(item => item.id !== request.id)
  feedback.value = 'Request dismissed.'
}
function refreshRequests() { dispatch.dismissed.value = []; void dispatch.sync() }
const availabilityTarget = ref<'switch' | 'button'>('button')
const showSwitchFeedback = computed(() => availabilityTarget.value === 'switch' || isOnline.value || hasRideInProgress.value)
function toggleAvailability(target: 'switch' | 'button') {
  availabilityTarget.value = target
  void dispatch.toggle()
}
function signOut() { authStore.logout(); void router.push('/auth/login?role=driver') }
</script>

<template>
  <main class="requests-page">
    <header class="requests-header">
      <NuxtLink to="/driver/dashboard" class="brand" aria-label="SAKAY driver dashboard">
        <img src="/images/sakay-logo.png" alt="SAKAY" class="brand-logo" />
      </NuxtLink>

      <div class="header-copy">
        <p class="eyebrow">DRIVER PORTAL</p>
        <h1>Ride Request</h1>
        <p>Welcome back, {{ driverName }}. Review incoming rides.</p>
      </div>

      <div class="header-actions">
        <div class="availability-control">
        <button
          class="availability-switch"
          type="button"
          role="switch"
          :aria-checked="isOnline"
          :aria-label="isOnline ? 'Go offline' : 'Go online'"
          :disabled="!authStore.user || dispatch.changingAvailability.value || dispatch.refreshingLocation.value"
          @click="toggleAvailability('switch')"
        >
          <span>{{ isOnline ? 'ONLINE' : 'OFFLINE' }}</span>
          <span class="switch-track" :class="{ 'switch-on': isOnline }">
            <span class="switch-knob"></span>
          </span>
        </button>
          <DriverAvailabilityFeedback v-if="showSwitchFeedback" />
        </div>
        <div class="notification-wrap">
          <button
            class="notification-button"
            type="button"
            aria-label="Notifications"
            :aria-expanded="notificationsOpen"
            @click="notificationsOpen = !notificationsOpen"
          >
            <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path d="M18 9a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4" />
            </svg>
          </button>
          <div v-if="notificationsOpen" class="notification-popover" role="status">
            <strong>You're all caught up</strong>
            <span>No new notifications.</span>
          </div>
        </div>
      </div>
    </header>


    <section v-if="hasRideInProgress" class="offline-card request-paused-card" aria-live="polite">
      <span class="offline-icon empty-icon" aria-hidden="true">—</span>
      <h2>Ride requests paused</h2>
      <p>Your accepted trip is listed under My Rides. Finish it before accepting another request.</p>
      <button class="go-online-button" type="button" @click="router.push('/driver/my-rides')">
        Open My Rides
      </button>
    </section>

    <section v-else-if="!isOnline" class="offline-card" aria-live="polite">
      <span class="offline-icon" aria-hidden="true">
        <svg viewBox="0 0 24 24" fill="none">
          <path d="M4 12a8 8 0 1 1 2.35 5.65M4 18v-6h6" />
          <path d="M12 8v4l2.5 1.5" />
        </svg>
      </span>
      <h2>You’re offline</h2>
      <p>Go online to start receiving ride requests from passengers in Butuan City.</p>
      <button class="go-online-button" type="button" :disabled="!authStore.user || dispatch.changingAvailability.value || dispatch.refreshingLocation.value" @click="toggleAvailability('button')">
          {{ dispatch.changingAvailability.value && availabilityTarget === 'button' ? 'Getting location…' : 'Go Online' }}
        </button>
        <DriverAvailabilityFeedback v-if="!showSwitchFeedback" />
    </section>

    <section v-else class="request-content">
      <p v-if="feedback" class="action-feedback" role="status">{{ feedback }}</p>
      <div class="request-summary">
        <div>
          <span class="status-pulse" aria-hidden="true"></span>
          <strong>{{ pendingRequests }} incoming {{ pendingRequests === 1 ? 'request' : 'requests' }}</strong>
        </div>
        
      </div>


      <div v-if="availableRequests.length" class="request-list">
        <article v-for="request in availableRequests" :key="request.id" class="request-card">
          <header class="request-card-header">
            <div class="passenger-avatar" :style="{ backgroundColor: request.avatarTone }">
              {{ request.initials }}
            </div>
            <div class="passenger-details">
              <h2>{{ request.passenger }}</h2>
              <p>Passenger · {{ request.receivedAt }}</p>
            </div>
            <span class="request-id">{{ request.id }}</span>
          </header>

          <div class="route-details">
            <div class="route-point">
              <span class="route-marker pickup-marker" aria-hidden="true"></span>
              <span class="route-label">Pickup</span>
              <strong>{{ request.pickupName }}</strong>
            </div>
            <div class="route-divider" aria-hidden="true"></div>
            <div class="route-point">
              <span class="route-marker destination-marker" aria-hidden="true"></span>
              <span class="route-label">Destination</span>
              <strong>{{ request.destinationName }}</strong>
            </div>
          </div>

          <div class="trip-estimate">
            <span>Distance · Est. fare</span>
            <strong>{{ request.distanceKm.toFixed(1) }} km <span>·</span> {{ formatPeso(request.estimatedFare) }}</strong>
          </div>

          <div class="request-actions">
            <button
              class="decline-button"
              type="button"
              @click="declineRequest(request)"
            >
              Decline
            </button>
            <button
              class="accept-button"
              type="button"
              @click="acceptRequest(request)"
            >
              Accept
            </button>
          </div>
        </article>
      </div>

      <div v-else class="empty-requests">
        <span class="empty-icon" aria-hidden="true">✓</span>
        <h2>You’re all caught up</h2>
        <p>There are no nearby ride requests left to review.</p>
        <button type="button" class="reset-button" @click="refreshRequests">
          Refresh requests
        </button>
      </div>

      
    </section>

    <DriverBottomNav active="requests" />
  </main>
</template>

<style scoped>
.availability-control { display: grid; justify-items: start; max-width: 22rem; }

.requests-page {
  min-height: 100vh;
  padding: 1.1rem max(1rem, calc((100vw - 760px) / 2)) 6rem;
  background: #F3F3F1;
  color: #292D2A;
  font-family: 'Inter', sans-serif;
}

.requests-header {
  display: flex;
  align-items: center;
  gap: 0.9rem;
  max-width: 760px;
  margin: 0 auto 1.1rem;
}

.brand {
  flex: 0 0 64px;
  display: grid;
  width: 64px;
  height: 42px;
  place-items: center;
}

.brand-logo {
  width: 64px;
  height: 42px;
  object-fit: contain;
}

.header-copy {
  flex: 1;
  min-width: 0;
}

.eyebrow {
  margin: 0 0 0.15rem;
  color: #8A8D87;
  font-size: 0.58rem;
  font-weight: 700;
  letter-spacing: 0.1em;
}

.header-copy h1 {
  margin: 0;
  color: #292D2A;
  font-family: 'Poppins', sans-serif;
  font-size: clamp(1.05rem, 3.4vw, 1.35rem);
  font-weight: 700;
  line-height: 1.2;
}

.header-copy > p:last-child {
  margin: 0.2rem 0 0;
  color: #777D77;
  font-size: 0.68rem;
}

.header-actions {
  display: flex;
  align-items: center;
  gap: 0.35rem;
}

.availability-switch {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  border: 0;
  background: transparent;
  padding: 0.3rem 0;
  color: #E96525;
  font-size: 0.56rem;
  font-weight: 700;
  letter-spacing: 0.04em;
  cursor: pointer;
}

.switch-track {
  display: flex;
  align-items: center;
  width: 26px;
  height: 15px;
  border-radius: 99px;
  background: #D5D6D3;
  padding: 2px;
  transition: background 0.2s ease;
}

.switch-track.switch-on {
  background: #E96525;
}

.switch-knob {
  width: 11px;
  height: 11px;
  border-radius: 50%;
  background: #FFFFFF;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.18);
  transition: transform 0.2s ease;
}

.switch-on .switch-knob {
  transform: translateX(11px);
}

.notification-wrap {
  position: relative;
}

.notification-button {
  display: grid;
  width: 34px;
  height: 34px;
  place-items: center;
  border: 0;
  border-radius: 10px;
  background: transparent;
  color: #3D423E;
  cursor: pointer;
}

.notification-button:hover {
  background: #E8E9E6;
}

.notification-button svg {
  width: 20px;
  height: 20px;
  stroke: currentColor;
  stroke-linecap: round;
  stroke-linejoin: round;
  stroke-width: 1.8;
}

.notification-popover {
  position: absolute;
  z-index: 20;
  top: calc(100% + 0.45rem);
  right: 0;
  display: grid;
  width: 190px;
  gap: 0.25rem;
  border: 1px solid #E7E7E2;
  border-radius: 12px;
  background: #FFFFFF;
  padding: 0.75rem;
  box-shadow: 0 8px 25px rgba(34, 39, 35, 0.12);
}

.notification-popover strong {
  color: #373C38;
  font-size: 0.72rem;
}

.notification-popover span {
  color: #818680;
  font-size: 0.65rem;
}

.request-content {
  display: grid;
  gap: 0.7rem;
  max-width: 760px;
  margin: 0 auto;
}

.request-summary {
  display: flex;
  align-items: center;
  justify-content: space-between;
  border: 1px solid #E7E8E3;
  border-radius: 11px;
  background: #FFFFFF;
  padding: 0.62rem 0.8rem;
}

.request-summary > div {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  color: #545B55;
  font-size: 0.7rem;
}

.status-pulse {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: #44A26A;
  box-shadow: 0 0 0 3px #E4F2E8;
}

.demo-badge {
  border-radius: 999px;
  background: #F6F0E2;
  padding: 0.25rem 0.45rem;
  color: #96773C;
  font-size: 0.52rem;
  font-weight: 800;
  letter-spacing: 0.05em;
}

.action-feedback {
  margin: 0;
  border: 1px solid #DCEBDD;
  border-radius: 10px;
  background: #F0F7F1;
  padding: 0.65rem 0.8rem;
  color: #45714D;
  font-size: 0.7rem;
}

.request-list {
  display: grid;
  gap: 0.65rem;
}

.request-card {
  border: 1px solid #E4E5E0;
  border-radius: 14px;
  background: #FFFFFF;
  padding: 0.8rem;
  box-shadow: 0 3px 10px rgba(38, 42, 38, 0.035);
  transition: border-color 0.15s ease, box-shadow 0.15s ease;
}

.request-card:hover {
  border-color: #D7D9D3;
  box-shadow: 0 6px 16px rgba(38, 42, 38, 0.06);
}

.request-card.request-accepted {
  border-color: #A8D2AF;
  box-shadow: 0 0 0 2px rgba(111, 171, 120, 0.1);
}

.request-card-header {
  display: flex;
  align-items: center;
  gap: 0.6rem;
  margin-bottom: 0.65rem;
}

.passenger-avatar {
  flex: 0 0 38px;
  display: grid;
  width: 38px;
  height: 38px;
  place-items: center;
  border: 2px solid #FFFFFF;
  border-radius: 50%;
  color: #515A55;
  font-size: 0.65rem;
  font-weight: 700;
  box-shadow: 0 0 0 1px #E7E8E3;
}

.passenger-details {
  flex: 1;
  min-width: 0;
}

.passenger-details h2 {
  overflow: hidden;
  margin: 0;
  color: #313733;
  font-size: 0.76rem;
  font-weight: 700;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.passenger-details p {
  margin: 0.17rem 0 0;
  color: #959A94;
  font-size: 0.58rem;
}

.request-id,
.accepted-badge {
  flex: 0 0 auto;
  color: #A0A49F;
  font-size: 0.53rem;
  font-weight: 600;
}

.accepted-badge {
  border-radius: 999px;
  background: #E7F3E8;
  padding: 0.28rem 0.5rem;
  color: #4F8058;
}

.route-details {
  position: relative;
  display: grid;
  gap: 0.1rem;
  padding: 0.1rem 0;
}

.route-point {
  position: relative;
  z-index: 1;
  display: grid;
  grid-template-columns: 12px 1fr auto;
  align-items: center;
  gap: 0.45rem;
  min-height: 28px;
}

.route-marker {
  display: block;
  width: 7px;
  height: 7px;
  justify-self: center;
  border: 1.5px solid #FFFFFF;
  border-radius: 50%;
  box-shadow: 0 0 0 1.5px #61A174;
}

.destination-marker {
  width: 7px;
  height: 7px;
  border-radius: 2px;
  box-shadow: 0 0 0 1.5px #E96525;
  transform: rotate(45deg);
}

.route-divider {
  position: absolute;
  top: 16px;
  bottom: 15px;
  left: 5px;
  border-left: 1px dashed #D6DAD4;
}

.route-label {
  color: #888E88;
  font-size: 0.62rem;
}

.route-point strong {
  overflow: hidden;
  max-width: 60%;
  color: #434A44;
  font-size: 0.65rem;
  font-weight: 600;
  text-align: right;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.trip-estimate {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  margin-top: 0.35rem;
  border-top: 1px solid #F0F1ED;
  padding: 0.55rem 0 0;
}

.trip-estimate > span {
  color: #727972;
  font-size: 0.63rem;
}

.trip-estimate strong {
  color: #E65A16;
  font-size: 0.68rem;
  font-weight: 700;
  white-space: nowrap;
}

.trip-estimate strong span {
  padding: 0 0.15rem;
  color: #B5A69D;
}

.request-actions {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 0.45rem;
  margin-top: 0.65rem;
}

.request-actions button,
.go-online-button,
.reset-button {
  min-height: 34px;
  border-radius: 9px;
  font-family: 'Inter', sans-serif;
  font-size: 0.68rem;
  font-weight: 700;
  cursor: pointer;
  transition: background 0.15s ease, border-color 0.15s ease, transform 0.15s ease;
}

.decline-button {
  border: 1px solid #D9DDD8;
  background: #FFFFFF;
  color: #747B75;
}

.decline-button:hover:not(:disabled) {
  border-color: #C5CAC4;
  background: #F7F8F5;
}

.accept-button,
.go-online-button {
  border: 1px solid #ED5100;
  background: #ED5100;
  color: #FFFFFF;
}

.accept-button:hover:not(:disabled),
.go-online-button:hover {
  border-color: #D74700;
  background: #D74700;
  transform: translateY(-1px);
}

.request-actions button:disabled {
  cursor: not-allowed;
  opacity: 0.5;
}

.accepted-note {
  margin: 0.6rem 0 0;
  color: #66836B;
  font-size: 0.61rem;
  line-height: 1.4;
}

.empty-requests,
.offline-card {
  display: flex;
  min-height: 300px;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  border: 1px solid #E6E7E2;
  border-radius: 15px;
  background: #FFFFFF;
  padding: 1.5rem;
  text-align: center;
}

.offline-card {
  max-width: 760px;
  min-height: 360px;
  margin: 0 auto;
}

.offline-icon,
.empty-icon {
  display: grid;
  width: 44px;
  height: 44px;
  margin-bottom: 0.8rem;
  place-items: center;
  border-radius: 14px;
  background: #F2F3F0;
  color: #7A807A;
}

.offline-icon svg {
  width: 22px;
  height: 22px;
  stroke: currentColor;
  stroke-linecap: round;
  stroke-linejoin: round;
  stroke-width: 1.8;
}

.empty-icon {
  border-radius: 50%;
  background: #E9F3EA;
  color: #54845D;
  font-size: 1.2rem;
  font-weight: 700;
}

.offline-card h2,
.empty-requests h2 {
  margin: 0;
  color: #303632;
  font-family: 'Poppins', sans-serif;
  font-size: 1.1rem;
}

.offline-card p,
.empty-requests p {
  max-width: 320px;
  margin: 0.45rem 0 1rem;
  color: #777D77;
  font-size: 0.73rem;
  line-height: 1.5;
}

.offline-card .go-online-button {
  min-width: 150px;
  padding: 0.55rem 1rem;
}

.empty-requests p {
  margin-bottom: 0.75rem;
}

.reset-button {
  border: 1px solid #E4E5E0;
  background: #FFFFFF;
  padding: 0.5rem 0.8rem;
  color: #657067;
}

.reset-button:hover {
  border-color: #C8D6C9;
  background: #F4F8F4;
}

.demo-disclaimer {
  margin: 0;
  color: #8B908A;
  font-size: 0.61rem;
  line-height: 1.5;
  text-align: center;
}

button:focus-visible,
a:focus-visible {
  outline: 2px solid #CA602C;
  outline-offset: 3px;
}

@media (min-width: 600px) {
  .request-content {
    gap: 0.85rem;
  }

  .request-list {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    align-items: start;
    gap: 0.8rem;
  }

  .request-card {
    padding: 1rem;
  }
}

@media (max-width: 520px) {
  .requests-page {
    padding: 1rem 0.75rem 6rem;
  }

  .requests-header {
    gap: 0.4rem;
  }

  .brand {
    flex-basis: 48px;
    width: 48px;
    height: 36px;
  }

  .brand-logo {
    width: 48px;
    height: 36px;
  }

  .header-actions {
    gap: 0.15rem;
  }

  .availability-switch {
    gap: 0.25rem;
    font-size: 0.51rem;
  }

  .request-card {
    padding: 0.72rem;
  }
}
</style>
