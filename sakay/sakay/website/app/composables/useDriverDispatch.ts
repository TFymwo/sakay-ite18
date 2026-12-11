import type { DriverCurrentRide, IncomingDriverRideRequest } from '~/types/driver'
import { driverLocation, DriverLocationError } from './useSakayApi'

type Position = { latitude: number; longitude: number }

export function useDriverDispatch() {
  const auth = useAuthStore()
  const api = useSakayApi()
  const online = useState('sakay-driver-online', () => false)
  const active = useState<DriverCurrentRide | null>('sakay-driver-current-ride', () => null)
  const error = useState('sakay-driver-error', () => '')
  const available = useState<IncomingDriverRideRequest[]>('sakay-driver-available', () => [])
  const trips = useState<any[]>('sakay-driver-trips', () => [])
  const dismissed = useState<string[]>('sakay-driver-dismissed', () => [])
  const changingAvailability = useState('sakay-driver-availability-saving', () => false)
  const lastLocation = useState('sakay-driver-last-location', () => 0)
  const manualLocation = useState<Position | null>('sakay-driver-manual-location', () => null)
  const locationFailed = useState('sakay-driver-location-failed', () => false)
  const refreshingLocation = useState('sakay-driver-location-refreshing', () => false)
  let refreshing = false

  function recordError(failure: unknown) {
    error.value = sakayError(failure)
    locationFailed.value = failure instanceof DriverLocationError
  }

  async function changeAvailability(value: boolean, position?: Position) {
    const driverId = auth.user?.id
    const location = value ? position ?? await driverLocation() : undefined
    if (!driverId || auth.user?.id !== driverId) return
    const profile = await api('/driver/availability', { method: 'PATCH', body: { online: value, location } })
    if (auth.user?.id !== driverId) return
    auth.user = profile
    online.value = value
    manualLocation.value = value ? position ?? null : null
    lastLocation.value = value ? Date.now() : 0
    error.value = ''
    locationFailed.value = false
  }

  async function sync() {
    if (auth.user?.role !== 'driver' || refreshing || changingAvailability.value) return
    refreshing = true
    try {
      online.value = !!auth.user.online
      if (online.value && !refreshingLocation.value && Date.now() - lastLocation.value >= 30000) {
        refreshingLocation.value = true
        lastLocation.value = Date.now()
        try { await changeAvailability(true, manualLocation.value ?? undefined) }
        catch (failure) { recordError(failure) }
        finally { refreshingLocation.value = false }
      }
      const [rides, requests] = await Promise.all([api<any[]>('/rides'), online.value ? api<IncomingDriverRideRequest[]>('/rides/available') : []])
      if (auth.user?.role !== 'driver') return
      trips.value = rides
      const current = rides.find(ride => ['accepted','arrived','ongoing'].includes(ride.status) ||
        (ride.status === 'completed' && ride.paymentStatus !== 'PAID'))
      if (current) active.value = current.request
      else if (active.value) {
        const updated = rides.find(ride => ride.id === active.value?.id)
        active.value = updated?.status === 'completed' ? updated.request : null
      }
      available.value = requests.filter(item => !dismissed.value.includes(item.id))
    } catch (failure) { error.value = sakayError(failure) }
    finally { refreshing = false }
  }
  async function setAvailability(value: boolean, position?: Position) {
    if (auth.user?.role !== 'driver' || changingAvailability.value || refreshingLocation.value) return
    changingAvailability.value = true
    error.value = ''
    locationFailed.value = false
    try { await changeAvailability(value, position) }
    catch (failure) { recordError(failure) }
    finally { changingAvailability.value = false }
    if (!error.value) await sync()
  }

  function toggle() { return setAvailability(!online.value) }
  function useManualLocation(position: Position) { return setAvailability(true, position) }
  return { online, changingAvailability, refreshingLocation, locationFailed, manualLocation, lastLocation,
    active, error, available, trips, dismissed, sync, toggle, useManualLocation }
}

