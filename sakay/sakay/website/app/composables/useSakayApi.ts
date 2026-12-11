export function useSakayApi() {
  const auth = useAuthStore()
  return <T = any>(path: string, options: { method?: 'GET' | 'POST' | 'PATCH' | 'DELETE'; body?: any } = {}) =>
    $fetch<T>(path, { baseURL: '/sakay-api', ...options, headers: auth.token ? { Authorization: 'Bearer ' + auth.token } : {} })
}

export function sakayError(error: any) {
  const message = error?.data?.message || error?.message || 'Something went wrong. Please try again.'
  return Array.isArray(message) ? message.join('. ') : String(message)
}

export class DriverLocationError extends Error {}

export function driverLocation() {
  return new Promise<{ latitude: number; longitude: number }>((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new DriverLocationError('This browser cannot share your location. Choose your location below.'))
      return
    }
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => resolve({ latitude: coords.latitude, longitude: coords.longitude }),
      ({ code }) => {
        const message = code === 1
          ? 'This browser blocked location for Sakay. Allow it in the site settings or choose your location below.'
          : code === 3
            ? 'Getting your location took too long. Try again or choose your location below.'
            : 'This browser could not get a location. Try again or choose your location below.'
        reject(new DriverLocationError(message))
      },
      { timeout: 15000, maximumAge: 30000, enableHighAccuracy: false }
    )
  })
}
