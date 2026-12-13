<script setup lang="ts">
import type { DriverCurrentRide, DriverRideStatus } from '~/types/driver'

useHead({
  title: 'My Ride | SAKAY'
})

const authStore = useAuthStore()
const router = useRouter()
const api = useSakayApi()
const dispatch = useDriverDispatch()
const busy = ref(false)
const isOnline = useState<boolean>('sakay-driver-online', () => false)
const activeRide = useState<DriverCurrentRide | null>(
  'sakay-driver-current-ride',
  () => null
)
const contactMessage = ref('')
const cancelDialogOpen = ref(false)
const cancelReason = ref('')
const cancelError = ref('')
const currentTime = ref(Date.now())
const driverNotice = useState('sakay-driver-cancellation-notice', () => '')
let clockInterval: ReturnType<typeof setInterval> | null = null
const driverCancellationReasons = ['Vehicle breakdown', 'Emergency', 'Safety concern']
const steps = ['Requested', 'Accepted', 'Arrived', 'Ongoing', 'Completed'] as const
const noShowWaitSeconds = computed(() => {
  if (activeRide.value?.status !== 'arrived' || !activeRide.value.arrivedAt) return null
  const arrivedAt = Date.parse(activeRide.value.arrivedAt)
  if (!Number.isFinite(arrivedAt)) return null
  return Math.max(0, Math.ceil((arrivedAt + 5 * 60 * 1000 - currentTime.value) / 1000))
})
const noShowEligible = computed(() => noShowWaitSeconds.value === 0)
const noShowCountdown = computed(() => {
  if (noShowWaitSeconds.value === null) return ''
  const minutes = Math.floor(noShowWaitSeconds.value / 60)
  const seconds = noShowWaitSeconds.value % 60
  return `${minutes}:${seconds.toString().padStart(2, '0')}`
})

const currentStep = computed(() => {
  const stepByStatus: Record<DriverRideStatus, (typeof steps)[number]> = {
    accepted: 'Accepted',
    arrived: 'Arrived',
    ongoing: 'Ongoing',
    completed: 'Completed'
  }
  return activeRide.value ? steps.indexOf(stepByStatus[activeRide.value.status]) : -1
})

onMounted(() => {
  void dispatch.sync()
  clockInterval = setInterval(() => {
    currentTime.value = Date.now()
  }, 1000)
})


onBeforeUnmount(() => {
  if (clockInterval !== null) clearInterval(clockInterval)
})

function formatPeso(amount: number): string {
  return `₱ ${amount.toFixed(2)}`
}


async function updateRideStatus(expected: DriverRideStatus, next: DriverRideStatus) {
  if (!activeRide.value || activeRide.value.status !== expected || busy.value) return
  busy.value = true
  contactMessage.value = ''
  try {
    const result = await api('/rides/' + activeRide.value.id + '/status', { method: 'PATCH', body: { status: next } })
    activeRide.value = result.request
  } catch (error) { contactMessage.value = sakayError(error) }
  finally { busy.value = false }
}

async function confirmPaymentReceived() {
  if (!activeRide.value || busy.value) return
  busy.value = true
  try {
    const result = await api('/rides/' + activeRide.value.id + '/payment', { method: 'POST', body: { action: 'confirm-cash' } })
    activeRide.value = result.request
  } catch (error) { contactMessage.value = sakayError(error) }
  finally { busy.value = false }
}

function returnToRequests() {
  void router.push('/driver/requests')
}

function finishRide() {
  activeRide.value = null
  void router.push('/driver/requests')
}

function openCancelDialog() {
  cancelReason.value = ''
  cancelError.value = ''
  cancelDialogOpen.value = true
}

