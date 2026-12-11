<script setup lang="ts">
const route = useRoute()
const auth = useAuthStore()
const api = useSakayApi()
const selectedRole = computed(() => route.query.role === 'driver' ? 'driver' : 'passenger')
const resubmitting = computed(() => auth.user?.role === 'driver')
const errorText = ref('')
const busy = ref(false)
type Credentials = { fullName: string; email: string; phone: string; password: string }
async function handlePassengerSignup(payload: Credentials) {
  if (busy.value) return
  busy.value = true
  errorText.value = ''
  try {
    await auth.authenticate('register', { ...payload, role: 'passenger' })
    await navigateTo('/passenger')
  } catch (error) { errorText.value = sakayError(error) }
  finally { busy.value = false }
}
async function handleDriverSignup(payload: Credentials & { motorcycleModel: string; motorcycleColor: string;
  plateNumber: string; documents: { docOne: File; docTwo: File; docThree: File } }) {
  if (busy.value) return
  busy.value = true
  errorText.value = ''
  const { documents, motorcycleModel, motorcycleColor, plateNumber, ...credentials } = payload
  try {
    if (!resubmitting.value) await auth.authenticate('register', { ...credentials, role: 'driver' })
    const body = new FormData()
    body.set('model', motorcycleModel)
    body.set('color', motorcycleColor)
    body.set('plate', plateNumber)
    body.set('license', documents.docOne)
    body.set('registration', documents.docTwo)
    body.set('clearance', documents.docThree)
    await api('/driver/applications', { method: 'POST', body })
    await auth.refresh()
    await navigateTo('/driver-verification/status')
  } catch (error) { errorText.value = sakayError(error) }
  finally { busy.value = false }
}
onMounted(() => { if (selectedRole.value === 'driver') void auth.restore() })
</script>

<template>
  <main class="signup-page">
    <header class="brand-header">
      <img
        src="/images/sakay-logo.png"
        alt="SAKAY Motorcycle Ride App Logo"
        class="sakay-logo"
        @error="($event.target as HTMLImageElement).style.display = 'none'"
      />
    </header>

    <section class="form-section" aria-label="Account registration">
      <p v-if="errorText" role="alert" style="color:white">{{ errorText }}</p>
      <AuthSignupForm
        :role="selectedRole" :existing-driver="resubmitting"
        @submit-passenger="handlePassengerSignup"
        @submit-driver="handleDriverSignup"
      />
    </section>
  </main>
</template>

<style scoped>
.signup-page {
  min-height: 100vh;
  width: 100%;
  background: linear-gradient(180deg, #120D0B 0%, #2A1608 45%, #9A4212 100%);
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 2.25rem 1.25rem 2.5rem;
}

.brand-header {
  width: 100%;
  display: flex;
  justify-content: center;
  margin-bottom: 1.5rem;
}

.sakay-logo {
  width: 100%;
  max-width: 240px;
  height: auto;
  object-fit: contain;
}

.form-section {
  flex: 1;
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
}
</style>