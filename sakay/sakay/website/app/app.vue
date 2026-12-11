<script setup lang="ts">
const auth = useAuthStore()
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
  if (auth.user?.role === 'passenger') await passenger.hydrate()
  if (auth.user?.role === 'driver') await driver.sync()
}, 4000)
</script>
<template>
  <div>
    <NuxtRouteAnnouncer />
    <NuxtLayout>
      <NuxtPage />
    </NuxtLayout>
  </div>
</template>
