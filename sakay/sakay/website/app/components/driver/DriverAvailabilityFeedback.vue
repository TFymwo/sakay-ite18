<script setup lang="ts">
import { searchButuanPlaces, type ButuanPlace } from '~/composables/useButuanPlaces'

const dispatch = useDriverDispatch()
const query = ref('')
const searching = ref(false)
const searchError = ref('')
const results = ref<ButuanPlace[]>([])
const selected = ref<ButuanPlace | null>(null)
let searchRequest: AbortController | undefined
onBeforeUnmount(() => searchRequest?.abort())

async function search() {
  if (query.value.trim().length < 3 || searching.value) return
  searchRequest = new AbortController()
  const signal = searchRequest.signal
  searching.value = true
  searchError.value = ''
  selected.value = null
  results.value = []
  try {
    results.value = await searchButuanPlaces(query.value, signal)
    if (!results.value.length) searchError.value = 'No matching Butuan locations. Try an address or a nearby landmark.'
  } catch {
    if (!signal.aborted) searchError.value = 'Location search is unavailable. Try again in a moment.'
  } finally {
    searching.value = false
  }
}

function updateLocation() {
  if (selected.value) void dispatch.useManualLocation(selected.value)
}
</script>

<template>
  <div v-if="dispatch.error.value" class="availability-feedback">
    <p role="alert">{{ dispatch.error.value }}</p>
    <details v-if="dispatch.locationFailed.value">
      <summary>Choose location manually</summary>
      <p>Choose where you are in Butuan. Sakay will use this location until you go offline or refresh the page.</p>
      <form @submit.prevent="search">
        <input v-model="query" aria-label="Your current place in Butuan" placeholder="Address or landmark" />
        <button type="submit" :disabled="searching || query.trim().length < 3">{{ searching ? 'Searching…' : 'Search' }}</button>
      </form>
      <p v-if="searchError" role="alert">{{ searchError }}</p>
      <label v-if="results.length">
        Select your location
        <select v-model="selected">
          <option :value="null" disabled>Pick a search result</option>
          <option v-for="place in results" :key="place.label" :value="place">{{ place.label }}</option>
        </select>
      </label>
      <button v-if="selected" type="button" :disabled="dispatch.changingAvailability.value" @click="updateLocation">
        {{ dispatch.online.value ? 'Update location' : 'Go online here' }}
      </button>
    </details>
  </div>
</template>

<style scoped>
.availability-feedback {
  max-width: 22rem;
  margin-top: 0.5rem;
  text-align: left;
  color: #8d2816;
  font-size: 0.8rem;
  line-height: 1.4;
}
.availability-feedback p { margin: 0 0 0.45rem; }
.availability-feedback details { padding: 0.45rem; border: 1px solid #e7aa94; border-radius: 6px; background: #fff8f4; }
.availability-feedback form, .availability-feedback label { display: grid; gap: 0.35rem; margin: 0.5rem 0; }
.availability-feedback summary { cursor: pointer; font-weight: 600; }
.availability-feedback input, .availability-feedback select { min-width: 0; width: 100%; padding: 0.35rem; }
.availability-feedback button { cursor: pointer; }
</style>
