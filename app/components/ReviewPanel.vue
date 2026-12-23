<script setup lang="ts">
import type { Cycle, Review } from '../../shared/review'

const props = defineProps<{ now:string }>()
const emit = defineEmits<{ constitution:[], cycle:[cycle:Cycle|null] }>()
const report = shallowRef<Review>()
const selected = ref<string>()
const loading = ref(false)
const failed = ref(false)
const counts = ['planned','pending','completed','partial','missed','excused'] as const
const cards = computed(() => {
  const data = report.value
  if (!data?.selected) return []
  return [{ id:'overall', name:'Overall', ...data.overall }, ...data.departments]
})

let request = 0
async function load() {
  // Keep a selected past cycle across corrections. Follow the current cycle
  // across midnight when no historical cycle was explicitly selected.
  const token = ++request
  loading.value = true
  failed.value = false
  try {
    const result = await $fetch<Review>('/api/review',{query:{cycle:selected.value}})
    if (token !== request) return
    report.value = result
    emit('cycle', result.selected)
  } catch {
    if (token !== request) return
    failed.value = true
    emit('cycle', null)
  } finally {
    if (token === request) loading.value = false
  }
}
function choose(event:Event) {
  emit('cycle',null)
  const key = (event.target as HTMLSelectElement).value
  selected.value = key === report.value?.cycles[0]?.start ? undefined : key
  load()
}
watch(() => props.now, load, {immediate:true})
onUnmounted(() => { request++ })
</script>

<template>
  <p class="kicker">Weekly adherence</p>
  <h1>Review</h1>
  <label v-if="report?.selected">Weekly cycle
    <select :value="selected ?? report.cycles[0]?.start" @change="choose">
      <option v-for="cycle in report.cycles" :key="cycle.start" :value="cycle.start">
        {{ cycle.first }} – {{ cycle.end }}
      </option>
    </select>
  </label>
  <p v-if="loading" class="section" role="status">Loading review…</p>
  <p v-else-if="failed" role="alert">Could not load this review. <button @click="load">Retry</button></p>
  <template v-else-if="!report?.selected">
    <p>Reviews begin when your first constitution becomes active.</p>
    <button class="primary section" @click="emit('constitution')">Open Constitution</button>
  </template>
  <template v-else>
    <div class="bar status">
      <b>{{ report.selected.provisional ? 'Provisional' : 'Settled' }}</b>
      <small v-if="report.selected.provisional">Sessions through {{ report.today }}</small>
    </div>
    <p v-if="!report.overall.planned">No sessions {{ report.selected.provisional ? 'due yet' : 'scheduled' }} in this cycle.</p>
    <small>Adherence divides completed sessions by the total completed, partial and missed. Pending and excused sessions are excluded.</small>
    <article v-for="card in cards" :key="card.id">
      <div class="bar">
        <h2>{{ card.name }}</h2>
        <span v-if="card.percent === null">Not enough recorded sessions</span>
        <b v-else>{{ card.completed }} / {{ card.denominator }} = {{ card.percent }}%</b>
      </div>
      <ul>
        <li v-for="key in counts" :key="key">
          <span>{{ key[0]!.toUpperCase() + key.slice(1) }}</span> {{ card[key] }}
        </li>
      </ul>
    </article>
  </template>
</template>

<style scoped>
.status { margin:16px 0 8px }
b { color:#17674f; font-variant-numeric:tabular-nums }
ul { display:grid; grid-template-columns:repeat(6,1fr); gap:14px 8px; list-style:none; padding:16px 0 0; margin:16px 0 0; border-top:1px solid #dce1db }
li { font-size:20px; font-variant-numeric:tabular-nums }
li span { display:block; font-size:13px; color:#586d65 }
@media(max-width:640px) { ul { grid-template-columns:repeat(3,1fr) } }
@media(max-width:360px) { ul { grid-template-columns:repeat(2,1fr) } }
</style>
