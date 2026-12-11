export function useIntervalOnMount(action: () => unknown, ms: number) {
  let timer: ReturnType<typeof setInterval> | undefined
  let busy = false
  async function run() {
    if (busy) return
    busy = true
    try { await action() } finally { busy = false }
  }
  onMounted(() => { void run(); timer = setInterval(() => void run(), ms) })
  onBeforeUnmount(() => { if (timer) clearInterval(timer) })
}
