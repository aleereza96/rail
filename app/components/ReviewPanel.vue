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
  <div class="bar review-title">
    <div>
      <p class="kicker">Weekly adherence</p>
      <h1>Review</h1>
    </div>
    <label v-if="report?.selected">Weekly cycle
      <select :value="selected ?? report.cycles[0]?.start" @change="choose">
        <option v-for="cycle in report.cycles" :key="cycle.start" :value="cycle.start">
          {{ cycle.first }} – {{ cycle.end }}
        </option>
      </select>
    </label>
  </div>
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
    <p v-if="!report.overall.planned">No obligations {{ report.selected.provisional ? 'due yet' : 'scheduled' }} in this cycle.</p>
    <template v-for="card in cards" :key="card.id">
      <article :class="card.id==='overall' ? 'overall' : 'department'">
        <div class="bar">
          <h2>{{ card.name }}</h2>
          <span v-if="card.percent === null">Not enough recorded sessions</span>
          <b v-else>{{ card.completed }} / {{ card.denominator }} = <strong>{{ card.percent }}%</strong></b>
        </div>
        <div v-if="card.percent !== null" class="track" aria-hidden="true">
          <div :style="{ width: (100 * card.completed / card.denominator) + '%' }"></div>
        </div>
        <ul class="metrics">
          <li v-for="key in counts" :key="key">
            <span>{{ key[0]!.toUpperCase() + key.slice(1) }}</span> {{ card[key] }}
          </li>
        </ul>
      </article>
      <small v-if="card.id==='overall'" class="formula">Adherence divides completed sessions by the total completed, partial and missed. Pending and excused sessions are excluded.</small>
    </template>
    <section v-if="report.extraSessions.length" class="section">
      <div class="bar">
        <h2>Extra sessions</h2>
        <b>{{ report.extraSessions.reduce((total,session)=>total+session.minutes,0) }} min total</b>
      </div>
      <ul class="extra-sessions">
        <li v-for="session in report.extraSessions" :key="session.id" class="bar">
          <span>{{ session.department }} · <time :datetime="session.date">{{ session.date }}</time></span>
          <b>{{ session.minutes }} min</b>
        </li>
      </ul>
    </section>
  </template>
</template>

<style scoped>
.review-title { align-items:end }
.review-title h1 { margin-bottom:0 }
.review-title label { min-width:0; max-width:100% }
.status { margin:20px 0 8px }
b { color:var(--lilac); font-variant-numeric:tabular-nums }
article b { white-space:nowrap }
article strong { display:inline; margin:0; font:inherit; font-size:1.25em; letter-spacing:-.035em }
.overall { margin-top:10px; background:linear-gradient(120deg,#393058,#2b2542); border-color:#63558c }
.overall h2 { font-size:24px; color:var(--ink) }
.overall strong { font-size:clamp(28px,5vw,40px); line-height:1.1; color:var(--accent) }
article span { overflow-wrap:anywhere }
.track { margin-top:10px; height:5px; background:var(--edge); border-radius:8px; overflow:hidden }
.track div { height:100%; background:linear-gradient(90deg,#a993fa,#ed9fbc,var(--accent)) }
.overall .track { height:9px; background:#52466f }
.formula { margin:10px 0 18px }
.department { margin-top:10px; padding:14px clamp(16px,4vw,28px) }
.department .metrics, .track + .metrics { border-top:0; padding-top:0; margin-top:12px }
.extra-sessions { list-style:none; padding:0 }
.extra-sessions li { border-top:1px solid var(--edge); padding:10px 0; overflow-wrap:anywhere }
@media (max-width:560px) {
  .review-title label { width:100% }
}
</style>
