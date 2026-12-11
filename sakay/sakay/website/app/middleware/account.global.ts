export default defineNuxtRouteMiddleware(async to => {
  if (import.meta.server) return
  const role = to.path.startsWith('/driver') ? 'driver' : to.path.startsWith('/passenger') ? 'passenger' : null
  if (!role) return
  const auth = useAuthStore()
  if (!auth.user) await auth.restore()
  if (auth.user?.role !== role) return navigateTo('/auth/login?role=' + role)
})
