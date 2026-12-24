<script setup lang="ts">
import { days, type Draft } from '../../shared/draft'
import { calendar, workload, addDays } from '../../shared/week'

const props = defineProps<{ plan:Draft, now:string, replacement:boolean }>()
const emit = defineEmits<{ commit:[first:string] }>()
const count = (n:number) => n === 1 ? '1 session' : n + ' sessions'
const later = ref(false)
const dates = computed(()=>calendar(props.plan,new Date(props.now)))
const immediate = computed(()=>!props.replacement && !later.value)
const first = computed(()=>immediate.value ? dates.value.today : dates.value.next)
const boundary = computed(()=>immediate.value ? dates.value.start : dates.value.next)
const preview = computed(()=>workload(props.plan,first.value,boundary.value))
const shortened = computed(()=>first.value!==boundary.value)
const fullStart = computed(()=>shortened.value ? dates.value.next : boundary.value)
</script>

<template>
  <article>
    <h2>Workload preview</h2>
    <label v-if="!replacement">Activation date
      <select v-model="later">
        <option :value="false">Today · {{ dates.today }}</option>
        <option :value="true">Next cycle · {{ dates.next }}</option>
      </select>
    </label>
    <section v-if="shortened">
      <h3>First cycle</h3>
      <small>{{ first }} – {{ addDays(boundary,6) }}</small>
      <div v-for="d in preview.initial.rows" :key="d.day" class="bar">
        <span>{{ days[d.day] }}</span><span>{{ count(d.sessions) }} · {{ d.minutes }} min</span>
      </div>
      <b>{{ count(preview.initial.sessions) }} · {{ preview.initial.minutes }} min</b>
    </section>
    <section>
      <h3>Full recurring week</h3>
      <small>{{ fullStart }} – {{ addDays(fullStart,6) }}</small>
      <div v-for="d in preview.full.rows" :key="d.day" class="bar" :class="{over:d.minutes>1440}">
        <span>{{ days[d.day] }}</span><span>{{ count(d.sessions) }} · {{ d.minutes }} min</span>
      </div>
      <b>{{ count(preview.full.sessions) }} · {{ preview.full.minutes }} min</b>
    </section>
    <p v-if="!preview.allowed" role="alert">Keep every day at or below 1,440 minutes.</p>
    <button class="primary" :disabled="!preview.allowed" @click="emit('commit',first)">Commit for {{ first }}</button>
  </article>
</template>
<style scoped>
section { margin:20px 0 }
section .bar { border-bottom:1px solid var(--edge); padding:7px 0; font-size:14px }
.over { color:var(--danger); font-weight:bold }
b,label { display:block; margin-top:12px }
</style>
