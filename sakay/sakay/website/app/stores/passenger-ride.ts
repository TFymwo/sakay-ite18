import { defineStore } from 'pinia'
import { estimatePassengerFare } from '~/utils/fare'

export interface RidePlace { label: string; latitude: number; longitude: number }
export type RideStatus = 'draft' | 'requested' | 'accepted' | 'arrived' | 'ongoing' | 'completed' | 'cancelled'
export type PaymentMethod = 'Cash' | 'Online'
export interface PassengerRide {
  id: string
  createdAt: string
  acceptedAt?: string
  arrivedAt?: string
  pickup: RidePlace
  pickupEntryRequired?: boolean
  destination: RidePlace
  paymentMethod: PaymentMethod
  paymentStatus: 'UNPAID' | 'PENDING' | 'PAID' | 'FAILED'
  distanceMeters: number
  estimatedFare: number
  routePoints: [number, number][]
  status: RideStatus
  cancelledBy?: 'passenger' | 'driver' | 'system'
  cancellationReason?: string
  driver: { name: string; vehicle: string; plate: string; rating: number | null; etaMinutes: number | null } | null
  remainingDistanceMeters: number | null
  rating: number | null
  feedback: string
}

export const usePassengerRideStore = defineStore('passenger-ride', () => {
  const api = useSakayApi()
  const auth = useAuthStore()
  const route = useRoute()
  const ride = ref<PassengerRide | null>(null)
  const historyRides = ref<PassengerRide[]>([])
  const persistenceWarning = ref('')
  const busy = ref(false)
  const quote = ref('')
  const active = (item: PassengerRide) => ['requested','accepted','arrived','ongoing'].includes(item.status)
  const hasActiveRide = computed(() => historyRides.value.some(active) || !!(ride.value && active(ride.value)))
  let updating: Promise<void> | null = null
  let dismissed = ''
  watch(() => auth.user?.id, () => { ride.value = null; historyRides.value = []; dismissed = ''; quote.value = '' }, { flush: 'sync' })

  async function hydrate() {
    if (auth.user?.role !== 'passenger') return
    if (updating) return updating
    const owner = auth.user.id
    updating = api<PassengerRide[]>('/rides').then(items => {
      if (auth.user?.id !== owner) return
      const current = items.find(active)
      historyRides.value = items.filter(item => !active(item))
      if (persistenceWarning.value && !busy.value && ride.value?.status !== 'draft') persistenceWarning.value = ''
      if (ride.value?.status === 'draft' || busy.value) return
      const previous = items.find(item => item.id === ride.value?.id)
      const recent = items.find(item => item.status === 'completed' && item.id !== dismissed)
      ride.value = current || previous || (route.path.startsWith('/passenger/ride') ? recent || null : null)
    }).catch(error => { persistenceWarning.value = sakayError(error) }).finally(() => { updating = null })
    return updating
  }

  function createDraft(data: Pick<PassengerRide,'pickup'|'destination'|'distanceMeters'|'routePoints'|'pickupEntryRequired'>) {
    quote.value = ''
    ride.value = { ...data, id: crypto.randomUUID(), createdAt: new Date().toISOString(), status: 'draft',
      estimatedFare: estimatePassengerFare(data.distanceMeters / 1000), paymentMethod: auth.user?.defaultPaymentMethod || 'Cash',
      paymentStatus: 'UNPAID', driver: null, remainingDistanceMeters: null, rating: null, feedback: '' }
  }
  function updateDraftRoute(data: Pick<PassengerRide,'pickup'|'distanceMeters'|'routePoints'>) {
    if (ride.value?.status !== 'draft') return false
    Object.assign(ride.value, data, { pickupEntryRequired: false, estimatedFare: estimatePassengerFare(data.distanceMeters / 1000) })
    quote.value = ''
    return true
  }
  function setPaymentMethod(method: PaymentMethod) { if (ride.value?.status === 'draft') ride.value.paymentMethod = method }
  async function refreshQuote() {
    const draft = ride.value
    if (draft?.status !== 'draft') return false
    persistenceWarning.value = ''
    try {
      const result = await api('/rides/fare-estimate', { method: 'POST', body: { pickup: draft.pickup, destination: draft.destination } })
      if (ride.value !== draft) return false
      quote.value = result.quote
      Object.assign(draft, { estimatedFare: result.estimatedFare, routePoints: result.routePoints, distanceMeters: result.distanceMeters })
      return true
    } catch (error) { persistenceWarning.value = sakayError(error); return false }
  }
  async function confirmBooking() {
    const draft = ride.value
    if (draft?.status !== 'draft' || busy.value) return false
    if (!quote.value) { await refreshQuote(); return false }
    busy.value = true
    try {
      ride.value = await api('/rides', { method: 'POST', body: { quote: quote.value, requestKey: draft.id, paymentMethod: draft.paymentMethod } })
      persistenceWarning.value = ''
      return true
    } catch (error: any) {
      if (error?.statusCode === 400) quote.value = ''
      persistenceWarning.value = sakayError(error)
      return false
    } finally { busy.value = false }
  }
  async function action(path: string, method: 'POST' | 'PATCH', body: object) {
    if (!ride.value || busy.value) return false
    busy.value = true
    try {
      ride.value = await api('/rides/' + ride.value.id + '/' + path, { method, body })
      persistenceWarning.value = ''
      return true
    } catch (error) { persistenceWarning.value = sakayError(error); return false }
    finally { busy.value = false }
  }
  function cancelRide(reason: string) { return action('status', 'PATCH', { status: 'cancelled', reason }) }
  function submitFeedback(rating: number, text: string) { return action('feedback', 'POST', { rating, text }) }
  function pay(walletResult: 'simulate-success' | 'simulate-failure') { return action('payment', 'POST', { action: walletResult }) }
  function clearRide() { dismissed = ride.value?.id || ''; ride.value = null; quote.value = '' }
  return { ride, historyRides, persistenceWarning, busy, quote, hasActiveRide, hydrate, createDraft, updateDraftRoute,
    setPaymentMethod, refreshQuote, confirmBooking, cancelRide, submitFeedback, pay, clearRide }
})

