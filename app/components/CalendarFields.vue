<script setup lang="ts">
import { days, zones } from '../../shared/draft'
const zone = defineModel<string>('zone',{required:true})
const start = defineModel<number>('start',{required:true})
</script>
<template>
  <label>Time zone
    <select v-model="zone" required><option v-for="z in zones" :key="z">{{ z }}</option></select>
  </label>
  <label>First day of the week
    <select v-model="start"><option v-for="(day,i) in days" :key="day" :value="i">{{ day }}</option></select>
  </label>
</template>
