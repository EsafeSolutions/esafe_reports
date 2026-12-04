<template>
  <section class="day-summary" :lang="language" :aria-busy="loading">
    <header class="summary-header">
      <div><h1>{{ tr('Day summary') }}</h1><p>{{ tr('Your day at a glance') }}</p></div>
      <label class="summary-language"><span class="sr-only">{{ tr('Language') }}</span><MobileIcon name="globe" :size="17" /><select v-model="language" :aria-label="tr('Language')"><option value="en">English</option><option value="ta">தமிழ்</option><option value="si">සිංහල</option></select></label>
    </header>
    <div class="summary-filters">
      <label>{{ tr('Date') }}<input v-model="date" type="date" /></label>
      <label>{{ tr('Company') }}<select v-model="company"><option v-for="item in companies" :key="item.name" :value="item.name">{{ item.name }}</option></select></label>
      <button class="summary-refresh" :disabled="loading || !online" :aria-label="tr('Refresh')" @click="refresh"><MobileIcon name="refresh" :size="19" /></button>
    </div>
    <p v-if="loading" class="summary-status" role="status">{{ tr('Loading…') }}</p>
    <p v-if="error" class="summary-warning" role="alert">{{ tr('Could not load this information. Please try again.') }}</p>
    <p v-if="!loading && !companies.length && !error" class="summary-status">{{ tr('No companies available.') }}</p>
    <template v-if="!loading && company">
      <p v-if="sales && (sales.partial || sales.messages?.length)" class="summary-warning" role="status">{{ tr('Incomplete sales totals') }}</p>
      <div class="summary-grid">
        <article class="summary-card summary-sales">
          <h2><span class="summary-symbol"><MobileIcon name="chart" :size="21" /></span>{{ tr('Net sales') }}</h2>
          <strong class="summary-amount">{{ money(sales?.net_sales, sales?.currency) }}</strong>
          <p>{{ sales ? tr('{0} sales · after returns', count(sales.invoices)) : tr('Unavailable') }}</p>
          <small>{{ tr('Before tax') }}</small>
        </article>
        <article class="summary-card summary-returns">
          <h2><span class="summary-symbol"><MobileIcon name="return" :size="21" /></span>{{ tr('Returns') }}</h2>
          <strong class="summary-amount">{{ money(sales?.returns, sales?.currency) }}</strong>
          <p>{{ sales ? tr('{0} return invoices', count(sales.return_count)) : tr('Unavailable') }}</p>
          <small>{{ tr('Already deducted from sales') }}</small>
        </article>
        <article class="summary-card summary-profit" :class="{ 'summary-loss': accounts?.profit_loss?.net_profit < 0 }">
          <h2><span class="summary-symbol"><MobileIcon :name="accounts?.profit_loss?.net_profit < 0 ? 'outgoing' : 'incoming'" :size="21" /></span>{{ tr(accounts?.profit_loss?.net_profit < 0 ? 'Net loss' : 'Net profit') }}</h2>
          <strong class="summary-amount">{{ money(accounts?.profit_loss?.net_profit == null ? null : Math.abs(accounts.profit_loss.net_profit)) }}</strong>
          <p>{{ accounts?.profit_loss ? tr('Income − costs − expenses') : tr('Unavailable') }}</p>
          <small>{{ tr('Posted accounts only') }}</small>
        </article>
        <article class="summary-card summary-stock">
          <h2><span class="summary-symbol"><MobileIcon name="box" :size="21" /></span>{{ tr('Stock value') }}</h2>
          <strong class="summary-amount">{{ money(accounts?.inventory?.value) }}</strong>
          <p>{{ accounts?.inventory ? tr('Value of stock on hand now') : tr('Unavailable') }}</p>
          <small>{{ tr('Current stock, any selected date') }}</small>
        </article>
        <article class="summary-card summary-dues">
          <h2><span class="summary-symbol"><MobileIcon name="incoming" :size="21" /></span>{{ tr('Dues') }}</h2>
          <div class="summary-balance"><span>{{ tr('Customers owe') }}</span><strong>{{ money(accounts?.balances?.receivables) }}</strong></div>
          <div class="summary-balance"><span>{{ tr('To suppliers') }}</span><strong>{{ money(accounts?.balances?.payables) }}</strong></div>
          <small>{{ tr('Net balances · includes earlier days') }}</small>
        </article>
        <article class="summary-card summary-cash">
          <h2><span class="summary-symbol"><MobileIcon name="bank" :size="21" /></span>{{ tr('Cash & bank') }}</h2>
          <strong class="summary-amount">{{ money(accounts?.balances?.cash_and_bank) }}</strong>
          <p>{{ accounts?.balances ? tr('Balance at day end') : tr('Unavailable') }}</p>
          <small>{{ tr('Not today’s collections') }}</small>
        </article>
      </div>
      <section class="summary-payments" :aria-label="tr('Invoice payments')">
        <h2><MobileIcon name="receipt" :size="19" />{{ tr('Invoice payments') }}</h2>
        <div v-if="sales?.payments_available" class="summary-payment-grid">
          <div><span>{{ tr('Cash') }}</span><strong>{{ money(sales.payment_totals.cash, sales.currency) }}</strong></div>
          <div><span>{{ tr('Card') }}</span><strong>{{ money(sales.payment_totals.card, sales.currency) }}</strong></div>
          <div><span>{{ tr('Bank') }}</span><strong>{{ money(sales.payment_totals.bank, sales.currency) }}</strong></div>
          <div><span>{{ tr('Other') }}</span><strong>{{ money(sales.payment_totals.other, sales.currency) }}</strong></div>
        </div>
        <p v-else>{{ tr('Unavailable') }}</p>
      </section>
      <details class="summary-details">
        <summary>{{ tr('More details & notes') }}</summary>
        <dl v-if="sales" class="summary-detail-rows"><div><dt>{{ tr('Average sale') }}</dt><dd>{{ money(sales.average_basket, sales.currency) }}</dd></div><div><dt>{{ tr('Sales including tax') }}</dt><dd>{{ money(sales.total_sales, sales.currency) }}</dd></div></dl>
        <dl v-if="accounts?.profit_loss" class="summary-detail-rows"><div><dt>{{ tr('Income') }}</dt><dd>{{ money(accounts.profit_loss.revenue) }}</dd></div><div><dt>{{ tr('Cost of goods') }}</dt><dd>{{ money(accounts.profit_loss.cost_of_goods_sold) }}</dd></div><div><dt>{{ tr('Other expenses') }}</dt><dd>{{ money(accounts.profit_loss.expenses) }}</dd></div></dl>
        <p>{{ tr('Profit uses posted accounts. POS sales may appear later.') }}</p>
        <p>{{ tr('Payments include tax, exclude change and separate credit collections.') }}</p>
        <p>{{ tr('Open Inventory to check low or out-of-stock products.') }}</p>
        <p>{{ tr('Only permitted records are included. Unavailable is not zero.') }}</p>
      </details>
      <p v-if="updated" class="summary-updated"><MobileIcon name="clock" :size="13" />{{ tr('Updated') }} {{ updated.toLocaleTimeString(language, { hour: '2-digit', minute: '2-digit' }) }}</p>
    </template>
  </section>
