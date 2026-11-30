<template>
	<section class="m-section m-ask-ai" aria-labelledby="mobile-ai-heading">
		<div class="m-heading-line">
			<h1 id="mobile-ai-heading">{{ t('Ask AI') }}</h1>
			<router-link :to="{ name: 'AskAI', query: { mode: 'chat' } }" class="m-icon-button" :aria-label="t('AI settings')"><MobileIcon name="settings" :size="21" /></router-link>
		</div>
		<p class="m-ai-intro">{{ t('Ask about prices, stock, sales or inventory.') }}</p>
		<template v-if="status?.configured">
			<p class="m-ai-connected"><MobileIcon name="check" :size="17" />{{ t('Read-only answers from the data you can access.') }}</p>
			<InsightsChat :mobile="true" :online="online" :examples="MOBILE_AI_EXAMPLES" />
			<p class="m-ai-footnote">{{ t('Include an item code, warehouse or date range for a more specific answer.') }}</p>
		</template>
		<div v-else-if="checking" class="m-loading" role="status">{{ t('Checking AI settings…') }}</div>
		<p v-else-if="!online" class="m-notice" role="status">{{ t('Connect to the internet to check AI availability.') }}</p>
		<template v-else>
			<div class="m-ai-setup">
				<MobileIcon name="chat" :size="30" />
				<h2>{{ t(error ? 'Could not load AI settings.' : 'Connect AI to ask questions') }}</h2>
				<p v-if="error" class="m-error" role="alert">{{ t(error) }}</p>
				<p v-else>{{ t('Set up AI once in AI settings. Your personal or shared site key will be used.') }}</p>
				<button v-if="error" class="m-outline m-full" :disabled="!online" @click="loadStatus">{{ t('Try again') }}</button>
				<router-link v-else :to="{ name: 'AskAI', query: { mode: 'chat' } }" class="m-primary m-full">{{ t('Open AI settings') }}</router-link>
			</div>
			<h2 class="m-subheading">{{ t('Sample questions') }}</h2>
			<ul class="m-ai-sample-preview"><li v-for="question in MOBILE_AI_EXAMPLES" :key="question">{{ t(question) }}</li></ul>
		</template>
	</section>
</template>
<script setup>
import { onMounted, ref, watch } from 'vue'
import InsightsChat from '@/components/InsightsChat.vue'
import MobileIcon from './MobileIcon.vue'
import { mobileApi } from '@/lib/mobileApi'
import { MOBILE_AI_EXAMPLES } from '@/lib/mobileAi'
import { t } from '@/lib/i18n'

const props = defineProps({ online: { type: Boolean, default: true } })
const status = ref(null), checking = ref(false), error = ref('')
async function loadStatus() {
	if (!props.online || checking.value) return
	checking.value = true
	error.value = ''
	try {
		const result = await mobileApi('lumen_reports.ai.get_ai_status')
		if (!result || typeof result.configured !== 'boolean') throw new Error('Could not load AI settings.')
		status.value = result
	} catch (failure) {
		error.value = failure.message
	} finally {
		checking.value = false
	}
}
watch(() => props.online, online => { if (online && !status.value) loadStatus() })
onMounted(loadStatus)
</script>
