<script setup lang="ts">
import { draft, days, type State, type Draft, type Obligation } from '../shared/draft'
import './style.css'

const { data, error, refresh } = await useFetch<State>('/api/draft')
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
  busy.value = true
  message.value = ''
  try {
    data.value = await $fetch<State>('/api/draft', {
      method:'PUT', body:{revision:data.value.revision,plan:parsed.data,confirmedRemoval}
    })
    modal.value?.close()
  } catch (err:any) {
    message.value = err.statusCode === 409 ? 'Another tab saved changes. Reload before editing.' : 'Save could not be confirmed. Reload to check your draft.'
  } finally { busy.value = false }
}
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
  <header><strong><i></i> RAIL</strong><span>Constitution</span><small>Local draft</small></header>
  <main>
    <p v-if="error" role="alert">Couldn’t load your draft. Check the database and <button @click="refresh()">Retry</button></p>
    <template v-else-if="data">
      <p class="kicker">{{ plan ? 'Weekly routine' : 'First setup' }}</p>
      <h1>{{ plan ? 'Constitution' : 'Set your week' }}</h1>
      <p v-if="message && !modal?.open" role="alert">{{ message }}</p>
      <fieldset :disabled="busy" v-if="!plan">
        <p>Choose when your week begins and which time zone defines your day.</p>
        <form @submit.prevent="save(copy())">
          <CalendarFields v-model:zone="zone" v-model:start="start"/>
          <button class="primary">Confirm and create draft →</button>
        </form>
      </fieldset>
      <fieldset v-else :disabled="busy">
        <div class="bar">
          <span>{{ days[plan.start] }} start · {{ plan.zone }}</span>
          <button @click="open('Calendar settings')">Edit settings</button>
        </div>
        <div class="bar section">
          <h2>Departments</h2>
          <button class="primary" @click="open('Add department')">+ Add department</button>
        </div>
        <p v-if="!plan.departments.length">Add an area of your life, such as Education, then give it recurring obligations.</p>
        <article v-for="(dep,i) in plan.departments" :key="dep.id">
          <div class="bar">
            <h3>{{ dep.name }}</h3>
            <div>
              <button :disabled="!i" :aria-label="'Move '+dep.name+' up'" @click="move(i,-1,-1)">↑</button>
              <button :disabled="i===plan.departments.length-1" :aria-label="'Move '+dep.name+' down'" @click="move(i,-1,1)">↓</button>
              <button @click="open('Rename department',i)">Rename</button>
              <button @click="remove(i)">Remove</button>
            </div>
          </div>
          <div v-for="(ob,j) in dep.obligations" :key="ob.id" class="bar task">
            <div>{{ ob.name }}<small>{{ ob.minutes }} min · {{ ordered.filter(d=>ob.weekdays.includes(d)).map(d=>days[d]?.slice(0,3)).join(' · ') }}</small></div>
            <div>
              <button :disabled="!j" :aria-label="'Move '+ob.name+' up'" @click="move(i,j,-1)">↑</button>
              <button :disabled="j===dep.obligations.length-1" :aria-label="'Move '+ob.name+' down'" @click="move(i,j,1)">↓</button>
              <button @click="open('Edit obligation',i,j)">Edit</button>
              <button @click="remove(i,j)">Remove</button>
            </div>
          </div>
          <button @click="open('Add obligation',i)">+ Add obligation</button>
        </article>
      </fieldset>
    </template>
    <dialog ref="modal" aria-labelledby="title" @cancel="busy && $event.preventDefault()" @close="message=''">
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
        <p v-if="message" role="alert">{{ message }}</p>
        <div class="bar">
          <button type="button" :disabled="busy" @click="modal?.close()">Cancel</button>
          <button class="primary" :disabled="busy">Save</button>
        </div>
      </form>
    </dialog>
  </main>
</template>
