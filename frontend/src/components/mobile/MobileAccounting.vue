<template>
	<section class="m-section m-accounting" :aria-busy="loading">
		<div class="m-heading-line">
			<h1>{{ t('Accounting dashboard') }}</h1>
			<button class="m-icon-button m-refresh" :disabled="loading || !online" :aria-label="t('Refresh accounting')" @click="refresh"><MobileIcon name="refresh" :size="20" /></button>
		</div>
		<p class="m-date"><MobileIcon name="calendar" :size="19" />{{ dateLabel }}</p>
		<MobilePeriod v-model="period" v-model:custom-range="customRange" label="Accounting period" />
		<label v-if="companies.length" class="m-accounting-company">
			<MobileIcon name="store" :size="19" /><span class="sr-only">{{ t('Company') }}</span>
			<select v-model="company" :aria-label="t('Company')"><option v-for="item in companies" :key="item.name" :value="item.name">{{ item.name }}</option></select>
		</label>
		<p v-if="error" class="m-error" role="alert">{{ error }}</p>
		<div v-if="loading" class="m-loading" role="status">{{ t('Loading your accounts…') }}</div>
		<template v-else-if="result">
			<div class="m-sales-panel m-profit-panel" :class="{ 'm-profit-loss': profit?.net_profit < 0 }">
				<div class="m-sales-primary"><MobileIcon name="accounting" :size="40" /><div><h2>{{ t(profit?.net_profit < 0 ? 'Net loss' : 'Net profit') }}</h2><div class="m-sales-value" dir="auto">{{ money(profit?.net_profit) }}</div></div></div>
				<div class="m-sales-secondary"><div><span>{{ t('Gross profit') }}</span><strong dir="auto">{{ money(profit?.gross_profit) }}</strong></div><div><span>{{ t('Net margin') }}</span><strong dir="auto">{{ profit?.net_margin == null ? '—' : number(profit.net_margin) + '%' }}</strong></div></div>
				<p v-if="result.errors.profit_loss" class="m-accounting-panel-note">{{ t(result.errors.profit_loss) }}</p>
			</div>
			<div class="m-financial-grid">
				<div v-for="card in cards" :key="card.key" class="m-financial-card" :class="{ 'm-inventory-value': card.key === 'inventory' }">
					<MobileIcon :name="card.icon" :size="22" /><h2>{{ t(card.label) }}</h2><strong dir="auto">{{ money(card.value) }}</strong><small>{{ t(card.note) }}</small>
				</div>
			</div>
			<div class="m-trend-panel m-pnl-panel">
				<div class="m-trend-heading"><h2>{{ t('Profit and loss') }}</h2><span>{{ result.currency }}</span></div>
				<p class="m-notice">{{ t('For the selected period') }}</p>
				<template v-if="profit">
					<div v-for="row in statement" :key="row.key" class="m-pnl-row" :class="{ subtotal: row.subtotal, total: row.key === 'net_profit' }"><span>{{ t(row.label) }}</span><strong dir="auto" :class="{ 'm-stock-out': profit[row.key] < 0 }">{{ money(profit[row.key]) }}</strong></div>
					<p v-if="!profit.revenue && !profit.cost_of_goods_sold && !profit.expenses" class="m-notice">{{ t('No posted income or expenses in this period.') }}</p>
				</template>
				<p v-else class="m-notice">{{ t(result.errors.profit_loss || 'Accounting figures are unavailable.') }}</p>
			</div>
			<p v-for="(message, key) in otherErrors" :key="key" class="m-notice" role="status">{{ t(key === 'inventory' ? 'Inventory' : 'Account balances') }}: {{ t(message) }}</p>
			<div class="m-accounting-links">
				<button class="m-outline m-full" @click="$emit('navigate', 'overview')"><MobileIcon name="chart" :size="20" />{{ t('Sales overview') }}<MobileIcon name="chevron" :size="18" /></button>
				<button class="m-outline m-full" @click="$emit('navigate', 'inventory')"><MobileIcon name="box" :size="20" />{{ t('View inventory') }}<MobileIcon name="chevron" :size="18" /></button>
			</div>
			<button class="m-text-button m-export" :disabled="!profit && !result.balances && !result.inventory" @click="exportSummary"><MobileIcon name="download" :size="18" />{{ t('Export summary') }}</button>
			<details class="m-accounting-notes"><summary>{{ t('About these figures') }}</summary><p>{{ t('Profit and loss uses posted ledger entries in the company currency, excluding opening and period closing entries. Includes the default finance book and entries without a finance book.') }}</p><p>{{ t('Cash, bank, receivables and payables are net ledger balances at the selected end date. Inventory is the current stock valuation, independent of the date filter.') }}</p><p>{{ t('Figures include only records you can access. Unposted POS sales appear after accounting entries are created.') }}</p></details>
			<p class="m-accounting-updated">{{ updatedLabel }}</p>
		</template>
		<div v-else-if="!error" class="m-catalog-empty"><MobileIcon name="accounting" :size="40" /><h2>{{ t('No companies available') }}</h2><p>{{ t('Ask your administrator for read access to a company and its accounting records.') }}</p></div>
		<button v-if="error" class="m-outline m-full" :disabled="loading || !online" @click="refresh">{{ t('Try again') }}</button>
	</section>
