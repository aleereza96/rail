<script setup lang="ts">
import type { Agenda, AgendaSession, OutcomeCommand } from '../../shared/agenda'

const props = defineProps<{ agenda:Agenda, busy:boolean, first?:string }>()
const emit = defineEmits<{ record:[command:OutcomeCommand], constitution:[] }>()
const states = ['Pending','Completed','Partial','Missed','Excused'] as const
const pending = computed(() => props.agenda.sessions.filter(s => s.outcome === 'Pending'))
const minutes = computed(() => pending.value.reduce((total,s) => total + s.minutes,0))
const recorded = computed(() => props.agenda.sessions.filter(s => s.outcome !== 'Pending'))
const dialog = ref<HTMLDialogElement>()
const selected = ref<AgendaSession>()
const action = ref<OutcomeCommand['action']>('Completed')
const actual = ref<number|string>('')
const reason = ref('')
const needsReason = computed(() => action.value === 'Undo' || action.value === 'Excused')
const confirmLabel = computed(() => action.value === 'Undo' ? 'Confirm undo'
  : action.value === 'Excused' ? 'Confirm excuse' : 'Save outcome')

const notice = ref('')
watch(()=>props.agenda,agenda=>{
  if (!dialog.value?.open || !selected.value) return
  const current = agenda.sessions.find(s=>s.id===selected.value?.id)
  if (!current || current.revision !== selected.value.revision) {
    dialog.value.close()
    notice.value = 'The agenda changed. Check the current session before recording.'
  }
})

async function open(session:AgendaSession, kind:OutcomeCommand['action']) {
  notice.value = ''
  selected.value = session
  action.value = kind
  actual.value = kind === 'Completed' ? session.minutes : ''
  reason.value = ''
  await nextTick()
  dialog.value?.showModal()
}

function save() {
  if (!selected.value || props.busy) return
  const {id,revision} = selected.value
  const text = reason.value.trim()
  if (needsReason.value && !text) return
  const kind = action.value
  const command:OutcomeCommand = kind === 'Undo' ? {id,revision,action:kind,reason:text}
    : kind === 'Excused' ? {id,revision,action:kind,reason:text,confirmed:true}
    : {id,revision,action:kind,actual:Number(actual.value)}
  dialog.value?.close()
  emit('record',command)
}
</script>

<template>
  <p v-if="agenda.date" class="kicker">{{ agenda.date }}</p>
  <h1>Today</h1>
  <p v-if="notice" role="alert">{{ notice }}</p>
  <template v-if="!agenda.date">
    <p v-if="first">Your first cycle starts on {{ first }}.</p>
    <p v-else>Your agenda starts when your constitution becomes active.</p>
    <button class="primary section" @click="emit('constitution')">Open Constitution</button>
  </template>
  <template v-else>
    <div aria-live="polite">
      <h2>{{ minutes }} min pending</h2>
      <ul class="metrics">
        <li><span>Planned</span> {{ agenda.sessions.length }}</li>
        <li v-for="state in states" :key="state"><span>{{ state }}</span> {{ agenda.sessions.filter(s=>s.outcome===state).length }}</li>
      </ul>
    </div>
    <p v-if="!agenda.sessions.length" class="empty">No obligations scheduled for today.</p>
    <article v-for="s in [...pending,...recorded]" :key="s.id"
      :class="{ recommended: s.id===pending[0]?.id, recorded: s.outcome!=='Pending' }">
      <p v-if="s.id===pending[0]?.id" class="kicker">Up next</p>
      <div class="bar">
        <div>
          <small>{{ s.department }}</small>
          <h3>{{ s.name }}</h3>
          <p>{{ s.minutes }} min planned · {{ s.outcome }}<span v-if="s.actual"> · {{ s.actual }} min recorded</span></p>
        </div>
        <fieldset :disabled="busy">
          <template v-if="s.outcome==='Pending'">
            <button class="primary" :aria-label="'Complete '+s.name" @click="open(s,'Completed')">Complete</button>
            <button v-if="s.minutes>1" :aria-label="'Partial '+s.name" @click="open(s,'Partial')">Partial</button>
            <button :aria-label="'Excuse '+s.name" @click="open(s,'Excused')">Excuse</button>
          </template>
          <button v-else-if="s.outcome!=='Missed'" :aria-label="'Undo '+s.name" @click="open(s,'Undo')">Undo</button>
        </fieldset>
      </div>
    </article>
  </template>
  <dialog ref="dialog" aria-labelledby="record-title">
    <form v-if="selected" @submit.prevent="save">
      <div>
        <h2 id="record-title">{{ action }} · {{ selected.name }}</h2>
        <small>{{ selected.department }} · {{ selected.minutes }} min planned</small>
      </div>
      <template v-if="needsReason">
        <p>{{ action==='Undo' ? 'Return this session to Pending and keep its history.' : 'Excuse only this session for today.' }}</p>
        <label>Reason<input v-model="reason" required autofocus pattern=".*\S.*" title="Enter a brief reason."></label>
      </template>
      <label v-else>Actual minutes
        <input v-model.number="actual" type="number" required autofocus step="1"
          :min="action==='Completed' ? selected.minutes : 1"
          :max="action==='Completed' ? 1440 : selected.minutes-1">
      </label>
      <div class="bar">
        <button type="button" @click="dialog?.close()">Cancel</button>
        <button class="primary" :disabled="busy || (needsReason && !reason.trim())">{{ confirmLabel }}</button>
      </div>
    </form>
  </dialog>
</template>

<style scoped>
div[aria-live] .metrics { margin:14px 0 24px }
article + article { margin-top:14px }
.recommended { background:linear-gradient(115deg,#392a39,#252137); border-color:#80596a; box-shadow:inset 4px 0 var(--accent) }
.recommended h3 { font-size:21px; letter-spacing:-.02em }
article .bar p { font-size:14px; color:var(--muted) }
.recorded { box-shadow:none; background:transparent; border:0; border-top:1px solid var(--edge); border-radius:0; padding:16px 0 4px }
.recorded h3 { font-size:16px }
.recorded button { background:transparent }
.recorded .bar > div { flex:1; min-width:0 }
.empty { margin-top:24px }
fieldset { display:flex; flex-wrap:wrap }
h2 { overflow-wrap:anywhere }
.kicker { margin-bottom:8px }
</style>
