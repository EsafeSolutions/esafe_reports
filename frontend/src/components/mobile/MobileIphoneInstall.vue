<template>
  <div class="mobile-app m-iphone-install">
    <header class="m-header">
      <div class="m-brand"><img :src="appIcon" width="40" height="40" alt="" /><span><strong>Esafe BLABS</strong><small>{{ brand.organization || siteName }}</small></span></div>
    </header>
    <main class="m-section" aria-labelledby="iphone-install-title">
      <div class="m-iphone-install-icon"><img :src="appIcon" width="72" height="72" alt="" /></div>
      <h1 id="iphone-install-title">{{ t('Open ESAFE as an app') }}</h1>
      <p class="m-intro">{{ t('Add ESAFE to your Home Screen, then open its icon for the full-screen app.') }}</p>
      <p v-if="!safari" class="m-iphone-browser-note"><MobileIcon name="globe" :size="21" />{{ t('Open the link below in Safari first. In another app, use its menu to open Safari or copy the link.') }}</p>
      <ol class="m-iphone-install-steps">
        <li v-for="(step, index) in steps" :key="step.title"><span class="m-iphone-step-number" aria-hidden="true">{{ index + 1 }}</span><div><strong>{{ t(step.title) }}</strong><p>{{ t(step.detail) }}</p></div><MobileIcon v-if="index === 0" name="share" :size="24" /></li>
      </ol>
      <div class="m-iphone-launch-note"><MobileIcon name="phone" :size="28" /><div><h2>{{ t('Then tap the ESAFE icon') }}</h2><p>{{ t('Leave Safari, return to your Home Screen and tap Esafe BLABS. This page will be replaced by your app.') }}</p></div></div>
      <label class="m-iphone-link-label" for="iphone-app-link">{{ t('App link') }}</label>
      <input id="iphone-app-link" class="m-search m-iphone-app-link" :value="appUrl" readonly dir="ltr" @focus="$event.target.select()" />
      <button class="m-primary m-full" @click="copyLink"><MobileIcon name="share" :size="18" />{{ t('Copy app link') }}</button>
      <p v-if="notice" class="m-notice" role="status">{{ t(notice) }}</p>
      <button class="m-text-button m-iphone-mode-check" @click="checkMode">{{ t('Check app mode') }}<MobileIcon name="refresh" :size="17" /></button>
      <p class="m-notice">{{ t('Already added but still in Safari? Remove the old Home Screen shortcut and add it again with Open as Web App turned on.') }}</p>
      <p class="m-iphone-install-limit">{{ t('Apple requires you to confirm Add to Home Screen. A website cannot install or open its Home Screen app automatically.') }}</p>
    </main>
  </div>
</template>
<script setup>
import { ref } from 'vue'
import MobileIcon from './MobileIcon.vue'
import { appIcon, brand } from '@/lib/brand'
import { isIphoneSafari } from '@/lib/mobileApp'
import { t } from '@/lib/i18n'
import './mobile.css'

const emit = defineEmits(['check-mode'])
const safari = isIphoneSafari()
const siteName = window.site_name || window.location.hostname
const appUrl = new URL('/esafe-report/mobile', window.location.origin).href
const notice = ref('')
const steps = [
  { title: 'Tap Share in Safari', detail: 'If Share is hidden, tap the More menu first.' },
  { title: 'Choose Add to Home Screen', detail: 'Scroll through the Share actions. Use View More if needed.' },
  { title: 'Turn on Open as Web App', detail: 'Keep this option on if it is shown, then tap Add.' },
]
async function copyLink() {
  try {
    await navigator.clipboard.writeText(appUrl)
    notice.value = 'App link copied. Paste it into Safari to add ESAFE.'
  } catch {
    notice.value = 'Touch and hold the app link above to copy it, then open it in Safari.'
  }
}
function checkMode() {
  emit('check-mode')
  notice.value = 'Still seeing this page? Open Esafe BLABS using its Home Screen icon.'
}
</script>