</template>
<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import MobileIcon from './MobileIcon.vue'
import MobilePeriod from './MobilePeriod.vue'
import { mobileApi } from '@/lib/mobileApi'
import { exportMobileCsv, number } from '@/lib/mobileCatalog'
import { presetRange, ymd } from '@/lib/dateRanges'
import { formatMobileRange, validDateRange } from '@/lib/mobileDateRange'
import { lang, t } from '@/lib/i18n'

const props = defineProps({ online: { type: Boolean, default: true } })
defineEmits(['navigate'])
const companies = ref([]), company = ref(''), period = ref('today'), customRange = ref([])
const result = ref(null), loading = ref(true), error = ref(''), updated = ref(null), today = ref(ymd(new Date()))
let sequence = 0, companySequence = 0, interval, alive = true
const range = computed(() => { void today.value; return period.value === 'custom' ? customRange.value : presetRange(period.value) })
const dateLabel = computed(() => formatMobileRange(range.value, lang.value))
const profit = computed(() => result.value?.profit_loss)
const updatedLabel = computed(() => updated.value ? t('Updated {0}', updated.value.toLocaleTimeString(lang.value === 'ar' ? 'ar' : 'en', { hour: '2-digit', minute: '2-digit' })) : '')
const otherErrors = computed(() => Object.fromEntries(Object.entries(result.value?.errors || {}).filter(([key]) => key !== 'profit_loss')))
const cards = computed(() => [
	{ key: 'inventory', label: 'Total inventory value', icon: 'box', value: result.value?.inventory?.value, note: 'Current stock valuation' },
	{ key: 'cash', label: 'Cash and bank', icon: 'bank', value: result.value?.balances?.cash_and_bank, note: 'At selected end date' },
	{ key: 'receivables', label: 'Receivables', icon: 'incoming', value: result.value?.balances?.receivables, note: 'Net customer balances' },
	{ key: 'payables', label: 'Payables', icon: 'outgoing', value: result.value?.balances?.payables, note: 'Net supplier balances' },
])
const statement = [
	{ key: 'revenue', label: 'Total income' },
	{ key: 'cost_of_goods_sold', label: 'Cost of goods sold' },
	{ key: 'gross_profit', label: 'Gross profit', subtotal: true },
	{ key: 'expenses', label: 'Other expenses' },
	{ key: 'net_profit', label: 'Net profit / loss', subtotal: true },
]
function money(value) { return value == null ? '—' : `${result.value.currency} ${number(value)}` }
async function loadCompanies() {
	const id = ++companySequence
	loading.value = true; error.value = ''; result.value = null
	try {
		if (!props.online) throw new Error(t('Connect to the internet to load your accounts.'))
		const data = await mobileApi('lumen_reports.mobile_accounting.get_companies')
		if (!alive || id !== companySequence) return
		companies.value = data
		company.value = data[0]?.name || ''
	} catch (e) { if (alive && id === companySequence) error.value = e.message }
	finally { if (alive && id === companySequence && !company.value) loading.value = false }
}
async function load() {
	const id = ++sequence
	result.value = null; error.value = ''; loading.value = true
	try {
		if (!props.online) throw new Error(t('Connect to the internet to load your accounts.'))
		if (!validDateRange(range.value)) throw new Error(t('Choose a valid start and end date.'))
		const data = await mobileApi('lumen_reports.mobile_accounting.get_summary', { company: company.value, from_date: range.value[0], to_date: range.value[1] })
		if (!alive || id !== sequence) return
		result.value = data; updated.value = new Date()
	} catch (e) { if (alive && id === sequence) error.value = e.message }
	finally { if (alive && id === sequence) loading.value = false }
}
function refresh() { return company.value ? load() : loadCompanies() }
function onVisible() { if (document.visibilityState === 'visible' && props.online) { today.value = ymd(new Date()); refresh() } }
async function exportSummary() {
	const data = result.value
	try {
		await exportMobileCsv('esafe-accounting.csv', [
			['Company', 'Currency', 'From', 'To', 'Metric', 'Amount', 'Basis'],
			...statement.map(row => [data.company, data.currency, data.from_date, data.to_date, row.label, data.profit_loss?.[row.key] ?? '', 'Selected period']),
			...cards.value.map(card => [data.company, data.currency, '', card.key === 'inventory' ? data.inventory_as_of : data.to_date, card.label, card.value ?? '', card.note]),
			...Object.entries(data.errors || {}).map(([key, message]) => [data.company, data.currency, '', '', key, '', message]),
		])
	} catch { error.value = t('Could not export. Please try again.') }
}
watch([company, range], () => { if (company.value) load() }, { deep: true })
watch(() => props.online, () => { sequence++; refresh() })
onMounted(() => { loadCompanies(); document.addEventListener('visibilitychange', onVisible); interval = setInterval(onVisible, 45000) })
onBeforeUnmount(() => { alive = false; sequence++; companySequence++; clearInterval(interval); document.removeEventListener('visibilitychange', onVisible) })
</script>
