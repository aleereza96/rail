<script setup lang="ts">
import type { Agenda, TodayCommand } from '../shared/agenda'
import ReviewPanel from './components/ReviewPanel.vue'
import type { Cycle } from '../shared/review'
import SessionHistory from './components/SessionHistory.vue'
import TodayAgenda from './components/TodayAgenda.vue'
import WeekPreview from "./components/WeekPreview.vue"
import { draft, days, type Planning, type Draft, type Obligation } from '../shared/draft'
import { addDays, calendar } from '../shared/week'
import './style.css'

const { data, error, refresh } = await useFetch<Planning>('/api/draft')
const historyPanel = ref<InstanceType<typeof SessionHistory>>()
watch(()=>data.value?.agenda,()=>historyPanel.value?.refresh())
const cloud = window.location.protocol === 'https:'
const hash = ref(window.location.hash)
const todayView = computed(()=>hash.value === '#today')
const reviewView = computed(()=>hash.value === '#review')
const reviewed = ref<Cycle|null>()
const title = computed(()=>todayView.value ? 'Today' : reviewView.value ? 'Review' : 'Constitution')
function navigate() {
  message.value = ''
  reviewed.value = undefined
  hash.value = window.location.hash
  window.scrollTo(0,0)
  syncCalendar()
}
onMounted(()=>window.addEventListener('hashchange',navigate))
onUnmounted(()=>window.removeEventListener('hashchange',navigate))
useHead({title:()=>title.value + ' · RAIL'})
const plan = computed(() => data.value?.plan)
const busy = ref(false)
const message = ref('')
const modal = ref<HTMLDialogElement>()
const mode = ref('')
const index = ref(-1)
const row = ref(-1)
const label = ref('')
const localZone = Intl.DateTimeFormat().resolvedOptions().timeZone
const zone = ref(plan.value?.zone ?? localZone)
const start = ref(plan.value?.start ?? 6)
const ordered = computed(() => days.map((_,i) => (i + (plan.value?.start ?? 6)) % 7))
const empty = ():Obligation => ({id:crypto.randomUUID(),name:'',minutes:30,weekdays:[]})
const item = ref(empty())

const activeCycle = computed(() => {
  const active = data.value?.active
  if (!active) return ''
  const { start, next } = calendar(active.snapshot, new Date(data.value!.now))
  return (start < active.first ? active.first : start) + ' – ' + addDays(next,-1)
})

// Use the server instant and configured zone even when the browser travels.
// Find the first instant on tomorrow's calendar date, including short/long days.
let timer: ReturnType<typeof setTimeout>
let deferred = false
watch(data, state => {
  clearTimeout(timer)
  const settings = state?.active?.snapshot ?? state?.queued?.snapshot ?? state?.plan
  if (!settings || !state) return
  const formatter = new Intl.DateTimeFormat('sv-SE',{timeZone:settings.zone})
  const instant = Date.parse(state.now)
  const today = formatter.format(instant)
  let lo = 0, hi = 48 * 60 * 60 * 1000
  while (hi - lo > 250) {
    const mid = Math.floor((lo+hi)/2)
    if (formatter.format(instant+mid) === today) lo = mid
    else hi = mid
  }
  timer = setTimeout(syncCalendar,hi)
}, {immediate:true})

async function syncCalendar() {
  // Do not rebase an open form onto another tab's revision.
  if (busy.value || modal.value?.open) {
    deferred = true
    return
  }
  deferred = false
  busy.value = true
  try { await refresh() }
  finally {
    busy.value = false
    if (deferred && !modal.value?.open) syncCalendar()
  }
}
function closed() {
  if (deferred) syncCalendar()
}
onMounted(() => window.addEventListener('focus',syncCalendar))
onUnmounted(() => {
  window.removeEventListener('focus',syncCalendar)
  clearTimeout(timer)
})