async function confirmCancellation() {
  const ride = activeRide.value
  if (!ride || !cancelReason.value || busy.value) return
  if (cancelReason.value === 'Passenger No-Show' && !noShowEligible.value) {
    cancelError.value = 'Wait five minutes after arrival before reporting a no-show.'
    return
  }
  busy.value = true
  try {
    await api('/rides/' + ride.id + '/status', { method: 'PATCH', body: { status: 'cancelled', reason: cancelReason.value } })
    activeRide.value = null
    cancelDialogOpen.value = false
    driverNotice.value = 'Booking cancelled.'
    await router.push('/driver/requests')
  } catch (error) { cancelError.value = sakayError(error) }
  finally { busy.value = false }
}

function closeCancelDialog() {
  cancelDialogOpen.value = false
  cancelError.value = ''
}

function signOut() {
  isOnline.value = false
  activeRide.value = null
  authStore.logout()
  void router.push('/auth/login?role=driver')
}
</script>

<template>
  <main class="my-ride-page">
    <header class="my-ride-header">
      <NuxtLink to="/driver/dashboard" class="brand" aria-label="SAKAY driver dashboard">
        <img src="/images/sakay-logo.png" alt="SAKAY" class="brand-logo" />
      </NuxtLink>
      <div class="header-copy">
        <p class="eyebrow">DRIVER PORTAL</p>
        <h1>My Ride</h1>
        <p>Monitor your current ride status.</p>
      </div>
      <span class="online-status" :class="{ 'status-offline': !isOnline }">
        <i></i>{{ isOnline ? 'Online' : 'Offline' }}
      </span>
    </header>

    <template v-if="activeRide">
      <DriverRideMap
        :pickup="activeRide.pickup"
        :destination="activeRide.destination"
        :pickup-name="activeRide.pickupName"
        :destination-name="activeRide.destinationName"
      />

      <section class="ride-section-heading">
        <div>
          <p class="eyebrow">ACTIVE TRIP · {{ activeRide.id }}</p>
          <h2>Ride details</h2>
        </div>
        
      </section>

      <article class="ride-card">
        <div class="ride-progress" aria-label="Ride progress">
          <span
            v-for="(step, index) in steps"
            :key="step"
            class="progress-step"
            :class="{
              'step-complete': index <= currentStep,
              'step-current': index === currentStep
            }"
            :aria-current="index === currentStep ? 'step' : undefined"
          >
            {{ step }}
          </span>
        </div>

        <section class="passenger-card" aria-label="Passenger details">
          <div class="passenger-avatar" aria-hidden="true">{{ activeRide.initials }}</div>
          <div class="passenger-copy">
            <div class="passenger-heading">
              <h3>{{ activeRide.passenger }}</h3>
              <span class="passenger-label">Passenger</span>
            </div>
            <p>{{ activeRide.passengerPhone }}</p>
          </div>
        </section>

        <dl class="ride-facts">
          <div class="fact-row">
            <dt><span class="fact-dot pickup-dot"></span>Pickup</dt>
            <dd>{{ activeRide.pickupName }}</dd>
          </div>
          <div class="fact-row">
            <dt><span class="fact-dot destination-dot"></span>Destination</dt>
            <dd>{{ activeRide.destinationName }}</dd>
          </div>
          <div class="fact-row">
            <dt>Distance</dt>
            <dd>{{ activeRide.distanceKm.toFixed(1) }} km</dd>
          </div>
          <div class="fact-row">
            <dt>Payment method</dt>
            <dd>{{ activeRide.paymentMethod }}</dd>
          </div>
          <div class="fact-row">
            <dt>Payment status</dt>
            <dd><span class="payment-badge">{{ activeRide.paymentStatus }}</span></dd>
          </div>
          <div class="fact-row fare-row">
            <dt>Estimated fare</dt>
            <dd>₱ {{ activeRide.estimatedFare.toFixed(2) }}</dd>
          </div>
        </dl>

        <button
          v-if="activeRide.status !== 'completed'"
          class="contact-button"
          type="button"
          @click="contactMessage = 'Passenger contact is only a preview; calling and messaging are not connected.'"
        >
          <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path d="M21 11.5a8.4 8.4 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.4 8.4 0 0 1-3.8-.9L3 21l1.9-5.7a8.4 8.4 0 0 1-.9-3.8A8.5 8.5 0 0 1 8.7 3.9a8.4 8.4 0 0 1 3.8-.9h.5a8.5 8.5 0 0 1 8 8v.5Z" />
          </svg>
          Contact Passenger
        </button>
        <p v-if="contactMessage && activeRide.status !== 'completed'" class="contact-note" role="status">
          {{ contactMessage }}
        </p>

        <div v-if="activeRide.status !== 'completed'" class="ride-actions" aria-label="Update ride status">
          <button
            type="button"
            :class="{ 'action-ready': activeRide.status === 'accepted' }"
            :disabled="activeRide.status !== 'accepted'"
            @click="updateRideStatus('accepted', 'arrived')"
          >
            Arrived
          </button>
          <button
            type="button"
            :class="{ 'action-ready': activeRide.status === 'arrived' }"
            :disabled="activeRide.status !== 'arrived'"
            @click="updateRideStatus('arrived', 'ongoing')"
          >
            Start Ride
          </button>
          <button
            type="button"
            :class="{ 'action-ready': activeRide.status === 'ongoing' }"
            :disabled="activeRide.status !== 'ongoing'"
            @click="updateRideStatus('ongoing', 'completed')"
          >
            End Trip
          </button>
        </div>

        <button
          v-if="activeRide.status === 'accepted' || activeRide.status === 'arrived' || activeRide.status === 'ongoing'"
          type="button"
          class="cancel-booking-button"
          v-show="activeRide.status === 'accepted' || activeRide.status === 'arrived'" @click="openCancelDialog"
        >
          Cancel Booking
        </button>

        <div v-if="activeRide.status === 'arrived' && !noShowEligible" class="no-show-wait-note" role="status">
          Passenger No-Show is available after 5 minutes at pickup.
          <span v-if="noShowCountdown"> Wait time remaining: {{ noShowCountdown }}.</span>
        </div>

        <section
          v-if="activeRide.status === 'completed' && activeRide.paymentStatus !== 'PAID'"
          class="payment-collection"
          aria-labelledby="payment-collection-title"
        >
          <h3 id="payment-collection-title">Collect from Passenger</h3>
          <p class="payment-amount">{{ formatPeso(activeRide.estimatedFare) }}</p>
          <p class="payment-method-copy">Payment Method: <strong>{{ activeRide.paymentMethod }}</strong></p>
          <span class="payment-pending">PAYMENT PENDING</span>

          <template v-if="activeRide.paymentMethod === 'Online'"><p class="payment-hint">Waiting for the passenger to finish the simulated wallet payment.</p></template>

          <template v-else>
            <p class="payment-hint">Collect the cash fare from the passenger, then confirm receipt.</p>
            <button type="button" class="payment-confirm-button" v-show="activeRide.paymentMethod === 'Cash'" @click="confirmPaymentReceived">
              Confirm cash received
            </button>
          </template>
        </section>

        <section
          v-else-if="activeRide.status === 'completed' && activeRide.paymentStatus === 'PAID'"
          class="payment-success"
          role="status"
        >
          <h3>Ride Completed</h3>
          <p>Payment has been confirmed.</p>
          <span>Total fare</span>
          <strong>{{ formatPeso(activeRide.estimatedFare) }}</strong>
          <dl>
            <div><dt>Ride Status</dt><dd>COMPLETED</dd></div>
            <div><dt>Payment Status</dt><dd>PAID</dd></div>
          </dl>
          <button type="button" class="payment-confirm-button" @click="finishRide">Done</button>
        </section>
      </article>

      
    </template>

    <section v-else class="empty-ride-card">
      <span class="empty-icon" aria-hidden="true">—</span>
      <h2>No active ride</h2>
      <p>Accept a ride request to view its route and trip details here.</p>
      <button type="button" class="primary-button" @click="returnToRequests">View ride requests</button>
    </section>

    <div v-if="cancelDialogOpen" class="cancel-overlay" @click.self="closeCancelDialog">
      <section
        class="cancel-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="driver-cancel-title"
      >
        <h2 id="driver-cancel-title">Cancel Booking</h2>
        <p>Select a reason for cancelling this booking.</p>
        <fieldset class="cancel-reasons">
          <legend class="sr-only">Driver cancellation reason</legend>
          <label v-for="reason in driverCancellationReasons" :key="reason">
            <input v-model="cancelReason" type="radio" name="driver-cancel-reason" :value="reason" />
            <span>{{ reason }}</span>
          </label>
          <label v-if="noShowEligible">
            <input v-model="cancelReason" type="radio" name="driver-cancel-reason" value="Passenger No-Show" />
            <span>Passenger No-Show (5-minute wait complete)</span>
          </label>
        </fieldset>
        <p class="cancel-demo-note">
          <template v-if="cancelReason === 'Passenger No-Show'">A ₱50 no-show fee may apply under the policy.</template>
          After driver acceptance, three voluntary cancellations within 24 hours pause new rides. The first pause lasts 30 minutes. Repeat pauses last 1 hour, 4 hours, 8 hours, then 24 hours each. Select Safety concern to cancel and request human review without a strike.
        </p>
        <p v-if="cancelError" class="cancel-error" role="alert">{{ cancelError }}</p>
        <div class="cancel-dialog-actions">
          <button type="button" class="secondary-button" @click="closeCancelDialog">Keep Booking</button>
          <button type="button" class="primary-button" @click="confirmCancellation">Confirm Cancellation</button>
        </div>
      </section>
    </div>

    <DriverBottomNav active="my-ride" />
  </main>
