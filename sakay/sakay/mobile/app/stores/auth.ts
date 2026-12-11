import { defineStore } from 'pinia'

export interface ActiveUser {
  id: string
  firstName: string
  middleName?: string
  lastName: string
  fullName: string
  email: string
  phone: string
  memberSince: string
  defaultPaymentMethod: 'Cash' | 'Online'
  role: 'passenger' | 'driver'
  driverId?: string
  verificationStatus?: 'pending' | 'approved' | 'rejected'
  rejectionReason?: string
  submittedDocuments?: string[]
  motorcycleModel?: string
  motorcycleColor?: string
  plateNumber?: string
  online?: boolean
  motorcycles?: { id: string; model: string; color: string; plate: string; status: string; reason?: string }[]
}

export const useAuthStore = defineStore('auth', () => {
  const token = ref('')
  const user = ref<ActiveUser | null>(null)
  let restoring: Promise<void> | undefined

  function logout() {
    token.value = ''
    user.value = null
    if (import.meta.client) sessionStorage.removeItem('sakay.auth')
  }

  async function refresh() {
    if (!token.value) return
    const current = token.value
    const result = await $fetch<ActiveUser>('/sakay-api/me', { headers: { Authorization: 'Bearer ' + current } })
    if (token.value === current) user.value = result
  }

  function restore() {
    if (!import.meta.client) return Promise.resolve()
    if (!restoring) {
      token.value ||= sessionStorage.getItem('sakay.auth') || ''
      restoring = refresh().catch((error) => {
        if (error?.statusCode === 401) logout()
      }).finally(() => { restoring = undefined })
    }
    return restoring
  }

  async function authenticate(path: 'login' | 'register', body: object) {
    const result = await $fetch<{ token: string; user: ActiveUser }>('/sakay-api/auth/' + path, { method: 'POST', body })
    token.value = result.token
    user.value = result.user
    sessionStorage.setItem('sakay.auth', result.token)
  }

  async function updatePersonalInfo(body: { fullName: string; email: string; phone: string }) {
    const current = token.value
    const result = await $fetch<ActiveUser>('/sakay-api/me', { method: 'PATCH', body, headers: { Authorization: 'Bearer ' + current } })
    if (current === token.value) user.value = result
  }

  return { token, user, logout, restore, refresh, authenticate, updatePersonalInfo }
})

