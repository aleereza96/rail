<script setup lang="ts">
import type { History, HistorySession, Correction } from '../../shared/history'

const props = defineProps<{ date:string, initialDate?:string, lastDate?:string }>()
const emit = defineEmits<{ changed:[] }>()
const panel = ref<HTMLDetailsElement>()
const dialog = ref<HTMLDialogElement>()
const through = computed(()=>props.lastDate && props.lastDate < props.date ? props.lastDate : props.date)
const day = ref(through.value)
const history = ref<History>()
const first = ref(props.initialDate)
const timestamp = computed(() => new Intl.DateTimeFormat('en-GB',{
  timeZone: history.value?.zone ?? 'UTC', dateStyle:'medium', timeStyle:'long'
}))
const loading = ref(false)
const saving = ref(false)
const notice = ref('')
const selected = ref<HistorySession>()
const action = ref<Correction['action']>('Completed')
const actual = ref<number|string>('')
const reason = ref('')
const exception = ref('')
const hasMinutes = computed(() => action.value==='Completed' || action.value==='Partial')
let request = 0

async function refresh() {
  if (!panel.value?.open || saving.value || dialog.value?.open) return
  const token = ++request
  notice.value = ''
  history.value = undefined
  loading.value = false
  if (!day.value || day.value > through.value || (first.value && day.value < first.value)) {
    notice.value = 'Choose a date within the available range.'
    return
  }
  loading.value = true
  try {
    const result = await $fetch<History>('/api/history',{query:{date:day.value}})
    if (request === token) {
      history.value = result
      first.value = props.initialDate ?? result.first ?? first.value
    }
  } catch (err:any) {
    if (request === token) notice.value = err.statusCode === 422
      ? 'Choose a date within the available range.'
      : 'Could not load session history. Try refreshing.'
  } finally {
    if (request === token) loading.value = false
  }
}
defineExpose({refresh})
watch(day,refresh)
watch(through, (date, previous) => {
  if (day.value === previous && !dialog.value?.open && !saving.value) day.value = date
  else refresh()
})

function setMinutes() {
  const s = selected.value!
  actual.value = action.value === s.outcome ? s.actual ?? '' : action.value === 'Completed' ? s.minutes : ''
}
async function correct(s:HistorySession) {
  if (s.outcome === 'Pending') return
  selected.value = s
  action.value = s.outcome
  setMinutes()
  reason.value = ''
  exception.value = s.outcome === 'Excused' ? s.history.at(-1)?.reason ?? '' : ''
  notice.value = ''
  await nextTick()
  dialog.value?.showModal()
}

async function save() {
  if (!selected.value || !history.value || saving.value || !reason.value.trim()) return
  if (action.value === 'Excused' && !exception.value.trim()) return
  const { id, revision } = selected.value
  const body:Correction = {
    id, revision, action:action.value, actual:hasMinutes.value ? Number(actual.value) : 0,
    reason:reason.value.trim(),
    ...(action.value === 'Excused' ? {exceptionReason:exception.value.trim()} : {})
  }
  saving.value = true
  try {
    history.value = await $fetch<History>('/api/history',{
      method:'POST',query:{date:history.value.date},body
    })
    dialog.value?.close()
    emit('changed')
  } catch (err:any) {
    dialog.value?.close()
    history.value = undefined
    notice.value = err.statusCode === 409
      ? 'This session changed. Refresh its history before correcting it.'
      : 'Could not confirm this correction. Refresh before retrying.'
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <details ref="panel" class="section" @toggle="refresh">
    <summary>Session history</summary>
    <div class="bar">
      <label>History date
        <input v-model="day" type="date" required :min="first" :max="through">
      </label>
      <button :disabled="loading || saving" @click="refresh">Refresh history</button>
    </div>
    <p v-if="notice" role="alert">{{ notice }}</p>
    <p v-else-if="loading" role="status">Loading history…</p>
    <p v-else-if="history && !history.sessions.length">No sessions on this date.</p>
    <article v-for="s in history?.sessions" :key="s.id">
      <div class="bar">
        <div>
          <small>{{ s.department }} · {{ s.minutes }} min planned</small>
          <h3>{{ s.name }} · {{ s.outcome }}</h3>
        </div>
        <button v-if="s.outcome !== 'Pending'" :aria-label="'Correct '+s.name" @click="correct(s)">Correct</button>
      </div>
      <ol v-if="s.history.length">
        <li v-for="event in s.history" :key="event.revision">
          <b>{{ event.action }}</b><span v-if="event.actual !== null"> · {{ event.actual }} min</span>
          <small>{{ event.source }} · <time :datetime="event.recordedAt">{{ timestamp.format(new Date(event.recordedAt)) }}</time></small>
          <p v-if="event.reason">{{ event.action==='Undo' ? 'Undo reason' : 'Exception reason' }} · {{ event.reason }}</p>
          <p v-if="event.correctionReason">Correction reason · {{ event.correctionReason }}</p>
        </li>
      </ol>
    </article>
  </details>
  <dialog ref="dialog" aria-labelledby="correction-title" @cancel="saving && $event.preventDefault()">
    <form v-if="selected" @submit.prevent="save">
      <div>
        <h2 id="correction-title">Correct {{ selected.name }}</h2>
        <small>{{ history?.date }} · {{ selected.minutes }} min planned</small>
      </div>
      <label>Corrected outcome
        <select v-model="action" @change="setMinutes">
          <option>Completed</option>
          <option v-if="selected.minutes>1">Partial</option>
          <option v-if="history?.date && history.today && history.date < history.today">Missed</option>
          <option>Excused</option>
        </select>
      </label>
      <label v-if="hasMinutes">Actual minutes
        <input v-model.number="actual" type="number" step="1" required
          :min="action==='Completed' ? selected.minutes : 1" :max="action==='Completed' ? 1440 : selected.minutes-1">
      </label>
      <label v-if="action==='Excused'">Exception reason<input v-model="exception" required></label>
      <label>Correction reason<input v-model="reason" required></label>
      <small>The original record will stay in your history.</small>
      <div class="bar">
        <button type="button" :disabled="saving" @click="dialog?.close()">Cancel</button>
        <button class="primary" :disabled="saving || !reason.trim() || (action==='Excused' && !exception.trim())">Save correction</button>
      </div>
    </form>
  </dialog>
</template>

<style scoped>
summary { font-size:20px; font-weight:600; cursor:pointer; padding:12px 0 }
ol { margin:0; padding-left:24px }
li { margin-top:14px }
li, h2 { overflow-wrap:anywhere }
</style>