</template>

<style scoped>
.my-ride-page {
  display: grid;
  min-height: 100vh;
  gap: 0.75rem;
  padding: 1rem max(0.8rem, calc((100vw - 760px) / 2)) 6rem;
  background: #F3F3F1;
  color: #292D2A;
  font-family: 'Inter', sans-serif;
}

.my-ride-header {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  width: 100%;
  max-width: 760px;
  margin: 0 auto;
}

.brand {
  flex: 0 0 58px;
  display: grid;
  width: 58px;
  height: 40px;
  place-items: center;
}

.brand-logo {
  width: 58px;
  height: 40px;
  object-fit: contain;
}

.header-copy {
  flex: 1;
  min-width: 0;
}

.eyebrow {
  margin: 0 0 0.14rem;
  color: #8A8D87;
  font-size: 0.57rem;
  font-weight: 700;
  letter-spacing: 0.1em;
}

.header-copy h1 {
  margin: 0;
  color: #282D29;
  font-family: 'Poppins', sans-serif;
  font-size: 1.1rem;
  font-weight: 700;
  line-height: 1.2;
}

.header-copy > p:last-child {
  margin: 0.18rem 0 0;
  color: #777D77;
  font-size: 0.64rem;
}

.online-status {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  border: 1px solid #DCEBDD;
  border-radius: 999px;
  background: #EFF6F0;
  padding: 0.35rem 0.55rem;
  color: #4B7D55;
  font-size: 0.59rem;
  font-weight: 700;
}

