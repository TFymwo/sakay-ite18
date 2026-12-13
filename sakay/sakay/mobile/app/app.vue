<script setup lang="ts">
const auth = useAuthStore()
const api = useSakayApi()
const restriction = ref<{ strikes: number; restrictedUntil: string | null } | null>(null)
async function refreshRestriction() {
  const token = auth.token
  if (!token || !auth.user) return
  try {
    const result = await api<{ strikes: number; restrictedUntil: string | null }>('/cancellations/me')
    if (token === auth.token) restriction.value = result
  } catch { /* Retry on the next refresh. */ }
}
watch(() => auth.user?.id, () => {
  restriction.value = null
  void refreshRestriction()
})
const passenger = usePassengerRideStore()
const driver = useDriverDispatch()
watch(() => auth.user?.id, () => {
  driver.online.value = !!auth.user?.online
  driver.active.value = null
  driver.error.value = ''
  driver.manualLocation.value = null
  driver.locationFailed.value = false
  driver.lastLocation.value = 0
  driver.available.value = []
  driver.trips.value = []
  driver.dismissed.value = []
})
useIntervalOnMount(async () => {
  await refreshRestriction()
  if (auth.user?.role === 'passenger') await passenger.hydrate()
  if (auth.user?.role === 'driver') await driver.sync()
}, 4000)
</script>
<template>
  <div>
    <NuxtRouteAnnouncer />
    <aside v-if="restriction?.restrictedUntil || restriction?.strikes === 2" role="status">
      <span v-if="restriction.restrictedUntil">New rides paused until {{ new Date(restriction.restrictedUntil).toLocaleString() }}.</span>
      <span v-else>You have two strikes in the past 24 hours. A third pauses new rides for 30 minutes on the first occurrence, then 1, 4, 8, or 24 hours on repeats.</span>
      Contact the project administrator to request a review with your ride ID.
    </aside>
    <NuxtLayout>
      <NuxtPage />
    </NuxtLayout>
  </div>
</template>
