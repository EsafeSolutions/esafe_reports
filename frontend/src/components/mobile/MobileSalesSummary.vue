<template>
  <section class="m-live-sales" :aria-busy="loading" :aria-label="t('Live sales summary')">
    <div class="m-live-status"><span class="m-live-dot" aria-hidden="true"></span><strong>{{ t('Live POS + ERP') }}</strong><small>{{ loading ? t('Refreshing…') : updatedLabel }}</small></div>
    <p class="m-notice">{{ t('Sales appear when submitted. No shift close needed.') }}</p>
    <p v-if="error" class="m-error" role="alert">{{ error }}</p>
    <div v-if="loading && !result" class="m-loading" role="status">{{ t('Loading sales…') }}</div>
    <template v-if="result">
      <p v-if="result.partial" class="m-error" role="alert">{{ t('Partial results. Narrow the date range or category to see complete totals.') }}</p>
      <p v-for="message in result.messages" :key="message" class="m-notice" role="status">{{ message }}</p>
      <div class="m-live-total"><span>{{ t('Invoice net sales') }}</span><strong dir="auto">{{ money(result.net_sales) }}</strong><small>{{ t('Before tax · after returns') }}</small></div>
      <div class="m-live-stats">
        <div><span>{{ t('Invoices') }}</span><strong>{{ number(result.invoices) }}</strong></div>
        <div><span>{{ t('Returns') }} · {{ number(result.return_count) }}</span><strong dir="auto">{{ money(result.returns) }}</strong></div>
        <div><span>{{ t('Average basket') }}</span><strong dir="auto">{{ money(result.average_basket) }}</strong></div>
        <div><span>{{ t('Including tax') }}</span><strong dir="auto">{{ money(result.total_sales) }}</strong></div>
      </div>
      <h2 class="m-live-section-title">{{ t('Payment totals') }}</h2>
      <div class="m-payment-cards" role="group" :aria-label="t('Payment totals')">
        <button v-for="item in methods" :key="item.key" :class="{ selected: method === item.key }" :aria-pressed="method === item.key" @click="method = method === item.key ? '' : item.key"><span>{{ t(item.label) }}</span><strong dir="auto">{{ money(result.payment_totals[item.key]) }}</strong></button>
      </div>
      <p class="m-notice">{{ t('Invoice payments include tax and exclude cash change. Credit collections posted separately are not included.') }}</p>
      <div v-if="result.payments_available" class="m-payment-detail">
        <div v-for="payment in visiblePayments" :key="payment.mode + payment.bucket"><span>{{ payment.mode }}</span><strong dir="auto">{{ money(payment.amount) }}</strong></div>
        <p v-if="!visiblePayments.length" class="m-notice">{{ t('No invoice payments in this period.') }}</p>
      </div>
      <div class="m-sales-sources"><span v-for="source in result.sources" :key="source.doctype">{{ t(source.doctype === 'POS Invoice' ? 'POS sales' : 'ERP sales') }}<strong dir="auto">{{ money(source.net_sales) }}</strong></span></div>
      <div class="m-live-shift-heading"><h2 class="m-live-section-title">{{ t('Shift sales') }}</h2><button class="m-text-button" :disabled="!result.shifts.length" @click="exportShifts">{{ t('Export shifts') }}</button></div>
      <p class="m-notice">{{ t('Shift sales within the selected dates. Open shifts update as sales arrive.') }}</p>
      <div v-for="shift in visibleShifts" :key="shift.key" class="m-live-shift"><div><strong>{{ shift.name || t('No shift linked') }}</strong><small>{{ shift.status ? t(shift.status) : t('Status unavailable') }} · {{ t('{0} invoices', number(shift.invoices)) }}</small></div><strong dir="auto">{{ money(shift.net_sales) }}</strong></div>
      <p v-if="!result.shifts.length" class="m-notice">{{ t('No sales in this period') }}</p>
      <button v-if="visibleShifts.length < result.shifts.length" class="m-text-button" @click="shown += 5">{{ t('Show more') }}</button>
    </template>
    <button v-if="error" class="m-outline m-full" @click="load">{{ t('Retry sales summary') }}</button>
  </section>
</template>
<script setup>
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { mobileApi } from '@/lib/mobileApi'
import { exportMobileCsv, number } from '@/lib/mobileCatalog'
import { validDateRange } from '@/lib/mobileDateRange'
import { t, lang } from '@/lib/i18n'

const props = defineProps({ range: { type: Array, required: true }, outlet: String, refreshKey: Number, online: { type: Boolean, default: true } })
const result = ref(null), loading = ref(false), error = ref(''), updated = ref(null), method = ref(''), shown = ref(5)
const methods = [{ key: 'cash', label: 'Cash' }, { key: 'card', label: 'Card' }, { key: 'bank', label: 'Bank' }, { key: 'other', label: 'Other' }]
const visiblePayments = computed(() => (result.value?.payments || []).filter(row => !method.value || row.bucket === method.value))
const visibleShifts = computed(() => (result.value?.shifts || []).slice(0, shown.value))
const updatedLabel = computed(() => updated.value ? t('Updated {0}', updated.value.toLocaleTimeString(lang.value === 'ar' ? 'ar' : 'en', { hour: '2-digit', minute: '2-digit', second: '2-digit' })) : '')
let sequence = 0, lastScope = ''
function money(value) { return value == null ? '—' : `${result.value.currency} ${number(value)}` }
async function load() {
  const id = ++sequence, scope = JSON.stringify([props.range, props.outlet])
  if (scope !== lastScope) { result.value = null; shown.value = 5; lastScope = scope }
  loading.value = true; error.value = ''
  try {
    if (!props.online) throw new Error(t('Connect to the internet to load current sales.'))
    if (!validDateRange(props.range)) throw new Error(t('Choose a valid start and end date.'))
    const data = await mobileApi('lumen_reports.mobile_sales.get_summary', { from_date: props.range[0], to_date: props.range[1], pos_profile: props.outlet || '' })
    if (id === sequence) { result.value = data; updated.value = new Date() }
  } catch (e) { if (id === sequence) { error.value = e.message; result.value = null } }
  finally { if (id === sequence) loading.value = false }
}
async function exportShifts() {
  try { await exportMobileCsv('esafe-shift-sales.csv', [['From', 'To', 'Outlet', 'Shift', 'Status', 'Net sales before tax', 'Returns before tax', 'Invoices including returns', 'Currency', 'Partial'], ...result.value.shifts.map(row => [props.range[0], props.range[1], props.outlet || 'All permitted outlets', row.name, row.status, row.net_sales, row.returns, row.invoices, result.value.currency, result.value.partial])]) }
  catch { error.value = t('Could not export. Please try again.') }
}
watch(() => [props.range, props.outlet, props.refreshKey, props.online], load, { deep: true, immediate: true })
onBeforeUnmount(() => { sequence++ })
</script>