function open(kind:string, i=-1, j=-1) {
  mode.value = kind
  index.value = i
  row.value = j
  message.value = ''
  const dep = plan.value?.departments[i]
  label.value = dep?.name ?? ''
  item.value = j < 0 ? empty() : structuredClone(toRaw(dep!.obligations[j]!))
  zone.value = plan.value?.zone ?? localZone
  start.value = plan.value?.start ?? 6
  modal.value?.showModal()
}
function copy():Draft {
  return plan.value ? JSON.parse(JSON.stringify(plan.value)) : {zone:zone.value,start:start.value,departments:[]}
}
async function save(next:Draft, confirmedRemoval?:string) {
  if (busy.value || !data.value) return
  const parsed = draft.safeParse(next)
  if (!parsed.success) {
    message.value = parsed.error.issues[0]!.message
    return
  }
  return write({plan:parsed.data,confirmedRemoval})
}
function commit(first:string) {
  if (window.confirm('Commit this constitution for '+first+'? Once active, it stays locked for the cycle.'))
    write({action:'commit',first,confirmed:true})
}
function withdraw() {
  if (window.confirm('Withdraw this queued constitution and return it to a draft?'))
    write({action:'withdraw',confirmed:true})
}
async function write(body:Record<string,unknown>) {
  if (busy.value || !data.value) return
  busy.value = true
  message.value = ''
  try {
    data.value = await $fetch<Planning>('/api/draft', {
      method:'PUT', body:{revision:data.value.revision,...body}
    })
    modal.value?.close()
  } catch (err:any) {
    modal.value?.close()
    await refresh()
    message.value = err.statusCode === 409
      ? 'The draft or activation date changed. Your request was rejected. Review the latest plan before retrying.'
      : 'Save could not be confirmed. Check the latest plan before retrying.'
  } finally {
    busy.value = false
    if (deferred && !modal.value?.open) syncCalendar()
  }
}
async function record(command:TodayCommand) {
  if (busy.value || !data.value) return
  message.value = ''
  busy.value = true
  try {
    const result = await $fetch<{agenda:Agenda,now:string}>('/api/today',{method:'POST', body:command})
    data.value = {...data.value, ...result}
  } catch (error:any) {
    await refresh()
    if (command.action === 'LogExtra') {
      message.value = error.statusCode === 409
        ? 'This entry changed or its date closed. Check the latest agenda.'
        : error.statusCode === 422 ? 'Choose an active department and enter 1 to 1440 whole minutes.'
        : 'Could not confirm the extra session. Check Today before retrying.'
    } else {
      message.value = error.statusCode === 409
        ? 'This session changed or its date closed. Check the latest agenda.'
        : error.statusCode === 422 ? 'Check the minutes or reason and try again.'
        : 'Could not confirm the outcome. Check the latest agenda before retrying.'
    }
  } finally {
    busy.value = false
    if (deferred) syncCalendar()
  }
}
function showConstitution() { window.location.hash = 'constitution' }
function submit() {
  const next = copy()
  const i = index.value, j = row.value
  const list = next.departments
  if (mode.value === 'Calendar settings') {
    next.zone = zone.value
    next.start = start.value
  } else if (mode.value.endsWith('department')) {
    if (i < 0) list.push({id:crypto.randomUUID(),name:label.value,obligations:[]})
    else list[i]!.name = label.value
  } else {
    const rows = list[i]!.obligations
    if (j < 0) rows.push(item.value)
    else rows[j] = item.value
  }
  save(next)
}
function move(i:number,j:number,delta:number) {
  const next = copy()
  const list = j < 0 ? next.departments : next.departments[i]!.obligations
  const pos = j < 0 ? i : j
  if (pos+delta < 0 || pos+delta >= list.length) return
  const swap = <T,>(a:T[]) => { a.splice(pos+delta,0,a.splice(pos,1)[0]!) }
  if (j < 0) swap(next.departments)
  else swap(next.departments[i]!.obligations)
  save(next)
}
function remove(i:number,j=-1) {
  const next = copy()
  const dep = next.departments[i]!
  const name = j < 0 ? dep.name : dep.obligations[j]!.name
  const extra = j < 0 && dep.obligations.length ? ' and all its draft obligations' : ''
  if (!window.confirm('Remove “'+name+'”'+extra+'?')) return
  if (j < 0) next.departments.splice(i,1)
  else dep.obligations.splice(j,1)
  save(next,j < 0 ? dep.id : undefined)
}
</script>

