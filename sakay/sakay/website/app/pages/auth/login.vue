<script setup lang="ts">
const route = useRoute()
const auth = useAuthStore()
const selectedRole = computed(() => route.query.role === 'driver' ? 'driver' : 'passenger')
const errorText = ref('')
const busy = ref(false)
async function handleLogin(payload: { identifier: string; role: 'driver' | 'passenger'; password: string }) {
  if (busy.value) return
  busy.value = true
  errorText.value = ''
  try {
    await auth.authenticate('login', { identifier: payload.identifier, role: payload.role, password: payload.password })
    await navigateTo(payload.role === 'passenger' ? '/passenger' :
      auth.user?.verificationStatus === 'approved' ? '/driver/dashboard' : '/driver-verification/status')
  } catch (error) { errorText.value = sakayError(error) }
  finally { busy.value = false }
}
</script>

<template>
  <main class="login-page">
    <header class="brand-header">
      <img
        src="/images/sakay-logo.png"
        alt="SAKAY Motorcycle Ride App Logo"
        class="sakay-logo"
        @error="($event.target as HTMLImageElement).style.display = 'none'"
      />
    </header>

    <section class="form-section" aria-label="Account login">
      <p v-if="errorText" role="alert" style="color:white">{{ errorText }}</p>
      <AuthLoginForm
        :role="selectedRole"
        @submit="handleLogin"

      />
    </section>
  </main>
</template>

<style scoped>
.login-page {
  min-height: 100vh;
  width: 100%;
  background: linear-gradient(180deg, #120D0B 0%, #2A1608 45%, #9A4212 100%);
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 2.5rem 1.25rem 2.5rem;
}

.brand-header {
  width: 100%;
  display: flex;
  justify-content: center;
  margin-bottom: 1.75rem;
}

.sakay-logo {
  width: 100%;
  max-width: 230px;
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