.online-status i {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: #49A06A;
}

.online-status.status-offline {
  border-color: #E5E5E1;
  background: #F0F0ED;
  color: #727871;
}

.online-status.status-offline i {
  background: #929790;
}

.ride-section-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  width: 100%;
  max-width: 760px;
  margin: 0 auto;
}

.ride-section-heading h2 {
  margin: 0;
  color: #2F3530;
  font-family: 'Poppins', sans-serif;
  font-size: 1rem;
}

.demo-badge {
  border-radius: 999px;
  background: #F6F0E2;
  padding: 0.28rem 0.5rem;
  color: #96773C;
  font-size: 0.53rem;
  font-weight: 800;
  letter-spacing: 0.05em;
}

.ride-card,
.empty-ride-card {
  width: 100%;
  max-width: 760px;
  margin: 0 auto;
  border: 1px solid #E5E6E1;
  border-radius: 15px;
  background: #FFFFFF;
  padding: 0.75rem;
  box-shadow: 0 4px 14px rgba(38, 42, 38, 0.035);
}

.ride-progress {
  display: flex;
  gap: 0.28rem;
  overflow-x: auto;
  margin: 0 0 0.7rem;
  scrollbar-width: none;
}

.ride-progress::-webkit-scrollbar {
  display: none;
}