<template>
  <header><strong><i></i> RAIL</strong><nav aria-label="Main">
    <a href="#today" :aria-current="todayView ? 'page' : undefined">Today</a>
    <a href="#constitution" :aria-current="!todayView && !reviewView ? 'page' : undefined">Constitution</a>
    <a href="#review" :aria-current="reviewView ? 'page' : undefined">Review</a>
  </nav>
  <form v-if="cloud" method="post" action="/auth/logout"><button>Sign out</button></form>
  <small v-else>Local</small></header>
  <main>
    <p v-if="error" role="alert">Couldn’t load RAIL. Check the database and <button @click="refresh()">Retry</button></p>
    <template v-else-if="data">
      <p v-if="message && !modal?.open" role="alert">{{ message }}</p>
      <template v-if="todayView">
        <TodayAgenda :first="data.queued?.first" :agenda="data.agenda" :busy="busy"
          :departments="data.active?.snapshot.departments ?? []"
        @record="record" @constitution="showConstitution"/>
        <SessionHistory v-if="data.agenda.date" ref="historyPanel" :date="data.agenda.date" @changed="syncCalendar"/>
      </template>
      <template v-else-if="reviewView">
        <ReviewPanel :now="data.now" @cycle="reviewed=$event" @constitution="showConstitution"/>
        <SessionHistory v-if="data.agenda.date && reviewed" :key="reviewed.start" ref="historyPanel"
          :date="data.agenda.date" :initial-date="reviewed.first" :last-date="reviewed.end"
          @changed="syncCalendar"/>
      </template>
      <template v-else>
      <p class="kicker">{{ plan || data.active || data.queued ? 'Weekly routine' : 'First setup' }}</p>
      <h1>{{ plan || data.active || data.queued ? 'Constitution' : 'Set your week' }}</h1>

      <article v-for="version in [data.active,data.queued].filter(Boolean)" :key="version!.id">
        <h2>{{ version === data.active ? 'Active' : 'Queued' }} · from {{ version!.first }}</h2>
        <p v-if="version === data.active">Current cycle · {{ activeCycle }}</p>
        <small>{{ days[version!.snapshot.start] }} start · {{ version!.snapshot.zone }} · Read only</small>
        <section v-for="dep in version!.snapshot.departments" :key="dep.id" class="section">
          <h3>{{ dep.name }}</h3>
          <div v-for="ob in dep.obligations" :key="ob.id" class="bar task">
            <span>{{ ob.name }} · {{ ob.minutes }} min</span>
            <small>{{ ob.weekdays.map(d=>days[d]?.slice(0,3)).join(' · ') }}</small>
          </div>
        </section>
        <button v-if="version === data.queued" :disabled="busy" @click="withdraw">Withdraw commitment</button>
        <button v-else-if="!plan && !data.queued" class="primary" :disabled="busy" @click="write({action:'clone'})">Create next draft</button>
      </article>
      <fieldset :disabled="busy" v-if="!plan && !data.active && !data.queued">
        <p>Choose when your week begins and which time zone defines your day.</p>
        <form @submit.prevent="save(copy())">
          <CalendarFields v-model:zone="zone" v-model:start="start"/>
          <button class="primary">Confirm and create draft →</button>
        </form>
      </fieldset>
      <fieldset v-else-if="plan" :disabled="busy">
        <h2 v-if="data.active" class="section">Next draft</h2>
        <div class="bar">
          <span>{{ days[plan.start] }} start · {{ plan.zone }}</span>
          <button v-if="!data.active" @click="open('Calendar settings')">Edit settings</button>
        </div>
        <div class="bar section">
          <h2>Departments</h2>
          <button class="primary" @click="open('Add department')">+ Add department</button>
        </div>
        <p v-if="!plan.departments.length">Add an area of your life, such as Education, then give it recurring obligations.</p>
        <article v-for="(dep,i) in plan.departments" :key="dep.id" class="department">
          <div class="bar department-title">
            <h3>{{ dep.name }}</h3>
            <div class="tools" role="group" :aria-label="dep.name">
              <button :disabled="!i" :aria-label="'Move '+dep.name+' up'" @click="move(i,-1,-1)">↑</button>
              <button :disabled="i===plan.departments.length-1" :aria-label="'Move '+dep.name+' down'" @click="move(i,-1,1)">↓</button>
              <button @click="open('Rename department',i)">Rename</button>
              <button class="remove" @click="remove(i)">Remove</button>
            </div>
          </div>
          <div v-for="(ob,j) in dep.obligations" :key="ob.id" class="bar task">
            <div>{{ ob.name }}<small>{{ ob.minutes }} min · {{ ordered.filter(d=>ob.weekdays.includes(d)).map(d=>days[d]?.slice(0,3)).join(' · ') }}</small></div>
            <div class="tools" role="group" :aria-label="ob.name">
              <button :disabled="!j" :aria-label="'Move '+ob.name+' up'" @click="move(i,j,-1)">↑</button>
              <button :disabled="j===dep.obligations.length-1" :aria-label="'Move '+ob.name+' down'" @click="move(i,j,1)">↓</button>
              <button @click="open('Edit obligation',i,j)">Edit</button>
              <button class="remove" @click="remove(i,j)">Remove</button>
            </div>
          </div>
          <button class="add-obligation" @click="open('Add obligation',i)">+ Add obligation</button>
        </article>
        <WeekPreview v-if="data.now && plan.departments.some(d=>d.obligations.length)" :plan="plan"
          :now="data.now" :replacement="!!data.active" @commit="commit"/>
      </fieldset>
      </template>
    </template>
    <dialog ref="modal" aria-labelledby="title" @cancel="busy ? $event.preventDefault() : message=''" @close="closed">
      <form @submit.prevent="submit">
        <h2 id="title">{{ mode }}</h2>
        <CalendarFields v-if="mode==='Calendar settings'" v-model:zone="zone" v-model:start="start"/>
        <label v-else-if="mode.endsWith('department')">Name<input v-model="label" required autofocus></label>
        <template v-else>
          <label>Name<input v-model="item.name" required autofocus></label>
          <label>Minutes per session<input type="number" min="1" max="1440" required v-model.number="item.minutes"></label>
          <fieldset><legend>Repeat on</legend>
            <div class="week"><label v-for="d in ordered" :key="d"><input type="checkbox" v-model="item.weekdays" :value="d">{{ days[d]?.slice(0,3) }}</label></div>
          </fieldset>
        </template>
        <p v-if="message && modal?.open" role="alert">{{ message }}</p>
        <div class="bar">
          <button type="button" :disabled="busy" @click="message=''; modal?.close()">Cancel</button>
          <button class="primary" :disabled="busy">Save</button>
        </div>
      </form>
    </dialog>
  </main>
