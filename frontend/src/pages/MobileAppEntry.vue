<template>
  <MobileIphoneInstall v-if="requiresIphoneHomeScreen(environment)" @check-mode="refreshEnvironment" />
  <MobilePOS v-else />
</template>
<script setup>
import { defineAsyncComponent, onBeforeUnmount, onMounted, ref } from 'vue'
import MobileIphoneInstall from '@/components/mobile/MobileIphoneInstall.vue'
import { deviceEnvironment, installState, requiresIphoneHomeScreen } from '@/lib/mobileApp'

// Mount business-data screens only after the iPhone is actually in app mode.
const MobilePOS = defineAsyncComponent(() => import('./MobilePOS.vue'))
const environment = ref(deviceEnvironment())
const queries = [window.matchMedia('(display-mode: standalone)')]
function refreshEnvironment() {
  environment.value = deviceEnvironment()
  if (environment.value.ios) installState.installed = environment.value.standalone || environment.value.native
}
onMounted(() => {
  for (const query of queries) {
    if (query.addEventListener) query.addEventListener('change', refreshEnvironment)
    else query.addListener(refreshEnvironment)
  }
  window.addEventListener('pageshow', refreshEnvironment)
  document.addEventListener('visibilitychange', refreshEnvironment)
})
onBeforeUnmount(() => {
  for (const query of queries) {
    if (query.removeEventListener) query.removeEventListener('change', refreshEnvironment)
    else query.removeListener(refreshEnvironment)
  }
  window.removeEventListener('pageshow', refreshEnvironment)
  document.removeEventListener('visibilitychange', refreshEnvironment)
})
</script>