.progress-step {
  display: inline-flex;
  min-height: 22px;
  align-items: center;
  justify-content: center;
  flex: 1 0 auto;
  border-radius: 999px;
  background: #E9E9E7;
  padding: 0.2rem 0.55rem;
  color: #767B76;
  font-size: 0.56rem;
  font-weight: 600;
  white-space: nowrap;
}

.progress-step.step-complete {
  background: #FCE7DC;
  color: #B74D16;
}

.progress-step.step-current {
  background: #ED5100;
  color: #FFFFFF;
}

.passenger-card {
  display: flex;
  align-items: center;
  gap: 0.8rem;
  margin-bottom: 0.75rem;
  border: 1px solid #EADDD3;
  border-radius: 15px;
  background: linear-gradient(135deg, #FFF8F3 0%, #FFFFFF 80%);
  padding: 0.75rem;
}

.passenger-avatar {
  flex: 0 0 48px;
  display: grid;
  width: 48px;
  height: 48px;
  place-items: center;
  border: 3px solid #FFFFFF;
  border-radius: 50%;
  background: #FFF0E8;
  color: #C94100;
  font-size: 0.78rem;
  font-weight: 700;
  box-shadow: 0 0 0 1px #EADDD3;
}

.passenger-copy {
  flex: 1;
  min-width: 0;
}

.passenger-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
}

.passenger-copy h3 {
  display: -webkit-box;
  min-width: 0;
  overflow: hidden;
  margin: 0;
  color: #28231F;
  font-size: 0.86rem;
  font-weight: 700;
  line-height: 1.25;
  overflow-wrap: anywhere;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
}

.passenger-copy p {
  margin: 0.25rem 0 0;
  color: #716A64;
  font-size: 0.65rem;
  line-height: 1.35;
  overflow-wrap: anywhere;
}

.passenger-copy p span {
  color: #9A6E5B;
}

.passenger-label {
  flex: 0 0 auto;
  border-radius: 999px;
  border: 1px solid #F1D9CA;
  background: #FFF2E9;
  padding: 0.28rem 0.5rem;
  color: #A94315;
  font-size: 0.56rem;
  font-weight: 700;
}

.ride-facts {
  margin: 0;
  padding: 0;
}

.fact-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  min-height: 29px;
  border-bottom: 1px solid #ECEDE9;
  font-size: 0.62rem;
}

.fact-row dt {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  color: #707770;
}