</template>

<style scoped>
.department {
  --inset:clamp(12px,3vw,20px);
  padding:0;
  margin-top:16px;
}
.department-title {
  background:var(--raised);
  border-radius:13px 13px 0 0;
  border-bottom:1px solid var(--edge);
  padding:7px var(--inset);
  gap:2px 10px;
}
.department-title h3 { font-size:18px; letter-spacing:-.02em }
.department .task {
  margin:0 var(--inset);
  border-top:none;
  border-bottom:1px solid var(--edge);
  padding:12px 0;
  gap:2px 12px;
}
.task > div:first-child { font-weight:550 }
.task small { font-weight:400; margin-top:2px }
.tools {
  display:flex;
  align-items:center;
  flex-wrap:wrap;
  margin-left:auto;
}
.tools button {
  min-height:40px;
  padding:6px 9px;
  background:transparent;
}
.tools button[aria-label] { min-width:38px; font-size:17px }
.tools button:enabled:hover { background:#41405e }
.tools .remove { color:var(--danger); font-weight:450 }
.tools .remove:hover:enabled { color:var(--danger); background:#492739 }
.add-obligation { margin:4px 0 4px calc(var(--inset) - 8px); padding:8px }
@media (max-width:480px) {
  .department .task { padding:10px 0 4px }
  .task > div:first-child { width:100% }
  .tools button { padding-inline:7px }
  .department-title { padding-block:5px }
}
</style>