</template>
<script setup>
import { ref, watch, onMounted, onBeforeUnmount } from 'vue'
import MobileIcon from '@/components/mobile/MobileIcon.vue'
import { mobileApi } from '@/lib/mobileApi'
import { ymd } from '@/lib/dateRanges'
import { summaryTranslations } from '@/lib/daySummary'
const props = defineProps({ online: { type: Boolean, default: true } })
let saved = 'en'
try { saved = localStorage.getItem('esafe-summary-language') || 'en' } catch {}
const language = ref(['en','ta','si'].includes(saved) ? saved : 'en'), date = ref(ymd(new Date())), companies = ref([]), company = ref('')
const sales = ref(null), accounts = ref(null), loading = ref(false), error = ref(false), updated = ref(null)
let sequence = 0, alive = true, timer
function tr(key, ...args) { let text = summaryTranslations[language.value]?.[key] || key; args.forEach((value, index) => { text = text.split(`{${index}}`).join(String(value)) }); return text }
function count(value) { return value == null ? '—' : new Intl.NumberFormat(language.value).format(value) }
function money(value, currency = accounts.value?.currency) { return value == null ? '—' : `${currency || ''} ${new Intl.NumberFormat(language.value, { maximumFractionDigits: 2 }).format(value)}` }
async function load() {
  const id = ++sequence
  sales.value = null; accounts.value = null; updated.value = null; error.value = false
  if (!company.value) return
  loading.value = true
  if (!props.online || !/^\d{4}-\d{2}-\d{2}$/.test(date.value)) { error.value = true; loading.value = false; return }
  const params = { company: company.value, from_date: date.value, to_date: date.value }
  const results = await Promise.allSettled([mobileApi('lumen_reports.mobile_sales.get_summary', params), mobileApi('lumen_reports.mobile_accounting.get_summary', params)])
  if (!alive || id !== sequence) return
  if (results[0].status === 'fulfilled') sales.value = results[0].value
  if (results[1].status === 'fulfilled') accounts.value = results[1].value
  error.value = results.some(result => result.status === 'rejected')
  loading.value = false; updated.value = new Date()
}
async function refresh() {
  if (company.value) return load()
  loading.value = true; error.value = false
  try { companies.value = await mobileApi('lumen_reports.mobile_accounting.get_companies'); if (alive) company.value = companies.value[0]?.name || '' }
  catch { if (alive) error.value = true }
  finally { if (alive && !company.value) loading.value = false }
}
watch([company, date], load)
watch(() => props.online, load)
watch(language, value => { try { localStorage.setItem('esafe-summary-language', value) } catch {} })
onMounted(() => { refresh(); timer = setInterval(() => { if (document.visibilityState === 'visible' && props.online && !loading.value) load() }, 60000) })
onBeforeUnmount(() => { alive = false; sequence++; clearInterval(timer) })
</script>
<style scoped>
.day-summary { max-width: 1060px; margin: auto; padding: 28px; color: var(--ink, #172b3a); line-height: 1.5; overflow-wrap: anywhere; }
.summary-header { display: flex; align-items: center; justify-content: space-between; gap: 16px; margin-bottom: 20px; }
h1 { font-size: 27px; line-height: 1.25; font-weight: 750; letter-spacing: -.7px; margin: 0; }
.summary-header p { color: var(--muted, #63758a); font-size: 13px; margin: 5px 0 0; }
.summary-language { display: flex; flex-direction: row; align-items: center; gap: 6px; color: #087e80; }
.summary-language select { width: auto; color: inherit; border-color: #b4dedc; }
.summary-filters { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.4fr) auto; gap: 12px; align-items: end; margin-bottom: 20px; }
label { display: flex; flex-direction: column; gap: 6px; font-size: 12px; font-weight: 600; min-width: 0; }
select, input, button { background: var(--panel, white); color: inherit; border: 1px solid var(--border, #d7dfe5); border-radius: 10px; padding: 10px; min-width: 0; max-width: 100%; font: inherit; font-size: 13px; min-height: 42px; }
.summary-refresh { display: flex; align-items: center; justify-content: center; width: 44px; height: 44px; color: white; background: #087e80; border-color: #087e80; cursor: pointer; }
button:disabled { opacity: .5; cursor: default; }
button:focus-visible, select:focus-visible, input:focus-visible, summary:focus-visible { outline: 3px solid #40b7b7; outline-offset: 3px; }
.summary-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 14px; }
.summary-card { --accent: #245fca; --tint: #eef4ff; --edge: #d3e2ff; background: var(--tint); border: 1px solid var(--edge); border-top: 3px solid var(--accent); border-radius: 14px; padding: 17px; min-width: 0; }
.summary-returns { --accent: #a34c12; --tint: #fff4e9; --edge: #f4dcc3; }
.summary-profit { --accent: #167147; --tint: #edf9f0; --edge: #cbe9d5; }
.summary-loss { --accent: #b62f42; --tint: #fff0f2; --edge: #f3ccd3; }
.summary-stock { --accent: #087781; --tint: #eaf8fa; --edge: #c6e7ea; }
.summary-dues { --accent: #7144ad; --tint: #f5effc; --edge: #e2d4f3; }
.summary-cash { --accent: #816012; --tint: #fff9e7; --edge: #eee1b5; }
h2 { display: flex; align-items: center; gap: 8px; font-size: 13px; line-height: 1.4; font-weight: 700; margin: 0 0 12px; }
.summary-card h2 { color: var(--accent); }
.summary-symbol { display: inline-flex; flex-shrink: 0; padding: 5px; background: white; border-radius: 9px; }
.summary-amount { display: block; color: var(--accent); font-size: clamp(20px, 2.2vw, 26px); line-height: 1.3; font-weight: 750; letter-spacing: -.6px; font-variant-numeric: tabular-nums; }
.summary-card p { font-size: 12px; margin: 7px 0 4px; }
.summary-card small { display: block; font-size: 11px; line-height: 1.5; color: #526273; }
.summary-balance { display: flex; justify-content: space-between; flex-wrap: wrap; gap: 2px 10px; margin: 6px 0; font-size: 12px; }
.summary-balance strong { color: var(--accent); font-size: 15px; font-variant-numeric: tabular-nums; }
.summary-payments { margin-top: 16px; border: 1px solid var(--border, #d7dfe5); background: var(--panel, white); border-radius: 14px; padding: 17px; }
.summary-payments h2 { color: var(--muted, #526273); }
.summary-payment-grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 12px; }
.summary-payment-grid span { display: block; font-size: 11px; color: var(--muted, #526273); margin-bottom: 4px; }
.summary-payment-grid strong { font-size: 13px; font-variant-numeric: tabular-nums; }
.summary-details { font-size: 12px; margin-top: 17px; color: var(--muted, #526273); }
.summary-details summary { cursor: pointer; font-weight: 650; padding: 6px 0; }
.summary-details p { margin: 8px 0; }
.summary-detail-rows { margin: 8px 0; }
.summary-detail-rows div { display: flex; justify-content: space-between; gap: 16px; padding: 5px 0; border-bottom: 1px solid var(--border, #d7dfe5); }
.summary-detail-rows dd { margin: 0; font-weight: 650; }
.summary-updated { display: flex; justify-content: flex-end; align-items: center; gap: 5px; font-size: 11px; color: var(--muted, #63758a); margin: 14px 0 0; }
.summary-status { padding: 16px 0; font-size: 13px; }
.summary-warning { color: #8c430b; background: #fff1df; border: 1px solid #edceaa; border-radius: 10px; padding: 12px; font-size: 12px; margin: 0 0 14px; }
:global([data-theme="dark"] .summary-card) { background: color-mix(in srgb, var(--accent) 13%, var(--panel, #172637)); border-color: color-mix(in srgb, var(--accent) 40%, transparent); --accent: #8cb7ff; }
:global([data-theme="dark"] .summary-returns) { --accent: #ffc080; }
:global([data-theme="dark"] .summary-profit) { --accent: #78dba8; }
:global([data-theme="dark"] .summary-loss) { --accent: #ff91a1; }
:global([data-theme="dark"] .summary-stock) { --accent: #6ed5db; }
:global([data-theme="dark"] .summary-dues) { --accent: #c9a4ff; }
:global([data-theme="dark"] .summary-cash) { --accent: #e8cc77; }
:global([data-theme="dark"] .summary-symbol) { background: color-mix(in srgb, var(--accent) 12%, var(--panel, #172637)); }
:global([data-theme="dark"] .summary-card small) { color: #b4c2d1; }
@media(max-width: 700px) { .summary-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; } .day-summary { padding: 20px 16px; } .summary-card { padding: 13px; } .summary-amount { font-size: 21px; } }
@media(max-width: 520px) { .day-summary { padding: 12px 16px; } h1 { font-size: 24px; } .summary-header { gap: 10px; margin-bottom: 16px; } .summary-language { gap: 3px; } .summary-language select { max-width: 105px; padding: 8px 4px; } .summary-filters { gap: 8px; grid-template-columns: minmax(0, 1fr) minmax(0, 1.2fr) auto; margin-bottom: 16px; } .summary-payment-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px 16px; } .summary-symbol { padding: 4px; } h2 { font-size: 12px; gap: 6px; margin-bottom: 10px; } .summary-card small { font-size: 11px; } .summary-balance strong { font-size: 14px; } }
@media(max-width: 360px) { .summary-grid { grid-template-columns: 1fr; } .summary-card { padding: 15px; } .summary-filters { grid-template-columns: minmax(0, 1fr) 44px; } .summary-filters label:first-child { grid-column: 1 / -1; } }
</style>