.fact-row dd {
  overflow: hidden;
  margin: 0;
  color: #3D443E;
  font-weight: 500;
  text-align: right;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.fact-dot {
  width: 7px;
  height: 7px;
  border: 1px solid #FFFFFF;
  border-radius: 50%;
  box-shadow: 0 0 0 1px #59A06A;
}

.destination-dot {
  border-radius: 2px;
  box-shadow: 0 0 0 1px #E96525;
  transform: rotate(45deg);
}

.payment-badge {
  border-radius: 999px;
  background: #FFF3E8;
  padding: 0.2rem 0.42rem;
  color: #B95B23;
  font-size: 0.55rem;
  font-weight: 700;
}

.fare-row dt {
  color: #484F49;
  font-weight: 600;
}

.fare-row dd {
  color: #E65A16;
  font-size: 0.69rem;
  font-weight: 700;
}

.contact-button {
  display: flex;
  width: 100%;
  min-height: 34px;
  align-items: center;
  justify-content: center;
  gap: 0.4rem;
  margin-top: 0.65rem;
  border: 1px solid #ED5100;
  border-radius: 9px;
  background: #FFFFFF;
  color: #E6530C;
  font-size: 0.65rem;
  font-weight: 700;
  cursor: pointer;
  transition: background 0.15s ease;
}

.contact-button:hover {
  background: #FFF5EF;
}

.contact-button svg {
  width: 15px;
  height: 15px;
  stroke: currentColor;
  stroke-linecap: round;
  stroke-linejoin: round;
  stroke-width: 1.7;
}

.contact-note {
  margin: 0.35rem 0 0;
  color: #888E88;
  font-size: 0.58rem;
  text-align: center;
}

.ride-actions {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 0.4rem;
  margin-top: 0.6rem;
}

.ride-actions button {
  min-height: 32px;
  border: 1px solid #D8DAD6;
  border-radius: 8px;
  background: #E8E9E6;
  color: #777D77;
  font-size: 0.59rem;
  font-weight: 600;
  cursor: not-allowed;
}

.ride-actions button.action-ready {
  border-color: #ED5100;
  background: #ED5100;
  color: #FFFFFF;
  cursor: pointer;
}

.ride-actions button.action-ready:hover {
  border-color: #D74700;
  background: #D74700;
}

.cancel-booking-button {
  width: 100%;
  min-height: 36px;
  margin-top: 0.6rem;
  border: 1px solid #D9483B;
  border-radius: 8px;
  background: #FFFFFF;
  color: #B42318;
  font: inherit;
  font-size: 0.65rem;
  font-weight: 700;
  cursor: pointer;
}

.no-show-wait-note {
  margin-top: 0.45rem;
  border-radius: 8px;
  background: #FFF4EE;
  padding: 0.55rem;
  color: #773410;
  font-size: 0.62rem;
  line-height: 1.4;
  text-align: center;
}

.cancel-overlay {
  position: fixed;
  z-index: 2000;
  inset: 0;
  display: grid;
  place-items: center;
  background: rgba(0, 0, 0, 0.48);
  padding: 1rem;
}

.cancel-dialog {
  display: grid;
  width: min(100%, 440px);
  gap: 0.8rem;
  border-radius: 16px;
  background: #FFFFFF;
  padding: 1.2rem;
  box-shadow: 0 16px 48px rgba(0, 0, 0, 0.24);
}

.cancel-dialog h2 {
  font-family: 'Poppins', sans-serif;
  font-size: 1.05rem;
}

.cancel-dialog > p {
  color: #555555;
  font-size: 0.82rem;
  line-height: 1.45;
}

.cancel-reasons {
  display: grid;
  gap: 0.6rem;
  border: 0;
}

.cancel-reasons label {
  display: flex;
  align-items: flex-start;
  gap: 0.55rem;
  font-size: 0.82rem;
}

.cancel-reasons input {
  margin-top: 0.16rem;
  accent-color: #ED5000;
}

.cancel-demo-note {
  border-radius: 8px;
  background: #FFF4EE;
  padding: 0.65rem;
  color: #773410 !important;
}

.cancel-error {
  color: #B91C1C !important;
  font-size: 0.78rem !important;
}

.cancel-dialog-actions {
  display: flex;
  justify-content: flex-end;
  gap: 0.5rem;
}

.cancel-dialog-actions button {
  min-height: 40px;
  border: 1px solid #F47B38;
  border-radius: 8px;
  padding: 0.5rem 0.7rem;
  font: inherit;
  font-size: 0.74rem;
  font-weight: 700;
  cursor: pointer;
}

.cancel-dialog-actions .primary-button {
  background: #F47B38;
  color: #FFFFFF;
}

.cancel-dialog-actions .secondary-button {
  background: #FFFFFF;
  color: #E45A1B;
}

.payment-collection,
.payment-success {
  display: grid;
  justify-items: center;
  gap: 0.55rem;
  margin-top: 0.65rem;
  border: 1px solid #E5E6E1;
  border-radius: 10px;
  background: #FFFFFF;
  padding: 0.9rem;
  color: #343A35;
  font-size: 0.62rem;
  line-height: 1.4;
  text-align: center;
}

.payment-collection h3,
.payment-success h3 {
  margin: 0;
  font-family: 'Poppins', sans-serif;
  font-size: 0.9rem;
}

.payment-amount,
.payment-success > strong {
  margin: 0;
  color: #F2662A;
  font-family: 'Poppins', sans-serif;
  font-size: 1.3rem;
  font-weight: 700;
}

.payment-method-copy,
.payment-success p,
.payment-success > span {
  margin: 0;
  color: #555B55;
  font-size: 0.64rem;
}

.payment-pending {
  border-radius: 4px;
  background: #FCE6D5;
  padding: 0.22rem 0.45rem;
  color: #B4521F;
  font-size: 0.52rem;
  font-weight: 700;
}

.payment-qr {
  display: block;
  width: min(100%, 190px);
  aspect-ratio: 1;
  border: 1px solid #E4E4E4;
  border-radius: 8px;
  background: #FFFFFF;
  padding: 0.35rem;
}

.payment-hint {
  max-width: 360px;
  margin: 0;
  color: #777D77;
  font-size: 0.58rem;
  line-height: 1.45;
}

.payment-confirm-button {
  width: 100%;
  min-height: 38px;
  border: 0;
  border-radius: 7px;
  background: #F45100;
  color: #FFFFFF;
  padding: 0.55rem 0.75rem;
  font: inherit;
  font-size: 0.64rem;
  font-weight: 700;
  cursor: pointer;
}

.payment-confirm-button:hover,
.payment-confirm-button:focus-visible {
  background: #D74700;
  outline: 2px solid #D74700;
  outline-offset: 2px;
}

.payment-success {
  border-color: #DCEBDD;
  background: #F7FBF7;
}

.payment-success h3 {
  color: #299B5A;
}

.payment-success dl {
  width: 100%;
  margin: 0.25rem 0;
}

.payment-success dl div {
  display: flex;
  justify-content: space-between;
  border-bottom: 1px solid #D8E3D8;
  padding: 0.35rem 0;
  font-size: 0.6rem;
}

.payment-success dt {
  color: #555B55;
}

.payment-success dd {
  margin: 0;
  color: #299B5A;
  font-weight: 700;
}

.demo-disclaimer {
  width: 100%;
  max-width: 760px;
  margin: 0 auto;
  color: #8B908A;
  font-size: 0.58rem;
  line-height: 1.45;
  text-align: center;
}

.empty-ride-card {
  display: flex;
  min-height: 270px;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  text-align: center;
}

.empty-icon {
  display: grid;
  width: 42px;
  height: 42px;
  margin-bottom: 0.7rem;
  place-items: center;
  border-radius: 50%;
  background: #F4F4F1;
  color: #888E88;
}

.empty-ride-card h2 {
  margin: 0;
  color: #343A35;
  font-family: 'Poppins', sans-serif;
  font-size: 1rem;
}

.empty-ride-card p {
  max-width: 280px;
  margin: 0.4rem 0 0.8rem;
  color: #777D77;
  font-size: 0.7rem;
  line-height: 1.5;
}

.primary-button {
  border: 0;
  border-radius: 9px;
  background: #ED5100;
  padding: 0.58rem 0.85rem;
  color: #FFFFFF;
  font-size: 0.65rem;
  font-weight: 700;
  cursor: pointer;
}

button:focus-visible,
a:focus-visible {
  outline: 2px solid #CA602C;
  outline-offset: 3px;
}

@media (min-width: 600px) {
  .my-ride-page {
    gap: 0.9rem;
    padding-top: 1.5rem;
  }

  .ride-card {
    padding: 1rem;
  }

  .ride-progress {
    gap: 0.4rem;
    margin-bottom: 0.9rem;
  }

  .progress-step {
    min-height: 25px;
    font-size: 0.62rem;
  }

  .fact-row {
    min-height: 34px;
    font-size: 0.68rem;
  }
}
</style>
